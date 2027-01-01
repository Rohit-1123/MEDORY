from fastapi import APIRouter, Depends, Query, Request, Response
from sqlalchemy.orm import Session

from app.database import get_db
from app.schemas.record import RecordCreate, RecordOut, RecordUpdate, RecordVersionOut, TimelineItem
from app.models import MedicalRecord
from app.security.access import visible_filter
from app.security.audit import audit
from app.security.deps import authorize_record_patient, get_principal, require, resolve_patient_id
from app.security.principal import Principal
from app.services import record_service

router = APIRouter(prefix="/records", tags=["records"])


@router.get("", response_model=list[TimelineItem])
def recent_records(
    limit: int = Query(30, ge=1, le=100), db: Session = Depends(get_db), p: Principal = Depends(require("record:read"))
):
    """Most recently created records across the viewer's care-team patients (staff 'Records' tab)."""
    return record_service.recent_records(db, limit, visible_filter(p, MedicalRecord.patient_id))


@router.post("", response_model=RecordOut, status_code=201)
def create_record(
    payload: RecordCreate, request: Request, db: Session = Depends(get_db), p: Principal = Depends(require("record:write"))
):
    resolve_patient_id(db, p, payload.patient_id, "record:write")
    record = record_service.create_record(db, payload)
    audit(db, p, "record.create", request=request, resource_type=record.record_type, resource_id=record.id,
          patient_id=record.patient_id)
    return record_service.to_out(db, record)


@router.get("/{record_id}", response_model=RecordOut)
def get_record(record_id: int, request: Request, db: Session = Depends(get_db), p: Principal = Depends(get_principal)):
    record = record_service.get_or_404(db, record_id)
    authorize_record_patient(db, p, record.patient_id, "record:read")
    audit(db, p, "record.view", request=request, resource_type=record.record_type, resource_id=record.id,
          patient_id=record.patient_id)
    return record_service.to_out(db, record)


@router.put("/{record_id}", response_model=RecordOut)
def update_record(
    record_id: int, payload: RecordUpdate, request: Request, db: Session = Depends(get_db),
    p: Principal = Depends(get_principal),
):
    existing = record_service.get_or_404(db, record_id)
    authorize_record_patient(db, p, existing.patient_id, "record:write")
    record = record_service.update_record(db, record_id, payload, by=p.display)
    audit(db, p, "record.update", request=request, resource_type=record.record_type, resource_id=record.id,
          patient_id=record.patient_id)
    return record_service.to_out(db, record)


@router.delete("/{record_id}", status_code=204)
def delete_record(
    record_id: int, request: Request, reason: str | None = Query(None, max_length=300),
    db: Session = Depends(get_db), p: Principal = Depends(get_principal),
):
    """Soft delete (kept for the retention period; administrators can restore). `reason` goes in the history."""
    existing = record_service.get_or_404(db, record_id)
    authorize_record_patient(db, p, existing.patient_id, "record:delete")
    pid, rtype = existing.patient_id, existing.record_type
    record_service.delete_record(db, record_id, by=p.display, reason=reason)
    audit(db, p, "record.delete", request=request, resource_type=rtype, resource_id=record_id, patient_id=pid)
    return Response(status_code=204)


@router.get("/{record_id}/versions", response_model=list[RecordVersionOut])
def record_versions(record_id: int, request: Request, db: Session = Depends(get_db), p: Principal = Depends(get_principal)):
    """Amendment history: what the record said before each change, who changed it and why."""
    record = record_service.get_or_404(db, record_id)
    authorize_record_patient(db, p, record.patient_id, "record:read")
    audit(db, p, "record.versions", request=request, resource_type=record.record_type, resource_id=record.id,
          patient_id=record.patient_id)
    return record_service.versions(db, record_id)
