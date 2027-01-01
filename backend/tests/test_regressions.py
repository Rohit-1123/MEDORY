"""One test per defect found in the 2027-01 audit."""
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta

import pytest
from sqlalchemy import select, update

from app.config import get_settings
from app.database import SessionLocal
from app.models import AuditLog, AuthSession, AuthThrottle, MedicalRecord, Patient, User
from app.security import throttle
from app.security.passwords import hash_password
from tests.conftest import ADMIN, IS_POSTGRES, PDF, STRONG, _signed_in, assign

CONSULT = {"record_type": "consultation", "record_date": "2026-01-05", "consultation": {"diagnosis": "Viral infection"}}


@pytest.fixture
def setting():
    """setting(name=value): override frozen settings for one test."""
    s, saved = get_settings(), {}

    def apply(**kw):
        for k, v in kw.items():
            saved.setdefault(k, getattr(s, k))
            object.__setattr__(s, k, v)

    yield apply
    for k, v in saved.items():
        object.__setattr__(s, k, v)


@pytest.fixture
def record(client, patient):
    return client.post("/api/records", json={**CONSULT, "patient_id": patient["patient_id"]}).json()


def _upload(client, pid, **data):
    return client.post("/api/documents", data={"patient_id": pid, "document_name": "Scan", **data},
                       files={"file": ("a.pdf", PDF, "application/pdf")})


def test_text_that_looks_encrypted_is_still_readable(client, patient, patient_client):
    """Typing the ciphertext prefix was stored raw, and then every read of that row crashed."""
    me = patient_client(patient)
    assert me.post("/api/me/requests", json={"kind": "correction", "message": "enc1:hello"}).status_code == 201
    assert client.get("/api/admin/data-requests").json()[0]["message"] == "enc1:hello"


def test_client_ip_on_render_is_not_the_shared_proxy(setting):
    from types import SimpleNamespace

    from app.security.sessions import client_ip

    req = SimpleNamespace(client=SimpleNamespace(host="10.0.0.1"), headers={
        "x-forwarded-for": "6.6.6.6, 203.0.113.9, 172.70.1.1, 10.1.1.1", "cf-connecting-ip": "203.0.113.9"})
    setting(app_env="production", client_ip_header="cf-connecting-ip")
    assert client_ip(req) == "203.0.113.9"
    setting(client_ip_header="")  # not on Render: a client could forge that header, so it is ignored
    assert client_ip(req) == "10.1.1.1"


@pytest.mark.parametrize("bad", [{"doctor_name": "x" * 130}, {"record_date": "2999-01-01"}])
def test_prescription_endpoint_validates_instead_of_crashing(client, patient, bad):
    body = {"patient_id": patient["patient_id"], "record_date": "2026-01-05",
            "prescription": {"medicines": [{"name": "A", "dosage": "1"}]}, **bad}
    assert client.post("/api/prescriptions", json=body).status_code == 422


@pytest.mark.parametrize("bad", [{"document_name": "x" * 201}, {"description": "x" * 4001}, {"record_date": "2999-01-01"}])
def test_upload_fields_are_validated(client, patient, bad):
    assert _upload(client, patient["patient_id"], **bad).status_code == 422


def test_oversized_body_is_refused_before_it_is_read(anon):
    r = anon.post("/api/documents", content=b"x" * (3 * 1024 * 1024), headers={"Content-Type": "application/octet-stream"})
    assert r.status_code == 413 and r.json()["error"] == "FILE_TOO_LARGE"


def test_break_glass_needs_a_real_reason(staff_client, patient):
    r = staff_client("doctor").post(f"/api/patients/{patient['patient_id']}/break-glass", json={"reason": " " * 20})
    assert r.status_code == 422


def test_blank_names_are_refused(client, anon):
    body = {"name": "    ", "email": "blank@example.org", "password": STRONG}
    assert client.post("/api/admin/users", json={**body, "role": "nurse"}).status_code == 422
    assert anon.post("/api/auth/register", json=body).status_code == 422


def test_non_ascii_tokens_are_rejected_not_crashed(client, anon):
    assert anon.post("/api/auth/login/mfa", json={"ticket": "1.9999999999.a.é", "code": "123456"}).status_code == 401
    r = client.post("/api/auth/mfa/setup", headers={"X-CSRF-Token": "é".encode("latin-1")})
    assert r.status_code == 403
    client.post("/api/auth/mfa/setup")
    assert client.post("/api/auth/mfa/enable", json={"code": "²²²²²²"}).status_code == 400


