from app.models.consent import ConsentEvent, ShareLink
from app.models.document import Document
from app.models.patient import Patient, PatientIdCounter
from app.models.record import (
    Admission,
    Consultation,
    LabReport,
    MedicalRecord,
    Medicine,
    Prescription,
    RecordVersion,
)
from app.models.user import AccessGrant, AuditLog, AuthSession, AuthThrottle, DataRequest, StoredObject, User

__all__ = [
    "AccessGrant", "Admission", "AuditLog", "AuthSession", "AuthThrottle", "ConsentEvent", "Consultation", "DataRequest",
    "Document", "ShareLink",
    "LabReport", "MedicalRecord", "Medicine", "Patient", "PatientIdCounter", "Prescription", "RecordVersion", "StoredObject",
    "User",
]


# ---- Soft delete, enforced in one place ---------------------------------------------------------------
# Every ORM query hides deleted records and documents (timelines, counts, exports, shares, lazy loads...), so a
# forgotten filter can't leak them. Admin screens opt in with .execution_options(include_deleted=True).
from sqlalchemy import event  # noqa: E402
from sqlalchemy.orm import Session, with_loader_criteria  # noqa: E402


@event.listens_for(Session, "do_orm_execute")
def _hide_soft_deleted(state):
    if (
        state.is_select
        and not state.is_column_load
        and not state.is_relationship_load
        and not state.execution_options.get("include_deleted", False)
    ):
        state.statement = state.statement.options(
            with_loader_criteria(MedicalRecord, lambda cls: cls.deleted_at.is_(None), include_aliases=True),
            with_loader_criteria(Document, lambda cls: cls.deleted_at.is_(None), include_aliases=True),
        )
