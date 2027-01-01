"""Public endpoints an outside clinician uses with a patient's share code. No account; everything is audited."""
from fastapi import APIRouter, Depends, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.database import get_db
from app.errors import AppError
from app.models import Document, ShareLink
from app.security import throttle
from app.security.audit import audit
from app.security.deps import check_origin
from app.security.sessions import client_ip
from app.services import consent_service, document_service
from app.utils.dates import utcnow

router = APIRouter(prefix="/share", tags=["sharing"])


class OpenIn(BaseModel):
    code: str = Field(min_length=8, max_length=20)


class DocumentIn(OpenIn):
    document_id: int


def _link(db: Session, request: Request, code: str) -> ShareLink:
    check_origin(request)
    ip = client_ip(request)
    # Wrong codes lock this address out quickly (like sign-in); reading a record with many files stays well under the cap.
    throttle.ensure_not_locked(db, f"share-fail:{ip}")
    throttle.rate_limit(db, f"share:{ip}", limit=300)
    link = consent_service.find_active(db, code)
    if link is None:
        throttle.register_failure(db, f"share-fail:{ip}")
        audit(db, None, "share.open", request=request, success=False, actor_kind="share", actor_label="invalid code")
        raise AppError(404, "SHARE_NOT_FOUND", "This code is invalid, has expired, or was withdrawn by the patient.")
    return link


def _who(link: ShareLink) -> str:
    return f"share link #{link.id}"


@router.post("/open")
def open_share(payload: OpenIn, request: Request, db: Session = Depends(get_db)):
    link = _link(db, request, payload.code)
    link.open_count += 1
    link.last_opened_at = utcnow()
    db.commit()
    audit(db, None, "share.open", request=request, actor_kind="share", actor_label=_who(link),
          resource_type="share_link", resource_id=link.id, patient_id=link.patient_id)
    return consent_service.shared_view(db, link)


@router.post("/document")
def shared_document(payload: DocumentIn, request: Request, db: Session = Depends(get_db)):
    link = _link(db, request, payload.code)
    doc = db.get(Document, payload.document_id)
    if doc is None or not consent_service.document_in_scope(db, link, doc):
        raise AppError(404, "DOCUMENT_NOT_FOUND", "That document isn't part of this share.")
    _, data = document_service.read_content(db, doc.id)
    audit(db, None, "share.document", request=request, actor_kind="share", actor_label=_who(link),
          resource_type="document", resource_id=doc.id, patient_id=link.patient_id)
    return Response(
        content=data, media_type=doc.mime_type,
        headers={"Content-Disposition": f'inline; filename="{doc.original_filename}"', "Cache-Control": "private, no-store"},
    )
