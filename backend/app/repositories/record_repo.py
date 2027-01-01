from datetime import datetime

from sqlalchemy import Select, and_, func, or_, select
from sqlalchemy.orm import Session, selectinload

from app.models import Admission, Consultation, MedicalRecord, Patient, Prescription

DETAIL_LOAD = (
    selectinload(MedicalRecord.consultation),
    selectinload(MedicalRecord.prescription).selectinload(Prescription.medicines),
    selectinload(MedicalRecord.lab_report),
    selectinload(MedicalRecord.admission),
    selectinload(MedicalRecord.documents),
)


def get(db: Session, record_id: int) -> MedicalRecord | None:
    return db.scalar(select(MedicalRecord).options(*DETAIL_LOAD).where(MedicalRecord.id == record_id))


def _nonempty(column):
    return and_(column.isnot(None), column != "")


def timeline_query(patient_id: str, types: list[str] | None, has_diagnosis: bool) -> Select:
    stmt = select(MedicalRecord).options(*DETAIL_LOAD).where(MedicalRecord.patient_id == patient_id)
    if types:
        stmt = stmt.where(MedicalRecord.record_type.in_(types))
    if has_diagnosis:
        stmt = stmt.where(
            or_(
                and_(
                    MedicalRecord.record_type == "consultation",
                    MedicalRecord.consultation.has(_nonempty(Consultation.diagnosis)),
                ),
                and_(
                    MedicalRecord.record_type == "admission",
                    MedicalRecord.admission.has(_nonempty(Admission.diagnosis)),
                ),
            )
        )
    return stmt.order_by(MedicalRecord.record_date.desc(), MedicalRecord.created_at.desc(), MedicalRecord.id.desc())


def page(db: Session, stmt: Select, page: int, limit: int) -> tuple[list[MedicalRecord], bool]:
    rows = list(db.scalars(stmt.offset((page - 1) * limit).limit(limit + 1)))
    return rows[:limit], len(rows) > limit


def recent_created(db: Session, limit: int, visible=None) -> list[tuple[MedicalRecord, str]]:
    """`visible`: optional SQL filter on MedicalRecord.patient_id (care-team scoping)."""
    stmt = (
        select(MedicalRecord, Patient.full_name)
        .join(Patient, Patient.patient_id == MedicalRecord.patient_id)
        .where(*([visible] if visible is not None else []))
        .options(*DETAIL_LOAD)
        .order_by(MedicalRecord.created_at.desc(), MedicalRecord.id.desc())
        .limit(limit)
    )
    return [(r, n) for r, n in db.execute(stmt).all()]


def count_created_between(db: Session, start: datetime, end: datetime, types: tuple[str, ...] | None = None) -> int:
    stmt = select(func.count()).select_from(MedicalRecord).where(
        MedicalRecord.created_at >= start, MedicalRecord.created_at < end
    )
    if types:
        stmt = stmt.where(MedicalRecord.record_type.in_(types))
    return db.scalar(stmt) or 0
