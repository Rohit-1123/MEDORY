"""Compliance hardening: soft delete + amendment history, retention-gated erasure, ABHA identifiers."""
from fastapi.testclient import TestClient
from sqlalchemy import text

from app.database import SessionLocal
from app.main import app
from tests.conftest import PATIENT, PDF

CONSULT = {"symptoms": "Fever", "diagnosis": "Viral infection"}


def add(c, pid, **extra):
    body = {"patient_id": pid, "record_type": "consultation", "record_date": "2026-09-01", "consultation": CONSULT, **extra}
    r = c.post("/api/records", json=body)
    assert r.status_code == 201, r.text
    return r.json()


def upload(c, pid, record_id=None, name="Scan"):
    data = {"patient_id": pid, "document_name": name, **({"record_id": record_id} if record_id else {})}
    r = c.post("/api/documents", data=data, files={"file": ("r.pdf", PDF, "application/pdf")})
    assert r.status_code == 201, r.text
    return r.json()


def count(sql: str) -> int:
    with SessionLocal() as db:
        return db.execute(text(sql)).scalar()


# ---- Soft delete & restore ------------------------------------------------------------------------
def test_deleted_record_is_hidden_everywhere_but_kept(client, patient, patient_client):
    pid = patient["patient_id"]
    rec = add(client, pid)
    upload(client, pid, record_id=rec["id"])
    assert client.delete(f"/api/records/{rec['id']}", params={"reason": "Entered on wrong patient"}).status_code == 204

    assert client.get(f"/api/records/{rec['id']}").json()["error"] == "RECORD_NOT_FOUND"
    assert client.get(f"/api/patients/{pid}/timeline").json()["items"] == []
    assert client.get(f"/api/patients/{pid}/documents").json() == []
    assert client.get(f"/api/patients/{pid}").json()["stats"]["visits"] == 0
    assert client.get("/api/records").json() == []
    me = patient_client(patient)
    assert me.get("/api/me/export").json()["records"] == []
    # ...but nothing was destroyed: the row, its file and the reason are kept for the retention period.
    assert count("SELECT COUNT(*) FROM medical_records WHERE deleted_at IS NOT NULL") == 1
    assert count("SELECT COUNT(*) FROM stored_objects") == 1


def test_admin_lists_and_restores_deleted_record_with_its_files(client, patient):
    pid = patient["patient_id"]
    rec = add(client, pid)
    upload(client, pid, record_id=rec["id"])
    client.delete(f"/api/records/{rec['id']}", params={"reason": "Duplicate"})

    items = client.get("/api/admin/deleted").json()
    assert len(items) == 1  # the file went with its record: listed once
    assert items[0]["kind"] == "record" and items[0]["reason"] == "Duplicate" and "Administrator" in items[0]["deleted_by"]

    assert client.post(f"/api/admin/deleted/record/{rec['id']}/restore").status_code == 204
    assert client.get(f"/api/records/{rec['id']}").status_code == 200
    assert len(client.get(f"/api/patients/{pid}/documents").json()) == 1
    assert client.get("/api/admin/deleted").json() == []
    actions = [v["action"] for v in client.get(f"/api/records/{rec['id']}/versions").json()]
    assert actions == ["restore", "delete"]


def test_deleting_a_file_is_soft_and_restorable(client, patient):
    pid = patient["patient_id"]
    doc = upload(client, pid)  # standalone: creates a "document" event
    assert client.delete(f"/api/documents/{doc['id']}").status_code == 204
    assert client.get(f"/api/patients/{pid}/documents").json() == []
    assert client.get(f"/api/patients/{pid}/timeline").json()["items"] == []  # empty event hidden too
    assert count("SELECT COUNT(*) FROM stored_objects") == 1  # the file itself is kept

    items = client.get("/api/admin/deleted").json()
    record_item = next(i for i in items if i["kind"] == "record")
    # The file was deleted first, on its own, so it's listed separately; it can't come back before its event.
    doc_item = next(i for i in items if i["kind"] == "document")
    assert client.post(f"/api/admin/deleted/document/{doc_item['id']}/restore").json()["error"] == "RECORD_DELETED"
    assert client.post(f"/api/admin/deleted/record/{record_item['id']}/restore").status_code == 204
    assert client.post(f"/api/admin/deleted/document/{doc_item['id']}/restore").status_code == 204
    assert len(client.get(f"/api/patients/{pid}/documents").json()) == 1


