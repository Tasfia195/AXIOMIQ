"""Datasets: upload CSV to S3, profile, clean, validate, rank features, train models."""
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, log_activity, read_upload
from app.core.config import settings
from app.db.session import get_db
from app.models import Dataset, Experiment, ResearchProject, User
from app.schemas import (
    CleanIn,
    DatasetDetail,
    DatasetOut,
    EvaluateIn,
    ExperimentOut,
    TrainIn,
    ValidateIn,
)
from app.services import ml_engine as ml
from app.services.storage import build_key, get_storage

router = APIRouter(prefix="/datasets", tags=["datasets"])


def _get_owned(db: Session, user: User, dataset_id: str) -> Dataset:
    ds = db.get(Dataset, dataset_id)
    if not ds or ds.user_id != user.id:
        raise HTTPException(404, "Dataset not found.")
    return ds


def load_frame(ds: Dataset):
    return ml.read_csv(get_storage().get(ds.s3_key))


def _store_frame(db: Session, user: User, df, name: str, parent_id: str | None = None) -> Dataset:
    data = ml.to_csv_bytes(df)
    key = build_key(user.id, "datasets", name)
    get_storage().put(key, data, "text/csv")
    ds = Dataset(
        user_id=user.id, parent_id=parent_id, name=name, s3_key=key, size_bytes=len(data),
        n_rows=len(df), n_columns=df.shape[1], profile=ml.profile(df),
    )
    db.add(ds)
    db.flush()
    return ds


@router.get("", response_model=list[DatasetOut])
def list_datasets(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return db.scalars(select(Dataset).where(Dataset.user_id == user.id).order_by(Dataset.created_at.desc())).all()


@router.post("", response_model=DatasetDetail, status_code=201)
async def upload_dataset(
    file: UploadFile = File(...), user: User = Depends(get_current_user), db: Session = Depends(get_db)
):
    data = await read_upload(file, settings.MAX_DATASET_MB, {".csv"})
    try:
        df = await run_in_threadpool(ml.read_csv, data)
    except ml.DataError as exc:
        raise HTTPException(400, str(exc))
    ds = await run_in_threadpool(_store_frame, db, user, df, file.filename or "dataset.csv")
    log_activity(db, user, "dataset_uploaded", "dataset-analyzer", ds.name)
    db.commit()
    return ds


@router.get("/models")
def available_models():
    return ml.model_catalogue()


@router.post("/evaluate")
def evaluate(body: EvaluateIn, user: User = Depends(get_current_user)):
    try:
        return ml.evaluate_lists([a.strip() for a in body.actual], [p.strip() for p in body.predicted])
    except ml.DataError as exc:
        raise HTTPException(400, str(exc))


@router.get("/{dataset_id}", response_model=DatasetDetail)
def get_dataset(dataset_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return _get_owned(db, user, dataset_id)


@router.delete("/{dataset_id}", status_code=204)
def delete_dataset(dataset_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    ds = _get_owned(db, user, dataset_id)
    get_storage().delete(ds.s3_key)
    db.delete(ds)
    log_activity(db, user, "dataset_deleted", "dataset-analyzer", ds.name)
    db.commit()


@router.get("/{dataset_id}/download")
def download(dataset_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Returns a short-lived S3 presigned URL, or the file itself for local storage."""
    ds = _get_owned(db, user, dataset_id)
    url = get_storage().presigned_url(ds.s3_key, expires=600, download_name=ds.name)
    if url:
        return {"url": url}
    return Response(
        get_storage().get(ds.s3_key), media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{ds.name}"'},
    )


@router.get("/{dataset_id}/histogram")
def histogram(dataset_id: str, column: str, bins: int = 20,
              user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    ds = _get_owned(db, user, dataset_id)
    try:
        return ml.histogram(load_frame(ds), column, max(2, min(bins, 60)))
    except ml.DataError as exc:
        raise HTTPException(400, str(exc))


@router.post("/{dataset_id}/clean", response_model=DatasetDetail, status_code=201)
async def clean(dataset_id: str, body: CleanIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Creates a NEW cleaned dataset; the original file in S3 is never modified."""
    ds = _get_owned(db, user, dataset_id)
    df = await run_in_threadpool(load_frame, ds)
    cleaned, log = await run_in_threadpool(
        ml.clean, df, body.missing, body.drop_duplicates, body.scaling, body.remove_outliers, body.drop_columns
    )
    if cleaned.empty:
        raise HTTPException(400, "Cleaning removed every row. Choose a gentler option.")
    base = ds.name.rsplit(".", 1)[0]
    new = await run_in_threadpool(_store_frame, db, user, cleaned, body.name or f"{base}_cleaned.csv", ds.id)
    new.profile = {**new.profile, "cleaning_log": log}
    log_activity(db, user, "dataset_cleaned", "dataset-analyzer", "; ".join(log))
    db.commit()
    return new


@router.post("/{dataset_id}/validate")
async def validate(dataset_id: str, body: ValidateIn, user: User = Depends(get_current_user),
                   db: Session = Depends(get_db)):
    ds = _get_owned(db, user, dataset_id)
    df = await run_in_threadpool(load_frame, ds)
    result = await run_in_threadpool(ml.validate, df, [r.model_dump() for r in body.rules])
    log_activity(db, user, "dataset_validated", "dataguard", ds.name)
    db.commit()
    return result


@router.get("/{dataset_id}/features")
async def features(dataset_id: str, target: str | None = None,
                   user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    ds = _get_owned(db, user, dataset_id)
    df = await run_in_threadpool(load_frame, ds)
    try:
        return await run_in_threadpool(ml.rank_features, df, target or None)
    except ml.DataError as exc:
        raise HTTPException(400, str(exc))


@router.post("/{dataset_id}/train", response_model=ExperimentOut, status_code=201)
async def train(dataset_id: str, body: TrainIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    ds = _get_owned(db, user, dataset_id)
    if body.project_id:
        project = db.get(ResearchProject, body.project_id)
        if not project or project.user_id != user.id:
            raise HTTPException(404, "Project not found.")
    df = await run_in_threadpool(load_frame, ds)
    try:
        results = await run_in_threadpool(
            ml.train_model, df, body.target, body.model, body.task, body.test_size, 42, body.exclude_features
        )
    except ml.DataError as exc:
        raise HTTPException(400, str(exc))
    exp = Experiment(
        user_id=user.id, project_id=body.project_id, dataset_id=ds.id, target=body.target,
        task_type=results["task"], model_name=body.model, test_size=body.test_size, results=results,
    )
    db.add(exp)
    log_activity(db, user, "model_trained", "research-workspace", f"{results['model_label']} on {ds.name}")
    db.commit()
    return exp


@router.get("/{dataset_id}/experiments", response_model=list[ExperimentOut])
def experiments(dataset_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    _get_owned(db, user, dataset_id)
    stmt = select(Experiment).where(Experiment.dataset_id == dataset_id).order_by(Experiment.created_at.desc())
    return db.scalars(stmt).all()
