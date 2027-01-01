"""Patient rights: see all your data, control consent and sharing, see who accessed your record, ask for changes."""
import json
from datetime import datetime
from typing import Literal

from fastapi import APIRouter, Depends, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.errors import AppError
from app.models import AccessGrant, AuditLog, DataRequest, MedicalRecord, ShareLink, User
from app.repositories.record_repo import DETAIL_LOAD
from app.schemas.patient import PatientOut
from app.schemas.record import RecordOut
from app.security.audit import audit
from app.security.deps import get_principal
from app.security.principal import Principal
from app.services import consent_service, document_service, patient_service, record_service
from app.utils.dates import utcnow

router = APIRouter(prefix="/me", tags=["patient rights"])


def _patient_only(p: Principal = Depends(get_principal)) -> Principal:
    if p.kind != "patient":
        raise AppError(403, "FORBIDDEN", "This is for patients viewing their own record.")
    return p


class RequestIn(BaseModel):
    kind: Literal["correction", "deletion"]
    message: str | None = Field(default=None, max_length=1000)


@router.post("/requests", status_code=201)
def create_request(payload: RequestIn, request: Request, db: Session = Depends(get_db), p: Principal = Depends(_patient_only)):
    open_same = db.scalar(select(DataRequest).where(
        DataRequest.patient_id == p.patient_id, DataRequest.kind == payload.kind, DataRequest.status == "open"))
    if open_same:
        raise AppError(409, "REQUEST_EXISTS", "You already have an open request of this kind. We'll be in touch.")
    row = DataRequest(patient_id=p.patient_id, kind=payload.kind, message=(payload.message or "").strip() or None)
    db.add(row)
    db.commit()
    audit(db, p, "datarequest.create", request=request, resource_type="data_request", resource_id=row.id,
          patient_id=p.patient_id, detail=payload.kind)
    return {"id": row.id, "status": row.status}


@router.get("/export")
def export_my_data(request: Request, db: Session = Depends(get_db), p: Principal = Depends(_patient_only)):
    """Everything held about the signed-in patient, as a downloadable JSON file."""
    patient = patient_service.get_or_404(db, p.patient_id)
    records = db.scalars(
        select(MedicalRecord).options(*DETAIL_LOAD).where(MedicalRecord.patient_id == p.patient_id)
        .order_by(MedicalRecord.record_date.desc(), MedicalRecord.id.desc())
    ).all()
    body = {
        "exported_at": record_service.local_today().isoformat(),
        "profile": json.loads(patient_service._to_out(patient).model_dump_json()),
        "records": [json.loads(RecordOut.model_validate(r, from_attributes=True).model_dump_json()) for r in records],
        "documents": [
            {"id": d.id, "name": d.document_name, "type": d.document_type, "file": d.original_filename,
             "size_bytes": d.file_size, "uploaded": d.created_at.isoformat()}
            for d in document_service.list_for_patient(db, p.patient_id)
        ],
        "consents": [json.loads(ConsentEventOut.model_validate(e).model_dump_json())
                     for e in consent_service.history(db, p.patient_id)],
        "active_shares": [json.loads(_share_out(s).model_dump_json()) for s in consent_service.active_shares(db, p.patient_id)],
        "access_log": json.loads(json.dumps(access_log_rows(db, p.patient_id, limit=10_000), default=str)),
    }
    audit(db, p, "patient.export", request=request, resource_type="patient", resource_id=p.patient_id, patient_id=p.patient_id)
    return Response(
        content=json.dumps(body, indent=2, ensure_ascii=False), media_type="application/json",
        headers={"Content-Disposition": f'attachment; filename="{p.patient_id}-my-health-data.json"', "Cache-Control": "no-store"},
    )


# ---- Consent -----------------------------------------------------------------------------------------
class ConsentIn(BaseModel):
    purpose: Literal["treatment", "external_sharing"]
    action: Literal["grant", "withdraw"]


class ConsentEventOut(BaseModel):
    id: int
    purpose: str
    action: str
    at: datetime
    actor_kind: str
    actor_label: str
    notice_version: str

    model_config = {"from_attributes": True}


def consents_payload(db: Session, patient_id: str) -> dict:
    return {
        "current": consent_service.status(db, patient_id),
        "history": [ConsentEventOut.model_validate(e) for e in consent_service.history(db, patient_id)],
    }


@router.get("/consents")
def my_consents(db: Session = Depends(get_db), p: Principal = Depends(_patient_only)):
    return consents_payload(db, p.patient_id)


@router.post("/consents")
def change_consent(payload: ConsentIn, request: Request, db: Session = Depends(get_db), p: Principal = Depends(_patient_only)):
    consent_service.record(db, p.patient_id, payload.purpose, payload.action, actor_kind="patient", actor_label="Patient (self)")
    audit(db, p, f"consent.{payload.action}", request=request, resource_type="consent", patient_id=p.patient_id,
          detail=payload.purpose)
    return consents_payload(db, p.patient_id)


