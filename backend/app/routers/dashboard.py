from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.database import get_db
from app.schemas.record import DashboardStats
from app.models import MedicalRecord
from app.security.access import visible_filter
from app.security.deps import require
from app.security.principal import Principal
from app.services import record_service

router = APIRouter(prefix="/dashboard", tags=["dashboard"])


@router.get("/stats", response_model=DashboardStats)
def stats(db: Session = Depends(get_db), p: Principal = Depends(require("dashboard:read"))):
    data = record_service.dashboard(db, visible_filter(p, MedicalRecord.patient_id))
    if not p.can("record:read"):
        data.recent_activity = []  # the feed shows clinical summaries: front-desk roles don't get it
    return data