def test_only_admins_restore(client, staff_client, patient):
    rec = add(client, patient["patient_id"])
    client.delete(f"/api/records/{rec['id']}")
    doctor = staff_client("doctor")
    assert doctor.get("/api/admin/deleted").status_code == 403
    assert doctor.post(f"/api/admin/deleted/record/{rec['id']}/restore").status_code == 403


def test_deleted_records_never_reach_a_share(client, patient, patient_client):
    pid = patient["patient_id"]
    rec = add(client, pid)
    client.delete(f"/api/records/{rec['id']}")
    code = patient_client(patient).post("/api/me/shares", json={"record_types": ["consultation"]}).json()["code"]
    assert TestClient(app).post("/api/share/open", json={"code": code}).json()["records"] == []


# ---- Amendment history ----------------------------------------------------------------------------
def test_edits_keep_the_previous_version_with_reason(client, staff_client, patient):
    pid = patient["patient_id"]
    rec = add(client, pid)
    r = client.put(f"/api/records/{rec['id']}", json={
        "record_date": "2026-09-01", "consultation": {"symptoms": "Fever", "diagnosis": "Dengue"},
        "amend_reason": "Lab confirmed dengue",
    })
    assert r.status_code == 200 and r.json()["consultation"]["diagnosis"] == "Dengue"

    versions = client.get(f"/api/records/{rec['id']}/versions").json()
    assert len(versions) == 1
    v = versions[0]
    assert v["version"] == 1 and v["action"] == "update" and v["reason"] == "Lab confirmed dengue"
    assert v["snapshot"]["consultation"]["diagnosis"] == "Viral infection"  # what it said before
    assert v["by"] == "Administrator (admin)"
    # history is clinical data: same care-team rule as the record
    assert staff_client("doctor").get(f"/api/records/{rec['id']}/versions").status_code == 403
    # and it's encrypted at rest
    with SessionLocal() as db:
        raw = db.execute(text("SELECT snapshot FROM record_versions")).scalar()
    assert raw.startswith("enc1:") and "Viral" not in raw


def test_patient_sees_history_of_own_record(client, patient, patient_client):
    rec = add(client, patient["patient_id"])
    client.put(f"/api/records/{rec['id']}", json={"record_date": "2026-09-02", "consultation": CONSULT})
    assert len(patient_client(patient).get(f"/api/records/{rec['id']}/versions").json()) == 1


# ---- Retention-gated erasure ----------------------------------------------------------------------
def test_erasure_needs_a_valid_reason(client, patient):
    pid = patient["patient_id"]
    assert client.delete(f"/api/patients/{pid}").status_code == 422  # no reason
    assert client.delete(f"/api/patients/{pid}", params={"reason": "because"}).status_code == 422
    assert client.delete(f"/api/patients/{pid}", params={"reason": "legal_order"}).status_code == 422  # needs a note
    r = client.delete(f"/api/patients/{pid}", params={"reason": "retention_expired"})
    assert r.status_code == 409 and r.json()["error"] == "RETENTION_ACTIVE"
    info = client.get(f"/api/patients/{pid}/retention").json()
    assert info["expired"] is False and info["retention_years"] == 10
    assert client.delete(f"/api/patients/{pid}", params={"reason": "legal_order", "note": "Court order 12/2026"}).status_code == 204
    audit = client.get("/api/admin/audit", params={"action": "patient.delete"}).json()
    assert "reason=legal_order" in audit[0]["detail"] and "Court order" in audit[0]["detail"]


