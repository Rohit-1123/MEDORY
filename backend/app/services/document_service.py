import logging

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.errors import AppError, bad_request, not_found
from app.models import Document, MedicalRecord
from app.schemas.document import DOCUMENT_TYPES, DocumentAccess
from app.security.crypto import decrypt_bytes, encrypt_bytes
from app.services import patient_service, record_service, storage_service
from app.storage import get_storage
from app.utils.dates import local_today, utcnow

log = logging.getLogger("medory.documents")


def upload_document(
    db: Session, *, patient_id: str, record_id: int | None, document_name: str, document_type: str,
    description: str | None, record_date, filename: str | None, declared_mime: str | None, data: bytes,
) -> Document:
    settings = get_settings()
    patient = patient_service.get_or_404(db, patient_id)

    document_name = (document_name or "").strip()
    if not document_name:
        raise bad_request("VALIDATION_ERROR", "Document name is required.")
    if document_type not in DOCUMENT_TYPES:
        raise bad_request("VALIDATION_ERROR", f"Unknown document type '{document_type}'.")

    upload = storage_service.validate_upload(filename, declared_mime, data, settings.max_upload_bytes)

    record = None
    if record_id is not None:
        record = db.get(MedicalRecord, record_id)
        if record is None or record.patient_id != patient.patient_id:
            raise not_found("RECORD_NOT_FOUND", "That record does not belong to this patient.")

    storage = get_storage()
    key = storage_service.build_storage_key(
        patient.patient_id, record.record_type if record else "document", document_name, upload.extension
    )
    try:
        storage.put(key, encrypt_bytes(data), upload.mime_type)  # encrypted before it leaves the app
    except Exception as exc:  # noqa: BLE001
        log.exception("Object storage upload failed")
        raise AppError(502, "STORAGE_UNAVAILABLE", "The document could not be stored. Please try again.") from exc

    try:
        if record is None:  # standalone upload -> becomes a "document" event on the timeline
            record = MedicalRecord(
                patient_id=patient.patient_id, record_type="document", title=document_name,
                record_date=record_date or local_today(), description=description,
            )
            db.add(record)
            db.flush()
        record.updated_at = utcnow()  # a new file is activity: the retention period restarts
        doc = Document(
            patient_id=patient.patient_id, record_id=record.id, document_name=document_name,
            document_type=document_type, mime_type=upload.mime_type, original_filename=upload.filename,
            storage_key=key, file_size=len(data), description=description,
        )
        db.add(doc)
        db.commit()
    except Exception:
        db.rollback()
        storage.delete(key)  # don't leave an orphan object behind
        raise
    return doc


def get_or_404(db: Session, document_id: int) -> Document:
    doc = db.get(Document, document_id)
    if doc is None:
        raise not_found("DOCUMENT_NOT_FOUND", "That document does not exist or was deleted.")
    return doc


def access(db: Session, document_id: int) -> DocumentAccess:
    doc = get_or_404(db, document_id)
    settings = get_settings()
    storage = get_storage()
    common = dict(
        key=doc.storage_key, filename=doc.original_filename, content_type=doc.mime_type,
        ttl_seconds=settings.signed_url_ttl_seconds,
    )
    # Files are encrypted at rest, so they are always decrypted and streamed by an authenticated app endpoint.
    view = storage.signed_url(download=False, **common) or f"/api/documents/{doc.id}/content"
    download = storage.signed_url(download=True, **common) or f"/api/documents/{doc.id}/content?download=1"
    return DocumentAccess(
        **{c.name: getattr(doc, c.name) for c in Document.__table__.columns if c.name != "storage_key"},
        view_url=view, download_url=download, expires_in=settings.signed_url_ttl_seconds,
    )


def read_content(db: Session, document_id: int) -> tuple[Document, bytes]:
    doc = get_or_404(db, document_id)
    stored = get_storage().read(doc.storage_key)
    if stored is None:
        raise not_found("FILE_NOT_FOUND", "The stored file could not be found.")
    return doc, decrypt_bytes(stored[0])


def delete_document(db: Session, document_id: int, by: str = "system") -> None:
    """Soft delete: the file is kept (retention) and an administrator can restore it."""
    doc = get_or_404(db, document_id)
    doc.deleted_at, doc.deleted_by = utcnow(), by[:200]
    db.commit()
    # A standalone "document" event with no files left is meaningless: hide it too.
    if doc.record_id is not None:
        record = db.get(MedicalRecord, doc.record_id)
        if record and record.record_type == "document" and not any(d.deleted_at is None for d in record.documents):
            record_service.delete_record(db, record.id, by, "Last file deleted")


def restore_document(db: Session, document_id: int) -> Document:
    doc = db.scalar(
        select(Document).where(Document.id == document_id, Document.deleted_at.isnot(None))
        .execution_options(include_deleted=True)
    )
    if doc is None:
        raise not_found("DOCUMENT_NOT_FOUND", "No deleted document with that id.")
    record = db.scalar(select(MedicalRecord).where(MedicalRecord.id == doc.record_id).execution_options(include_deleted=True))
    if record is not None and record.deleted_at is not None:
        raise AppError(409, "RECORD_DELETED", "Restore the record this file belongs to first.")
    doc.deleted_at, doc.deleted_by = None, None
    db.commit()
    return doc


def list_for_patient(db: Session, patient_id: str) -> list[Document]:
    patient = patient_service.get_or_404(db, patient_id)
    return list(
        db.scalars(
            select(Document).where(Document.patient_id == patient.patient_id).order_by(Document.created_at.desc())
        )
    )
