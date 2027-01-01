import pytest

CONSULT = {"symptoms": "Fever, cough", "diagnosis": "Viral infection", "clinical_notes": "3 days", "follow_up": "5 days"}


def add(client, pid, rtype, date, **extra):
    body = {"patient_id": pid, "record_type": rtype, "record_date": date, "doctor_name": "Dr. Sharma",
            "department": "General Medicine", **extra}
    r = client.post("/api/records", json=body)
    assert r.status_code == 201, r.text
    return r.json()


def test_consultation_roundtrip_and_edit(client, patient):
    pid = patient["patient_id"]
    rec = add(client, pid, "consultation", "2026-09-29", consultation=CONSULT)
    assert rec["title"] == "Consultation" and rec["consultation"]["diagnosis"] == "Viral infection"

    r = client.put(f"/api/records/{rec['id']}", json={
        "record_date": "2026-09-28", "doctor_name": "Dr. Rao", "consultation": {**CONSULT, "diagnosis": "Flu"}})
    assert r.status_code == 200
    assert r.json()["consultation"]["diagnosis"] == "Flu" and r.json()["doctor_name"] == "Dr. Rao"
    assert client.get(f"/api/patients/{pid}").json()["stats"]["visits"] == 1


def test_prescription_with_multiple_medicines(client, patient):
    pid = patient["patient_id"]
    meds = [
        {"name": "Paracetamol", "dosage": "500 mg", "frequency": "Twice daily", "duration": "5 days", "instructions": "After food"},
        {"name": "Cetirizine", "dosage": "10 mg", "frequency": "Once daily", "duration": "5 days", "instructions": "At night"},
    ]
    r = client.post("/api/prescriptions", json={
        "patient_id": pid, "record_date": "2026-09-29", "doctor_name": "Dr. Sharma", "prescription": {"medicines": meds}})
    assert r.status_code == 201
    rec = r.json()
    assert [m["name"] for m in rec["prescription"]["medicines"]] == ["Paracetamol", "Cetirizine"]
    assert client.get(f"/api/prescriptions/{rec['id']}").json()["id"] == rec["id"]

    # editing replaces medicines cleanly
    r = client.put(f"/api/records/{rec['id']}", json={"record_date": "2026-09-29", "prescription": {"medicines": meds[:1]}})
    assert len(r.json()["prescription"]["medicines"]) == 1


@pytest.mark.parametrize("bad", [
    {"medicines": []},
    {"medicines": [{"name": "X", "dosage": ""}]},
    {"medicines": [{"name": "X", "dosage": "1", "duration": "forever and ever"}]},
])
def test_prescription_validation(client, patient, bad):
    r = client.post("/api/records", json={
        "patient_id": patient["patient_id"], "record_type": "prescription", "record_date": "2026-09-29", "prescription": bad})
    assert r.status_code == 422 and r.json()["error"] == "VALIDATION_ERROR"


def test_record_requires_matching_details_and_valid_date(client, patient):
    pid = patient["patient_id"]
    base = {"patient_id": pid, "record_type": "lab_report", "record_date": "2026-09-01"}
    assert client.post("/api/records", json=base).status_code == 422
    assert client.post("/api/records", json={**base, "record_type": "consultation", "record_date": "2999-01-01",
                                             "consultation": CONSULT}).status_code == 422
    assert client.post("/api/records", json={**base, "patient_id": "MED-2026-424242",
                                             "lab_report": {}}).status_code == 404


def test_lab_report_and_admission(client, patient):
    pid = patient["patient_id"]
    lab = add(client, pid, "lab_report", "2026-09-21", title="Blood Report", lab_report={
        "laboratory_name": "ABC Diagnostics", "test_name": "Complete Blood Count",
        "results": [{"name": "Hemoglobin", "value": "13.8 g/dL"}, {"name": "WBC", "value": "7,200 /µL"}]})
    assert lab["title"] == "Blood Report" and len(lab["lab_report"]["results"]) == 2
    adm = add(client, pid, "admission", "2026-08-12", admission={
        "admission_date": "2026-08-12", "discharge_date": "2026-08-16", "reason": "Respiratory", "diagnosis": "Asthma exacerbation"})
    assert adm["admission"]["department"] == "General Medicine"
    bad = client.post("/api/records", json={"patient_id": pid, "record_type": "admission", "record_date": "2026-08-12",
                                            "admission": {"admission_date": "2026-08-12", "discharge_date": "2026-08-01"}})
    assert bad.status_code == 422


def test_timeline_order_same_date_and_pagination(client, patient):
    pid = patient["patient_id"]
    ids = [add(client, pid, "consultation", "2026-09-10", consultation={"symptoms": f"s{i}"})["id"] for i in range(3)]
    old = add(client, pid, "consultation", "2026-01-01", consultation={"symptoms": "old"})["id"]
    new = add(client, pid, "consultation", "2026-09-29", consultation={"symptoms": "new"})["id"]

    full = client.get(f"/api/patients/{pid}/timeline").json()
    assert [i["id"] for i in full["items"]] == [new, *reversed(ids), old]  # date desc, then created_at desc
    assert full["has_more"] is False

    p1 = client.get(f"/api/patients/{pid}/timeline", params={"limit": 2, "page": 1}).json()
    p3 = client.get(f"/api/patients/{pid}/timeline", params={"limit": 2, "page": 3}).json()
    assert p1["has_more"] is True and len(p1["items"]) == 2
    assert p3["has_more"] is False and [i["id"] for i in p3["items"]] == [old]


def test_timeline_filters(client, patient):
    pid = patient["patient_id"]
    add(client, pid, "consultation", "2026-09-01", consultation=CONSULT)
    add(client, pid, "consultation", "2026-09-02", consultation={"symptoms": "Headache"})  # no diagnosis
    add(client, pid, "prescription", "2026-09-03", prescription={"medicines": [{"name": "A", "dosage": "1"}]})
    add(client, pid, "lab_report", "2026-09-04", lab_report={"test_name": "CBC"})
    add(client, pid, "admission", "2026-09-05", admission={"admission_date": "2026-09-05", "diagnosis": "Asthma"})

    def types(f):
        return sorted(i["record_type"] for i in client.get(f"/api/patients/{pid}/timeline", params={"filter": f}).json()["items"])

    assert len(types("all")) == 5
    assert types("visits") == ["consultation"] * 2
    assert types("prescriptions") == ["prescription"]
    assert types("reports") == ["lab_report"]
    assert types("admissions") == ["admission"]
    assert types("diagnoses") == ["admission", "consultation"]
    assert types("documents") == []
    assert client.get(f"/api/patients/{pid}/timeline", params={"filter": "bogus"}).status_code == 400


def test_delete_record_and_cascade_with_patient(client, patient):
    pid = patient["patient_id"]
    rec = add(client, pid, "consultation", "2026-09-01", consultation=CONSULT)
    assert client.delete(f"/api/records/{rec['id']}").status_code == 204
    assert client.get(f"/api/records/{rec['id']}").json()["error"] == "RECORD_NOT_FOUND"
    add(client, pid, "consultation", "2026-09-01", consultation=CONSULT)
    assert client.delete(f"/api/patients/{pid}?reason=registered_in_error").status_code == 204
    assert client.get("/api/records").json() == []
