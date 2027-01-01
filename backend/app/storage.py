"""File bytes live in the database next to their metadata, already encrypted by the caller.

They survive deploys, are part of database backups and need no extra service. Files never get a URL of their own:
they are streamed through the authenticated /api/documents/{id}/content endpoint.
"""
# ponytail: files share the database's storage (1 GB on Neon's free plan); move them to object storage if that fills up.
from app.database import SessionLocal
from app.models import StoredObject


def put(key: str, data: bytes, content_type: str) -> None:
    with SessionLocal() as db:
        db.add(StoredObject(key=key, data=data, content_type=content_type))
        db.commit()


def delete(key: str) -> None:
    with SessionLocal() as db:
        obj = db.get(StoredObject, key)
        if obj:
            db.delete(obj)
            db.commit()


def read(key: str) -> bytes | None:
    with SessionLocal() as db:
        obj = db.get(StoredObject, key)
        return obj.data if obj else None
