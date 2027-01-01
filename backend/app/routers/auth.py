import re
import secrets
from datetime import timedelta
from typing import Literal

from fastapi import APIRouter, Depends, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.demo import DEMO_SOURCE, assign_demo_user, seed_demo_patients
from app.database import get_db
from app.errors import AppError
from app.models import AuthSession, Patient, User
from app.schemas.patient import PatientLogin
from app.security import mfa, throttle
from app.security.audit import audit
from app.security.deps import check_origin, get_principal, optional_principal
from app.security.passwords import dummy_hash, hash_password, validate_password_strength, verify_password
from app.security.principal import Principal, StaffName
from app.security.sessions import (
    client_ip, clear_cookie, create_session, destroy_session, idle_limit, set_cookie,
)
from app.services import patient_service
from app.utils.dates import utcnow

router = APIRouter(prefix="/auth", tags=["auth"])

_EMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


class LoginIn(BaseModel):
    email: str = Field(max_length=200)
    password: str = Field(max_length=200)


class ChangePasswordIn(BaseModel):
    current_password: str = Field(max_length=200)
    new_password: str = Field(max_length=200)


class RegisterIn(BaseModel):
    name: StaffName
    email: str = Field(max_length=200)
    password: str = Field(max_length=200)


class MfaLoginIn(BaseModel):
    ticket: str = Field(max_length=200)
    code: str = Field(max_length=12)


class MfaCodeIn(BaseModel):
    code: str = Field(max_length=12)


class MfaDisableIn(BaseModel):
    password: str = Field(max_length=200)


class DemoIn(BaseModel):
    kind: Literal["staff", "patient"] = "staff"


def _flags() -> dict:
    s = get_settings()
    return {"demo_mode": s.demo_mode, "registration_open": s.registration_open}


