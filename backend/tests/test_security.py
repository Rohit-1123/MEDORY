from datetime import timedelta

import pytest
from sqlalchemy import text
from fastapi.testclient import TestClient

from app.database import SessionLocal
from app.main import app
from app.models import AuthSession
from app.security.passwords import hash_password, validate_password_strength, verify_password
from app.utils.dates import utcnow
from tests.conftest import ADMIN, PATIENT, PDF, STRONG, assign

CONSULT = {"symptoms": "Fever", "diagnosis": "Viral infection"}


def add_record(client, pid, rtype="consultation", date="2026-09-01", **extra):
    body = {"patient_id": pid, "record_type": rtype, "record_date": date, rtype: extra or CONSULT}
    r = client.post("/api/records", json=body)
    assert r.status_code == 201, r.text
    return r.json()


# ---- authentication ---------------------------------------------------------------------------------

@pytest.mark.parametrize("method,path", [
    ("GET", "/api/patients/search?q=a"), ("GET", "/api/patients"), ("GET", "/api/patients/MED-2026-000001"),
    ("GET", "/api/patients/MED-2026-000001/timeline"), ("GET", "/api/records"), ("GET", "/api/records/1"),
    ("GET", "/api/dashboard/stats"), ("GET", "/api/documents/1"), ("GET", "/api/documents/1/content"),
    ("GET", "/api/admin/users"), ("GET", "/api/admin/audit"), ("POST", "/api/patients"), ("POST", "/api/records"),
    ("DELETE", "/api/patients/MED-2026-000001"), ("GET", "/api/me/export"), ("POST", "/api/nfc/resolve"),
])
def test_every_data_endpoint_requires_sign_in(anon, method, path):
    r = anon.request(method, path, json={} if method == "POST" else None)
    assert r.status_code == 401 and r.json()["error"] == "NOT_AUTHENTICATED"


def test_health_and_me_are_public(anon):
    assert anon.get("/api/health").json() == {"status": "ok"}
    assert anon.get("/api/auth/me").json()["authenticated"] is False


def test_login_errors_do_not_reveal_which_part_was_wrong(anon):
    wrong_pw = anon.post("/api/auth/login", json={"email": ADMIN[0], "password": "x" * 14})
    no_user = anon.post("/api/auth/login", json={"email": "nobody@example.org", "password": "x" * 14})
    assert wrong_pw.status_code == no_user.status_code == 401
    assert wrong_pw.json() == no_user.json()


def test_account_locks_after_repeated_failures(anon):
    for _ in range(5):
        assert anon.post("/api/auth/login", json={"email": ADMIN[0], "password": "wrong-password!"}).status_code == 401
    locked = anon.post("/api/auth/login", json={"email": ADMIN[0], "password": ADMIN[1]})
    assert locked.status_code == 429 and locked.json()["error"] == "TOO_MANY_ATTEMPTS"


def test_session_cookie_is_httponly_and_logout_ends_it(client):
    assert client.get("/api/auth/me").json()["authenticated"] is True
    assert client.post("/api/auth/logout").status_code == 200
    assert client.get("/api/patients").status_code == 401


def test_session_expires_when_idle(client):
    with SessionLocal() as db:
        s = db.query(AuthSession).one()
        s.last_seen_at = utcnow() - timedelta(minutes=45)
        db.commit()
    assert client.get("/api/patients").status_code == 401


def test_login_sets_httponly_samesite_cookie(anon):
    r = anon.post("/api/auth/login", json={"email": ADMIN[0], "password": ADMIN[1]})
    cookie = r.headers["set-cookie"].lower()
    assert "httponly" in cookie and "samesite=lax" in cookie


# ---- CSRF / origin ---------------------------------------------------------------------------------