def test_retention_report_and_expired_erasure(client, patient):
    pid = patient["patient_id"]
    rec = add(client, pid)
    upload(client, pid, record_id=rec["id"])
    client.delete(f"/api/records/{rec['id']}")  # soft-deleted rows still count as activity, and are erased too
    assert client.get("/api/admin/retention").json()["patients"] == []
    with SessionLocal() as db:  # make everything 11 years old
        db.execute(text("UPDATE patients SET created_at = '2015-01-01', updated_at = '2015-01-01'"))
        db.execute(text("UPDATE medical_records SET updated_at = '2015-01-01', record_date = '2015-01-01'"))
        db.commit()
    report = client.get("/api/admin/retention").json()["patients"]
    assert [p["patient_id"] for p in report] == [pid] and report[0]["retention_until"] == "2025-01-01"

    assert client.delete(f"/api/patients/{pid}", params={"reason": "retention_expired"}).status_code == 204
    assert count("SELECT COUNT(*) FROM medical_records") == 0
    assert count("SELECT COUNT(*) FROM stored_objects") == 0  # including the soft-deleted record's file


def test_staff_cannot_erase(staff_client, patient):
    assert staff_client("doctor").delete(
        f"/api/patients/{patient['patient_id']}", params={"reason": "registered_in_error"}).status_code == 403


# ---- ABHA -----------------------------------------------------------------------------------------
def test_abha_is_normalised_encrypted_and_searchable(client, staff_client):
    desk = staff_client("receptionist")  # front desk registers ABHA: it's an identifier, not clinical data
    r = desk.post("/api/patients", json={**PATIENT, "consent_confirmed": True,
                                         "abha_number": "91 2345 6789 0123", "abha_address": " Rohit.Kumar@ABDM "})
    assert r.status_code == 201, r.text
    p = r.json()
    assert p["abha_number"] == "91-2345-6789-0123" and p["abha_address"] == "rohit.kumar@abdm"

    with SessionLocal() as db:
        raw_number, digest = db.execute(text("SELECT abha_number, abha_number_hash FROM patients")).one()
    assert raw_number.startswith("enc1:") and "2345" not in raw_number and len(digest) == 64

    for q in ("91234567890123", "91-2345-6789-0123", "rohit.kumar@abdm", "ROHIT.KUMAR@abdm"):
        items = client.get("/api/patients/search", params={"q": q}).json()["items"]
        assert [i["patient_id"] for i in items] == [p["patient_id"]], q


def test_abha_duplicates_and_validation(client):
    first = client.post("/api/patients", json={**PATIENT, "consent_confirmed": True, "abha_number": "91234567890123"}).json()
    dup = client.post("/api/patients", json={**PATIENT, "phone": "9000000001", "consent_confirmed": True,
                                             "abha_number": "91-2345-6789-0123"})
    assert dup.status_code == 409 and dup.json()["error"] == "ABHA_IN_USE" and first["patient_id"] in dup.json()["message"]

    second = client.post("/api/patients", json={**PATIENT, "phone": "9000000002", "consent_confirmed": True}).json()
    body = {**PATIENT, "abha_number": "91234567890123"}
    assert client.put(f"/api/patients/{second['patient_id']}", json=body).json()["error"] == "ABHA_IN_USE"
    # re-saving the same patient with its own ABHA is fine; clearing it frees the number
    assert client.put(f"/api/patients/{first['patient_id']}", json=body).status_code == 200
    assert client.put(f"/api/patients/{first['patient_id']}", json={**PATIENT, "abha_number": ""}).json()["abha_number"] is None
    assert client.put(f"/api/patients/{second['patient_id']}", json=body).status_code == 200

    for bad in ({"abha_number": "1234"}, {"abha_number": "91-2345-6789-012X"}, {"abha_address": "no-at-sign"},
                {"abha_address": "x@abdm"}):
        assert client.post("/api/patients", json={**PATIENT, "consent_confirmed": True, **bad}).status_code == 422, bad


def test_abha_never_leaves_through_a_share(client, patient_client):
    p = client.post("/api/patients", json={**PATIENT, "consent_confirmed": True, "abha_number": "91234567890123"}).json()
    code = patient_client(p).post("/api/me/shares", json={"record_types": ["consultation"]}).json()["code"]
    view = TestClient(app).post("/api/share/open", json={"code": code}).json()
    assert "2345" not in str(view)

