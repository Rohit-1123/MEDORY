from datetime import date, datetime

from sqlalchemy import Date, DateTime, Integer, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base
from app.security.crypto import EncryptedText
from app.utils.dates import utcnow


class Patient(Base):
    __tablename__ = "patients"

    id: Mapped[int] = mapped_column(primary_key=True)
    patient_id: Mapped[str] = mapped_column(String(20), unique=True, index=True)
    full_name: Mapped[str] = mapped_column(String(120), index=True)
    date_of_birth: Mapped[date] = mapped_column(Date)
    gender: Mapped[str] = mapped_column(String(10))
    phone: Mapped[str] = mapped_column(String(20), index=True)
    # ABHA (Ayushman Bharat Health Account, India). Encrypted for display; a keyed hash allows exact-match search
    # and blocks duplicates without the number being readable in a database dump.
    abha_number: Mapped[str | None] = mapped_column(EncryptedText)
    abha_number_hash: Mapped[str | None] = mapped_column(String(64), unique=True, index=True)
    abha_address: Mapped[str | None] = mapped_column(EncryptedText)
    abha_address_hash: Mapped[str | None] = mapped_column(String(64), unique=True, index=True)
    blood_group: Mapped[str | None] = mapped_column(String(5))
    address: Mapped[str | None] = mapped_column(EncryptedText)
    emergency_contact_name: Mapped[str | None] = mapped_column(String(120))
    emergency_contact_phone: Mapped[str | None] = mapped_column(String(20))
    allergies: Mapped[str | None] = mapped_column(EncryptedText)
    conditions: Mapped[str | None] = mapped_column(EncryptedText)
    current_medications: Mapped[str | None] = mapped_column(EncryptedText)
    # Privacy: when and by whom the patient's consent to keep this record was confirmed.
    consent_at: Mapped[datetime | None] = mapped_column(DateTime)
    consent_by: Mapped[str | None] = mapped_column(String(120))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, onupdate=utcnow)

    records = relationship(
        "MedicalRecord", back_populates="patient", cascade="all, delete-orphan", passive_deletes=True
    )
    documents = relationship("Document", back_populates="patient", passive_deletes=True)


class PatientIdCounter(Base):
    """Per-year monotonic counter. Rows are never decremented, so IDs are never reused."""

    __tablename__ = "patient_id_counters"

    year: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=False)
    last_value: Mapped[int] = mapped_column(Integer, default=0)
