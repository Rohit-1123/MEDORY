"""Patient consent ledger and patient-issued share links."""
import secrets
from datetime import timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.errors import AppError
from app.models import ConsentEvent, MedicalRecord, Patient, ShareLink
from app.repositories.record_repo import DETAIL_LOAD
from app.schemas.record import RecordOut
from app.security.crypto import lookup_hash
from app.utils.dates import age_from, utcnow

# What each consent covers. Withdrawing "treatment" doesn't erase records the hospital must legally keep;
# it is recorded and shown to staff. Withdrawing "external_sharing" revokes every active share link at once.
PURPOSES = {
    "treatment": "Keep and use my health record to treat me at this hospital.",
    "external_sharing": "Let me share parts of my record with doctors outside this hospital using a share code.",
}
SHARE_TYPES = ("consultation", "prescription", "lab_report", "admission", "document")
_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"  # no 0/O, 1/I: easy to read out over the phone


# ---- Consent ---------------------------------------------------------------------------------------
def record(db: Session, patient_id: str, purpose: str, action: str, *, actor_kind: str, actor_label: str) -> ConsentEvent:
    if purpose not in PURPOSES or action not in ("grant", "withdraw"):
        raise AppError(422, "VALIDATION_ERROR", "Unknown consent purpose or action.")
    row = ConsentEvent(
        patient_id=patient_id, purpose=purpose, action=action, at=utcnow(), actor_kind=actor_kind,
        actor_label=actor_label[:200], notice_version=get_settings().privacy_notice_version,
    )
    db.add(row)
    if purpose == "external_sharing" and action == "withdraw":
        for link in active_shares(db, patient_id):
            link.revoked_at = utcnow()
    db.commit()
    return row


def history(db: Session, patient_id: str) -> list[ConsentEvent]:
    return list(db.scalars(
        select(ConsentEvent).where(ConsentEvent.patient_id == patient_id).order_by(ConsentEvent.id.desc())
    ))


def status(db: Session, patient_id: str) -> list[dict]:
    """Current state of every purpose (latest event wins; no event = not given)."""
    latest: dict[str, ConsentEvent] = {}
    for e in reversed(history(db, patient_id)):
        latest[e.purpose] = e
    return [
        {
            "purpose": purpose, "description": text, "granted": purpose in latest and latest[purpose].action == "grant",
            "at": latest[purpose].at if purpose in latest else None,
            "by": latest[purpose].actor_label if purpose in latest else None,
        }
        for purpose, text in PURPOSES.items()
    ]


def is_granted(db: Session, patient_id: str, purpose: str) -> bool:
    return next(s["granted"] for s in status(db, patient_id) if s["purpose"] == purpose)


# ---- Share links -----------------------------------------------------------------------------------
def _hash(code: str) -> str:
    return lookup_hash("share-code", "".join(ch for ch in code.upper() if ch.isalnum()))


def new_code() -> str:
    raw = "".join(secrets.choice(_ALPHABET) for _ in range(12))  # 60 bits, and every attempt is throttled
    return f"{raw[:4]}-{raw[4:8]}-{raw[8:]}"


def active_shares(db: Session, patient_id: str) -> list[ShareLink]:
    return list(db.scalars(
        select(ShareLink).where(
            ShareLink.patient_id == patient_id, ShareLink.revoked_at.is_(None), ShareLink.expires_at > utcnow()
        ).order_by(ShareLink.id.desc())
    ))


def create_share(
    db: Session, patient_id: str, *, recipient: str | None, hours: int, record_types: list[str], actor_label: str,
) -> tuple[ShareLink, str]:
    if not 1 <= hours <= get_settings().share_max_hours:
        raise AppError(422, "VALIDATION_ERROR", f"A share can last between 1 and {get_settings().share_max_hours} hours.")
    types = sorted(set(record_types))
    if not types or any(t not in SHARE_TYPES for t in types):
        raise AppError(422, "VALIDATION_ERROR", "Choose at least one kind of record to share.")
    if not is_granted(db, patient_id, "external_sharing"):
        # Creating a share is an explicit, informed act: record it as consent to external sharing.
        record(db, patient_id, "external_sharing", "grant", actor_kind="patient", actor_label=actor_label)
    code = new_code()
    link = ShareLink(
        patient_id=patient_id, code_hash=_hash(code), recipient=(recipient or "").strip() or None,
        record_types=",".join(types), created_at=utcnow(), expires_at=utcnow() + timedelta(hours=hours),
    )
    db.add(link)
    db.commit()
    return link, code


def find_active(db: Session, code: str) -> ShareLink | None:
    link = db.scalar(select(ShareLink).where(ShareLink.code_hash == _hash(code)))
    if link is None or link.revoked_at is not None or link.expires_at <= utcnow():
        return None
    if not is_granted(db, link.patient_id, "external_sharing"):
        return None
    return link


def shared_view(db: Session, link: ShareLink) -> dict:
    """Only what the patient chose to share, and only the clinically useful parts of the profile (no contact data)."""
    patient = db.scalar(select(Patient).where(Patient.patient_id == link.patient_id))
    types = link.record_types.split(",")
    records = db.scalars(
        select(MedicalRecord).options(*DETAIL_LOAD)
        .where(MedicalRecord.patient_id == link.patient_id, MedicalRecord.record_type.in_(types))
        .order_by(MedicalRecord.record_date.desc(), MedicalRecord.id.desc())
    ).all()
    return {
        "patient": {
            "full_name": patient.full_name, "age": age_from(patient.date_of_birth), "gender": patient.gender,
            "blood_group": patient.blood_group, "allergies": patient.allergies, "conditions": patient.conditions,
            "current_medications": patient.current_medications,
        },
        "record_types": types,
        "expires_at": link.expires_at,
        # No hospital identifiers leave through a share: the Patient ID is dropped from records and files too.
        "records": [
            RecordOut.model_validate(r, from_attributes=True).model_dump(
                mode="json", exclude={"patient_id": True, "patient_name": True, "documents": {"__all__": {"patient_id"}}},
            )
            for r in records
        ],
    }


def document_in_scope(db: Session, link: ShareLink, document) -> bool:
    if document.patient_id != link.patient_id or document.record_id is None:
        return False
    rtype = db.scalar(select(MedicalRecord.record_type).where(MedicalRecord.id == document.record_id))
    return rtype in link.record_types.split(",")
