"""Patient rights: consent ledger, share codes for outside clinicians, transparency (who saw my record)."""
from fastapi.testclient import TestClient
from sqlalchemy import text

from app.database import SessionLocal
from app.main import app
from tests.conftest import PATIENT, PDF


def add(c, pid, rtype, **body):
    r = c.post("/api/records", json={"patient_id": pid, "record_type": rtype, "record_date": "2026-09-01", **body})
    assert r.status_code == 201, r.text
    return r.json()


def share(me, **body):
    r = me.post("/api/me/shares", json={"record_types": ["lab_report"], "hours": 24, **body})
    assert r.status_code == 201, r.text
    return r.json()


def open_share(code):
    return TestClient(app).post("/api/share/open", json={"code": code})


# ---- Consent ledger -------------------------------------------------------------------------------
def test_registration_records_treatment_consent(client, patient):
    data = client.get(f"/api/patients/{patient['patient_id']}/consents").json()
    treatment = next(c for c in data["current"] if c["purpose"] == "treatment")
    assert treatment["granted"] is True and "Confirmed at registration by Administrator" in treatment["by"]
    sharing = next(c for c in data["current"] if c["purpose"] == "external_sharing")
    assert sharing["granted"] is False and sharing["at"] is None
    assert data["history"][0]["notice_version"] == "2026-10"


def test_patient_can_withdraw_and_regrant(patient, patient_client):
    me = patient_client(patient)
    r = me.post("/api/me/consents", json={"purpose": "external_sharing", "action": "grant"}).json()
    assert next(c for c in r["current"] if c["purpose"] == "external_sharing")["granted"] is True
    r = me.post("/api/me/consents", json={"purpose": "external_sharing", "action": "withdraw"}).json()
    assert next(c for c in r["current"] if c["purpose"] == "external_sharing")["granted"] is False
    assert [e["action"] for e in r["history"][:2]] == ["withdraw", "grant"]  # newest first, nothing overwritten
    assert me.post("/api/me/consents", json={"purpose": "marketing", "action": "grant"}).status_code == 422


def test_staff_records_consent_given_on_paper(staff_client, patient):
    desk = staff_client("receptionist")
    r = desk.post(f"/api/patients/{patient['patient_id']}/consents", json={"purpose": "external_sharing", "action": "grant"})
    assert r.status_code == 200
    assert "Recorded by Receptionist (receptionist)" in r.json()["history"][0]["actor_label"]


def test_patients_only_see_their_own_consents(make_patient, patient, patient_client):
    other = make_patient(phone="9000000001")
    me = patient_client(patient)
    assert me.get(f"/api/patients/{other['patient_id']}/consents").status_code == 404
    assert me.post(f"/api/patients/{patient['patient_id']}/consents",
                   json={"purpose": "treatment", "action": "withdraw"}).status_code == 404  # read-only for patients


def test_staff_cannot_use_patient_endpoints(client):
    assert client.get("/api/me/consents").status_code == 403
    assert client.post("/api/me/shares", json={"record_types": ["lab_report"]}).status_code == 403


# ---- Share codes ----------------------------------------------------------------------------------
def test_share_shows_only_chosen_records_and_no_contact_details(client, patient, patient_client):
    pid = patient["patient_id"]
    add(client, pid, "lab_report", title="Blood", lab_report={"test_name": "CBC", "results": [{"name": "Hb", "value": "13"}]})
    add(client, pid, "consultation", consultation={"symptoms": "Anxiety", "diagnosis": "Private matter"})
    me = patient_client(patient)
    created = share(me, recipient="Dr. Mehta, City Clinic")
    code = created["code"]
    assert len(code) == 14 and created["share"]["record_types"] == ["lab_report"]

    view = open_share(code).json()
    assert [r["record_type"] for r in view["records"]] == ["lab_report"]
    assert view["records"][0]["lab_report"]["results"][0]["value"] == "13"
    assert view["patient"]["allergies"] == "Penicillin"
    assert "phone" not in view["patient"] and "address" not in view["patient"] and "patient_id" not in view["patient"]
    assert "Private matter" not in str(view)
    assert pid not in str(view)  # no hospital identifiers anywhere in the shared view

    # The code is never stored, only a keyed hash of it.
    with SessionLocal() as db:
        stored = db.execute(text("SELECT code_hash, recipient FROM share_links")).one()
    assert code.replace("-", "") not in stored[0] and stored[1].startswith("enc1:")

    # Sharing counts as external-sharing consent, and the patient sees who opened it.
    consents = me.get("/api/me/consents").json()["current"]
    assert next(c for c in consents if c["purpose"] == "external_sharing")["granted"] is True
    assert me.get("/api/me/shares").json()[0]["open_count"] == 1
    log = me.get("/api/me/access-log").json()
    assert log[0]["action"] == "share.open" and log[0]["who"] == "Shared with Dr. Mehta, City Clinic"


def test_share_code_is_forgiving_about_format(patient, patient_client):
    code = share(patient_client(patient))["code"]
    assert open_share(code.replace("-", "").lower()).status_code == 200


def test_revoke_expire_and_withdraw_end_shares(patient, patient_client):
    me = patient_client(patient)
    a, b, c = share(me), share(me), share(me)

    assert me.delete(f"/api/me/shares/{a['share']['id']}").status_code == 204
    assert open_share(a["code"]).json()["error"] == "SHARE_NOT_FOUND"

    with SessionLocal() as db:
        db.execute(text("UPDATE share_links SET expires_at = '2000-01-01 00:00:00' WHERE id = :i"), {"i": b["share"]["id"]})
        db.commit()
    assert open_share(b["code"]).status_code == 404

    assert open_share(c["code"]).status_code == 200
    me.post("/api/me/consents", json={"purpose": "external_sharing", "action": "withdraw"})
    assert open_share(c["code"]).status_code == 404  # withdrawing consent ends every share at once
    assert me.get("/api/me/shares").json() == []


