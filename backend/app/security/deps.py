import hmac
from urllib.parse import urlparse

from fastapi import Depends, Request
from sqlalchemy.orm import Session

from app.config import get_settings
from app.database import get_db
from app.errors import AppError
from app.models import User
from app.security.principal import Principal
from app.security.sessions import load_session
from app.services import patient_service

SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}


def check_origin(request: Request) -> None:
    """Reject cross-site form/XHR posts: if the browser sends an Origin, it must be this site."""
    origin = request.headers.get("origin")
    if origin and origin != "null":
        if urlparse(origin).netloc != request.headers.get("host", ""):
            raise AppError(403, "CROSS_ORIGIN_BLOCKED", "Cross-site requests are not allowed.")
    elif origin == "null":
        raise AppError(403, "CROSS_ORIGIN_BLOCKED", "Cross-site requests are not allowed.")


def load_principal(request: Request, db: Session) -> Principal | None:
    token = request.cookies.get(get_settings().cookie_name)
    session = load_session(db, token)
    if session is None:
        return None
    if session.kind == "staff":
        user = db.get(User, session.user_id) if session.user_id else None
        if user is None or not user.is_active:
            return None
        return Principal(kind="staff", session=session, user=user)
    return Principal(kind="patient", session=session, patient_id=session.patient_id)


def optional_principal(request: Request, db: Session = Depends(get_db)) -> Principal | None:
    return load_principal(request, db)


def get_principal(request: Request, db: Session = Depends(get_db)) -> Principal:
    """Every protected endpoint depends on this: 401 without a valid session, 403 on a bad CSRF token."""
    principal = load_principal(request, db)
    if principal is None:
        raise AppError(401, "NOT_AUTHENTICATED", "Please sign in to continue.")
    if (
        principal.user
        and principal.user.must_change_password
        and not request.url.path.startswith("/api/auth")
    ):
        raise AppError(403, "PASSWORD_CHANGE_REQUIRED", "Set a new password before continuing.")
    if request.method not in SAFE_METHODS:
        check_origin(request)
        sent = request.headers.get("x-csrf-token", "")
        if not sent or not hmac.compare_digest(sent, principal.session.csrf_token):
            raise AppError(403, "CSRF_FAILED", "Your session could not be verified. Refresh the page and try again.")
    return principal


def staff_only(p: Principal = Depends(get_principal)) -> Principal:
    if p.kind != "staff":
        raise AppError(403, "FORBIDDEN", "You don't have access to this.")
    return p


def require(permission: str):
    def dependency(p: Principal = Depends(get_principal)) -> Principal:
        if p.kind != "staff" or not p.can(permission):
            raise AppError(403, "FORBIDDEN", "You don't have permission to do that.")
        return p

    return dependency


def resolve_patient_id(p: Principal, raw: str, permission: str) -> str:
    """
    Authorise access to one patient's data and return the canonical Patient ID.
    Staff need `permission`; a patient may only READ their own record. A patient probing another ID
    gets the same 404 as a non-existent ID, so IDs can't be enumerated.
    """
    canonical = patient_service.canonical_patient_id(raw) or raw.strip()
    if p.kind == "staff":
        if not p.can(permission):
            raise AppError(403, "FORBIDDEN", "You don't have permission to do that.")
        return canonical
    if p.patient_id != canonical or not permission.endswith(":read"):
        raise AppError(404, "PATIENT_NOT_FOUND", f"No patient found with ID {raw}.")
    return canonical


def authorize_record_patient(p: Principal, patient_id: str, permission: str) -> None:
    """For endpoints addressed by record/document id: check ownership after loading the row."""
    if p.kind == "staff":
        if not p.can(permission):
            raise AppError(403, "FORBIDDEN", "You don't have permission to do that.")
    elif p.patient_id != patient_id or not permission.endswith(":read"):
        raise AppError(404, "RECORD_NOT_FOUND", "That record does not exist or was deleted.")
