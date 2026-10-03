"""Demo data: `python -m app.seed` (skips patients if any already exist). Never runs in production."""
import secrets

from sqlalchemy import select

from app.config import get_settings
from app.database import SessionLocal
from app.demo import assign_demo_user, seed_demo_patients
from app.main import run_migrations
from app.models import User
from app.security.bootstrap import ensure_first_admin
from app.security.passwords import hash_password


def _seed_staff(db) -> None:
    for name, email, role in [("Dr. Sharma", "doctor@medory.local", "doctor"), ("Nina Nurse", "nurse@medory.local", "nurse"),
                              ("Riya Reception", "reception@medory.local", "receptionist")]:
        if not db.scalar(select(User).where(User.email == email)):
            password = secrets.token_urlsafe(12) + "aA1"
            db.add(User(name=name, email=email, role=role, password_hash=hash_password(password)))
            print(f"Demo {role}: {email} / {password}")
    db.commit()


def seed() -> None:
    if get_settings().is_production:
        raise SystemExit("Refusing to seed demo data in production.")
    run_migrations()
    ensure_first_admin()
    with SessionLocal() as db:
        _seed_staff(db)
        print("Added sample patients." if seed_demo_patients(db) else "Patients already exist - skipping sample patients.")
        for user in db.scalars(select(User).where(User.email.in_(["doctor@medory.local", "nurse@medory.local"]))):
            assign_demo_user(db, user.id)  # the demo doctor and nurse are on the sample patients' care teams


if __name__ == "__main__":
    seed()
