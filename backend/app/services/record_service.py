from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.errors import bad_request, not_found
from app.models import (
    Admission, Consultation, Document, LabReport, MedicalRecord, Medicine, Prescription, RecordVersion,
)
from app.repositories import record_repo
from app.schemas.record import (
    DETAIL_TYPES, DashboardStats, RecordCreate, RecordOut, RecordUpdate, TimelineItem, TimelinePage,
)
from app.services import patient_service
from app.utils.dates import local_today, today_bounds_utc, utcnow

DEFAULT_TITLES = {
    "consultation": "Consultation",
    "prescription": "Prescription",
    "lab_report": "Lab Report",
    "admission": "Hospital Admission",
    "document": "Document",
}

FILTER_TYPES = {
    "visits": ["consultation"],
    "prescriptions": ["prescription"],
    "reports": ["lab_report"],
    "admissions": ["admission"],
    "documents": ["document"],
}


# ---- building detail rows ---------------------------------------------------------------------

def _attach_details(record: MedicalRecord, payload: RecordCreate | RecordUpdate) -> None:
    rtype = record.record_type
    if rtype == "consultation" and payload.consultation:
        record.consultation = Consultation(**payload.consultation.model_dump())
    elif rtype == "prescription" and payload.prescription:
        record.prescription = Prescription(
            doctor_name=record.doctor_name,
            notes=payload.prescription.notes,
            medicines=[Medicine(**m.model_dump()) for m in payload.prescription.medicines],
        )
    elif rtype == "lab_report" and payload.lab_report:
        data = payload.lab_report.model_dump()
        data["results"] = [r for r in data["results"]]
        record.lab_report = LabReport(**data)
    elif rtype == "admission" and payload.admission:
        record.admission = Admission(
            **payload.admission.model_dump(), department=record.department, doctor_name=record.doctor_name
        )


def _default_title(rtype: str, payload: RecordCreate | RecordUpdate) -> str:
    if payload.title:
        return payload.title
    if rtype == "lab_report" and payload.lab_report and payload.lab_report.test_name:
        return payload.lab_report.test_name
    return DEFAULT_TITLES[rtype]


# ---- CRUD -------------------------------------------------------------------------------------

def create_record(db: Session, payload: RecordCreate) -> MedicalRecord:
    patient = patient_service.get_or_404(db, payload.patient_id)
    record = MedicalRecord(
        patient_id=patient.patient_id,
        record_type=payload.record_type,
        title=_default_title(payload.record_type, payload),
        record_date=payload.record_date,
        doctor_name=payload.doctor_name,
        department=payload.department,
        description=payload.description,
    )
    _attach_details(record, payload)
    db.add(record)
    db.commit()
    return get_or_404(db, record.id)


def get_or_404(db: Session, record_id: int) -> MedicalRecord:
    record = record_repo.get(db, record_id)
    if record is None:
        raise not_found("RECORD_NOT_FOUND", "That record does not exist or was deleted.")
    return record


def to_out(db: Session, record: MedicalRecord) -> RecordOut:
    out = RecordOut.model_validate(record, from_attributes=True)
    out.patient_name = record.patient.full_name if record.patient else None
    return out


def _save_version(db: Session, record: MedicalRecord, action: str, by: str, reason: str | None) -> None:
    """Keep the record exactly as it was before this change (amendment history)."""
    latest = db.scalar(select(func.max(RecordVersion.version)).where(RecordVersion.record_id == record.id)) or 0
    db.add(RecordVersion(
        record_id=record.id, version=latest + 1, action=action, by=by[:200], reason=(reason or "").strip() or None,
        snapshot=RecordOut.model_validate(record, from_attributes=True).model_dump(mode="json"), at=utcnow(),
    ))


def versions(db: Session, record_id: int) -> list[RecordVersion]:
    return list(db.scalars(
        select(RecordVersion).where(RecordVersion.record_id == record_id).order_by(RecordVersion.version.desc())
    ))


def update_record(db: Session, record_id: int, payload: RecordUpdate, by: str = "system") -> MedicalRecord:
    record = get_or_404(db, record_id)
    _save_version(db, record, "update", by, payload.amend_reason)
    rtype = record.record_type
    if rtype in DETAIL_TYPES and getattr(payload, rtype) is None:
        raise bad_request("VALIDATION_ERROR", f"Missing '{rtype}' details.")

    record.updated_at = utcnow()  # explicit: editing only the detail row wouldn't touch it, and retention counts from it
    record.record_date = payload.record_date
    record.doctor_name = payload.doctor_name
    record.department = payload.department
    record.description = payload.description
    record.title = _default_title(rtype, payload)

    # Replace the detail row wholesale: simple, and keeps child rows (medicines) consistent.
    for attr in DETAIL_TYPES:
        if attr == rtype and getattr(record, attr) is not None:
            setattr(record, attr, None)
    db.flush()
    _attach_details(record, payload)
    db.commit()
    return get_or_404(db, record_id)


