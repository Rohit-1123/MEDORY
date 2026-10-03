"""Privacy core: care-team access, break-glass, two-step sign-in, encryption at rest, tamper-evident audit."""
import dataclasses

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

from app.config import get_settings
from app.database import SessionLocal
from app.main import app
from app.models import AuditLog
from app.security import mfa
from tests.conftest import ADMIN, IS_POSTGRES, PATIENT, PDF, STRONG, assign

CONSULT = {"symptoms": "Fever", "diagnosis": "Viral infection"}


def add_record(c, pid):
    r = c.post("/api/records", json={"patient_id": pid, "record_type": "consultation", "record_date": "2026-09-01",
                                     "consultation": CONSULT})
    assert r.status_code == 201, r.text
    return r.json()


# ---- Care team ------------------------------------------------------------------------------------
def test_clinician_without_assignment_sees_demographics_only(client, staff_client, patient):
    pid = patient["patient_id"]
    rec = add_record(client, pid)
    doctor = staff_client("doctor")

    detail = doctor.get(f"/api/patients/{pid}").json()
    assert detail["full_name"] == "Rohit Kumar" and detail["allergies"] is None
    assert detail["access"] == {"clinical": False, "via": None, "expires_at": None, "can_break_glass": True}
    for url in (f"/api/patients/{pid}/timeline", f"/api/records/{rec['id']}", f"/api/patients/{pid}/documents"):
        r = doctor.get(url)
        assert r.status_code == 403 and r.json()["error"] == "CARE_TEAM_REQUIRED"
    assert doctor.get("/api/records").json() == []  # cross-patient list is scoped too
    assert doctor.get("/api/dashboard/stats").json()["recent_activity"] == []

    with SessionLocal() as db:
        denied = db.query(AuditLog).filter(AuditLog.action == "access.denied").count()
    assert denied == 3


def test_assignment_grants_and_revocation_removes_access(client, staff_client, patient):
    pid = patient["patient_id"]
    add_record(client, pid)
    nurse = staff_client("nurse")
    grant = assign(client, pid, "nurse@example.org")

    assert nurse.get(f"/api/patients/{pid}").json()["allergies"] == "Penicillin"
    assert nurse.get(f"/api/patients/{pid}/timeline").status_code == 200
    assert [p["patient_id"] for p in nurse.get("/api/care/my-patients").json()] == [pid]
    assert len(nurse.get("/api/records").json()) == 1
    team = client.get(f"/api/patients/{pid}/care-team").json()
    assert {m["user_role"] for m in team} == {"admin", "nurse"}  # the admin registered the patient

    assert client.delete(f"/api/patients/{pid}/care-team/{grant['id']}").status_code == 204
    assert nurse.get(f"/api/patients/{pid}/timeline").status_code == 403
    assert nurse.get("/api/care/my-patients").json() == []


def test_assignment_rules(client, staff_client, patient):
    pid = patient["patient_id"]
    doctor = staff_client("doctor")
    desk = staff_client("receptionist")
    nurse = staff_client("nurse")
    me = doctor.get("/api/auth/me").json()["user"]["id"]
    desk_id = desk.get("/api/auth/me").json()["user"]["id"]

    assert doctor.post(f"/api/patients/{pid}/care-team", json={"user_id": me}).json()["error"] == "SELF_ASSIGNMENT"
    assert client.post(f"/api/patients/{pid}/care-team", json={"user_id": desk_id}).status_code == 422  # not a clinician
    assert nurse.post(f"/api/patients/{pid}/care-team", json={"user_id": me}).status_code == 403  # nurses don't assign
    # The front desk assigns a doctor (admission / appointment) without seeing any records itself.
    assert desk.post(f"/api/patients/{pid}/care-team", json={"user_id": me}).status_code == 201
    assert desk.get(f"/api/patients/{pid}/timeline").status_code == 403
    assert doctor.get(f"/api/patients/{pid}/timeline").status_code == 200


def test_receptionist_registering_gets_no_clinical_grant(staff_client):
    desk = staff_client("receptionist")
    pid = desk.post("/api/patients", json={**PATIENT, "consent_confirmed": True}).json()["patient_id"]
    assert desk.get(f"/api/patients/{pid}").json()["access"]["clinical"] is False


# ---- Break-glass ----------------------------------------------------------------------------------
def test_break_glass_is_reasoned_short_and_reviewed(client, staff_client, patient):
    pid = patient["patient_id"]
    add_record(client, pid)
    doctor = staff_client("doctor")

    assert doctor.post(f"/api/patients/{pid}/break-glass", json={"reason": "short"}).status_code == 422
    r = doctor.post(f"/api/patients/{pid}/break-glass", json={"reason": "Unconscious in ER, need allergy history"})
    assert r.status_code == 201 and r.json()["kind"] == "emergency"
    assert doctor.get(f"/api/patients/{pid}/timeline").status_code == 200
    assert doctor.get(f"/api/patients/{pid}").json()["access"]["via"] == "emergency"

    desk = staff_client("receptionist")
    assert desk.post(f"/api/patients/{pid}/break-glass", json={"reason": "x" * 20}).status_code == 403

    queue = client.get("/api/admin/break-glass").json()
    assert len(queue) == 1 and queue[0]["reason"].startswith("Unconscious") and queue[0]["user_name"] == "Doctor"
    reviewed = client.post(f"/api/admin/break-glass/{queue[0]['id']}/review", json={"outcome": "justified"}).json()
    assert reviewed["review_outcome"] == "justified"
    assert client.get("/api/admin/break-glass").json() == []
    assert len(client.get("/api/admin/break-glass", params={"pending": False}).json()) == 1