# ---- Share links -------------------------------------------------------------------------------------
class ShareIn(BaseModel):
    recipient: str | None = Field(default=None, max_length=120)
    hours: int = Field(default=24, ge=1)
    record_types: list[str] = Field(min_length=1, max_length=5)


class ShareOut(BaseModel):
    id: int
    recipient: str | None
    record_types: list[str]
    created_at: datetime
    expires_at: datetime
    open_count: int
    last_opened_at: datetime | None


def _share_out(link: ShareLink) -> ShareOut:
    return ShareOut(
        id=link.id, recipient=link.recipient, record_types=link.record_types.split(","), created_at=link.created_at,
        expires_at=link.expires_at, open_count=link.open_count, last_opened_at=link.last_opened_at,
    )


@router.get("/shares", response_model=list[ShareOut])
def my_shares(db: Session = Depends(get_db), p: Principal = Depends(_patient_only)):
    return [_share_out(s) for s in consent_service.active_shares(db, p.patient_id)]


@router.post("/shares", status_code=201)
def create_share(payload: ShareIn, request: Request, db: Session = Depends(get_db), p: Principal = Depends(_patient_only)):
    """The code is shown once: only its keyed hash is stored."""
    link, code = consent_service.create_share(
        db, p.patient_id, recipient=payload.recipient, hours=payload.hours, record_types=payload.record_types,
        actor_label="Patient (self)",
    )
    audit(db, p, "share.create", request=request, resource_type="share_link", resource_id=link.id,
          patient_id=p.patient_id, detail=f"types={link.record_types} hours={payload.hours}")
    return {"code": code, "share": _share_out(link)}


@router.delete("/shares/{share_id}", status_code=204)
def revoke_share(share_id: int, request: Request, db: Session = Depends(get_db), p: Principal = Depends(_patient_only)):
    link = db.get(ShareLink, share_id)
    if link is None or link.patient_id != p.patient_id or link.revoked_at is not None:
        raise AppError(404, "SHARE_NOT_FOUND", "No such active share.")
    link.revoked_at = utcnow()
    db.commit()
    audit(db, p, "share.revoke", request=request, resource_type="share_link", resource_id=link.id, patient_id=p.patient_id)
    return Response(status_code=204)


# ---- Transparency: who can see, and who has seen, my record ------------------------------------------
@router.get("/care-team")
def my_care_team(db: Session = Depends(get_db), p: Principal = Depends(_patient_only)):
    now = utcnow()
    rows = db.execute(
        select(AccessGrant, User.name, User.role).join(User, User.id == AccessGrant.user_id)
        .where(AccessGrant.patient_id == p.patient_id, AccessGrant.revoked_at.is_(None), AccessGrant.expires_at > now)
        .order_by(AccessGrant.created_at.desc())
    ).all()
    return [{"name": n, "role": r, "kind": g.kind, "since": g.created_at, "until": g.expires_at} for g, n, r in rows]


def access_log_rows(db: Session, patient_id: str, limit: int = 100, before_id: int | None = None) -> list[dict]:
    """Every audited action on this record, with people named. No IP addresses or internal detail."""
    stmt = select(AuditLog).where(AuditLog.patient_id == patient_id).order_by(AuditLog.id.desc()).limit(limit)
    if before_id:
        stmt = stmt.where(AuditLog.id < before_id)
    rows = list(db.scalars(stmt))
    staff_ids = {int(r.actor_id) for r in rows if r.actor_kind == "staff" and (r.actor_id or "").isdigit()}
    staff = {u.id: u for u in db.scalars(select(User).where(User.id.in_(staff_ids)))} if staff_ids else {}
    share_ids = {int(r.resource_id) for r in rows if r.actor_kind == "share" and r.resource_type == "share_link"}
    shares = {s.id: s for s in db.scalars(select(ShareLink).where(ShareLink.id.in_(share_ids)))} if share_ids else {}

    def who(r: AuditLog) -> tuple[str, str | None]:
        if r.actor_kind == "staff" and (r.actor_id or "").isdigit() and int(r.actor_id) in staff:
            u = staff[int(r.actor_id)]
            return u.name, u.role
        if r.actor_kind == "patient":
            return "You", None
        if r.actor_kind == "share":
            link = shares.get(int(r.resource_id)) if r.resource_type == "share_link" and r.resource_id else None
            return (f"Shared with {link.recipient}" if link and link.recipient else "Someone with a share code"), None
        return "Unknown", None

    out = []
    for r in rows:
        name, role = who(r)
        out.append({"id": r.id, "at": r.at, "action": r.action, "who": name, "role": role, "success": r.success,
                    "emergency": r.action == "access.break_glass"})
    return out


@router.get("/access-log")
def my_access_log(before_id: int | None = None, db: Session = Depends(get_db), p: Principal = Depends(_patient_only)):
    return access_log_rows(db, p.patient_id, before_id=before_id)


__all__ = ["router", "PatientOut"]
