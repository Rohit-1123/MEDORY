from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base
from app.security.crypto import EncryptedText
from app.utils.dates import utcnow


class ConsentEvent(Base):
    """
    Append-only consent ledger (DPDP / GDPR: consent must be specific, recorded and as easy to withdraw as to give).
    The current state of a purpose is its latest event.
    """

    __tablename__ = "consent_events"

    id: Mapped[int] = mapped_column(primary_key=True)
    patient_id: Mapped[str] = mapped_column(ForeignKey("patients.patient_id", ondelete="CASCADE"), index=True)
    purpose: Mapped[str] = mapped_column(String(30))  # treatment | external_sharing
    action: Mapped[str] = mapped_column(String(10))  # grant | withdraw
    at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    actor_kind: Mapped[str] = mapped_column(String(10))  # patient | staff | system
    actor_label: Mapped[str] = mapped_column(String(200))
    notice_version: Mapped[str] = mapped_column(String(20))  # which privacy notice the patient was shown


class ShareLink(Base):
    """A patient-issued, time-limited, revocable code that lets an outside clinician read part of the record."""

    __tablename__ = "share_links"

    id: Mapped[int] = mapped_column(primary_key=True)
    patient_id: Mapped[str] = mapped_column(ForeignKey("patients.patient_id", ondelete="CASCADE"), index=True)
    code_hash: Mapped[str] = mapped_column(String(64), unique=True, index=True)  # the code itself is never stored
    recipient: Mapped[str | None] = mapped_column(EncryptedText)
    record_types: Mapped[str] = mapped_column(String(200))  # comma-separated scope
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    expires_at: Mapped[datetime] = mapped_column(DateTime)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime)
    open_count: Mapped[int] = mapped_column(Integer, default=0)
    last_opened_at: Mapped[datetime | None] = mapped_column(DateTime)