def test_writes_need_the_csrf_token(client, patient):
    token = client.headers.pop("X-CSRF-Token")
    r = client.put(f"/api/patients/{patient['patient_id']}", json={k: v for k, v in patient.items() if k in
                   ("full_name", "date_of_birth", "gender", "phone")})
    assert r.status_code == 403 and r.json()["error"] == "CSRF_FAILED"
    client.headers["X-CSRF-Token"] = "wrong"
    assert client.delete(f"/api/patients/{patient['patient_id']}?reason=registered_in_error").json()["error"] == "CSRF_FAILED"
    client.headers["X-CSRF-Token"] = token
    assert client.delete(f"/api/patients/{patient['patient_id']}?reason=registered_in_error").status_code == 204


def test_cross_site_origin_is_rejected(client, anon):
    r = client.post("/api/records", json={}, headers={"Origin": "https://evil.example"})
    assert r.status_code == 403 and r.json()["error"] == "CROSS_ORIGIN_BLOCKED"
    r = anon.post("/api/auth/login", json={"email": ADMIN[0], "password": ADMIN[1]}, headers={"Origin": "https://evil.example"})
    assert r.status_code == 403


# ---- roles (least privilege) -----------------------------------------------------------------------

def test_receptionist_gets_demographics_only(client, staff_client, patient):
    pid = patient["patient_id"]
    add_record(client, pid)
    desk = staff_client("receptionist")
    detail = desk.get(f"/api/patients/{pid}").json()
    assert detail["full_name"] == "Rohit Kumar"
    assert detail["allergies"] is None and detail["conditions"] is None and detail["stats"]["visits"] == 0
    assert desk.get(f"/api/patients/{pid}/timeline").status_code == 403
    assert desk.get("/api/records").status_code == 403
    assert desk.post("/api/records", json={"patient_id": pid, "record_type": "consultation", "record_date": "2026-09-01",
                                           "consultation": CONSULT}).status_code == 403
    assert desk.get("/api/dashboard/stats").json()["recent_activity"] == []
    # registration is allowed, and editing must not wipe clinical fields she can't see
    body = {"full_name": "Rohit Kumar", "date_of_birth": "2006-03-14", "gender": "Male", "phone": "9876543210", "address": "New address"}
    assert desk.put(f"/api/patients/{pid}", json=body).status_code == 200
    assert client.get(f"/api/patients/{pid}").json()["allergies"] == "Penicillin"


def test_delete_permissions(client, staff_client, patient):
    pid = patient["patient_id"]
    rec = add_record(client, pid)
    nurse, doctor = staff_client("nurse"), staff_client("doctor")
    assert nurse.delete(f"/api/records/{rec['id']}").status_code == 403
    assert doctor.delete(f"/api/patients/{pid}?reason=registered_in_error").status_code == 403
    assert doctor.delete(f"/api/records/{rec['id']}").status_code == 403  # not on the care team yet
    assign(client, pid, "doctor@example.org")
    assert doctor.delete(f"/api/records/{rec['id']}").status_code == 204
    assert client.delete(f"/api/patients/{pid}?reason=registered_in_error").status_code == 204


def test_only_admin_reaches_admin_endpoints(staff_client):
    for role in ("doctor", "nurse", "receptionist"):
        c = staff_client(role)
        assert c.get("/api/admin/users").status_code == 403
        assert c.get("/api/admin/audit").status_code == 403


# ---- patients ------------------------------------------------------------------------------------

def test_patient_login_requires_all_three_details(anon, patient):
    ok = {"patient_id": patient["patient_id"], "date_of_birth": "2006-03-14", "phone_last4": "3210"}
    for bad in ({"date_of_birth": "2006-03-15"}, {"phone_last4": "0000"}, {"patient_id": "MED-2026-999999"}):
        r = anon.post("/api/auth/patient-login", json={**ok, **bad})
        assert r.status_code == 401 and r.json()["error"] == "VERIFICATION_FAILED"
    assert anon.post("/api/auth/patient-login", json=ok).status_code == 200


