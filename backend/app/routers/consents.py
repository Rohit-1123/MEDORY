"""Staff view of a patient's consents, and recording consent the patient gave on paper or in person."""
from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session

from app.database import get_db
from app.routers.me import ConsentIn, consents_payload
from app.security.audit import audit
from app.security.deps import get_principal, resolve_patient_id
from app.security.principal import Principal
from app.services import consent_service, patient_service

router = APIRouter(prefix="/patients", tags=["consent"])


@router.get("/{patient_id}/consents")
def patient_consents(patient_id: str, db: Session = Depends(get_db), p: Principal = Depends(get_principal)):
    pid = patient_service.get_or_404(db, resolve_patient_id(db, p, patient_id, "patient:read")).patient_id
    return consents_payload(db, pid)


@router.post("/{patient_id}/consents")
def record_consent(
    patient_id: str, payload: ConsentIn, request: Request, db: Session = Depends(get_db),
    p: Principal = Depends(get_principal),
):
    """The patient decided in person (e.g. a signed form); the staff member is recorded as who entered it."""
    pid = patient_service.get_or_404(db, resolve_patient_id(db, p, patient_id, "patient:write")).patient_id
    consent_service.record(db, pid, payload.purpose, payload.action, actor_kind="staff",
                           actor_label=f"Recorded by {p.user.name} ({p.user.role}) on the patient's instruction")
    audit(db, p, f"consent.{payload.action}", request=request, resource_type="consent", patient_id=pid, detail=payload.purpose)
    return consents_payload(db, pid)
