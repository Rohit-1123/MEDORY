import logging

from fastapi import Request
from sqlalchemy.orm import Session

from app.models import AuditLog
from app.security.principal import Principal
from app.security.sessions import client_ip
from app.utils.dates import utcnow

log = logging.getLogger("medory.audit")


def audit(
    db: Session, actor: Principal | None, action: str, *, request: Request | None = None,
    resource_type: str | None = None, resource_id: str | int | None = None, patient_id: str | None = None,
    success: bool = True, detail: str | None = None, actor_label: str | None = None,
) -> None:
    """Append-only trail of access and changes. Never put clinical content or free-text queries in `detail`."""
    try:
        db.add(AuditLog(
            at=utcnow(),
            actor_kind=actor.kind if actor else "anonymous",
            actor_id=actor.actor_id if actor else None,
            actor_label=(actor.label if actor else actor_label),
            action=action, resource_type=resource_type,
            resource_id=str(resource_id) if resource_id is not None else None,
            patient_id=patient_id, ip=client_ip(request) if request else None,
            success=success, detail=(detail or "")[:300] or None,
        ))
        db.commit()
    except Exception:  # noqa: BLE001 - auditing must never break the request, but must be loud
        db.rollback()
        log.exception("Failed to write audit entry for %s", action)