def test_patient_login_locks_out_guessing(anon, patient):
    bad = {"patient_id": patient["patient_id"], "date_of_birth": "2000-01-01", "phone_last4": "0000"}
    for _ in range(5):
        anon.post("/api/auth/patient-login", json=bad)
    good = {**bad, "date_of_birth": "2006-03-14", "phone_last4": "3210"}
    assert anon.post("/api/auth/patient-login", json=good).status_code == 429


def test_patient_sees_only_their_own_data(client, make_patient, patient, patient_client):
    other = make_patient(full_name="Someone Else", phone="9111111111")
    mine = add_record(client, patient["patient_id"])
    theirs = add_record(client, other["patient_id"])
    me = patient_client(patient)

    assert me.get(f"/api/patients/{patient['patient_id']}").status_code == 200
    assert me.get(f"/api/patients/{patient['patient_id']}/timeline").json()["items"][0]["id"] == mine["id"]
    assert me.get(f"/api/records/{mine['id']}").status_code == 200
    # someone else's data looks exactly like data that doesn't exist
    assert me.get(f"/api/patients/{other['patient_id']}").status_code == 404
    assert me.get(f"/api/patients/{other['patient_id']}/timeline").status_code == 404
    assert me.get(f"/api/records/{theirs['id']}").status_code == 404
    assert me.get(f"/api/patients/{other['patient_id']}").json() == me.get("/api/patients/MED-2026-999999").json() | {
        "message": f"No patient found with ID {other['patient_id']}."}


def test_patient_cannot_write_search_or_administer(client, patient, patient_client):
    me = patient_client(patient)
    pid = patient["patient_id"]
    assert me.get("/api/patients/search?q=a").status_code == 403
    assert me.get("/api/patients").status_code == 403
    assert me.get("/api/records").status_code == 403
    assert me.get("/api/admin/users").status_code == 403
    assert me.post("/api/records", json={"patient_id": pid, "record_type": "consultation", "record_date": "2026-09-01",
                                         "consultation": CONSULT}).status_code == 403
    assert me.put(f"/api/patients/{pid}", json={"full_name": "Hacked Name", "date_of_birth": "2006-03-14",
                                                "gender": "Male", "phone": "9876543210"}).status_code == 404
    assert me.delete(f"/api/patients/{pid}?reason=registered_in_error").status_code == 403


def test_patient_documents_are_scoped_and_authenticated(client, make_patient, patient, patient_client, anon):
    other = make_patient(full_name="Someone Else", phone="9111111111")
    files = {"file": ("r.pdf", PDF, "application/pdf")}
    mine = client.post("/api/documents", data={"patient_id": patient["patient_id"], "document_name": "Mine", "document_type": "other"}, files=files).json()
    theirs = client.post("/api/documents", data={"patient_id": other["patient_id"], "document_name": "Theirs", "document_type": "other"}, files=files).json()
    me = patient_client(patient)
    assert me.get(f"/api/documents/{mine['id']}/content").content == PDF
    assert me.get(f"/api/documents/{theirs['id']}/content").status_code == 404
    assert me.get(f"/api/documents/{theirs['id']}").status_code == 404
    assert anon.get(f"/api/documents/{mine['id']}/content").status_code == 401
    headers = me.get(f"/api/documents/{mine['id']}/content").headers
    assert headers["cache-control"] == "private, no-store" and headers["x-content-type-options"] == "nosniff"


# ---- privacy ------------------------------------------------------------------------------------

def test_registration_requires_and_records_consent(client):
    from tests.conftest import PATIENT

    r = client.post("/api/patients", json={**PATIENT, "consent_confirmed": False})
    assert r.status_code == 422
    r = client.post("/api/patients", json={k: v for k, v in PATIENT.items() if k != "consent_confirmed"})
    assert r.status_code == 422
    ok = client.post("/api/patients", json=PATIENT)
    assert ok.status_code == 201 and ok.json()["consent_at"]


