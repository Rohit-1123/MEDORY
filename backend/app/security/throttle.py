"""Brute-force protection stored in the database, so it holds across restarts and instances."""
from datetime import timedelta

from sqlalchemy.orm import Session

from app.config import get_settings
from app.errors import AppError
from app.models import AuthThrottle
from app.utils.dates import utcnow

WINDOW = timedelta(minutes=15)


def _too_many(minutes: int) -> AppError:
    return AppError(429, "TOO_MANY_ATTEMPTS", f"Too many attempts. Try again in about {max(1, minutes)} minutes.")


def ensure_not_locked(db: Session, key: str) -> None:
    row = db.get(AuthThrottle, key)
    now = utcnow()
    if row and row.locked_until and row.locked_until > now:
        raise _too_many(int((row.locked_until - now).total_seconds() // 60) + 1)


def register_failure(db: Session, key: str) -> None:
    s = get_settings()
    now = utcnow()
    row = db.get(AuthThrottle, key)
    if row is None:
        row = AuthThrottle(key=key, count=0, window_start=now)
        db.add(row)
    if now - row.window_start > WINDOW:
        row.count, row.window_start, row.locked_until = 0, now, None
    row.count += 1
    if row.count >= s.max_failed_logins:
        row.locked_until = now + timedelta(minutes=s.lockout_minutes)
    db.commit()


def reset(db: Session, key: str) -> None:
    row = db.get(AuthThrottle, key)
    if row:
        db.delete(row)
        db.commit()


def rate_limit(db: Session, key: str, limit: int, window: timedelta = timedelta(minutes=10)) -> None:
    """Counts every call (not only failures); blocks once `limit` is reached inside the window."""
    now = utcnow()
    row = db.get(AuthThrottle, key)
    if row is None:
        row = AuthThrottle(key=key, count=0, window_start=now)
        db.add(row)
    if now - row.window_start > window:
        row.count, row.window_start = 0, now
    row.count += 1
    db.commit()
    if row.count > limit:
        raise _too_many(int((window - (now - row.window_start)).total_seconds() // 60) + 1)