def test_share_validation(patient, patient_client):
    me = patient_client(patient)
    assert me.post("/api/me/shares", json={"record_types": ["lab_report"], "hours": 1000}).status_code == 422
    assert me.post("/api/me/shares", json={"record_types": ["everything"]}).status_code == 422
    assert me.post("/api/me/shares", json={"record_types": []}).status_code == 422


def test_share_documents_in_scope_only(client, patient, patient_client):
    pid = patient["patient_id"]
    lab = add(client, pid, "lab_report", lab_report={"test_name": "CBC"})
    files = {"file": ("r.pdf", PDF, "application/pdf")}
    in_scope = client.post("/api/documents", data={"patient_id": pid, "document_name": "CBC scan", "record_id": lab["id"]},
                           files=files).json()
    out_scope = client.post("/api/documents", data={"patient_id": pid, "document_name": "Other"}, files=files).json()
    code = share(patient_client(patient))["code"]

    anon = TestClient(app)
    r = anon.post("/api/share/document", json={"code": code, "document_id": in_scope["id"]})
    assert r.status_code == 200 and r.content == PDF
    assert anon.post("/api/share/document", json={"code": code, "document_id": out_scope["id"]}).status_code == 404


def test_wrong_codes_are_audited_and_throttled():
    anon = TestClient(app)
    statuses = [anon.post("/api/share/open", json={"code": "AAAA-BBBB-CCCC"}).status_code for _ in range(6)]
    assert statuses[:5] == [404] * 5 and statuses[5] == 429  # MAX_FAILED_LOGINS wrong codes, then locked out
    with SessionLocal() as db:
        failures = db.execute(text("SELECT COUNT(*) FROM audit_logs WHERE action='share.open' AND NOT success")).scalar()
    assert failures == 5


def test_reading_a_share_with_many_files_is_not_throttled(client, patient, patient_client):
    pid = patient["patient_id"]
    lab = add(client, pid, "lab_report", lab_report={"test_name": "CBC"})
    doc = client.post("/api/documents", data={"patient_id": pid, "document_name": "Scan", "record_id": lab["id"]},
                      files={"file": ("r.pdf", PDF, "application/pdf")}).json()
    code = share(patient_client(patient))["code"]
    anon = TestClient(app)
    for _ in range(30):  # opening the record and its files repeatedly is normal use
        assert anon.post("/api/share/document", json={"code": code, "document_id": doc["id"]}).status_code == 200


def test_deleting_a_patient_removes_their_grants_consents_and_shares(client, patient, patient_client):
    pid = patient["patient_id"]
    code = share(patient_client(patient))["code"]
    assert client.delete(f"/api/patients/{pid}?reason=registered_in_error").status_code == 204
    with SessionLocal() as db:
        left = [db.execute(text(f"SELECT COUNT(*) FROM {t}")).scalar() for t in ("access_grants", "consent_events", "share_links")]
    assert left == [0, 0, 0]
    assert open_share(code).status_code == 404  # not a server error


# ---- Transparency ---------------------------------------------------------------------------------
def test_patient_sees_who_viewed_their_record(client, staff_client, patient, patient_client):
    pid = patient["patient_id"]
    doctor = staff_client("doctor")
    doctor.post(f"/api/patients/{pid}/break-glass", json={"reason": "Collapsed in the waiting area"})
    doctor.get(f"/api/patients/{pid}/timeline")
    me = patient_client(patient)

    log = me.get("/api/me/access-log").json()
    assert "ip" not in log[0]
    by_action = {e["action"]: e for e in log}
    assert by_action["timeline.view"]["who"] == "Doctor" and by_action["timeline.view"]["role"] == "doctor"
    assert by_action["access.break_glass"]["emergency"] is True
    assert by_action["patient.create"]["who"] == "Administrator"
    assert any(e["who"] == "You" for e in log)  # their own sign-in

    team = me.get("/api/me/care-team").json()
    assert {(m["name"], m["kind"]) for m in team} == {("Administrator", "care"), ("Doctor", "emergency")}


def test_access_log_pagination(client, patient, patient_client):
    pid = patient["patient_id"]
    for _ in range(3):
        client.get(f"/api/patients/{pid}")
    me = patient_client(patient)
    first = me.get("/api/me/access-log").json()
    older = me.get("/api/me/access-log", params={"before_id": first[1]["id"]}).json()
    assert [e["id"] for e in older] == [e["id"] for e in first[2:]]


def test_export_includes_consents_shares_and_access_log(patient, patient_client):
    me = patient_client(patient)
    share(me, recipient="Dr. Mehta")
    data = me.get("/api/me/export").json()
    assert {c["purpose"] for c in data["consents"]} == {"treatment", "external_sharing"}
    assert data["active_shares"][0]["recipient"] == "Dr. Mehta"
    assert any(e["action"] == "share.create" for e in data["access_log"])


def test_receptionist_registration_still_records_consent(staff_client):
    desk = staff_client("receptionist")
    pid = desk.post("/api/patients", json={**PATIENT, "consent_confirmed": True}).json()["patient_id"]
    current = desk.get(f"/api/patients/{pid}/consents").json()["current"]
    assert next(c for c in current if c["purpose"] == "treatment")["granted"] is True