@pytest.mark.parametrize("change", ["edit", "upload"])
def test_changing_an_old_record_restarts_its_retention(client, patient, record, change):
    """Only the detail row changed, so the record looked untouched and could be erased years too early."""
    old = datetime(2001, 1, 1)
    with SessionLocal() as db:
        db.execute(update(MedicalRecord).values(updated_at=old))
        db.commit()
    if change == "edit":
        r = client.put(f"/api/records/{record['id']}", json={"record_date": "2026-01-05", "consultation": {"diagnosis": "Asthma"}})
        assert r.status_code == 200
    else:
        assert _upload(client, patient["patient_id"], record_id=record["id"]).status_code == 201
    with SessionLocal() as db:
        assert db.scalar(select(MedicalRecord.updated_at)) > old


def test_long_staff_names_do_not_lose_audit_entries(client, patient):
    """PostgreSQL enforces the 200-character label: the audit insert failed and the access went unlogged."""
    email = "a" * 80 + "@example.org"
    with SessionLocal() as db:
        db.add(User(name="N" * 120, email=email, role="admin", password_hash=hash_password(STRONG)))
        db.add(User(name="Doc", email="doc@example.org", role="doctor", password_hash=hash_password(STRONG)))
        db.commit()
    c = _signed_in(email, STRONG)
    assign(c, patient["patient_id"], "doc@example.org")
    with SessionLocal() as db:
        row = db.scalar(select(AuditLog).where(AuditLog.action == "careteam.assign"))
        assert row is not None and len(row.actor_label) <= 200


def test_login_with_a_maximum_length_email_is_a_normal_failure(anon):
    r = anon.post("/api/auth/login", json={"email": "a" * 188 + "@example.org", "password": "x"})
    assert r.status_code == 401


@pytest.mark.skipif(not IS_POSTGRES, reason="needs row locks")
def test_parallel_failures_are_all_counted():
    def fail(_):
        with SessionLocal() as db:
            throttle.register_failure(db, "user:race@example.org")

    with ThreadPoolExecutor(8) as pool:
        list(pool.map(fail, range(24)))
    with SessionLocal() as db:
        assert db.get(AuthThrottle, "user:race@example.org").count == 24


def test_demo_patient_login_never_opens_a_real_patient(anon, patient, setting):
    setting(demo_mode=True)
    r = anon.post("/api/auth/demo", json={"kind": "patient"})
    assert r.json().get("patient_id") != patient["patient_id"]


def test_search_does_not_reveal_clinical_fields(staff_client, patient):
    desk = staff_client("receptionist")
    for url in ("/api/patients/search?q=rohit", "/api/patients"):
        assert "blood_group" not in desk.get(url).json()["items"][0]


def test_erasing_a_patient_ends_their_session(client, patient, patient_client):
    me = patient_client(patient)
    assert client.delete(f"/api/patients/{patient['patient_id']}?reason=registered_in_error").status_code == 204
    assert me.post("/api/me/consents", json={"purpose": "treatment", "action": "grant"}).status_code == 401


def test_oversized_chunked_body_is_refused(anon):
    """No Content-Length, so only counting the bytes can stop it."""
    def body():
        yield b'--x\r\nContent-Disposition: form-data; name="file"; filename="a.pdf"\r\n\r\n'
        for _ in range(6):
            yield b"x" * (512 * 1024)

    r = anon.post("/api/documents", content=body(), headers={"Content-Type": "multipart/form-data; boundary=x"})
    assert r.status_code == 413 and r.json()["error"] == "FILE_TOO_LARGE"


def test_listing_documents_is_audited(client, patient):
    client.get(f"/api/patients/{patient['patient_id']}/documents")
    with SessionLocal() as db:
        assert db.scalar(select(AuditLog).where(AuditLog.action == "document.list")).patient_id == patient["patient_id"]


def test_reassigning_replaces_the_old_grant(client, patient, staff_client):
    """Two active rows: removing one from the care team left the clinician with access through the other."""
    nurse, pid = staff_client("nurse"), patient["patient_id"]
    uid = nurse.get("/api/auth/me").json()["user"]["id"]
    for _ in range(2):
        assert client.post(f"/api/patients/{pid}/care-team", json={"user_id": uid}).status_code == 201
    mine = [g for g in client.get(f"/api/patients/{pid}/care-team").json() if g["user_id"] == uid]
    assert len(mine) == 1
    client.delete(f"/api/patients/{pid}/care-team/{mine[0]['id']}")
    assert nurse.get(f"/api/patients/{pid}/timeline").status_code == 403


def test_successful_sign_ins_do_not_use_up_the_shared_address_limit(anon, client):
    for _ in range(45):
        assert anon.post("/api/auth/login", json={"email": ADMIN[0], "password": ADMIN[1]}).status_code == 200


def test_health_answers_head(anon):
    assert anon.head("/api/health").status_code == anon.head("/api/health/ready").status_code == 200


def test_patient_cannot_tell_which_document_ids_exist(client, patient, patient_client, make_patient):
    other = make_patient()
    doc = _upload(client, other["patient_id"]).json()["id"]
    me = patient_client(patient)
    assert me.get(f"/api/documents/{doc}").json() == me.get("/api/documents/999999").json()
