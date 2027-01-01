from fastapi import APIRouter, Depends
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.database import get_db

router = APIRouter(tags=["health"])


@router.get("/health")
@router.head("/health", include_in_schema=False)  # uptime monitors often use HEAD
def health() -> dict[str, str]:
    """Liveness: cheap, touches nothing. Used by the platform health check and the keep-awake ping."""
    return {"status": "ok"}


@router.get("/health/ready")
@router.head("/health/ready", include_in_schema=False)
def ready(db: Session = Depends(get_db)):
    """Readiness: also proves the database answers. Point uptime monitors here."""
    try:
        db.execute(text("SELECT 1"))
    except Exception:  # noqa: BLE001 - any failure means not ready
        return JSONResponse({"status": "database_unavailable"}, status_code=503)
    return {"status": "ok"}