def test_expired_grant_gives_no_access(staff_client, patient):
    pid = patient["patient_id"]
    doctor = staff_client("doctor")
    doctor.post(f"/api/patients/{pid}/break-glass", json={"reason": "Emergency admission, history needed"})
    with SessionLocal() as db:
        db.execute(text("UPDATE access_grants SET expires_at = '2000-01-01 00:00:00' WHERE kind = 'emergency'"))
        db.commit()
    assert doctor.get(f"/api/patients/{pid}/timeline").status_code == 403


def test_patient_still_reads_own_record(client, patient, patient_client):
    add_record(client, patient["patient_id"])
    me = patient_client(patient)
    assert me.get(f"/api/patients/{patient['patient_id']}/timeline").status_code == 200
    assert me.get(f"/api/patients/{patient['patient_id']}").json()["access"]["via"] == "own"


# ---- Two-step sign-in -----------------------------------------------------------------------------
def _enable_mfa(c: TestClient) -> str:
    secret = c.post("/api/auth/mfa/setup").json()["secret"]
    assert c.post("/api/auth/mfa/enable", json={"code": "000000"}).json()["error"] == "INVALID_CODE"
    r = c.post("/api/auth/mfa/enable", json={"code": mfa.current_code(secret)})
    assert r.status_code == 200 and r.json()["mfa_enabled"] is True
    return secret


def test_totp_login_needs_code_and_blocks_replay(client):
    secret = _enable_mfa(client)
    c = TestClient(app)
    r = c.post("/api/auth/login", json={"email": ADMIN[0], "password": ADMIN[1]}).json()
    assert r["mfa_required"] is True and r["authenticated"] is False
    assert c.get("/api/auth/me").json()["authenticated"] is False  # no session yet

    bad = c.post("/api/auth/login/mfa", json={"ticket": r["mfa_ticket"], "code": "123456"})
    assert bad.status_code == 401 and bad.json()["error"] == "INVALID_CODE"
    forged = r["mfa_ticket"][:-1] + ("0" if r["mfa_ticket"][-1] != "0" else "1")
    assert c.post("/api/auth/login/mfa", json={"ticket": forged, "code": mfa.current_code(secret)}).status_code == 401
    # The code just used to switch MFA on can't be used again.
    assert c.post("/api/auth/login/mfa", json={"ticket": r["mfa_ticket"], "code": mfa.current_code(secret)}).status_code == 401


def test_totp_login_succeeds_with_fresh_code(client, monkeypatch):
    secret = _enable_mfa(client)
    with SessionLocal() as db:  # pretend the enrolment code was from an earlier time step
        db.execute(text("UPDATE users SET mfa_last_step = 0"))
        db.commit()
    c = TestClient(app)
    ticket = c.post("/api/auth/login", json={"email": ADMIN[0], "password": ADMIN[1]}).json()["mfa_ticket"]
    ok = c.post("/api/auth/login/mfa", json={"ticket": ticket, "code": mfa.current_code(secret)})
    assert ok.status_code == 200 and ok.json()["authenticated"] is True


def test_totp_helpers():
    secret = mfa.new_secret()
    step = mfa.verify(secret, mfa.current_code(secret), None)
    assert step is not None
    assert mfa.verify(secret, mfa.current_code(secret), step) is None  # same step twice = replay
    assert mfa.read_ticket(mfa.issue_ticket(7)) == 7
    assert mfa.read_ticket("7.1.abc.deadbeef") is None
    assert mfa.otpauth_uri(secret, "a@b.org").startswith("otpauth://totp/MEDORY:a%40b.org?secret=")


def test_mfa_required_blocks_until_enrolled(client, monkeypatch):
    import app.routers.auth as auth
    import app.security.deps as deps

    strict = dataclasses.replace(get_settings(), require_mfa=True)
    monkeypatch.setattr(deps, "get_settings", lambda: strict)
    monkeypatch.setattr(auth, "get_settings", lambda: strict)
    assert client.get("/api/auth/me").json()["mfa_setup_required"] is True
    r = client.get("/api/patients")
    assert r.status_code == 403 and r.json()["error"] == "MFA_SETUP_REQUIRED"
    _enable_mfa(client)
    assert client.get("/api/patients").status_code == 200
    assert client.post("/api/auth/mfa/disable", json={"password": ADMIN[1]}).json()["error"] == "MFA_REQUIRED"