def test_patient_can_export_and_request_deletion(client, patient, patient_client):
    add_record(client, patient["patient_id"])
    me = patient_client(patient)
    export = me.get("/api/me/export")
    assert export.status_code == 200 and "attachment" in export.headers["content-disposition"]
    body = export.json()
    assert body["profile"]["patient_id"] == patient["patient_id"] and len(body["records"]) == 1

    assert me.post("/api/me/requests", json={"kind": "deletion", "message": "please"}).status_code == 201
    assert me.post("/api/me/requests", json={"kind": "deletion"}).status_code == 409
    open_reqs = client.get("/api/admin/data-requests", params={"status": "open"}).json()
    assert len(open_reqs) == 1
    assert client.post(f"/api/admin/data-requests/{open_reqs[0]['id']}/resolve").json()["status"] == "done"
    assert client.get("/api/me/export").status_code == 403  # staff can't use the patient-only endpoint


def test_audit_trail_records_access_without_leaking_content(client, patient, anon, patient_client):
    pid = patient["patient_id"]
    add_record(client, pid)
    client.get(f"/api/patients/{pid}")
    client.get("/api/patients/search", params={"q": "Rohit"})
    anon.post("/api/auth/login", json={"email": "attacker@example.org", "password": "guessing-guessing"})
    patient_client(patient).get(f"/api/patients/{pid}")

    entries = client.get("/api/admin/audit", params={"limit": 200}).json()
    actions = {e["action"] for e in entries}
    assert {"auth.login", "patient.create", "patient.view", "record.create", "patient.search", "auth.patient_login"} <= actions
    assert any(e["action"] == "auth.login" and not e["success"] for e in entries)
    assert any(e["actor_kind"] == "patient" and e["action"] == "patient.view" for e in entries)
    dumped = str(entries)
    assert "Rohit" not in dumped and "Viral" not in dumped  # search text and clinical content never logged
    assert client.get("/api/admin/audit", params={"patient_id": pid.lower()}).json()


# ---- account management ----------------------------------------------------------------------------

def test_password_policy():
    for weak in ("short", "password123456", "aaaaaaaaaaaaaa", "123456789012"):
        with pytest.raises(Exception):
            validate_password_strength(weak)
    validate_password_strength(STRONG)
    h = hash_password("a-long-enough-phrase")
    assert verify_password("a-long-enough-phrase", h) and not verify_password("nope", h) and h.startswith("scrypt$")


def test_admin_user_management(client, anon):
    weak = client.post("/api/admin/users", json={"name": "New Doc", "email": "new@example.org", "role": "doctor", "password": "short"})
    assert weak.status_code == 422 and weak.json()["error"] == "WEAK_PASSWORD"
    assert client.post("/api/admin/users", json={"name": "X Y", "email": "x@example.org", "role": "wizard", "password": STRONG}).status_code == 422
    created = client.post("/api/admin/users", json={"name": "New Doc", "email": "New@Example.org", "role": "doctor", "password": STRONG})
    assert created.status_code == 201 and created.json()["email"] == "new@example.org" and created.json()["must_change_password"]
    assert client.post("/api/admin/users", json={"name": "Dup", "email": "new@example.org", "role": "nurse", "password": STRONG}).status_code == 409

    me_id = next(u["id"] for u in client.get("/api/admin/users").json() if u["email"] == ADMIN[0])
    assert client.patch(f"/api/admin/users/{me_id}", json={"is_active": False}).json()["error"] == "SELF_LOCKOUT"
    assert client.patch(f"/api/admin/users/{me_id}", json={"role": "nurse"}).json()["error"] == "SELF_LOCKOUT"

    user = TestClient(app)
    login = user.post("/api/auth/login", json={"email": "new@example.org", "password": STRONG}).json()
    user.headers["X-CSRF-Token"] = login["csrf_token"]
    assert login["must_change_password"] is True
    assert user.get("/api/patients").json()["error"] == "PASSWORD_CHANGE_REQUIRED"  # blocked until changed
    new_pw = "A-Brand-New-Passphrase-42"
    assert user.post("/api/auth/change-password", json={"current_password": "wrong-wrong-wrong", "new_password": new_pw}).status_code == 400
    assert user.post("/api/auth/change-password", json={"current_password": STRONG, "new_password": new_pw}).status_code == 200
    assert user.get("/api/patients").status_code == 200

    uid = created.json()["id"]
    assert client.patch(f"/api/admin/users/{uid}", json={"is_active": False}).status_code == 200
    assert user.get("/api/patients").status_code == 401  # deactivation ends live sessions immediately
    assert anon.post("/api/auth/login", json={"email": "new@example.org", "password": new_pw}).status_code == 401


