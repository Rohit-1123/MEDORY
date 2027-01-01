"""Care teams (who may see whose record) and break-glass emergency access."""
from datetime import datetime, timedelta
from typing import Annotated

from fastapi import APIRouter, Depends, Request, Response
from pydantic import BaseModel, Field, StringConstraints
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.errors import AppError, not_found
from app.models import AccessGrant, Patient, User
from app.security import access
from app.security.audit import audit
from app.security.deps import require, resolve_patient_id
from app.security.principal import ROLE_PERMISSIONS, Principal
from app.utils.dates import utcnow

router = APIRouter(tags=["care team"])


class GrantOut(BaseModel):
    id: int
    user_id: int
    user_name: str
    user_role: str
    patient_id: str
    kind: str
    reason: str | None
    granted_by: str
    created_at: datetime
    expires_at: datetime


class AssignIn(BaseModel):
    user_id: int
    reason: str | None = Field(default=None, max_length=300)
    days: int | None = Field(default=None, ge=1, le=365)


class BreakGlassIn(BaseModel):
    reason: Annotated[str, StringConstraints(strip_whitespace=True, min_length=15, max_length=500)]


class MyPatientOut(BaseModel):
    patient_id: str
    full_name: str
    kind: str
    expires_at: datetime


def _out(g: AccessGrant, user: User) -> GrantOut:
    return GrantOut(
        id=g.id, user_id=user.id, user_name=user.name, user_role=user.role, patient_id=g.patient_id, kind=g.kind,
        reason=g.reason, granted_by=g.granted_by, created_at=g.created_at, expires_at=g.expires_at,
    )


def _patient(db: Session, pid: str) -> str:
    if db.scalar(select(Patient.patient_id).where(Patient.patient_id == pid)) is None:
        raise not_found("PATIENT_NOT_FOUND", f"No patient found with ID {pid}.")
    return pid


@router.get("/patients/{patient_id}/care-team", response_model=list[GrantOut])
def care_team(patient_id: str, db: Session = Depends(get_db), p: Principal = Depends(require("patient:read"))):
    pid = _patient(db, resolve_patient_id(db, p, patient_id, "patient:read"))
    now = utcnow()
    rows = db.execute(
        select(AccessGrant, User).join(User, User.id == AccessGrant.user_id)
        .where(AccessGrant.patient_id == pid, AccessGrant.revoked_at.is_(None), AccessGrant.expires_at > now)
        .order_by(AccessGrant.kind, User.name)
    ).all()
    return [_out(g, u) for g, u in rows]


@router.post("/patients/{patient_id}/care-team", response_model=GrantOut, status_code=201)
def assign(
    patient_id: str, payload: AssignIn, request: Request, db: Session = Depends(get_db),
    p: Principal = Depends(require("careteam:manage")),
):
    pid = _patient(db, resolve_patient_id(db, p, patient_id, "careteam:manage"))
    if payload.user_id == p.user.id:
        # Nobody grants themselves routine access: someone else assigns you, or you use audited emergency access.
        raise AppError(400, "SELF_ASSIGNMENT", "You can't add yourself to a care team. Ask a colleague or the front desk.")
    user = db.get(User, payload.user_id)
    if user is None or not user.is_active or "record:read" not in ROLE_PERMISSIONS.get(user.role, ()):
        raise AppError(422, "VALIDATION_ERROR", "Choose an active clinician (doctor or nurse).")
    g = access.grant(
        db, user_id=user.id, patient_id=pid, kind="care", granted_by=p.label, reason=payload.reason,
        duration=timedelta(days=payload.days) if payload.days else None,
    )
    audit(db, p, "careteam.assign", request=request, resource_type="access_grant", resource_id=g.id, patient_id=pid,
          detail=f"user={user.id}")
    return _out(g, user)


@router.delete("/patients/{patient_id}/care-team/{grant_id}", status_code=204)
def unassign(
    patient_id: str, grant_id: int, request: Request, db: Session = Depends(get_db),
    p: Principal = Depends(require("careteam:manage")),
):
    pid = resolve_patient_id(db, p, patient_id, "careteam:manage")
    g = db.get(AccessGrant, grant_id)
    if g is None or g.patient_id != pid or g.revoked_at is not None:
        raise not_found("GRANT_NOT_FOUND", "No such care-team assignment.")
    g.revoked_at, g.revoked_by = utcnow(), p.label
    db.commit()
    audit(db, p, "careteam.remove", request=request, resource_type="access_grant", resource_id=g.id, patient_id=pid,
          detail=f"user={g.user_id}")
    return Response(status_code=204)


@router.post("/patients/{patient_id}/break-glass", response_model=GrantOut, status_code=201)
def break_glass(
    patient_id: str, payload: BreakGlassIn, request: Request, db: Session = Depends(get_db),
    p: Principal = Depends(require("breakglass")),
):
    """Emergency access: immediate, short-lived, needs a reason, and every use is reviewed by an administrator."""
    pid = _patient(db, resolve_patient_id(db, p, patient_id, "breakglass"))
    g = access.grant(db, user_id=p.user.id, patient_id=pid, kind="emergency", granted_by=p.label,
                     reason=payload.reason.strip())
    audit(db, p, "access.break_glass", request=request, resource_type="access_grant", resource_id=g.id, patient_id=pid)
    return _out(g, p.user)


class ClinicianOut(BaseModel):
    id: int
    name: str
    role: str


@router.get("/care/clinicians", response_model=list[ClinicianOut])
def clinicians(db: Session = Depends(get_db), _: Principal = Depends(require("careteam:manage"))):
    """Who can be put on a care team (active staff with clinical access). Names and roles only."""
    roles = [r for r, perms in ROLE_PERMISSIONS.items() if "record:read" in perms]
    rows = db.scalars(select(User).where(User.is_active.is_(True), User.role.in_(roles)).order_by(User.name))
    return [ClinicianOut(id=u.id, name=u.name, role=u.role) for u in rows]


@router.get("/care/my-patients", response_model=list[MyPatientOut])
def my_patients(db: Session = Depends(get_db), p: Principal = Depends(require("record:read"))):
    """The signed-in clinician's worklist: patients they currently have access to."""
    now = utcnow()
    rows = db.execute(
        select(AccessGrant, Patient.full_name).join(Patient, Patient.patient_id == AccessGrant.patient_id)
        .where(AccessGrant.user_id == p.user.id, AccessGrant.revoked_at.is_(None), AccessGrant.expires_at > now)
        .order_by(AccessGrant.created_at.desc())
    ).all()
    seen: dict[str, MyPatientOut] = {}
    for g, name in rows:
        if g.patient_id not in seen:
            seen[g.patient_id] = MyPatientOut(patient_id=g.patient_id, full_name=name, kind=g.kind, expires_at=g.expires_at)
    return list(seen.values())
