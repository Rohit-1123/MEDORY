from fastapi import APIRouter, Depends, Query, Request, Response
from sqlalchemy.orm import Session

from app.config import get_settings
from app.database import get_db
from app.schemas.document import DocumentOut
from app.schemas.patient import PatientAccess, PatientCreate, PatientDetail, PatientOut, PatientPage, PatientWrite
from app.schemas.record import TimelinePage
from app.security import access
from app.security.audit import audit
from app.security.deps import get_principal, require, resolve_patient_id
from app.security.principal import Principal
from app.services import consent_service, document_service, patient_service, record_service
from app.utils.dates import local_today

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
    consent_service.record(db, patient.patient_id, "treatment", "grant", actor_kind="staff",
                           actor_label=f"Confirmed at registration by {p.user.name} ({p.user.role})")
    if p.can("record:read"):  # a clinician registering a patient is treating them
        access.grant(db, user_id=p.user.id, patient_id=patient.patient_id, kind="care",
                     granted_by=p.label, reason="Registered the patient")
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


def _access_summary(db: Session, p: Principal, pid: str) -> PatientAccess:
    if p.kind == "patient":
        return PatientAccess(clinical=True, via="own")
    clinical = access.has_clinical_access(db, p, pid)
    grant = access.active_grant(db, p.user.id, pid)
    return PatientAccess(
        clinical=clinical, via=grant.kind if grant else None, expires_at=grant.expires_at if grant else None,
        can_break_glass=not clinical and p.can("breakglass"),
    )


@router.get("/{patient_id}", response_model=PatientDetail)
def get_patient(patient_id: str, request: Request, db: Session = Depends(get_db), p: Principal = Depends(get_principal)):
    pid = resolve_patient_id(db, p, patient_id, "patient:read")
    detail = patient_service.get_detail(db, pid)
    detail.access = _access_summary(db, p, pid)
    if not detail.access.clinical:
        patient_service.redact_clinical(detail)
    audit(db, p, "patient.view", request=request, resource_type="patient", resource_id=pid, patient_id=pid)
    return detail


@router.put("/{patient_id}", response_model=PatientOut)
def update_patient(
    patient_id: str, payload: PatientWrite, request: Request, db: Session = Depends(get_db),
    p: Principal = Depends(get_principal),
):
    pid = resolve_patient_id(db, p, patient_id, "patient:write")
    clinical = access.has_clinical_access(db, p, pid)
    out = patient_service.update_patient(db, pid, payload, clinical=clinical and p.can("record:write"))
    if not clinical:
        patient_service.redact_clinical(out)
    audit(db, p, "patient.update", request=request, resource_type="patient", resource_id=pid, patient_id=pid)
    return out


@router.delete("/{patient_id}", status_code=204)
def delete_patient(
    patient_id: str, request: Request,
    reason: str = Query(..., description="registered_in_error | retention_expired | legal_order"),
    note: str | None = Query(None, max_length=300),
    db: Session = Depends(get_db), p: Principal = Depends(require("patient:delete")),
):
    """Permanent erasure, with a reason. Blocked while the legal retention period runs (unless registered in error
    or ordered by a court/regulator)."""
    pid = resolve_patient_id(db, p, patient_id, "patient:delete")
    patient_service.delete_patient(db, pid, reason, note)
    audit(db, p, "patient.delete", request=request, resource_type="patient", resource_id=pid, patient_id=pid,
          detail=f"reason={reason}" + (f" note={note.strip()[:200]}" if note else ""))
    return Response(status_code=204)


@router.get("/{patient_id}/retention")
def patient_retention(patient_id: str, db: Session = Depends(get_db), p: Principal = Depends(require("patient:delete"))):
    """When this record may be erased under the retention policy (shown before deleting)."""
    pid = resolve_patient_id(db, p, patient_id, "patient:delete")
    patient = patient_service.get_or_404(db, pid)
    until = patient_service.retention_until(db, patient)
    return {"last_activity": patient_service.last_activity(db, patient), "retention_until": until,
            "retention_years": get_settings().retention_years, "expired": until <= local_today(),
            "reasons": patient_service.ERASE_REASONS}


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
    pid = resolve_patient_id(db, p, patient_id, "record:read")
    result = record_service.timeline(db, pid, filter, page, limit)
    if page == 1:  # one entry per timeline open, not per scroll
        audit(db, p, "timeline.view", request=request, resource_type="patient", resource_id=pid, patient_id=pid)
    return result


@router.get("/{patient_id}/documents", response_model=list[DocumentOut])
def patient_documents(
    patient_id: str, request: Request, db: Session = Depends(get_db), p: Principal = Depends(get_principal),
):
    pid = resolve_patient_id(db, p, patient_id, "document:read")
    audit(db, p, "document.list", request=request, resource_type="patient", resource_id=pid, patient_id=pid)
    return document_service.list_for_patient(db, pid)