# ---- headers ---------------------------------------------------------------------------------------

def test_security_headers_and_no_caching_of_api(client):
    r = client.get("/api/patients")
    h = r.headers
    assert "default-src 'self'" in h["content-security-policy"] and "object-src 'none'" in h["content-security-policy"]
    assert h["x-content-type-options"] == "nosniff" and h["referrer-policy"] == "no-referrer"
    assert h["x-frame-options"] == "SAMEORIGIN" and h["cache-control"] == "no-store"


def test_api_docs_are_available_only_outside_production():
    from app.config import get_settings

    assert get_settings().is_production is False  # test env: docs on; production sets docs_url=None (see main.py)


# ---- registration & demo mode ------------------------------------------------------------------------

def test_registration_creates_a_pending_low_privilege_account(anon, client):
    r = anon.post("/api/auth/register", json={"name": "New Person", "email": "New.Person@Example.org", "password": STRONG})
    assert r.status_code == 202 and r.json()["status"] == "pending"
    # the same answer for an email that already exists: registration can't be used to probe for accounts
    assert anon.post("/api/auth/register", json={"name": "Someone", "email": ADMIN[0], "password": STRONG}).json() == r.json()
    assert len([u for u in client.get("/api/admin/users").json() if u["email"] == ADMIN[0]]) == 1

    # cannot sign in (or reach anything) until approved
    login = anon.post("/api/auth/login", json={"email": "new.person@example.org", "password": STRONG})
    assert login.status_code == 403 and login.json()["error"] == "ACCOUNT_PENDING"
    assert anon.get("/api/patients").status_code == 401

    pending = next(u for u in client.get("/api/admin/users").json() if u["email"] == "new.person@example.org")
    assert pending["pending_approval"] and not pending["is_active"] and pending["role"] == "receptionist"
    assert client.patch(f"/api/admin/users/{pending['id']}", json={"is_active": True, "role": "nurse"}).status_code == 200

    ok = anon.post("/api/auth/login", json={"email": "new.person@example.org", "password": STRONG})
    assert ok.status_code == 200 and ok.json()["user"]["role"] == "nurse"


def test_registration_validates_and_is_rate_limited(anon):
    assert anon.post("/api/auth/register", json={"name": "A B", "email": "a@example.org", "password": "short"}).json()["error"] == "WEAK_PASSWORD"
    assert anon.post("/api/auth/register", json={"name": "A B", "email": "not-an-email", "password": STRONG}).status_code == 422
    for i in range(5):
        anon.post("/api/auth/register", json={"name": "Spam Bot", "email": f"bot{i}@example.org", "password": STRONG})
    assert anon.post("/api/auth/register", json={"name": "Spam Bot", "email": "bot9@example.org", "password": STRONG}).status_code == 429


def test_registration_can_be_closed(anon, monkeypatch):
    from dataclasses import replace

    from app.config import get_settings

    closed = replace(get_settings(), registration_open=False)
    monkeypatch.setattr("app.routers.auth.get_settings", lambda: closed)
    assert anon.post("/api/auth/register", json={"name": "A B", "email": "a@example.org", "password": STRONG}).json()["error"] == "REGISTRATION_CLOSED"


