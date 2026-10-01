from fastapi import APIRouter, Depends, Query, Request, Response
from sqlalchemy.orm import Session

from app.database import get_db
from app.schemas.document import DocumentOut
from app.schemas.patient import PatientCreate, PatientDetail, PatientOut, PatientPage, PatientWrite
from app.schemas.record import TimelinePage
from app.security.audit import audit
from app.security.deps import get_principal, require, resolve_patient_id
from app.security.principal import Principal
from app.services import document_service, patient_service, record_service

router = APIRouter(prefix="/patients", tags=["patients"])


@router.get("", response_model=PatientPage)
def list_patients(
    page: int = Query(1, ge=1), limit: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db), _: Principal = Depends(require("patient:read")),
):
    return patient_service.list_patients(db, page, limit)


@router.post("", response_model=PatientOut, status_code=201)
def create_patient(
    payload: PatientCreate, request: Request, db: Session = Depends(get_db),
    p: Principal = Depends(require("patient:write")),
):
    patient = patient_service.create_patient(db, payload, consent_by=p.user.name)
    audit(db, p, "patient.create", request=request, resource_type="patient", resource_id=patient.patient_id,
          patient_id=patient.patient_id)
    return patient


@router.get("/search", response_model=PatientPage)
def search_patients(
    request: Request, q: str = Query("", max_length=100), db: Session = Depends(get_db),
    p: Principal = Depends(require("patient:read")),
):
    result = patient_service.search_patients(db, q, limit=20)
    # Log that a search happened and how many matched, never the text typed (it can be a name or phone).
    audit(db, p, "patient.search", request=request, detail=f"matches={len(result.items)}")
    return result


@router.get("/{patient_id}", response_model=PatientDetail)
def get_patient(patient_id: str, request: Request, db: Session = Depends(get_db), p: Principal = Depends(get_principal)):
    pid = resolve_patient_id(p, patient_id, "patient:read")
    detail = patient_service.get_detail(db, pid)
    if p.kind == "staff" and not p.can("record:read"):
        patient_service.redact_clinical(detail)
    audit(db, p, "patient.view", request=request, resource_type="patient", resource_id=pid, patient_id=pid)
    return detail


@router.put("/{patient_id}", response_model=PatientOut)
def update_patient(
    patient_id: str, payload: PatientWrite, request: Request, db: Session = Depends(get_db),
    p: Principal = Depends(get_principal),
):
    pid = resolve_patient_id(p, patient_id, "patient:write")
    out = patient_service.update_patient(db, pid, payload, clinical=p.can("record:write"))
    if not p.can("record:read"):
        patient_service.redact_clinical(out)
    audit(db, p, "patient.update", request=request, resource_type="patient", resource_id=pid, patient_id=pid)
    return out


@router.delete("/{patient_id}", status_code=204)
def delete_patient(
    patient_id: str, request: Request, db: Session = Depends(get_db),
    p: Principal = Depends(require("patient:delete")),
):
    pid = resolve_patient_id(p, patient_id, "patient:delete")
    patient_service.delete_patient(db, pid)
    audit(db, p, "patient.delete", request=request, resource_type="patient", resource_id=pid, patient_id=pid)
    return Response(status_code=204)


@router.get("/{patient_id}/timeline", response_model=TimelinePage)
def patient_timeline(
    patient_id: str,
    request: Request,
    filter: str = Query("all", description="all|visits|prescriptions|reports|diagnoses|admissions|documents"),
    page: int = Query(1, ge=1),
    limit: int = Query(25, ge=1, le=100),
    db: Session = Depends(get_db),
    p: Principal = Depends(get_principal),
):
    pid = resolve_patient_id(p, patient_id, "record:read")
    result = record_service.timeline(db, pid, filter, page, limit)
    if page == 1:  # one entry per timeline open, not per scroll
        audit(db, p, "timeline.view", request=request, resource_type="patient", resource_id=pid, patient_id=pid)
    return result


@router.get("/{patient_id}/documents", response_model=list[DocumentOut])
def patient_documents(patient_id: str, db: Session = Depends(get_db), p: Principal = Depends(get_principal)):
    pid = resolve_patient_id(p, patient_id, "document:read")
    return document_service.list_for_patient(db, pid)
