import hashlib
import hmac
import json
import logging

from fastapi import Request
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.models import AuditLog
from app.security.crypto import audit_key
from app.security.principal import Principal
from app.security.sessions import client_ip
from app.utils.dates import utcnow

log = logging.getLogger("medory.audit")

_GENESIS = "0" * 64
_CHAIN_LOCK = 734_201  # Postgres advisory lock id: one writer extends the chain at a time


def entry_hash(row: AuditLog, prev_hash: str) -> str:
    """HMAC over the previous hash and every field, so editing, inserting or deleting a row breaks the chain."""
    fields = [
        prev_hash, row.at.isoformat(timespec="microseconds"), row.actor_kind, row.actor_id, row.actor_label,
        row.action, row.resource_type, row.resource_id, row.patient_id, row.ip, bool(row.success), row.detail,
    ]
    return hmac.new(audit_key(), json.dumps(fields, ensure_ascii=False).encode(), hashlib.sha256).hexdigest()


def audit(
    db: Session, actor: Principal | None, action: str, *, request: Request | None = None,
    resource_type: str | None = None, resource_id: str | int | None = None, patient_id: str | None = None,
    success: bool = True, detail: str | None = None, actor_label: str | None = None, actor_kind: str | None = None,
) -> None:
    """Append-only, hash-chained trail of access and changes. Never put clinical content or search text in `detail`."""
    try:
        if db.get_bind().dialect.name == "postgresql":
            db.execute(text("SELECT pg_advisory_xact_lock(:k)"), {"k": _CHAIN_LOCK})
        prev = db.scalar(select(AuditLog.hash).where(AuditLog.hash.isnot(None)).order_by(AuditLog.id.desc()).limit(1))
        row = AuditLog(
            at=utcnow(),
            actor_kind=actor.kind if actor else (actor_kind or "anonymous"),
            actor_id=actor.actor_id if actor else None,
            actor_label=(actor.label if actor else actor_label),
            action=action, resource_type=resource_type,
            resource_id=str(resource_id) if resource_id is not None else None,
            patient_id=patient_id, ip=client_ip(request) if request else None,
            success=success, detail=(detail or "")[:300] or None,
        )
        row.prev_hash = prev or _GENESIS
        row.hash = entry_hash(row, row.prev_hash)
        db.add(row)
        db.commit()
    except Exception:  # noqa: BLE001 - auditing must never break the request, but must be loud
        db.rollback()
        log.exception("Failed to write audit entry for %s", action)


def verify_chain(db: Session) -> dict:
    """Walk the whole chain. Rows written before chaining existed (hash is NULL) are counted, not verified."""
    expected_prev, checked, legacy = None, 0, 0
    for row in db.scalars(select(AuditLog).order_by(AuditLog.id).execution_options(yield_per=1000)):
        if row.hash is None:
            if expected_prev is not None:  # an unchained row after chaining started = tampering
                return {"ok": False, "checked": checked, "legacy": legacy, "broken_at_id": row.id}
            legacy += 1
            continue
        if expected_prev is None:
            expected_prev = _GENESIS  # the first chained row must start from genesis
        if row.prev_hash != expected_prev or not hmac.compare_digest(row.hash, entry_hash(row, row.prev_hash)):
            return {"ok": False, "checked": checked, "legacy": legacy, "broken_at_id": row.id}
        expected_prev = row.hash
        checked += 1
    # Record `head` somewhere outside the database (e.g. a weekly email): it also proves no rows were cut off the end.
    return {"ok": True, "checked": checked, "legacy": legacy, "broken_at_id": None, "head": expected_prev}
