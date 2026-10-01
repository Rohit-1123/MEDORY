import logging
import re

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.errors import not_found
from app.models import Patient
from app.repositories import patient_repo
from app.utils.dates import utcnow
from app.schemas.patient import (
    PatientCreate,
    PatientDetail,
    PatientOut,
    PatientPage,
    PatientStats,
    PatientSummary,
    PatientWrite,
)
from app.storage import get_storage
from app.utils.dates import age_from, local_today

log = logging.getLogger("medory.patients")

_ID_RE = re.compile(r"^MED-?(\d{4})-?(\d{1,6})$", re.IGNORECASE)


def canonical_patient_id(raw: str) -> str | None:
    """'med-2026-1245' -> 'MED-2026-001245'. Returns None when raw isn't ID-shaped."""
    m = _ID_RE.match(raw.strip())
    return f"MED-{m.group(1)}-{int(m.group(2)):06d}" if m else None


def _to_out(p: Patient) -> PatientOut:
    fields = {f: getattr(p, f) for f in PatientOut.model_fields if f != "age"}
    return PatientOut(**fields, age=age_from(p.date_of_birth))


def _summary(p: Patient, last_visit) -> PatientSummary:
    return PatientSummary(
        patient_id=p.patient_id, full_name=p.full_name, age=age_from(p.date_of_birth), gender=p.gender,
        blood_group=p.blood_group, phone=p.phone, last_visit=last_visit,
    )


def create_patient(db: Session, payload: PatientCreate, consent_by: str) -> PatientOut:
    year = local_today().year
    data = payload.model_dump(exclude={"consent_confirmed"})
    for attempt in range(3):
        try:
            seq = patient_repo.next_sequence(db, year)
            patient = Patient(
                patient_id=f"MED-{year}-{seq:06d}", consent_at=utcnow(), consent_by=consent_by, **data
            )
            db.add(patient)
            db.commit()
            return _to_out(patient)
        except IntegrityError:  # two requests raced to create the year's counter row
            db.rollback()
            if attempt == 2:
                raise
    raise RuntimeError("unreachable")


def get_or_404(db: Session, patient_id: str) -> Patient:
    patient = patient_repo.get_by_public_id(db, canonical_patient_id(patient_id) or patient_id)
    if patient is None:
        raise not_found("PATIENT_NOT_FOUND", f"No patient found with ID {patient_id}.")
    return patient


def get_detail(db: Session, patient_id: str) -> PatientDetail:
    patient = get_or_404(db, patient_id)
    base = _to_out(patient)
    return PatientDetail(
        **base.model_dump(),
        stats=PatientStats(**patient_repo.stats(db, patient.patient_id)),
        last_visit=patient_repo.last_visit(db, patient.patient_id),
    )


CLINICAL_FIELDS = ("blood_group", "allergies", "conditions", "current_medications")


def redact_clinical(obj):
    """Front-desk roles get demographics only: clinical fields are blanked before leaving the server."""
    for f in CLINICAL_FIELDS:
        setattr(obj, f, None)
    if hasattr(obj, "stats"):
        obj.stats = PatientStats(visits=0, reports=0, prescriptions=0, admissions=0, documents=0)
    return obj


def update_patient(db: Session, patient_id: str, payload: PatientWrite, *, clinical: bool = True) -> PatientOut:
    patient = get_or_404(db, patient_id)
    for field, value in payload.model_dump().items():
        if not clinical and field in CLINICAL_FIELDS:
            continue  # roles without clinical access can't overwrite clinical fields they can't see
        setattr(patient, field, value)  # patient_id is not part of PatientWrite: it can never change
    db.commit()
    return _to_out(patient)


def delete_patient(db: Session, patient_id: str) -> None:
    patient = get_or_404(db, patient_id)
    keys = patient_repo.storage_keys(db, patient.patient_id)
    db.delete(patient)
    db.commit()
    _purge_files(keys)


def _purge_files(keys: list[str]) -> None:
    storage = get_storage()
    for key in keys:
        try:
            storage.delete(key)
        except Exception:  # noqa: BLE001 - metadata is already gone; don't fail the request
            log.exception("Could not delete stored object %s", key)


def list_patients(db: Session, page: int, limit: int) -> PatientPage:
    rows = patient_repo.list_recent(db, (page - 1) * limit, limit + 1)
    return PatientPage(
        items=[_summary(p, lv) for p, lv in rows[:limit]], page=page, limit=limit, has_more=len(rows) > limit
    )


def search_patients(db: Session, q: str, limit: int = 20) -> PatientPage:
    q = q.strip()
    if not q:
        return list_patients(db, 1, limit)
    rows = patient_repo.search(db, q, canonical_patient_id(q), limit)
    return PatientPage(items=[_summary(p, lv) for p, lv in rows], page=1, limit=limit, has_more=False)


def verify_patient_identity(db: Session, patient_id: str, dob, phone_last4: str) -> Patient | None:
    """Patient sign-in check: Patient ID + date of birth + last 4 digits of the registered phone."""
    patient = patient_repo.get_by_public_id(db, canonical_patient_id(patient_id) or patient_id.strip())
    if patient is None or patient.date_of_birth != dob or not patient.phone.endswith(phone_last4):
        return None
    return patient
