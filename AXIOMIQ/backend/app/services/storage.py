"""Object storage for user files: AWS S3 / MinIO (boto3), with a local-folder fallback.

Every uploaded file (datasets, knowledge-base documents, problem images, reports)
lives in the bucket under   users/<user_id>/<kind>/<uuid>-<filename>
"""
from __future__ import annotations

import re
import uuid
from functools import lru_cache
from pathlib import Path

from app.core.config import settings


def safe_filename(name: str) -> str:
    name = Path(name or "file").name
    name = re.sub(r"[^A-Za-z0-9._-]+", "_", name).strip("._")
    return (name or "file")[:120]


def build_key(user_id: str, kind: str, filename: str) -> str:
    return f"users/{user_id}/{kind}/{uuid.uuid4().hex[:12]}-{safe_filename(filename)}"


class S3Storage:
    def __init__(self) -> None:
        import boto3
        from botocore.config import Config

        common = dict(
            region_name=settings.S3_REGION,
            aws_access_key_id=settings.AWS_ACCESS_KEY_ID or None,
            aws_secret_access_key=settings.AWS_SECRET_ACCESS_KEY or None,
            config=Config(signature_version="s3v4", s3={"addressing_style": "path"}),
        )
        self.client = boto3.client("s3", endpoint_url=settings.S3_ENDPOINT_URL or None, **common)
        # A second client is used only to sign URLs that the browser will open
        # (inside Docker the API talks to "minio:9000" but the browser needs "localhost:9000").
        public = settings.S3_PUBLIC_ENDPOINT_URL or settings.S3_ENDPOINT_URL or None
        self.public_client = boto3.client("s3", endpoint_url=public, **common)
        self.bucket = settings.S3_BUCKET
        self._bucket_ready = False

    def ensure_bucket(self) -> None:
        from botocore.exceptions import ClientError

        if self._bucket_ready:
            return
        try:
            self.client.head_bucket(Bucket=self.bucket)
        except ClientError:
            if settings.S3_REGION == "us-east-1":
                self.client.create_bucket(Bucket=self.bucket)
            else:
                self.client.create_bucket(
                    Bucket=self.bucket,
                    CreateBucketConfiguration={"LocationConstraint": settings.S3_REGION},
                )
        self._bucket_ready = True

    def put(self, key: str, data: bytes, content_type: str = "application/octet-stream") -> None:
        self.ensure_bucket()  # in case S3/MinIO was not reachable when the API started
        self.client.put_object(Bucket=self.bucket, Key=key, Body=data, ContentType=content_type)

    def get(self, key: str) -> bytes:
        return self.client.get_object(Bucket=self.bucket, Key=key)["Body"].read()

    def delete(self, key: str) -> None:
        self.client.delete_object(Bucket=self.bucket, Key=key)

    def presigned_url(self, key: str, expires: int = 3600, download_name: str | None = None) -> str:
        params = {"Bucket": self.bucket, "Key": key}
        if download_name:
            params["ResponseContentDisposition"] = f'attachment; filename="{safe_filename(download_name)}"'
        return self.public_client.generate_presigned_url("get_object", Params=params, ExpiresIn=expires)


class LocalStorage:
    """Stores files in a folder. Useful for running tests without S3/MinIO."""

    def __init__(self) -> None:
        self.root = Path(settings.LOCAL_STORAGE_DIR).resolve()

    def _path(self, key: str) -> Path:
        path = (self.root / key).resolve()
        if self.root not in path.parents:
            raise ValueError("Invalid storage key")
        return path

    def ensure_bucket(self) -> None:
        self.root.mkdir(parents=True, exist_ok=True)

    def put(self, key: str, data: bytes, content_type: str = "") -> None:
        path = self._path(key)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)

    def get(self, key: str) -> bytes:
        return self._path(key).read_bytes()

    def delete(self, key: str) -> None:
        self._path(key).unlink(missing_ok=True)

    def presigned_url(self, key: str, expires: int = 3600, download_name: str | None = None) -> str:
        return ""  # files are served through the API's /download endpoints instead


@lru_cache
def get_storage() -> S3Storage | LocalStorage:
    return LocalStorage() if settings.STORAGE_BACKEND == "local" else S3Storage()
