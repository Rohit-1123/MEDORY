"""Storage key generation and upload validation. Never uses client-supplied paths."""
import secrets
from dataclasses import dataclass

from app.errors import AppError
from app.utils.text import sanitize_filename, slugify

# Real content types, detected from magic bytes (file extensions and client MIME are not trusted).
_SIGNATURES: list[tuple[bytes, str, str]] = [
    (b"%PDF-", "application/pdf", "pdf"),
    (b"\xff\xd8\xff", "image/jpeg", "jpg"),
    (b"\x89PNG\r\n\x1a\n", "image/png", "png"),
]
ALLOWED_MIME = {mime for _, mime, _ in _SIGNATURES}
_JPEG_ALIASES = {"image/jpg", "image/pjpeg"}

_CATEGORY_BY_RECORD = {
    "lab_report": "reports",
    "prescription": "prescriptions",
    "admission": "admissions",
    "consultation": "consultations",
    "document": "documents",
}


@dataclass
class ValidatedUpload:
    mime_type: str
    extension: str
    filename: str


def validate_upload(filename: str | None, declared_mime: str | None, data: bytes, max_bytes: int) -> ValidatedUpload:
    if not data:
        raise AppError(400, "EMPTY_FILE", "The uploaded file is empty.")
    if len(data) > max_bytes:
        raise AppError(413, "FILE_TOO_LARGE", f"File is larger than the {max_bytes // (1024 * 1024)} MB limit.")

    detected = next(((mime, ext) for sig, mime, ext in _SIGNATURES if data.startswith(sig)), None)
    if detected is None:
        raise AppError(415, "UNSUPPORTED_FILE_TYPE", "Only PDF, JPG, JPEG and PNG files are supported.")
    mime, ext = detected

    declared = (declared_mime or "").split(";")[0].strip().lower()
    if declared in _JPEG_ALIASES:
        declared = "image/jpeg"
    if declared and declared not in {"application/octet-stream"} and declared != mime:
        raise AppError(415, "FILE_TYPE_MISMATCH", "The file contents do not match its declared type.")

    return ValidatedUpload(mime_type=mime, extension=ext, filename=sanitize_filename(filename or "", "document"))


def build_storage_key(patient_id: str, record_type: str | None, label: str, extension: str) -> str:
    category = _CATEGORY_BY_RECORD.get(record_type or "document", "documents")
    return f"patients/{patient_id}/{category}/{slugify(label)}-{secrets.token_hex(4)}.{extension}"
