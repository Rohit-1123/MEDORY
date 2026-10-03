from datetime import date

from fastapi import APIRouter, Depends, File, Form, Query, Request, Response, UploadFile
from sqlalchemy.orm import Session

from app.config import get_settings
from app.database import get_db
from app.schemas.document import DocumentAccess, DocumentOut
from app.security.audit import audit
from app.security.deps import authorize_record_patient, get_principal, require, resolve_patient_id
from app.security.principal import Principal
from app.services import document_service

router = APIRouter(tags=["documents"])


async def _read_limited(file: UploadFile, limit: int) -> bytes:
    """Read at most limit+1 bytes so oversized uploads are rejected without buffering them fully."""
    chunks, total = [], 0
    while chunk := await file.read(1024 * 1024):
        total += len(chunk)
        chunks.append(chunk)
        if total > limit:
            break
    return b"".join(chunks)


@router.post("/documents", response_model=DocumentOut, status_code=201)
async def upload_document(
    request: Request,
    file: UploadFile = File(...),
    patient_id: str = Form(...),
    document_name: str = Form(...),
    document_type: str = Form("other"),
    record_id: int | None = Form(None),
    record_date: date | None = Form(None),
    description: str | None = Form(None),
    db: Session = Depends(get_db),
    p: Principal = Depends(require("document:write")),
):
    pid = resolve_patient_id(db, p, patient_id, "document:write")
    data = await _read_limited(file, get_settings().max_upload_bytes)
    doc = document_service.upload_document(
        db, patient_id=pid, record_id=record_id, document_name=document_name,
        document_type=document_type, description=(description or "").strip() or None,
        record_date=record_date, filename=file.filename, declared_mime=file.content_type, data=data,
    )
    audit(db, p, "document.upload", request=request, resource_type="document", resource_id=doc.id, patient_id=pid)
    return doc


@router.get("/documents/{document_id}", response_model=DocumentAccess)
def get_document(document_id: int, request: Request, db: Session = Depends(get_db), p: Principal = Depends(get_principal)):
    """Document metadata plus view/download URLs (authenticated app endpoint, or a short-lived R2 URL)."""
    doc = document_service.get_or_404(db, document_id)
    authorize_record_patient(db, p, doc.patient_id, "document:read")
    audit(db, p, "document.access", request=request, resource_type="document", resource_id=doc.id, patient_id=doc.patient_id)
    return document_service.access(db, document_id)


@router.get("/documents/{document_id}/content", include_in_schema=False)
def document_content(
    document_id: int, request: Request, download: bool = Query(False), db: Session = Depends(get_db),
    p: Principal = Depends(get_principal),
):
    doc, data = document_service.read_content(db, document_id)
    authorize_record_patient(db, p, doc.patient_id, "document:read")
    audit(db, p, "document.download" if download else "document.view", request=request,
          resource_type="document", resource_id=doc.id, patient_id=doc.patient_id)
    disposition = "attachment" if download else "inline"
    return Response(
        content=data, media_type=doc.mime_type,
        headers={
            "Content-Disposition": f'{disposition}; filename="{doc.original_filename}"',
            "Cache-Control": "private, no-store",
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.delete("/documents/{document_id}", status_code=204)
def delete_document(
    document_id: int, request: Request, db: Session = Depends(get_db), p: Principal = Depends(get_principal)
):
    doc = document_service.get_or_404(db, document_id)
    authorize_record_patient(db, p, doc.patient_id, "document:delete")
    pid = doc.patient_id
    document_service.delete_document(db, document_id, by=p.display)
    audit(db, p, "document.delete", request=request, resource_type="document", resource_id=document_id, patient_id=pid)
    return Response(status_code=204)
