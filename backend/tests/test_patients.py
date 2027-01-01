import re

from tests.conftest import PATIENT


def test_health(client):
    assert client.get("/api/health").json() == {"status": "ok"}


def test_create_patient_generates_sequential_ids(client, make_patient):
    a = make_patient()
    b = make_patient(full_name="Ananya Sharma", phone="9000000001")
    assert re.fullmatch(r"MED-\d{4}-\d{6}", a["patient_id"])
    assert a["patient_id"].endswith("000001") and b["patient_id"].endswith("000002")
    assert a["phone"] == "9876543210"  # normalised
    assert make_patient(allergies="  ", phone="9000000009")["allergies"] is None  # blank -> null


def test_patient_ids_are_never_reused(client, make_patient):
    first = make_patient()
    assert client.delete(f"/api/patients/{first['patient_id']}?reason=registered_in_error").status_code == 204
    second = make_patient()
    assert second["patient_id"] != first["patient_id"]


def test_validation_errors_use_standard_format(client):
    r = client.post("/api/patients", json={**PATIENT, "phone": "abc", "blood_group": "Z+"})
    assert r.status_code == 422
    body = r.json()
    assert body["error"] == "VALIDATION_ERROR" and body["message"] and body["details"]
    r = client.post("/api/patients", json={**PATIENT, "date_of_birth": "2999-01-01"})
    assert r.status_code == 422


def test_get_update_patient_cannot_change_id(client, patient):
    pid = patient["patient_id"]
    detail = client.get(f"/api/patients/{pid}").json()
    assert detail["stats"] == {"visits": 0, "reports": 0, "prescriptions": 0, "admissions": 0, "documents": 0}
    r = client.put(f"/api/patients/{pid}", json={**PATIENT, "phone": "+919999999999", "patient_id": "MED-1-1"})
    assert r.status_code == 200
    assert r.json()["patient_id"] == pid and r.json()["phone"] == "+919999999999"


def test_patient_not_found_format(client):
    r = client.get("/api/patients/MED-2026-999999")
    assert r.status_code == 404
    assert r.json()["error"] == "PATIENT_NOT_FOUND"


def test_search_modes(client, make_patient):
    rohit = make_patient()
    sharma = make_patient(full_name="Rohit Sharma", phone="9123456780")
    make_patient(full_name="Ananya Iyer", phone="9000011111")

    def ids(q):
        return [p["patient_id"] for p in client.get("/api/patients/search", params={"q": q}).json()["items"]]

    assert set(ids("roh")) == {rohit["patient_id"], sharma["patient_id"]}
    assert ids("ROHIT KUMAR") == [rohit["patient_id"]]  # case-insensitive
    assert ids(rohit["patient_id"]) == [rohit["patient_id"]]  # exact id
    assert ids(rohit["patient_id"][-7:]) == [rohit["patient_id"]]  # partial id
    assert ids(f"med-{rohit['patient_id'][4:8]}-1")[0] == rohit["patient_id"]  # un-padded id resolves to canonical form
    assert ids("9123456780") == [sharma["patient_id"]]  # phone
    assert ids("zzzz") == []
    assert len(ids("")) == 3  # empty query lists recent patients
    assert ids("100%") == []  # LIKE wildcards are escaped


def test_search_result_identifies_duplicates(client, make_patient):
    make_patient()
    make_patient(phone="9000000002", date_of_birth="1990-01-01")
    items = client.get("/api/patients/search", params={"q": "Rohit Kumar"}).json()["items"]
    assert len(items) == 2
    assert {"patient_id", "age", "phone", "last_visit"} <= items[0].keys()


def test_dashboard_stats_are_live(client, patient):
    before = client.get("/api/dashboard/stats").json()
    assert before["total_patients"] == 1 and before["new_patients_today"] == 1 and before["visits_today"] == 0
    client.post("/api/records", json={
        "patient_id": patient["patient_id"], "record_type": "consultation", "record_date": "2026-01-05",
        "consultation": {"symptoms": "Cough"},
    })
    after = client.get("/api/dashboard/stats").json()
    assert after["visits_today"] == 1 and after["records_today"] == 1
    assert after["recent_activity"][0]["patient_name"] == "Rohit Kumar"


def test_nfc_endpoint_is_reserved(client):
    assert client.post("/api/nfc/resolve", json={"identifier": "x"}).status_code == 501


def test_unknown_api_route_is_json(client):
    r = client.get("/api/nope")
    assert r.status_code == 404 and r.json()["error"] == "NOT_FOUND"
