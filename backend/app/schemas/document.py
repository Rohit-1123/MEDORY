from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict

DocumentType = Literal[
    "lab_report", "prescription", "discharge_summary", "imaging", "insurance", "other"
]
DOCUMENT_TYPES = set(DocumentType.__args__)  # type: ignore[attr-defined]


class DocumentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    patient_id: str
    record_id: int | None
    document_name: str
    document_type: str
    mime_type: str
    original_filename: str
    file_size: int
    description: str | None
    created_at: datetime


class DocumentAccess(DocumentOut):
    """Metadata plus short-lived signed URLs (never permanent public links)."""

    view_url: str
    download_url: str
    expires_in: int
