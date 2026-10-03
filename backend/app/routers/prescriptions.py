from datetime import date

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.database import get_db
from app.schemas.record import PrescriptionIn, RecordOut
from app.security.audit import audit
from app.security.deps import authorize_record_patient, get_principal, require, resolve_patient_id
from app.security.principal import Principal
from app.services import prescription_service

router = APIRouter(prefix="/prescriptions", tags=["prescriptions"])


class PrescriptionCreate(BaseModel):
    patient_id: str = Field(min_length=3, max_length=30)
    record_date: date
    doctor_name: str | None = None
    department: str | None = None
    prescription: PrescriptionIn


@router.post("", response_model=RecordOut, status_code=201)
def create_prescription(
    payload: PrescriptionCreate, request: Request, db: Session = Depends(get_db),
    p: Principal = Depends(require("record:write")),
):
    resolve_patient_id(db, p, payload.patient_id, "record:write")
    out = prescription_service.create_prescription(
        db, patient_id=payload.patient_id, record_date=payload.record_date, doctor_name=payload.doctor_name,
        department=payload.department, prescription=payload.prescription,
    )
    audit(db, p, "record.create", request=request, resource_type="prescription", resource_id=out.id, patient_id=out.patient_id)
    return out


@router.get("/{prescription_id}", response_model=RecordOut)
def get_prescription(
    prescription_id: int, request: Request, db: Session = Depends(get_db), p: Principal = Depends(get_principal)
):
    """`prescription_id` is the id of the underlying prescription record."""
    out = prescription_service.get_prescription(db, prescription_id)
    authorize_record_patient(db, p, out.patient_id, "record:read")
    audit(db, p, "record.view", request=request, resource_type="prescription", resource_id=out.id, patient_id=out.patient_id)
    return out