def test_admin_can_reset_mfa(client, staff_client):
    doctor = staff_client("doctor")
    _enable_mfa(doctor)
    uid = doctor.get("/api/auth/me").json()["user"]["id"]
    assert client.post(f"/api/admin/users/{uid}/reset-mfa").status_code == 204
    assert doctor.get("/api/auth/me").json()["authenticated"] is False  # sessions ended
    again = TestClient(app).post("/api/auth/login", json={"email": "doctor@example.org", "password": STRONG}).json()
    assert again["authenticated"] is True  # back to password only, until they enrol again


# ---- Encryption at rest ---------------------------------------------------------------------------
def test_clinical_fields_and_files_are_encrypted_at_rest(client, patient):
    pid = patient["patient_id"]
    add_record(client, pid)
    files = {"file": ("r.pdf", PDF, "application/pdf")}
    doc = client.post("/api/documents", data={"patient_id": pid, "document_name": "Scan"}, files=files).json()

    with SessionLocal() as db:
        allergies = db.execute(text("SELECT allergies FROM patients")).scalar()
        diagnosis = db.execute(text("SELECT diagnosis FROM consultations")).scalar()
        blob = bytes(db.execute(text("SELECT data FROM stored_objects")).scalar())
    assert allergies.startswith("enc1:") and "Penicillin" not in allergies
    assert diagnosis.startswith("enc1:") and "Viral" not in diagnosis
    assert blob.startswith(b"MEDENC1") and b"%PDF" not in blob
    # ...and still readable through the app
    assert client.get(f"/api/patients/{pid}").json()["allergies"] == "Penicillin"
    assert client.get(f"/api/documents/{doc['id']}/content").content == PDF


def test_encryption_helpers():
    from app.security.crypto import decrypt_bytes, decrypt_text, encrypt_bytes, encrypt_text

    assert decrypt_text("plain old value") == "plain old value"  # written before encryption existed
    assert encrypt_text("") == "" and encrypt_text(None) is None
    token = encrypt_text("secret")
    assert token != encrypt_text("secret")  # random nonce
    assert decrypt_text(token) == "secret" and encrypt_text(token) == token  # never double-encrypted
    assert decrypt_bytes(encrypt_bytes(PDF)) == PDF and decrypt_bytes(PDF) == PDF


def test_production_requires_encryption_key(monkeypatch):
    import app.security.crypto as crypto

    prod = dataclasses.replace(get_settings(), app_env="production", data_encryption_key="")
    monkeypatch.setattr(crypto, "get_settings", lambda: prod)
    crypto._secret.cache_clear()
    try:
        with pytest.raises(RuntimeError, match="DATA_ENCRYPTION_KEY"):
            crypto.check_key()
    finally:
        crypto._secret.cache_clear()


# ---- Tamper-evident audit -------------------------------------------------------------------------
def test_audit_chain_verifies_and_detects_edits(client, patient):
    add_record(client, patient["patient_id"])
    result = client.get("/api/admin/audit/verify").json()
    assert result["ok"] is True and result["checked"] >= 3 and len(result["head"]) == 64

    with SessionLocal() as db:
        _as_database_owner(db)
        db.execute(text("UPDATE audit_logs SET detail = 'nothing to see' WHERE action = 'patient.create'"))
        db.commit()
    broken = client.get("/api/admin/audit/verify").json()
    assert broken["ok"] is False and broken["broken_at_id"] is not None


def test_audit_chain_detects_deleted_row(client, patient):
    add_record(client, patient["patient_id"])
    with SessionLocal() as db:
        _as_database_owner(db)
        db.execute(text("DELETE FROM audit_logs WHERE action = 'patient.create'"))
        db.commit()
    assert client.get("/api/admin/audit/verify").json()["ok"] is False


def _as_database_owner(db):
    """The tamperer has full database rights: on PostgreSQL they first switch off the append-only trigger."""
    if IS_POSTGRES:
        db.execute(text("ALTER TABLE audit_logs DISABLE TRIGGER audit_logs_append_only"))


@pytest.mark.skipif(not IS_POSTGRES, reason="the append-only trigger exists on PostgreSQL only")
def test_postgres_trigger_makes_audit_log_append_only(client, patient):
    from sqlalchemy.exc import DBAPIError

    for sql in ("UPDATE audit_logs SET detail = 'x'", "DELETE FROM audit_logs"):
        with SessionLocal() as db, pytest.raises(DBAPIError, match="append-only"):
            db.execute(text(sql))
    assert client.get("/api/admin/audit/verify").json()["ok"] is True


def test_clinician_picker_lists_active_clinicians_only(client, staff_client):
    staff_client("doctor")
    desk = staff_client("receptionist")
    names = {(c["name"], c["role"]) for c in desk.get("/api/care/clinicians").json()}
    assert ("Doctor", "doctor") in names and not any(role == "receptionist" for _, role in names)
    assert staff_client("nurse").get("/api/care/clinicians").status_code == 403
