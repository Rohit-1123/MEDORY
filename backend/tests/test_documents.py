from tests.conftest import PDF, PNG


def upload(client, pid, content=PDF, filename="cbc.pdf", mime="application/pdf", **form):
    data = {"patient_id": pid, "document_name": "CBC report", "document_type": "lab_report", **form}
    return client.post("/api/documents", data=data, files={"file": (filename, content, mime)})


def test_upload_pdf_view_download_delete(client, patient):
    pid = patient["patient_id"]
    r = upload(client, pid, record_date="2026-09-21")
    assert r.status_code == 201, r.text
    doc = r.json()
    assert doc["mime_type"] == "application/pdf" and doc["record_id"]
    assert "storage_key" not in doc

    # a standalone upload shows up in the timeline as a document event
    items = client.get(f"/api/patients/{pid}/timeline", params={"filter": "documents"}).json()["items"]
    assert [i["title"] for i in items] == ["CBC report"]

    access = client.get(f"/api/documents/{doc['id']}").json()
    view = client.get(access["view_url"])
    assert view.status_code == 200 and view.content == PDF and view.headers["content-type"] == "application/pdf"
    assert view.headers["content-disposition"].startswith("inline")
    assert client.get(access["download_url"]).headers["content-disposition"].startswith("attachment")

    assert len(client.get(f"/api/patients/{pid}/documents").json()) == 1
    assert client.delete(f"/api/documents/{doc['id']}").status_code == 204
    assert client.get(f"/api/documents/{doc['id']}").status_code == 404
    # the now-empty standalone document event disappears too
    assert client.get(f"/api/patients/{pid}/timeline").json()["items"] == []


def test_attach_to_lab_report_record(client, patient):
    pid = patient["patient_id"]
    rec = client.post("/api/records", json={"patient_id": pid, "record_type": "lab_report",
                                            "record_date": "2026-09-21", "lab_report": {"test_name": "CBC"}}).json()
    doc = upload(client, pid, PNG, "scan.png", "image/png", record_id=rec["id"]).json()
    assert doc["record_id"] == rec["id"]
    assert client.get(f"/api/records/{rec['id']}").json()["documents"][0]["mime_type"] == "image/png"
    assert client.get(f"/api/patients/{pid}").json()["stats"]["documents"] == 1


def test_rejects_bad_uploads(client, patient):
    pid = patient["patient_id"]
    assert upload(client, pid, b"MZ\x90\x00 not a doc", "evil.pdf", "application/pdf").json()["error"] == "UNSUPPORTED_FILE_TYPE"
    assert upload(client, pid, PNG, "x.pdf", "application/pdf").json()["error"] == "FILE_TYPE_MISMATCH"
    assert upload(client, pid, b"", "empty.pdf").json()["error"] == "EMPTY_FILE"
    big = upload(client, pid, PDF + b"0" * (1024 * 1024 + 1))  # limit is 1 MB in tests
    assert big.status_code == 413 and big.json()["error"] == "FILE_TOO_LARGE"
    assert upload(client, pid, document_type="nonsense").status_code == 400
    assert upload(client, "MED-2026-424242").status_code == 404
    assert client.get(f"/api/patients/{pid}/documents").json() == []


def test_storage_key_ignores_client_path(client, patient, tmp_path):
    from app.database import SessionLocal
    from app.models import Document

    doc = upload(client, patient["patient_id"], filename="../../etc/passwd.pdf").json()
    assert doc["original_filename"] == "passwd.pdf"
    with SessionLocal() as db:
        key = db.get(Document, doc["id"]).storage_key
    assert key.startswith(f"patients/{patient['patient_id']}/") and ".." not in key


def test_cannot_attach_to_other_patients_record(client, patient, make_patient):
    other = make_patient(full_name="Someone Else", phone="9111111111")
    rec = client.post("/api/records", json={"patient_id": other["patient_id"], "record_type": "lab_report",
                                            "record_date": "2026-09-21", "lab_report": {}}).json()
    r = upload(client, patient["patient_id"], record_id=rec["id"])
    assert r.status_code == 404
