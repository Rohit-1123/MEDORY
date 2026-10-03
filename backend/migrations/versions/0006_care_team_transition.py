"""Upgrade transition: existing clinicians keep access to existing patients for 30 days.

Before 0004, every doctor and nurse could open every record. Without this, the upgrade would lock all of them out
of all patients at once. Each transitional assignment is visible on the care-team card and to the patient, expires
by itself, and can be removed early; meanwhile the front desk assigns real care teams. Administrators get none:
care-team access deliberately limits them to patients they are actually assigned to.

Revision ID: 0006
Revises: 0005
"""
from datetime import datetime, timedelta, timezone

from alembic import op
import sqlalchemy as sa

revision = "0006"
down_revision = "0005"
branch_labels = None
depends_on = None

LABEL = "System: upgrade to care-team access"


def upgrade() -> None:
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    op.get_bind().execute(
        sa.text("""
            INSERT INTO access_grants (user_id, patient_id, kind, reason, granted_by, created_at, expires_at)
            SELECT u.id, p.patient_id, 'care', NULL, :label, :now, :until
            FROM users u CROSS JOIN patients p
            WHERE u.is_active AND u.role IN ('doctor', 'nurse')
        """),
        {"label": LABEL, "now": now, "until": now + timedelta(days=30)},
    )


def downgrade() -> None:
    op.get_bind().execute(sa.text("DELETE FROM access_grants WHERE granted_by = :label"), {"label": LABEL})
