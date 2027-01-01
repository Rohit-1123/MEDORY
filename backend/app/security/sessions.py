import hashlib
import secrets
from datetime import timedelta

from fastapi import Request, Response
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.models import AuthSession
from app.utils.dates import utcnow

_TOUCH_INTERVAL = timedelta(seconds=60)


def _hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def client_ip(request: Request) -> str:
    s = get_settings()
    if s.is_production and s.client_ip_header and (ip := request.headers.get(s.client_ip_header)):
        return ip.strip()[:45]
    # Behind our one trusted proxy the RIGHTMOST X-Forwarded-For entry is the one it appended; anything to the left
    # is client-supplied and spoofable (it would let an attacker dodge the per-IP limits).
    if s.is_production and (xff := request.headers.get("x-forwarded-for")):
        return xff.split(",")[-1].strip()[:45]
    return request.client.host if request.client else "unknown"


def idle_limit(kind: str) -> timedelta:
    s = get_settings()
    return timedelta(minutes=s.patient_idle_minutes if kind == "patient" else s.staff_idle_minutes)


def create_session(
    db: Session, request: Request, *, kind: str, user_id: int | None = None, patient_id: str | None = None
) -> tuple[str, AuthSession]:
    """A fresh token on every login (prevents session fixation)."""
    s = get_settings()
    now = utcnow()
    db.execute(delete(AuthSession).where(AuthSession.expires_at < now))  # opportunistic cleanup
    token = secrets.token_urlsafe(32)
    row = AuthSession(
        token_hash=_hash(token), kind=kind, user_id=user_id, patient_id=patient_id,
        csrf_token=secrets.token_urlsafe(24), created_at=now, last_seen_at=now,
        expires_at=now + timedelta(hours=s.session_absolute_hours),
        ip=client_ip(request), user_agent=(request.headers.get("user-agent") or "")[:200],
    )
    db.add(row)
    db.commit()
    return token, row


def load_session(db: Session, token: str | None) -> AuthSession | None:
    if not token:
        return None
    row = db.scalar(select(AuthSession).where(AuthSession.token_hash == _hash(token)))
    if row is None:
        return None
    now = utcnow()
    if row.expires_at < now or now - row.last_seen_at > idle_limit(row.kind):
        db.delete(row)
        db.commit()
        return None
    if now - row.last_seen_at > _TOUCH_INTERVAL:
        row.last_seen_at = now
        db.commit()
    return row


def destroy_session(db: Session, row: AuthSession) -> None:
    db.delete(row)
    db.commit()


def destroy_user_sessions(db: Session, user_id: int) -> None:
    db.execute(delete(AuthSession).where(AuthSession.user_id == user_id))
    db.commit()


def set_cookie(response: Response, token: str) -> None:
    s = get_settings()
    response.set_cookie(
        s.cookie_name, token, httponly=True, secure=s.cookie_secure, samesite="lax", path="/",
    )


def clear_cookie(response: Response) -> None:
    s = get_settings()
    response.delete_cookie(s.cookie_name, path="/", secure=s.cookie_secure, httponly=True, samesite="lax")