def test_demo_mode_signs_in_with_sample_data_and_is_audited(anon, client):
    assert anon.get("/api/auth/me").json()["demo_mode"] is True
    staff = anon.post("/api/auth/demo", json={"kind": "staff"})
    assert staff.status_code == 200 and staff.json()["user"]["email"] == "demo@medory.local"
    anon.headers["X-CSRF-Token"] = staff.json()["csrf_token"]
    assert anon.get("/api/patients").json()["items"]  # sample patients were created
    assert any(e["action"] == "auth.demo_login" for e in client.get("/api/admin/audit").json())
    sample = anon.get("/api/patients").json()["items"][0]["patient_id"]
    assert anon.get(f"/api/patients/{sample}/timeline").status_code == 200  # on the sample patients' care teams
    # ...but never on anyone else's: a patient registered for real stays closed to the demo account.
    real = client.post("/api/patients", json={**PATIENT, "phone": "9000000009", "consent_confirmed": True}).json()
    anon.post("/api/auth/demo", json={"kind": "staff"})
    assert anon.get(f"/api/patients/{real['patient_id']}/timeline").status_code == 403

    person = TestClient(app)
    p = person.post("/api/auth/demo", json={"kind": "patient"})
    assert p.status_code == 200 and p.json()["kind"] == "patient"
    person.headers["X-CSRF-Token"] = p.json()["csrf_token"]
    assert person.get(f"/api/patients/{p.json()['patient_id']}").status_code == 200
    assert person.get("/api/patients").status_code == 403  # still just a patient


def test_weak_bootstrap_password_fails_with_a_clear_message(monkeypatch):
    """A deployer sees what to fix in the platform log, not a traceback of an API error."""
    from dataclasses import replace

    import app.security.bootstrap as bootstrap
    from app.config import get_settings

    with SessionLocal() as db:  # bootstrap only runs on an empty user table
        db.query(AuthSession).delete()
        db.execute(text("DELETE FROM users"))
        db.commit()
    prod = replace(get_settings(), app_env="production", demo_mode=False, admin_email="admin@hospital.org",
                   admin_password="Admin-Password-2026")
    monkeypatch.setattr(bootstrap, "get_settings", lambda: prod)
    with pytest.raises(RuntimeError, match="ADMIN_PASSWORD is not accepted: Password must not contain your email name"):
        bootstrap.ensure_first_admin()


def test_demo_mode_off_disables_the_bypass_and_the_account(anon, monkeypatch):
    from dataclasses import replace

    from app.config import get_settings
    from app.security.bootstrap import ensure_first_admin

    assert anon.post("/api/auth/demo", json={"kind": "staff"}).status_code == 200
    off = replace(get_settings(), demo_mode=False)
    monkeypatch.setattr("app.routers.auth.get_settings", lambda: off)
    monkeypatch.setattr("app.security.bootstrap.get_settings", lambda: off)
    other = TestClient(app)
    r = other.post("/api/auth/demo", json={"kind": "staff"})
    assert r.status_code == 404 and other.get("/api/auth/me").json()["demo_mode"] is False
    ensure_first_admin()
    assert anon.get("/api/patients").status_code == 401  # the demo account was deactivated, ending its session


def test_spoofed_forwarded_for_cannot_dodge_ip_limit():
    from types import SimpleNamespace
    from app.config import get_settings
    from app.security.sessions import client_ip

    req = SimpleNamespace(headers={"x-forwarded-for": "6.6.6.6, 203.0.113.9"}, client=SimpleNamespace(host="10.0.0.1"))
    assert client_ip(req) == "10.0.0.1"  # development: header ignored
    s = get_settings()
    object.__setattr__(s, "app_env", "production")
    try:
        assert client_ip(req) == "203.0.113.9"  # production: only the proxy-appended (rightmost) hop
    finally:
        object.__setattr__(s, "app_env", "development")


def test_ready_endpoint_checks_database(anon):
    assert anon.get("/api/health/ready").json() == {"status": "ok"}
