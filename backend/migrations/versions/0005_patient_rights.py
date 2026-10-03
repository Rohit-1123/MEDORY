"""Patient rights: consent ledger and patient-issued share links.

Revision ID: 0005
Revises: 0004
"""
from alembic import op
import sqlalchemy as sa

revision = "0005"
down_revision = "0004"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "consent_events",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("patient_id", sa.String(20), sa.ForeignKey("patients.patient_id", ondelete="CASCADE"), nullable=False),
        sa.Column("purpose", sa.String(30), nullable=False),
        sa.Column("action", sa.String(10), nullable=False),
        sa.Column("at", sa.DateTime(), nullable=False),
        sa.Column("actor_kind", sa.String(10), nullable=False),
        sa.Column("actor_label", sa.String(200), nullable=False),
        sa.Column("notice_version", sa.String(20), nullable=False),
    )
    op.create_index("ix_consent_events_patient_id", "consent_events", ["patient_id"])

    op.create_table(
        "share_links",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("patient_id", sa.String(20), sa.ForeignKey("patients.patient_id", ondelete="CASCADE"), nullable=False),
        sa.Column("code_hash", sa.String(64), nullable=False),
        sa.Column("recipient", sa.Text()),
        sa.Column("record_types", sa.String(200), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("expires_at", sa.DateTime(), nullable=False),
        sa.Column("revoked_at", sa.DateTime()),
        sa.Column("open_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("last_opened_at", sa.DateTime()),
    )
    op.create_index("ix_share_links_patient_id", "share_links", ["patient_id"])
    op.create_index("ix_share_links_code_hash", "share_links", ["code_hash"], unique=True)

    # The consent confirmed at registration becomes the first ledger entry.
    op.execute("""
        INSERT INTO consent_events (patient_id, purpose, action, at, actor_kind, actor_label, notice_version)
        SELECT patient_id, 'treatment', 'grant', consent_at, 'staff',
               'Confirmed at registration by ' || COALESCE(consent_by, 'staff'), 'pre-2026-10'
        FROM patients WHERE consent_at IS NOT NULL
    """)


def downgrade() -> None:
    op.drop_table("share_links")
    op.drop_table("consent_events")
