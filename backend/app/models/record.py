from datetime import date, datetime

from sqlalchemy import Date, DateTime, ForeignKey, Index, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base
from app.security.crypto import EncryptedJSON, EncryptedText
from app.utils.dates import utcnow

CASCADE = {"ondelete": "CASCADE"}


class MedicalRecord(Base):
    __tablename__ = "medical_records"
    __table_args__ = (Index("ix_medical_records_timeline", "patient_id", "record_date", "created_at"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    patient_id: Mapped[str] = mapped_column(ForeignKey("patients.patient_id", **CASCADE), index=True)
    record_type: Mapped[str] = mapped_column(String(20), index=True)
    title: Mapped[str] = mapped_column(String(200))
    record_date: Mapped[date] = mapped_column(Date, index=True)
    doctor_name: Mapped[str | None] = mapped_column(String(120))
    department: Mapped[str | None] = mapped_column(String(120))
    description: Mapped[str | None] = mapped_column(EncryptedText)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, index=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, onupdate=utcnow)
    # Soft delete: records are never destroyed by clinical staff (medical-records retention). Hidden from every
    # query by default (see models/__init__.py); administrators can list and restore them.
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime, index=True)
    deleted_by: Mapped[str | None] = mapped_column(String(200))
    delete_reason: Mapped[str | None] = mapped_column(EncryptedText)

    patient = relationship("Patient", back_populates="records")
    consultation = relationship(
        "Consultation", back_populates="record", uselist=False, cascade="all, delete-orphan", passive_deletes=True
    )
    prescription = relationship(
        "Prescription", back_populates="record", uselist=False, cascade="all, delete-orphan", passive_deletes=True
    )
    lab_report = relationship(
        "LabReport", back_populates="record", uselist=False, cascade="all, delete-orphan", passive_deletes=True
    )
    admission = relationship(
        "Admission", back_populates="record", uselist=False, cascade="all, delete-orphan", passive_deletes=True
    )
    documents = relationship(
        "Document", back_populates="record", cascade="all, delete-orphan", passive_deletes=True,
        order_by="Document.created_at",
    )


class Consultation(Base):
    __tablename__ = "consultations"

    id: Mapped[int] = mapped_column(primary_key=True)
    record_id: Mapped[int] = mapped_column(ForeignKey("medical_records.id", **CASCADE), unique=True)
    symptoms: Mapped[str | None] = mapped_column(EncryptedText)
    diagnosis: Mapped[str | None] = mapped_column(EncryptedText)
    clinical_notes: Mapped[str | None] = mapped_column(EncryptedText)
    follow_up: Mapped[str | None] = mapped_column(EncryptedText)

    record = relationship("MedicalRecord", back_populates="consultation")


class Prescription(Base):
    __tablename__ = "prescriptions"

    id: Mapped[int] = mapped_column(primary_key=True)
    record_id: Mapped[int] = mapped_column(ForeignKey("medical_records.id", **CASCADE), unique=True)
    doctor_name: Mapped[str | None] = mapped_column(String(120))
    notes: Mapped[str | None] = mapped_column(EncryptedText)

    record = relationship("MedicalRecord", back_populates="prescription")
    medicines = relationship(
        "Medicine", back_populates="prescription", cascade="all, delete-orphan", passive_deletes=True,
        order_by="Medicine.id",
    )


class Medicine(Base):
    __tablename__ = "medicines"

    id: Mapped[int] = mapped_column(primary_key=True)
    prescription_id: Mapped[int] = mapped_column(ForeignKey("prescriptions.id", **CASCADE), index=True)
    name: Mapped[str] = mapped_column(String(160))
    dosage: Mapped[str] = mapped_column(String(80))
    frequency: Mapped[str | None] = mapped_column(String(80))
    duration: Mapped[str | None] = mapped_column(String(60))
    instructions: Mapped[str | None] = mapped_column(String(200))

    prescription = relationship("Prescription", back_populates="medicines")


class LabReport(Base):
    __tablename__ = "lab_reports"

    id: Mapped[int] = mapped_column(primary_key=True)
    record_id: Mapped[int] = mapped_column(ForeignKey("medical_records.id", **CASCADE), unique=True)
    laboratory_name: Mapped[str | None] = mapped_column(String(160))
    test_name: Mapped[str | None] = mapped_column(String(160))
    # [{"name": "Hemoglobin", "value": "13.8 g/dL", "reference": "13-17"}]
    results: Mapped[list | None] = mapped_column(EncryptedJSON)
    notes: Mapped[str | None] = mapped_column(EncryptedText)

    record = relationship("MedicalRecord", back_populates="lab_report")


class Admission(Base):
    __tablename__ = "admissions"

    id: Mapped[int] = mapped_column(primary_key=True)
    record_id: Mapped[int] = mapped_column(ForeignKey("medical_records.id", **CASCADE), unique=True)
    admission_date: Mapped[date] = mapped_column(Date)
    discharge_date: Mapped[date | None] = mapped_column(Date)
    department: Mapped[str | None] = mapped_column(String(120))
    reason: Mapped[str | None] = mapped_column(EncryptedText)
    diagnosis: Mapped[str | None] = mapped_column(EncryptedText)
    doctor_name: Mapped[str | None] = mapped_column(String(120))

    record = relationship("MedicalRecord", back_populates="admission")


class RecordVersion(Base):
    """
    Amendment history: the full record as it was before each change (edit, delete, restore). Clinical records are
    corrected, never silently overwritten. Snapshots are encrypted like the record itself.
    """

    __tablename__ = "record_versions"
    __table_args__ = (UniqueConstraint("record_id", "version", name="uq_record_versions_record_version"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    record_id: Mapped[int] = mapped_column(ForeignKey("medical_records.id", **CASCADE), index=True)
    version: Mapped[int] = mapped_column()
    action: Mapped[str] = mapped_column(String(10))  # update | delete | restore
    snapshot: Mapped[dict] = mapped_column(EncryptedJSON)
    at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    by: Mapped[str] = mapped_column(String(200))
    reason: Mapped[str | None] = mapped_column(EncryptedText)
