import re
from datetime import datetime

from typing import Literal

from fastapi import APIRouter, Depends, Query, Request
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.database import get_db
from app.errors import AppError, not_found
from app.models import AccessGrant, AuditLog, DataRequest, Document, MedicalRecord, User
from app.security.audit import audit, verify_chain
from app.security.deps import require
from app.security.passwords import hash_password, validate_password_strength
from app.security.principal import ROLES, Principal
from app.security.sessions import destroy_user_sessions
from app.services import document_service, patient_service, record_service
from app.utils.dates import utcnow

router = APIRouter(prefix="/admin", tags=["admin"])

_EMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


class UserOut(BaseModel):
    id: int
    name: str
    email: str
    role: str
    is_active: bool
    must_change_password: bool
    pending_approval: bool
    mfa_enabled: bool
    last_login_at: datetime | None
    created_at: datetime

    model_config = {"from_attributes": True}


class UserCreate(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    email: str = Field(max_length=200)
    role: str
    password: str = Field(max_length=200)


class UserPatch(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    role: str | None = None
    is_active: bool | None = None


class ResetPassword(BaseModel):
    new_password: str = Field(max_length=200)


def _check_role(role: str) -> None:
    if role not in ROLES:
        raise AppError(422, "VALIDATION_ERROR", f"Role must be one of: {', '.join(ROLES)}.")


@router.get("/users", response_model=list[UserOut])
def list_users(db: Session = Depends(get_db), _: Principal = Depends(require("user:manage"))):
    return list(db.scalars(select(User).order_by(User.created_at)))


@router.post("/users", response_model=UserOut, status_code=201)
def create_user(
    payload: UserCreate, request: Request, db: Session = Depends(get_db), p: Principal = Depends(require("user:manage"))
):
    email = payload.email.strip().lower()
    if not _EMAIL.match(email):
        raise AppError(422, "VALIDATION_ERROR", "Enter a valid email address.")
    _check_role(payload.role)
    validate_password_strength(payload.password, email)
    if db.scalar(select(User).where(User.email == email)):
        raise AppError(409, "EMAIL_IN_USE", "An account with that email already exists.")
    user = User(
        name=payload.name.strip(), email=email, role=payload.role, password_hash=hash_password(payload.password),
        must_change_password=True,
    )
    db.add(user)
    db.commit()
    audit(db, p, "user.create", request=request, resource_type="user", resource_id=user.id, detail=f"role={user.role}")
    return user


@router.patch("/users/{user_id}", response_model=UserOut)
def update_user(
    user_id: int, payload: UserPatch, request: Request, db: Session = Depends(get_db),
    p: Principal = Depends(require("user:manage")),
):
    user = db.get(User, user_id)
    if user is None:
        raise not_found("USER_NOT_FOUND", "No such user.")
    if user.id == p.user.id and (payload.role not in (None, user.role) or payload.is_active is False):
        raise AppError(400, "SELF_LOCKOUT", "You can't change your own role or deactivate your own account.")
    changes = []
    if payload.name is not None:
        user.name = payload.name.strip()
    if payload.role is not None and payload.role != user.role:
        _check_role(payload.role)
        user.role = payload.role
        changes.append(f"role={payload.role}")
    if payload.is_active is not None and payload.is_active != user.is_active:
        user.is_active = payload.is_active
        if payload.is_active:
            user.pending_approval = False  # approving a registration request
        changes.append(f"active={payload.is_active}")
    db.commit()
    if not user.is_active or "role" in " ".join(changes):
        destroy_user_sessions(db, user.id)  # take effect immediately
    audit(db, p, "user.update", request=request, resource_type="user", resource_id=user.id, detail=", ".join(changes))
    return user


@router.post("/users/{user_id}/reset-password", status_code=204)
def reset_password(
    user_id: int, payload: ResetPassword, request: Request, db: Session = Depends(get_db),
    p: Principal = Depends(require("user:manage")),
):
    user = db.get(User, user_id)
    if user is None:
        raise not_found("USER_NOT_FOUND", "No such user.")
    validate_password_strength(payload.new_password, user.email)
    user.password_hash = hash_password(payload.new_password)
    user.must_change_password = True
    db.commit()
    destroy_user_sessions(db, user.id)
    audit(db, p, "user.reset_password", request=request, resource_type="user", resource_id=user.id)


class AuditOut(BaseModel):
    id: int
    at: datetime
    actor_kind: str
    actor_label: str | None
    action: str
    resource_type: str | None
    resource_id: str | None
    patient_id: str | None
    ip: str | None
    success: bool
    detail: str | None

    model_config = {"from_attributes": True}


@router.get("/audit", response_model=list[AuditOut])
def audit_log(
    limit: int = Query(100, ge=1, le=500),
    before_id: int | None = None,
    action: str | None = Query(None, max_length=40),
    patient_id: str | None = Query(None, max_length=20),
    failures_only: bool = False,
    db: Session = Depends(get_db),
    _: Principal = Depends(require("audit:read")),
):
    stmt = select(AuditLog).order_by(AuditLog.id.desc()).limit(limit)
    if before_id:
        stmt = stmt.where(AuditLog.id < before_id)
    if action:
        stmt = stmt.where(AuditLog.action.like(f"{action}%"))
    if patient_id:
        stmt = stmt.where(AuditLog.patient_id == patient_id.upper())
    if failures_only:
        stmt = stmt.where(AuditLog.success.is_(False))
    return list(db.scalars(stmt))


class DataRequestOut(BaseModel):
    id: int
    patient_id: str
    kind: str
    message: str | None
    status: str
    created_at: datetime
    resolved_at: datetime | None
    resolved_by: str | None

    model_config = {"from_attributes": True}


@router.get("/data-requests", response_model=list[DataRequestOut])
def data_requests(status: str | None = None, db: Session = Depends(get_db), _: Principal = Depends(require("audit:read"))):
    stmt = select(DataRequest).order_by(DataRequest.id.desc()).limit(200)
    if status in ("open", "done"):
        stmt = stmt.where(DataRequest.status == status)
    return list(db.scalars(stmt))


@router.post("/data-requests/{request_id}/resolve", response_model=DataRequestOut)
def resolve_data_request(
    request_id: int, request: Request, db: Session = Depends(get_db), p: Principal = Depends(require("audit:read"))
):
    row = db.get(DataRequest, request_id)
    if row is None:
        raise not_found("REQUEST_NOT_FOUND", "No such request.")
    row.status, row.resolved_at, row.resolved_by = "done", utcnow(), p.user.name
    db.commit()
    audit(db, p, "datarequest.resolve", request=request, resource_type="data_request", resource_id=row.id, patient_id=row.patient_id)
    return row


@router.post("/users/{user_id}/reset-mfa", status_code=204)
def reset_mfa(user_id: int, request: Request, db: Session = Depends(get_db), p: Principal = Depends(require("user:manage"))):
    """For a lost phone: the user sets up two-step sign-in again at their next sign-in."""
    user = db.get(User, user_id)
    if user is None:
        raise not_found("USER_NOT_FOUND", "No such user.")
    user.mfa_enabled, user.mfa_secret, user.mfa_last_step = False, None, None
    db.commit()
    destroy_user_sessions(db, user.id)
    audit(db, p, "user.reset_mfa", request=request, resource_type="user", resource_id=user.id)


@router.get("/audit/verify")
def verify_audit(db: Session = Depends(get_db), p: Principal = Depends(require("audit:read"))):
    """Recompute the audit hash chain. ok=false means a row was edited, inserted or removed outside the app."""
    result = verify_chain(db)
    audit(db, p, "audit.verify", success=result["ok"], detail=f"checked={result['checked']}")
    return result


class BreakGlassOut(BaseModel):
    id: int
    user_id: int
    user_name: str
    patient_id: str
    reason: str | None
    created_at: datetime
    expires_at: datetime
    reviewed_at: datetime | None
    reviewed_by: str | None
    review_outcome: str | None
    review_note: str | None


class ReviewIn(BaseModel):
    outcome: Literal["justified", "concern"]
    note: str | None = Field(default=None, max_length=500)


def _bg_out(g: AccessGrant, name: str) -> BreakGlassOut:
    return BreakGlassOut(user_name=name, **{f: getattr(g, f) for f in BreakGlassOut.model_fields if f != "user_name"})


@router.get("/break-glass", response_model=list[BreakGlassOut])
def break_glass_events(
    pending: bool = True, db: Session = Depends(get_db), _: Principal = Depends(require("audit:read")),
):
    stmt = (
        select(AccessGrant, User.name).join(User, User.id == AccessGrant.user_id)
        .where(AccessGrant.kind == "emergency").order_by(AccessGrant.id.desc()).limit(200)
    )
    if pending:
        stmt = stmt.where(AccessGrant.reviewed_at.is_(None))
    return [_bg_out(g, n) for g, n in db.execute(stmt).all()]


@router.post("/break-glass/{grant_id}/review", response_model=BreakGlassOut)
def review_break_glass(
    grant_id: int, payload: ReviewIn, request: Request, db: Session = Depends(get_db),
    p: Principal = Depends(require("audit:read")),
):
    g = db.get(AccessGrant, grant_id)
    if g is None or g.kind != "emergency":
        raise not_found("GRANT_NOT_FOUND", "No such emergency access.")
    if g.user_id == p.user.id:
        raise AppError(400, "SELF_REVIEW", "Someone else must review your own emergency access.")
    g.reviewed_at, g.reviewed_by, g.review_outcome = utcnow(), p.label, payload.outcome
    g.review_note = (payload.note or "").strip() or None
    db.commit()
    audit(db, p, "access.break_glass_review", request=request, resource_type="access_grant", resource_id=g.id,
          patient_id=g.patient_id, detail=payload.outcome)
    return _bg_out(g, db.get(User, g.user_id).name)


# ---- Deleted records & files (soft delete) and retention ------------------------------------------------
class DeletedItemOut(BaseModel):
    kind: str  # record | document
    id: int
    patient_id: str
    title: str
    record_type: str | None
    deleted_at: datetime
    deleted_by: str | None
    reason: str | None


@router.get("/deleted", response_model=list[DeletedItemOut])
def deleted_items(db: Session = Depends(get_db), _: Principal = Depends(require("record:restore"))):
    """Deleted records and files still held for the retention period (newest first). Titles only, no clinical detail."""
    records = db.scalars(
        select(MedicalRecord).where(MedicalRecord.deleted_at.isnot(None))
        .order_by(MedicalRecord.deleted_at.desc()).limit(200).execution_options(include_deleted=True)
    ).all()
    # Files deleted together with their record are restored with it: list only files deleted on their own.
    docs = db.scalars(
        select(Document).where(Document.deleted_at.isnot(None))
        .order_by(Document.deleted_at.desc()).limit(200).execution_options(include_deleted=True)
    ).all()
    record_deleted = {r.id: r.deleted_at for r in records}
    items = [DeletedItemOut(kind="record", id=r.id, patient_id=r.patient_id, title=r.title, record_type=r.record_type,
                            deleted_at=r.deleted_at, deleted_by=r.deleted_by, reason=r.delete_reason) for r in records]
    items += [DeletedItemOut(kind="document", id=d.id, patient_id=d.patient_id, title=d.document_name, record_type=None,
                             deleted_at=d.deleted_at, deleted_by=d.deleted_by, reason=None)
              for d in docs if record_deleted.get(d.record_id) != d.deleted_at]
    return sorted(items, key=lambda i: i.deleted_at, reverse=True)


@router.post("/deleted/{kind}/{item_id}/restore", status_code=204)
def restore_item(
    kind: Literal["record", "document"], item_id: int, request: Request, db: Session = Depends(get_db),
    p: Principal = Depends(require("record:restore")),
):
    if kind == "record":
        record = record_service.restore_record(db, item_id, by=p.display)
        pid, rtype = record.patient_id, record.record_type
    else:
        doc = document_service.restore_document(db, item_id)
        pid, rtype = doc.patient_id, "document"
    audit(db, p, f"{kind}.restore", request=request, resource_type=rtype, resource_id=item_id, patient_id=pid)


@router.get("/retention")
def retention(db: Session = Depends(get_db), _: Principal = Depends(require("patient:delete"))):
    """Patients whose retention period has ended: candidates for erasure. Nothing is erased automatically."""
    return {"retention_years": get_settings().retention_years, "patients": patient_service.retention_report(db)}
