from datetime import date

from sqlalchemy import case, func, select
from sqlalchemy.orm import Session

from app.models import Document, MedicalRecord, Patient, PatientIdCounter
from app.utils.text import escape_like

VISIT_TYPES = ("consultation", "admission")


def get_by_public_id(db: Session, patient_id: str) -> Patient | None:
    return db.scalar(select(Patient).where(Patient.patient_id == patient_id))


def next_sequence(db: Session, year: int) -> int:
    row = db.scalar(select(PatientIdCounter).where(PatientIdCounter.year == year).with_for_update())
    if row is None:
        row = PatientIdCounter(year=year, last_value=0)
        db.add(row)
        db.flush()
    row.last_value += 1
    db.flush()
    return row.last_value


def _last_visit_subquery():
    return (
        select(MedicalRecord.patient_id.label("pid"), func.max(MedicalRecord.record_date).label("last_visit"))
        .where(MedicalRecord.record_type.in_(VISIT_TYPES))
        .group_by(MedicalRecord.patient_id)
        .subquery()
    )


def list_recent(db: Session, offset: int, limit: int) -> list[tuple[Patient, date | None]]:
    lv = _last_visit_subquery()
    stmt = (
        select(Patient, lv.c.last_visit)
        .outerjoin(lv, lv.c.pid == Patient.patient_id)
        .order_by(Patient.created_at.desc(), Patient.id.desc())
        .offset(offset)
        .limit(limit)
    )
    return [(p, v) for p, v in db.execute(stmt).all()]


def search(db: Session, q: str, canonical_id: str | None, limit: int) -> list[tuple[Patient, date | None]]:
    lowered = q.lower()
    like = f"%{escape_like(lowered)}%"
    digits = "".join(ch for ch in q if ch.isdigit())

    conditions = [
        func.lower(Patient.patient_id).like(like, escape="\\"),
        func.lower(Patient.full_name).like(like, escape="\\"),
    ]
    if canonical_id:
        conditions.append(Patient.patient_id == canonical_id)
    if len(digits) >= 3:
        conditions.append(Patient.phone.like(f"%{digits}%"))

    from sqlalchemy import or_

    rank = case(
        (Patient.patient_id == (canonical_id or q.upper()), 0),
        (func.lower(Patient.full_name) == lowered, 1),
        (func.lower(Patient.full_name).like(f"{escape_like(lowered)}%", escape="\\"), 2),
        else_=3,
    )
    lv = _last_visit_subquery()
    stmt = (
        select(Patient, lv.c.last_visit)
        .outerjoin(lv, lv.c.pid == Patient.patient_id)
        .where(or_(*conditions))
        .order_by(rank, Patient.full_name, Patient.id)
        .limit(limit)
    )
    return [(p, v) for p, v in db.execute(stmt).all()]


def stats(db: Session, patient_id: str) -> dict[str, int]:
    rows = db.execute(
        select(MedicalRecord.record_type, func.count())
        .where(MedicalRecord.patient_id == patient_id)
        .group_by(MedicalRecord.record_type)
    ).all()
    counts = dict(rows)
    documents = db.scalar(select(func.count()).select_from(Document).where(Document.patient_id == patient_id)) or 0
    return {
        "visits": counts.get("consultation", 0),
        "reports": counts.get("lab_report", 0),
        "prescriptions": counts.get("prescription", 0),
        "admissions": counts.get("admission", 0),
        "documents": documents,
    }


def last_visit(db: Session, patient_id: str) -> date | None:
    return db.scalar(
        select(func.max(MedicalRecord.record_date)).where(
            MedicalRecord.patient_id == patient_id, MedicalRecord.record_type.in_(VISIT_TYPES)
        )
    )


def storage_keys(db: Session, patient_id: str) -> list[str]:
    # Every file, including soft-deleted ones: used when a patient is erased for good.
    stmt = select(Document.storage_key).where(Document.patient_id == patient_id)
    return list(db.scalars(stmt.execution_options(include_deleted=True)))
