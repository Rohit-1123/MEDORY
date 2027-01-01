import logging
import secrets

from sqlalchemy import func, select

from app.config import get_settings
from app.database import SessionLocal
from app.errors import AppError
from app.models import User
from app.security.passwords import hash_password, validate_password_strength

log = logging.getLogger("medory.bootstrap")


def ensure_first_admin() -> None:
    """Creates the first administrator from ADMIN_EMAIL / ADMIN_PASSWORD when the user table is empty."""
    s = get_settings()
    with SessionLocal() as db:
        if not s.demo_mode:  # demo mode switched off: the demo account must not stay usable
            demo = db.scalar(select(User).where(User.email == "demo@medory.local"))
            if demo and demo.is_active:
                demo.is_active = False
                db.commit()
        if db.scalar(select(func.count()).select_from(User)):
            return
        email, password = s.admin_email, s.admin_password
        if not (email and password):
            if s.is_production:
                raise RuntimeError(
                    "No users exist and ADMIN_EMAIL / ADMIN_PASSWORD are not set. "
                    "Set them once (the password must be 12+ characters) so the first administrator can sign in."
                )
            email, password = "admin@medory.local", secrets.token_urlsafe(12) + "aA1"
            log.warning("DEV ONLY: created %s with password %s", email, password)
        elif s.is_production:
            try:
                validate_password_strength(password, email)
            except AppError as exc:  # a deployer reads this in the platform log: say what to fix, not a traceback
                raise RuntimeError(f"ADMIN_PASSWORD is not accepted: {exc.message} Set a stronger one and redeploy.") from None
        db.add(User(
            name="Administrator", email=email, role="admin", password_hash=hash_password(password),
            must_change_password=s.is_production,  # in production, the bootstrap password must be replaced
        ))
        db.commit()
        log.info("Created the first administrator account (%s)", email)
