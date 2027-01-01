"""Brute-force protection stored in the database, so it holds across restarts and instances."""
from datetime import timedelta

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.config import get_settings
from app.errors import AppError
from app.models import AuthThrottle
from app.utils.dates import utcnow

WINDOW = timedelta(minutes=15)


def _key(key: str) -> str:
    return key[:200]  # the column's size: "user:" + a 200-character email is longer


def _locked_row(db: Session, key: str) -> AuthThrottle:
    """The counter, locked until commit, so parallel attempts can't overwrite each other's count."""
    row = db.get(AuthThrottle, _key(key), with_for_update=True, populate_existing=True)
    if row is None:
        try:
            with db.begin_nested():
                db.add(AuthThrottle(key=_key(key), count=0, window_start=utcnow()))
        except IntegrityError:
            pass  # another request created it first
        row = db.get(AuthThrottle, _key(key), with_for_update=True, populate_existing=True)
    return row


def _too_many(minutes: int) -> AppError:
    return AppError(429, "TOO_MANY_ATTEMPTS", f"Too many attempts. Try again in about {max(1, minutes)} minutes.")


def ensure_not_locked(db: Session, key: str) -> None:
    row = db.get(AuthThrottle, _key(key))
    now = utcnow()
    if row and row.locked_until and row.locked_until > now:
        raise _too_many(int((row.locked_until - now).total_seconds() // 60) + 1)


def register_failure(db: Session, key: str) -> None:
    s = get_settings()
    row = _locked_row(db, key)
    now = utcnow()
    if now - row.window_start > WINDOW:
        row.count, row.window_start, row.locked_until = 0, now, None
    row.count += 1
    if row.count >= s.max_failed_logins:
        row.locked_until = now + timedelta(minutes=s.lockout_minutes)
    db.commit()


def reset(db: Session, key: str) -> None:
    row = db.get(AuthThrottle, _key(key))
    if row:
        db.delete(row)
        db.commit()


def refund(db: Session, key: str) -> None:
    """Uncount a successful sign-in, so a whole hospital behind one address isn't locked out at shift change."""
    row = _locked_row(db, key)
    row.count = max(0, row.count - 1)
    db.commit()


def rate_limit(db: Session, key: str, limit: int, window: timedelta = timedelta(minutes=10)) -> None:
    """Counts every call (not only failures); blocks once `limit` is reached inside the window."""
    row = _locked_row(db, key)
    now = utcnow()
    if now - row.window_start > window:
        row.count, row.window_start = 0, now
    row.count += 1
    db.commit()
    if row.count > limit:
        raise _too_many(int((window - (now - row.window_start)).total_seconds() // 60) + 1)
