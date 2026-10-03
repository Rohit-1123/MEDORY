"""Compliance hardening: soft delete + amendment history for records and files, ABHA identifiers.

Revision ID: 0007
Revises: 0006
"""
from alembic import op
import sqlalchemy as sa

revision = "0007"
down_revision = "0006"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("medical_records") as b:
        b.add_column(sa.Column("deleted_at", sa.DateTime()))
        b.add_column(sa.Column("deleted_by", sa.String(200)))
        b.add_column(sa.Column("delete_reason", sa.Text()))
        b.create_index("ix_medical_records_deleted_at", ["deleted_at"])

    with op.batch_alter_table("documents") as b:
        b.add_column(sa.Column("deleted_at", sa.DateTime()))
        b.add_column(sa.Column("deleted_by", sa.String(200)))
        b.create_index("ix_documents_deleted_at", ["deleted_at"])

    op.create_table(
        "record_versions",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("record_id", sa.Integer(), sa.ForeignKey("medical_records.id", ondelete="CASCADE"), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("action", sa.String(10), nullable=False),
        sa.Column("snapshot", sa.Text(), nullable=False),
        sa.Column("at", sa.DateTime(), nullable=False),
        sa.Column("by", sa.String(200), nullable=False),
        sa.Column("reason", sa.Text()),
        sa.UniqueConstraint("record_id", "version", name="uq_record_versions_record_version"),
    )
    op.create_index("ix_record_versions_record_id", "record_versions", ["record_id"])

    with op.batch_alter_table("patients") as b:
        b.add_column(sa.Column("abha_number", sa.Text()))
        b.add_column(sa.Column("abha_number_hash", sa.String(64)))
        b.add_column(sa.Column("abha_address", sa.Text()))
        b.add_column(sa.Column("abha_address_hash", sa.String(64)))
        b.create_index("ix_patients_abha_number_hash", ["abha_number_hash"], unique=True)
        b.create_index("ix_patients_abha_address_hash", ["abha_address_hash"], unique=True)


def downgrade() -> None:
    with op.batch_alter_table("patients") as b:
        b.drop_index("ix_patients_abha_address_hash")
        b.drop_index("ix_patients_abha_number_hash")
        b.drop_column("abha_address_hash")
        b.drop_column("abha_address")
        b.drop_column("abha_number_hash")
        b.drop_column("abha_number")
    op.drop_table("record_versions")
    # Soft-deleted rows would reappear without these columns: make the downgrade destroy them explicitly instead.
    op.execute("DELETE FROM documents WHERE deleted_at IS NOT NULL")
    op.execute("DELETE FROM medical_records WHERE deleted_at IS NOT NULL")
    with op.batch_alter_table("documents") as b:
        b.drop_index("ix_documents_deleted_at")
        b.drop_column("deleted_by")
        b.drop_column("deleted_at")
    with op.batch_alter_table("medical_records") as b:
        b.drop_index("ix_medical_records_deleted_at")
        b.drop_column("delete_reason")
        b.drop_column("deleted_by")
        b.drop_column("deleted_at")