def delete_record(db: Session, record_id: int, by: str = "system", reason: str | None = None) -> None:
    """Soft delete: hidden everywhere, kept for the retention period, restorable by an administrator."""
    record = get_or_404(db, record_id)
    _save_version(db, record, "delete", by, reason)
    now = utcnow()
    record.deleted_at, record.deleted_by, record.delete_reason = now, by[:200], (reason or "").strip() or None
    for doc in record.documents:  # its files go with it (same timestamp, so a restore brings them back)
        if doc.deleted_at is None:
            doc.deleted_at, doc.deleted_by = now, by[:200]
    db.commit()


def restore_record(db: Session, record_id: int, by: str) -> MedicalRecord:
    record = db.scalar(
        select(MedicalRecord).where(MedicalRecord.id == record_id, MedicalRecord.deleted_at.isnot(None))
        .execution_options(include_deleted=True)
    )
    if record is None:
        raise not_found("RECORD_NOT_FOUND", "No deleted record with that id.")
    docs = db.scalars(
        select(Document).where(Document.record_id == record.id, Document.deleted_at == record.deleted_at)
        .execution_options(include_deleted=True)
    )
    for doc in docs:
        doc.deleted_at, doc.deleted_by = None, None
    record.deleted_at, record.deleted_by, record.delete_reason = None, None, None
    db.flush()
    _save_version(db, get_or_404(db, record.id), "restore", by, None)
    db.commit()
    return get_or_404(db, record.id)


# ---- timeline / summaries --------------------------------------------------------------------

def _summary(record: MedicalRecord) -> str | None:
    t = record.record_type
    if t == "consultation" and record.consultation:
        c = record.consultation
        return c.diagnosis or c.symptoms
    if t == "prescription" and record.prescription:
        meds = record.prescription.medicines
        text = ", ".join(f"{m.name} {m.dosage}".strip() for m in meds[:3])
        return text + (f" +{len(meds) - 3} more" if len(meds) > 3 else "")
    if t == "lab_report" and record.lab_report:
        return record.lab_report.test_name or record.lab_report.laboratory_name
    if t == "admission" and record.admission:
        return record.admission.diagnosis or record.admission.reason
    if t == "document":
        return record.description
    return None


def to_timeline_item(record: MedicalRecord, patient_name: str | None = None) -> TimelineItem:
    return TimelineItem(
        id=record.id, patient_id=record.patient_id, patient_name=patient_name, record_type=record.record_type,
        title=record.title, record_date=record.record_date, doctor_name=record.doctor_name,
        department=record.department, summary=_summary(record),
        medicine_count=len(record.prescription.medicines) if record.prescription else 0,
        document_count=len(record.documents), created_at=record.created_at,
    )


def timeline(db: Session, patient_id: str, filter_key: str | None, page: int, limit: int) -> TimelinePage:
    patient = patient_service.get_or_404(db, patient_id)
    key = (filter_key or "all").lower()
    has_diagnosis = key == "diagnoses"
    types = ["consultation", "admission"] if has_diagnosis else FILTER_TYPES.get(key)
    if key not in {"all", "diagnoses", *FILTER_TYPES}:
        raise bad_request("INVALID_FILTER", f"Unknown timeline filter '{filter_key}'.")

    stmt = record_repo.timeline_query(patient.patient_id, types, has_diagnosis)
    rows, has_more = record_repo.page(db, stmt, page, limit)
    return TimelinePage(
        items=[to_timeline_item(r, patient.full_name) for r in rows], page=page, limit=limit, has_more=has_more
    )


def recent_records(db: Session, limit: int, visible=None) -> list[TimelineItem]:
    return [to_timeline_item(r, name) for r, name in record_repo.recent_created(db, limit, visible)]


def dashboard(db: Session, visible=None) -> DashboardStats:
    from sqlalchemy import func, select

    from app.models import Patient

    start, end = today_bounds_utc()
    total = db.scalar(select(func.count()).select_from(Patient)) or 0
    new_today = db.scalar(
        select(func.count()).select_from(Patient).where(Patient.created_at >= start, Patient.created_at < end)
    ) or 0
    count = lambda *types: record_repo.count_created_between(db, start, end, types or None)  # noqa: E731
    return DashboardStats(
        total_patients=total,
        new_patients_today=new_today,
        records_today=count(),
        visits_today=count("consultation"),
        reports_today=count("lab_report", "document"),
        admissions_today=count("admission"),
        recent_activity=recent_records(db, 8, visible),
    )


__all__ = ["local_today"]