def me_payload(p: Principal | None) -> dict:
    if p is None:
        return {"authenticated": False, **_flags()}
    return {
        **_flags(),
        "authenticated": True,
        "kind": p.kind,
        "user": {"id": p.user.id, "name": p.user.name, "email": p.user.email, "role": p.user.role} if p.user else None,
        "patient_id": p.patient_id,
        "permissions": sorted(p.permissions),
        "must_change_password": bool(p.user and p.user.must_change_password),
        "mfa_enabled": bool(p.user and p.user.mfa_enabled),
        "mfa_setup_required": bool(
            p.user and get_settings().require_mfa and not p.user.mfa_enabled and p.user.email != "demo@medory.local"
        ),
        "csrf_token": p.session.csrf_token,
        "idle_minutes": int(idle_limit(p.kind).total_seconds() // 60),
    }


@router.get("/me")
def me(p: Principal | None = Depends(optional_principal)):
    return me_payload(p)


@router.post("/login")
def login(payload: LoginIn, request: Request, response: Response, db: Session = Depends(get_db)):
    check_origin(request)
    throttle.rate_limit(db, f"ip:{client_ip(request)}", limit=40)
    email = payload.email.strip().lower()
    key = f"user:{email}"
    throttle.ensure_not_locked(db, key)

    user = db.scalar(select(User).where(User.email == email)) if _EMAIL.match(email) else None
    valid = verify_password(payload.password, user.password_hash if user else dummy_hash())  # constant-ish time
    if user and valid and not user.is_active and user.pending_approval:
        # Only someone who knows the password sees this, so it doesn't reveal which emails exist.
        audit(db, None, "auth.login", request=request, success=False, actor_label=email[:200], detail="pending approval")
        raise AppError(403, "ACCOUNT_PENDING", "Your account is waiting for an administrator to approve it.")
    if not (user and valid and user.is_active):
        throttle.register_failure(db, key)
        audit(db, None, "auth.login", request=request, success=False, actor_label=email[:200], detail="invalid credentials")
        raise AppError(401, "INVALID_CREDENTIALS", "Invalid email or password.")

    throttle.refund(db, f"ip:{client_ip(request)}")
    if user.mfa_enabled:
        # Password was right; no session until the authenticator code is checked too. Failure counters are only
        # reset after the code, so re-entering the password can't buy unlimited code guesses.
        audit(db, None, "auth.login", request=request, actor_label=email[:200], detail="password ok, awaiting code")
        return {"authenticated": False, "mfa_required": True, "mfa_ticket": mfa.issue_ticket(user.id), **_flags()}
    throttle.reset(db, key)
    return _start_staff_session(db, request, response, user)


def _start_staff_session(db: Session, request: Request, response: Response, user: User) -> dict:
    user.last_login_at = utcnow()
    db.commit()
    token, session = create_session(db, request, kind="staff", user_id=user.id)
    set_cookie(response, token)
    principal = Principal(kind="staff", session=session, user=user)
    audit(db, principal, "auth.login", request=request)
    return me_payload(principal)


@router.post("/login/mfa")
def login_mfa(payload: MfaLoginIn, request: Request, response: Response, db: Session = Depends(get_db)):
    """Second step: the 6-digit code from the authenticator app."""
    check_origin(request)
    user_id = mfa.read_ticket(payload.ticket)
    user = db.get(User, user_id) if user_id else None
    if user is None or not user.is_active or not user.mfa_enabled:
        raise AppError(401, "MFA_TICKET_EXPIRED", "Your sign-in timed out. Enter your password again.")
    key = f"user:{user.email}"
    throttle.ensure_not_locked(db, key)
    step = mfa.verify(user.mfa_secret, payload.code, user.mfa_last_step)
    if step is None:
        throttle.register_failure(db, key)
        audit(db, None, "auth.login", request=request, success=False, actor_label=user.email, detail="wrong code")
        raise AppError(401, "INVALID_CODE", "That code isn't right. Check your authenticator app and try again.")
    throttle.reset(db, key)
    user.mfa_last_step = step
    return _start_staff_session(db, request, response, user)


def _staff(p: Principal) -> User:
    if p.kind != "staff":
        raise AppError(403, "FORBIDDEN", "Only staff accounts use two-step sign-in.")
    return p.user


@router.post("/mfa/setup")
def mfa_setup(request: Request, db: Session = Depends(get_db), p: Principal = Depends(get_principal)):
    """Start enrolment: show this secret as a QR code / text in the authenticator app, then confirm with a code."""
    user = _staff(p)
    if user.mfa_enabled:
        raise AppError(409, "MFA_ALREADY_ENABLED", "Two-step sign-in is already on.")
    user.mfa_secret = mfa.new_secret()
    db.commit()
    audit(db, p, "auth.mfa_setup", request=request)
    return {"secret": user.mfa_secret, "otpauth_uri": mfa.otpauth_uri(user.mfa_secret, user.email)}


@router.post("/mfa/enable")
def mfa_enable(payload: MfaCodeIn, request: Request, db: Session = Depends(get_db), p: Principal = Depends(get_principal)):
    user = _staff(p)
    if user.mfa_enabled:
        raise AppError(409, "MFA_ALREADY_ENABLED", "Two-step sign-in is already on.")
    step = mfa.verify(user.mfa_secret, payload.code, None) if user.mfa_secret else None
    if step is None:
        audit(db, p, "auth.mfa_enable", request=request, success=False)
        raise AppError(400, "INVALID_CODE", "That code isn't right. Check the time on your phone and try again.")
    user.mfa_enabled, user.mfa_last_step = True, step
    # Other devices signed in with the password alone: end them.
    db.execute(delete(AuthSession).where(AuthSession.user_id == user.id, AuthSession.id != p.session.id))
    db.commit()
    audit(db, p, "auth.mfa_enable", request=request)
    return me_payload(p)


@router.post("/mfa/disable")
def mfa_disable(payload: MfaDisableIn, request: Request, db: Session = Depends(get_db), p: Principal = Depends(get_principal)):
    user = _staff(p)
    if get_settings().require_mfa:
        raise AppError(403, "MFA_REQUIRED", "Two-step sign-in is required by your organisation.")
    if not verify_password(payload.password, user.password_hash):
        raise AppError(400, "INVALID_CREDENTIALS", "Your password is incorrect.")
    user.mfa_enabled, user.mfa_secret, user.mfa_last_step = False, None, None
    db.commit()
    audit(db, p, "auth.mfa_disable", request=request)
    return me_payload(p)


@router.post("/register", status_code=202)
def register(payload: RegisterIn, request: Request, db: Session = Depends(get_db)):
    """
    Request a staff account. It starts as the lowest-privilege role and stays inactive until an
    administrator approves it, so registering never grants access to patient data by itself.
    """
    if not get_settings().registration_open:
        raise AppError(403, "REGISTRATION_CLOSED", "Account requests are closed. Ask your administrator to create your account.")
    check_origin(request)
    throttle.rate_limit(db, f"register:{client_ip(request)}", limit=5, window=timedelta(hours=1))
    email = payload.email.strip().lower()
    if not _EMAIL.match(email):
        raise AppError(422, "VALIDATION_ERROR", "Enter a valid email address.")
    validate_password_strength(payload.password, email)
    if db.scalar(select(User).where(User.email == email)) is None:
        db.add(User(
            name=payload.name.strip(), email=email, role="receptionist", password_hash=hash_password(payload.password),
            is_active=False, pending_approval=True,
        ))
        db.commit()
        audit(db, None, "auth.register", request=request, actor_label=email[:200])
    # Same answer whether or not the email was already taken: registering can't be used to probe for accounts.
    return {"status": "pending", "message": "Request received. An administrator will review it; you can sign in once it is approved."}


@router.post("/demo")
def demo_login(payload: DemoIn, request: Request, response: Response, db: Session = Depends(get_db)):
    """One-click sign-in as a sample account. Only exists while DEMO_MODE is on (development by default)."""
    if not get_settings().demo_mode:
        raise AppError(404, "NOT_FOUND", "Unknown API endpoint.")
    check_origin(request)
    throttle.rate_limit(db, f"demo:{client_ip(request)}", limit=30)
    seed_demo_patients(db)
    if payload.kind == "patient":
        patient = db.scalar(select(Patient).where(Patient.consent_by == DEMO_SOURCE).order_by(Patient.id))
        if patient is None:  # the database holds real patients only
            raise AppError(404, "NO_DEMO_PATIENT", "There is no sample patient in this database.")
        token, session = create_session(db, request, kind="patient", patient_id=patient.patient_id)
        principal = Principal(kind="patient", session=session, patient_id=patient.patient_id)
        audit(db, principal, "auth.demo_login", request=request, patient_id=patient.patient_id)
    else:
        user = db.scalar(select(User).where(User.email == "demo@medory.local"))
        if user is None:  # no usable password: this account can only be entered through demo mode
            user = User(name="Demo Admin", email="demo@medory.local", role="admin", password_hash=hash_password(secrets.token_urlsafe(32)))
            db.add(user)
            db.commit()
        user.is_active, user.pending_approval, user.must_change_password = True, False, False
        assign_demo_user(db, user.id)
        db.commit()
        token, session = create_session(db, request, kind="staff", user_id=user.id)
        principal = Principal(kind="staff", session=session, user=user)
        audit(db, principal, "auth.demo_login", request=request)
    set_cookie(response, token)
    return me_payload(principal)


@router.post("/patient-login")
def patient_login(payload: PatientLogin, request: Request, response: Response, db: Session = Depends(get_db)):
    """Patients prove who they are with Patient ID + date of birth + last 4 digits of the registered phone."""
    check_origin(request)
    throttle.rate_limit(db, f"ip:{client_ip(request)}", limit=40)
    canonical = patient_service.canonical_patient_id(payload.patient_id) or payload.patient_id.strip().upper()
    key = f"patient:{canonical}"
    throttle.ensure_not_locked(db, key)

    patient = patient_service.verify_patient_identity(db, payload.patient_id, payload.date_of_birth, payload.phone_last4)
    if patient is None:
        throttle.register_failure(db, key)
        audit(db, None, "auth.patient_login", request=request, success=False, patient_id=canonical[:20],
              actor_label="patient", detail="verification failed")
        # One message for "no such patient" and "wrong details": never confirm that an ID exists.
        raise AppError(401, "VERIFICATION_FAILED", "We couldn't verify those details. Check them and try again.")

    throttle.reset(db, key)
    throttle.refund(db, f"ip:{client_ip(request)}")
    token, session = create_session(db, request, kind="patient", patient_id=patient.patient_id)
    set_cookie(response, token)
    principal = Principal(kind="patient", session=session, patient_id=patient.patient_id)
    audit(db, principal, "auth.patient_login", request=request, patient_id=patient.patient_id)
    return me_payload(principal)


@router.post("/logout")
def logout(
    request: Request, response: Response, db: Session = Depends(get_db), p: Principal | None = Depends(optional_principal)
):
    check_origin(request)
    if p is not None:
        audit(db, p, "auth.logout", request=request, patient_id=p.patient_id)
        destroy_session(db, p.session)
    clear_cookie(response)
    return me_payload(None)


@router.post("/change-password")
def change_password(
    payload: ChangePasswordIn, request: Request, db: Session = Depends(get_db), p: Principal = Depends(get_principal)
):
    if p.kind != "staff":
        raise AppError(403, "FORBIDDEN", "Only staff accounts have passwords.")
    user = p.user
    if not verify_password(payload.current_password, user.password_hash):
        audit(db, p, "auth.change_password", request=request, success=False, detail="wrong current password")
        raise AppError(400, "INVALID_CREDENTIALS", "Your current password is incorrect.")
    validate_password_strength(payload.new_password, user.email)
    if payload.new_password == payload.current_password:
        raise AppError(422, "WEAK_PASSWORD", "Choose a password you haven't used just now.")
    user.password_hash = hash_password(payload.new_password)
    user.must_change_password = False
    # Sign out every other device.
    db.execute(delete(AuthSession).where(AuthSession.user_id == user.id, AuthSession.id != p.session.id))
    db.commit()
    audit(db, p, "auth.change_password", request=request)
    return {"ok": True}


__all__ = ["router", "get_settings"]
