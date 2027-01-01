from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base
from app.security.crypto import EncryptedText
from app.utils.dates import utcnow


class Document(Base):
    """Metadata only. The file itself lives in object storage under `storage_key`."""

    __tablename__ = "documents"

    id: Mapped[int] = mapped_column(primary_key=True)
    patient_id: Mapped[str] = mapped_column(
        ForeignKey("patients.patient_id", ondelete="CASCADE"), index=True
    )
    record_id: Mapped[int | None] = mapped_column(
        ForeignKey("medical_records.id", ondelete="CASCADE"), index=True
    )
    document_name: Mapped[str] = mapped_column(String(200))
    document_type: Mapped[str] = mapped_column(String(40))
    mime_type: Mapped[str] = mapped_column(String(100))
    original_filename: Mapped[str] = mapped_column(String(160))
    storage_key: Mapped[str] = mapped_column(String(300), unique=True)
    file_size: Mapped[int] = mapped_column(Integer)
    description: Mapped[str | None] = mapped_column(EncryptedText)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime, index=True)  # soft delete, like records
    deleted_by: Mapped[str | None] = mapped_column(String(200))

    patient = relationship("Patient", back_populates="documents")
    record = relationship("MedicalRecord", back_populates="documents")
