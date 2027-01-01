"""
Care-team access ("need to know"): a role decides WHAT a staff member may do with clinical data; an active
access grant decides WHOSE data. Without a grant, staff see demographics only, unless they break the glass,
which is time-limited, requires a reason, and lands in the administrator's review queue.
"""
from datetime import timedelta

from sqlalchemy import select, true, update
from sqlalchemy.orm import Session

from app.config import get_settings
from app.models import AccessGrant
from app.security.principal import Principal
from app.utils.dates import utcnow

CLINICAL_PREFIXES = ("record:", "document:")


def is_clinical(permission: str) -> bool:
    return permission.startswith(CLINICAL_PREFIXES)


def _active():
    now = utcnow()
    return [AccessGrant.revoked_at.is_(None), AccessGrant.expires_at > now]


def active_grant(db: Session, user_id: int, patient_id: str) -> AccessGrant | None:
    """The grant that lasts longest (care beats a short emergency grant)."""
    return db.scalar(
        select(AccessGrant)
        .where(AccessGrant.user_id == user_id, AccessGrant.patient_id == patient_id, *_active())
        .order_by(AccessGrant.expires_at.desc())
        .limit(1)
    )


def has_clinical_access(db: Session, p: Principal, patient_id: str) -> bool:
    if p.kind == "patient":
        return p.patient_id == patient_id
    if not p.can("record:read"):
        return False
    return not get_settings().care_team_required or active_grant(db, p.user.id, patient_id) is not None


def accessible_patients(user_id: int):
    """Subquery of patient IDs a staff member currently has a grant for (for cross-patient lists)."""
    return select(AccessGrant.patient_id).where(AccessGrant.user_id == user_id, *_active())


def visible_filter(p: Principal, column):
    """SQL filter limiting a cross-patient query to the principal's patients (no-op when the rule is off)."""
    if not get_settings().care_team_required:
        return true()
    return column.in_(accessible_patients(p.user.id))


def grant(
    db: Session, *, user_id: int, patient_id: str, kind: str, granted_by: str, reason: str | None,
    duration: timedelta | None = None,
) -> AccessGrant:
    s = get_settings()
    if duration is None:
        duration = timedelta(minutes=s.break_glass_minutes) if kind == "emergency" else timedelta(days=s.care_assignment_days)
    if kind == "care":  # a new assignment replaces the old one; otherwise removing one would leave the other active
        db.execute(
            update(AccessGrant)
            .where(AccessGrant.user_id == user_id, AccessGrant.patient_id == patient_id, AccessGrant.kind == "care", *_active())
            .values(revoked_at=utcnow(), revoked_by=granted_by)
        )
    row = AccessGrant(
        user_id=user_id, patient_id=patient_id, kind=kind, reason=reason, granted_by=granted_by,
        created_at=utcnow(), expires_at=utcnow() + duration,
    )
    db.add(row)
    db.commit()
    return row
