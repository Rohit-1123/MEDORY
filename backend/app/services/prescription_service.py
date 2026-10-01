"""A prescription is a MedicalRecord(record_type='prescription') with a Prescription + Medicine rows."""
from sqlalchemy.orm import Session

from app.errors import not_found
from app.schemas.record import PrescriptionIn, RecordCreate, RecordOut
from app.services import record_service


def create_prescription(
    db: Session, *, patient_id: str, record_date, doctor_name: str | None, department: str | None,
    prescription: PrescriptionIn,
) -> RecordOut:
    record = record_service.create_record(
        db,
        RecordCreate(
            patient_id=patient_id, record_type="prescription", record_date=record_date,
            doctor_name=doctor_name, department=department, prescription=prescription,
        ),
    )
    return record_service.to_out(db, record)


def get_prescription(db: Session, record_id: int) -> RecordOut:
    record = record_service.get_or_404(db, record_id)
    if record.record_type != "prescription":
        raise not_found("PRESCRIPTION_NOT_FOUND", "No prescription with that ID.")
    return record_service.to_out(db, record)
