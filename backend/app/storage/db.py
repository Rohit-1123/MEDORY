"""Default storage: file bytes live in PostgreSQL next to the metadata.

Persistent across deploys, included in database backups, and needs no extra service. Files are never given a
URL of their own: they are streamed through the authenticated /api/documents/{id}/content endpoint.
Switch to R2/S3 (set R2_* variables) when volume grows.
"""
from app.database import SessionLocal
from app.models import StoredObject
from app.storage.base import StorageBackend


class DbStorage(StorageBackend):
    name = "database"

    def put(self, key: str, data: bytes, content_type: str) -> None:
        with SessionLocal() as db:
            db.add(StoredObject(key=key, data=data, content_type=content_type))
            db.commit()

    def delete(self, key: str) -> None:
        with SessionLocal() as db:
            obj = db.get(StoredObject, key)
            if obj:
                db.delete(obj)
                db.commit()

    def read(self, key: str) -> tuple[bytes, str] | None:
        with SessionLocal() as db:
            obj = db.get(StoredObject, key)
            return (obj.data, obj.content_type) if obj else None

    def signed_url(self, key, *, filename, content_type, download, ttl_seconds):
        return None  # served by the app after an authorization check
