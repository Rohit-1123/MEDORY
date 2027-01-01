import logging
import re
from datetime import date, datetime

from sqlalchemy import delete, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.config import get_settings
from app.errors import AppError, not_found
from app.models import AuthSession, MedicalRecord, Patient
from app.repositories import patient_repo
from app.security.crypto import lookup_hash
from app.utils.dates import utcnow
from app.schemas.patient import (
    PatientCreate,
    PatientDetail,
    PatientOut,
    PatientPage,
    PatientStats,
    PatientSummary,
    PatientWrite,
    normalize_abha_address,
    normalize_abha_number,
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
        phone=p.phone, last_visit=last_visit,
    )


def _abha_hashes(db: Session, data: dict, exclude_patient_id: str | None = None) -> dict:
    """Keyed lookup hashes for the ABHA fields; one patient per ABHA number/address (no duplicate registrations)."""
    out = {}
    for field in ("abha_number", "abha_address"):
        value = data.get(field)
        digest = lookup_hash(field, value) if value else None
        if digest:
            owner = db.scalar(select(Patient.patient_id).where(getattr(Patient, f"{field}_hash") == digest))
            if owner and owner != exclude_patient_id:
                label = "ABHA number" if field == "abha_number" else "ABHA address"
                raise AppError(409, "ABHA_IN_USE", f"This {label} is already registered to patient {owner}.")
        out[f"{field}_hash"] = digest
    return out


def find_by_abha(db: Session, q: str) -> Patient | None:
    """Exact match on an ABHA number (any formatting) or ABHA address."""
    try:
        number = normalize_abha_number(q) if re.fullmatch(r"[\d\s-]{14,20}", q.strip()) else None
        address = normalize_abha_address(q) if "@" in q else None
    except ValueError:
        return None
    if number:
        return db.scalar(select(Patient).where(Patient.abha_number_hash == lookup_hash("abha_number", number)))
    if address:
        return db.scalar(select(Patient).where(Patient.abha_address_hash == lookup_hash("abha_address", address)))
    return None


def create_patient(db: Session, payload: PatientCreate, consent_by: str) -> PatientOut:
    year = local_today().year
    data = payload.model_dump(exclude={"consent_confirmed"})
    data.update(_abha_hashes(db, data))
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
    data = payload.model_dump()
    data.update(_abha_hashes(db, data, exclude_patient_id=patient.patient_id))
    for field, value in data.items():
        if not clinical and field in CLINICAL_FIELDS:
            continue  # roles without clinical access can't overwrite clinical fields they can't see
        setattr(patient, field, value)  # patient_id is not part of PatientWrite: it can never change
    db.commit()
    return _to_out(patient)


# ---- Retention: when a record may be erased ------------------------------------------------------------
ERASE_REASONS = {
    "registered_in_error": "Registered in error (duplicate or wrong person)",
    "retention_expired": "Legal retention period has ended",
    "legal_order": "Court or regulator order",
}


def _add_years(d: date, years: int) -> date:
    try:
        return d.replace(year=d.year + years)
    except ValueError:  # 29 February
        return d.replace(year=d.year + years, day=28)


def last_activity(db: Session, patient: Patient) -> date:
    """Latest of: registration/profile change, any record created or changed (deleted ones count), any record date."""
    row = db.execute(
        select(func.max(MedicalRecord.updated_at), func.max(MedicalRecord.record_date))
        .where(MedicalRecord.patient_id == patient.patient_id)
        .execution_options(include_deleted=True)
    ).one()
    return _latest(patient, *row)


def _latest(patient: Patient, *dates: date | None) -> date:
    return max(v.date() if isinstance(v, datetime) else v for v in (patient.updated_at, patient.created_at, *dates) if v)


def retention_until(db: Session, patient: Patient) -> date:
    return _add_years(last_activity(db, patient), get_settings().retention_years)


def retention_report(db: Session) -> list[dict]:
    """Patients whose retention period has ended (candidates for erasure). Nothing is erased automatically."""
    today, years = local_today(), get_settings().retention_years
    rows = db.execute(
        select(Patient, func.max(MedicalRecord.updated_at), func.max(MedicalRecord.record_date))
        .outerjoin(MedicalRecord, MedicalRecord.patient_id == Patient.patient_id)
        .group_by(Patient.id).order_by(Patient.created_at)
        .execution_options(include_deleted=True)
    )
    out = []
    for patient, *dates in rows:
        last = _latest(patient, *dates)
        if _add_years(last, years) <= today:
            out.append({"patient_id": patient.patient_id, "full_name": patient.full_name,
                        "last_activity": last, "retention_until": _add_years(last, years)})
    return out


def delete_patient(db: Session, patient_id: str, reason: str, note: str | None) -> None:
    """
    Permanent erasure: the patient, every record (including soft-deleted ones), files and consents.
    Allowed only with a reason; a "retention expired" erasure must actually be past the retention period.
    """
    patient = get_or_404(db, patient_id)
    if reason not in ERASE_REASONS:
        raise AppError(422, "VALIDATION_ERROR", f"Reason must be one of: {', '.join(ERASE_REASONS)}.")
    if reason == "legal_order" and not (note or "").strip():
        raise AppError(422, "VALIDATION_ERROR", "Give the order's reference in the note.")
    if reason == "retention_expired":
        until = retention_until(db, patient)
        if until > local_today():
            raise AppError(
                409, "RETENTION_ACTIVE",
                f"This record must be kept until {until.isoformat()} ({get_settings().retention_years} years after "
                "the last activity). Choose another reason only if it truly applies.",
            )
    keys = patient_repo.storage_keys(db, patient.patient_id)
    db.execute(delete(AuthSession).where(AuthSession.patient_id == patient.patient_id))  # no foreign key to cascade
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
    by_abha = find_by_abha(db, q)
    if by_abha is not None:
        return PatientPage(items=[_summary(by_abha, patient_repo.last_visit(db, by_abha.patient_id))], page=1, limit=limit,
                           has_more=False)
    rows = patient_repo.search(db, q, canonical_patient_id(q), limit)
    return PatientPage(items=[_summary(p, lv) for p, lv in rows], page=1, limit=limit, has_more=False)


def verify_patient_identity(db: Session, patient_id: str, dob, phone_last4: str) -> Patient | None:
    """Patient sign-in check: Patient ID + date of birth + last 4 digits of the registered phone."""
    patient = patient_repo.get_by_public_id(db, canonical_patient_id(patient_id) or patient_id.strip())
    if patient is None or patient.date_of_birth != dob or not patient.phone.endswith(phone_last4):
        return None
    return patient
