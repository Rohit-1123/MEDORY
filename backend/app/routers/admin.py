import re
from datetime import datetime

from fastapi import APIRouter, Depends, Query, Request
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.errors import AppError, not_found
from app.models import AuditLog, DataRequest, User
from app.security.audit import audit
from app.security.deps import require
from app.security.passwords import hash_password, validate_password_strength
from app.security.principal import ROLES, Principal
from app.security.sessions import destroy_user_sessions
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
