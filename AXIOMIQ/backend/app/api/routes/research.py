"""Research Workspace: projects, linked datasets, experiments and AI-drafted reports."""
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, log_activity
from app.api.routes.ai import engine_or_503, summarize_profile
from app.db.session import get_db
from app.models import Dataset, Experiment, ResearchProject, User
from app.schemas import ExperimentOut, ProjectIn, ProjectOut
from app.services.ai import prompts
from app.services.ai.engine import AIError
from app.services.storage import build_key, get_storage

router = APIRouter(prefix="/research", tags=["research"])


def _owned(db: Session, user: User, project_id: str) -> ResearchProject:
    p = db.get(ResearchProject, project_id)
    if not p or p.user_id != user.id:
        raise HTTPException(404, "Project not found.")
    return p


def _check_dataset(db: Session, user: User, dataset_id: str | None) -> None:
    if dataset_id:
        ds = db.get(Dataset, dataset_id)
        if not ds or ds.user_id != user.id:
            raise HTTPException(404, "Dataset not found.")


@router.get("/projects", response_model=list[ProjectOut])
def list_projects(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    stmt = select(ResearchProject).where(ResearchProject.user_id == user.id).order_by(ResearchProject.updated_at.desc())
    return db.scalars(stmt).all()


@router.post("/projects", response_model=ProjectOut, status_code=201)
def create_project(body: ProjectIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    _check_dataset(db, user, body.dataset_id)
    p = ResearchProject(user_id=user.id, **body.model_dump())
    db.add(p)
    log_activity(db, user, "project_created", "research-workspace", body.topic)
    db.commit()
    return p


@router.put("/projects/{project_id}", response_model=ProjectOut)
def update_project(project_id: str, body: ProjectIn, user: User = Depends(get_current_user),
                   db: Session = Depends(get_db)):
    p = _owned(db, user, project_id)
    _check_dataset(db, user, body.dataset_id)
    for k, v in body.model_dump().items():
        setattr(p, k, v)
    p.updated_at = datetime.now(timezone.utc)
    db.commit()
    return p


@router.delete("/projects/{project_id}", status_code=204)
def delete_project(project_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    db.delete(_owned(db, user, project_id))
    db.commit()


@router.get("/projects/{project_id}/experiments", response_model=list[ExperimentOut])
def project_experiments(project_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    _owned(db, user, project_id)
    stmt = select(Experiment).where(Experiment.project_id == project_id).order_by(Experiment.created_at.desc())
    return db.scalars(stmt).all()


def _experiment_text(e: Experiment) -> str:
    r = e.results
    metrics = ", ".join(
        f"{k}={v:.4f}" if isinstance(v, float) else f"{k}={v}" for k, v in r.get("metrics", {}).items()
    )
    top = ", ".join(f"{f['feature']} ({(f.get('importance') or 0):.4f})" for f in r.get("feature_importance", [])[:5])
    return (f"- {r.get('model_label', e.model_name)} | task: {e.task_type} | target: {e.target} | "
            f"train/test: {r.get('n_train')}/{r.get('n_test')} ({e.test_size}% test) | metrics: {metrics} | "
            f"top features (permutation importance): {top}")


@router.post("/projects/{project_id}/report", response_model=ProjectOut)
async def generate_report(project_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Draft a research report with the AI engine from the project, its dataset and its experiments."""
    engine = engine_or_503()
    p = _owned(db, user, project_id)
    exps = db.scalars(select(Experiment).where(Experiment.project_id == p.id).order_by(Experiment.created_at)).all()
    ds = db.get(Dataset, p.dataset_id) if p.dataset_id else None

    context = [
        f"Title/topic: {p.topic or '(untitled)'}",
        f"Field: {p.field}",
        f"Status: {p.status}",
        f"Objectives:\n{p.objectives}",
        f"Notes / hypothesis:\n{p.notes}",
        summarize_profile(ds.name, ds.profile) if ds else "No dataset linked.",
        "Experiments:\n" + ("\n".join(_experiment_text(e) for e in exps) if exps else "No experiments run yet."),
    ]
    messages = [
        {"role": "system", "content": prompts.RESEARCH_REPORT},
        {"role": "user", "content": "\n\n".join(context)},
    ]
    try:
        draft = await run_in_threadpool(engine.chat, messages, None, 6000)
    except AIError as exc:
        raise HTTPException(502, str(exc))
    if engine.is_mock:
        draft = _template_report(p, ds, exps) + "\n\n---\n" + draft
    p.report = draft
    p.updated_at = datetime.now(timezone.utc)
    # keep a copy of every generated report in S3
    get_storage().put(build_key(user.id, "reports", f"{p.topic or 'report'}.md"), draft.encode(), "text/markdown")
    log_activity(db, user, "report_generated", "research-workspace", p.topic)
    db.commit()
    return p


@router.get("/projects/{project_id}/report.md")
def download_report(project_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    p = _owned(db, user, project_id)
    if not p.report:
        raise HTTPException(404, "No report generated yet.")
    return Response(p.report, media_type="text/markdown",
                    headers={"Content-Disposition": 'attachment; filename="research-report.md"'})


def _template_report(p: ResearchProject, ds: Dataset | None, exps: list[Experiment]) -> str:
    """Deterministic report used in offline mode, built only from stored facts."""
    lines = [f"# {p.topic or 'Research Report'}", "", f"**Field:** {p.field or '—'}  ", f"**Status:** {p.status}", ""]
    lines += ["## 1. Objectives", p.objectives or "_Not provided._", "", "## 2. Notes / Hypothesis", p.notes or "_Not provided._", ""]
    lines.append("## 3. Dataset")
    if ds:
        q = ds.profile.get("quality", {})
        lines.append(f"`{ds.name}` — {ds.n_rows} rows × {ds.n_columns} columns; quality score {q.get('score')}/100, "
                     f"{q.get('missing_cells')} missing cells, {q.get('duplicate_rows')} duplicate rows.")
    else:
        lines.append("_No dataset linked._")
    lines += ["", "## 4. Experiments"]
    if exps:
        lines.append("| Model | Task | Target | Test % | Key metrics |")
        lines.append("|---|---|---|---|---|")
        for e in exps:
            m = e.results.get("metrics", {})
            key = ", ".join(f"{k}: {v:.3f}" for k, v in m.items() if isinstance(v, (int, float)))
            lines.append(f"| {e.results.get('model_label', e.model_name)} | {e.task_type} | {e.target} | {e.test_size} | {key} |")
    else:
        lines.append("_No experiments run yet._")
    return "\n".join(lines)
