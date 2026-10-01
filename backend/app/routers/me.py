"""Patient rights: see all of your data, and ask for correction or deletion."""
import json
from typing import Literal

from fastapi import APIRouter, Depends, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.errors import AppError
from app.models import DataRequest, MedicalRecord
from app.repositories.record_repo import DETAIL_LOAD
from app.schemas.patient import PatientOut
from app.schemas.record import RecordOut
from app.security.audit import audit
from app.security.deps import get_principal
from app.security.principal import Principal
from app.services import document_service, patient_service, record_service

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
    }
    audit(db, p, "patient.export", request=request, resource_type="patient", resource_id=p.patient_id, patient_id=p.patient_id)
    return Response(
        content=json.dumps(body, indent=2, ensure_ascii=False), media_type="application/json",
        headers={"Content-Disposition": f'attachment; filename="{p.patient_id}-my-health-data.json"', "Cache-Control": "no-store"},
    )


__all__ = ["router", "PatientOut"]
