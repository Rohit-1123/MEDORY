import os
import tempfile
from pathlib import Path

_tmp = Path(tempfile.mkdtemp(prefix="medory-test-"))
os.environ["DATABASE_URL"] = f"sqlite:///{_tmp / 'test.db'}"
os.environ["FRONTEND_DIST"] = str(_tmp / "no-dist")
os.environ["MAX_UPLOAD_SIZE_MB"] = "1"
os.environ["APP_ENV"] = "test"
os.environ["ADMIN_EMAIL"] = "admin@example.org"
os.environ["ADMIN_PASSWORD"] = "Correct-Horse-Battery-9"
for var in ("R2_ENDPOINT", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET_NAME"):
    os.environ.pop(var, None)

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.database import Base, SessionLocal, engine  # noqa: E402
from app.main import app  # noqa: E402
from app.models import User  # noqa: E402
from app.security.bootstrap import ensure_first_admin  # noqa: E402
from app.security.passwords import hash_password  # noqa: E402

PDF = b"%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF"
PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 32
ADMIN = ("admin@example.org", "Correct-Horse-Battery-9")
STRONG = "Tr0ub4dor-&-Horse-Staple"


@pytest.fixture(scope="session", autouse=True)
def _lifespan():
    with TestClient(app):  # runs migrations once
        yield


@pytest.fixture(autouse=True)
def clean_db(_lifespan):
    with engine.begin() as conn:
        for table in reversed(Base.metadata.sorted_tables):
            conn.execute(table.delete())
    ensure_first_admin()
    yield


def _signed_in(email: str, password: str) -> TestClient:
    c = TestClient(app)
    r = c.post("/api/auth/login", json={"email": email, "password": password})
    assert r.status_code == 200, r.text
    c.headers["X-CSRF-Token"] = r.json()["csrf_token"]
    return c


@pytest.fixture
def anon():
    return TestClient(app)


@pytest.fixture
def client():
    """Signed in as the administrator (full access)."""
    return _signed_in(*ADMIN)


@pytest.fixture
def staff_client():
    """staff_client('doctor') -> a signed-in client for a freshly created user with that role."""
    def make(role: str, email: str | None = None) -> TestClient:
        email = email or f"{role}@example.org"
        with SessionLocal() as db:
            db.add(User(name=role.title(), email=email, role=role, password_hash=hash_password(STRONG)))
            db.commit()
        return _signed_in(email, STRONG)

    return make


PATIENT = {
    "full_name": "Rohit Kumar",
    "date_of_birth": "2006-03-14",
    "gender": "Male",
    "phone": "98765 43210",
    "blood_group": "O+",
    "allergies": "Penicillin",
    "conditions": "Asthma",
    "current_medications": "Salbutamol inhaler\nCetirizine 10 mg",
    "consent_confirmed": True,
}


@pytest.fixture
def make_patient(client):
    def _make(**overrides):
        r = client.post("/api/patients", json={**PATIENT, **overrides})
        assert r.status_code == 201, r.text
        return r.json()

    return _make


@pytest.fixture
def patient(make_patient):
    return make_patient()


@pytest.fixture
def patient_client():
    """patient_client(patient_dict) -> a client signed in as that patient."""
    def make(p: dict, dob: str = "2006-03-14", last4: str = "3210") -> TestClient:
        c = TestClient(app)
        r = c.post("/api/auth/patient-login", json={"patient_id": p["patient_id"], "date_of_birth": dob, "phone_last4": last4})
        assert r.status_code == 200, r.text
        c.headers["X-CSRF-Token"] = r.json()["csrf_token"]
        return c

    return make
