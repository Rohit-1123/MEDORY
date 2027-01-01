"""Privacy core: care-team / break-glass access grants, staff TOTP, hash-chained audit, field encryption.

Revision ID: 0004
Revises: 0003
"""
from alembic import op
import sqlalchemy as sa

from app.security.crypto import encrypt_bytes, encrypt_text

revision = "0004"
down_revision = "0003"
branch_labels = None
depends_on = None

# Columns encrypted at rest from now on (existing plaintext is encrypted below).
ENCRYPTED = {
    "patients": ("address", "allergies", "conditions", "current_medications"),
    "medical_records": ("description",),
    "consultations": ("symptoms", "diagnosis", "clinical_notes", "follow_up"),
    "prescriptions": ("notes",),
    "lab_reports": ("notes", "results"),
    "admissions": ("reason", "diagnosis"),
    "documents": ("description",),
    "data_requests": ("message",),
}


def _encrypt(value):
    if value is not None and not isinstance(value, str):
        value = str(value)
    return value if value and value.startswith("enc1:") else encrypt_text(value)  # safe to re-run


def upgrade() -> None:
    bind = op.get_bind()
    is_pg = bind.dialect.name == "postgresql"

    with op.batch_alter_table("users") as b:
        b.add_column(sa.Column("mfa_secret", sa.Text()))
        b.add_column(sa.Column("mfa_enabled", sa.Boolean(), nullable=False, server_default=sa.false()))
        b.add_column(sa.Column("mfa_last_step", sa.Integer()))

    with op.batch_alter_table("audit_logs") as b:
        b.add_column(sa.Column("prev_hash", sa.String(64)))
        b.add_column(sa.Column("hash", sa.String(64)))

    op.create_table(
        "access_grants",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("patient_id", sa.String(20), sa.ForeignKey("patients.patient_id", ondelete="CASCADE"), nullable=False),
        sa.Column("kind", sa.String(10), nullable=False),
        sa.Column("reason", sa.Text()),
        sa.Column("granted_by", sa.String(200), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("expires_at", sa.DateTime(), nullable=False),
        sa.Column("revoked_at", sa.DateTime()),
        sa.Column("revoked_by", sa.String(200)),
        sa.Column("reviewed_at", sa.DateTime()),
        sa.Column("reviewed_by", sa.String(200)),
        sa.Column("review_outcome", sa.String(12)),
        sa.Column("review_note", sa.Text()),
    )
    op.create_index("ix_access_grants_user_id", "access_grants", ["user_id"])
    op.create_index("ix_access_grants_patient_id", "access_grants", ["patient_id"])
    op.create_index("ix_access_grants_expires_at", "access_grants", ["expires_at"])

    # Lab results were a JSON column; encrypted JSON is stored as text.
    if is_pg:
        op.execute("ALTER TABLE lab_reports ALTER COLUMN results TYPE TEXT USING results::text")

    # Encrypt what is already there.
    for table, columns in ENCRYPTED.items():
        rows = bind.execute(sa.text(f"SELECT id, {', '.join(columns)} FROM {table}")).mappings().all()
        for row in rows:
            values = {c: _encrypt(row[c]) for c in columns}
            if values != {c: row[c] for c in columns}:
                sets = ", ".join(f"{c} = :{c}" for c in columns)
                bind.execute(sa.text(f"UPDATE {table} SET {sets} WHERE id = :id"), {**values, "id": row["id"]})
    for key, data in bind.execute(sa.text("SELECT key, data FROM stored_objects")).all():
        bind.execute(sa.text("UPDATE stored_objects SET data = :d WHERE key = :k"), {"d": encrypt_bytes(bytes(data)), "k": key})

    # Defence in depth on PostgreSQL: the audit table can only be appended to.
    if is_pg:
        op.execute("""
            CREATE OR REPLACE FUNCTION medory_audit_append_only() RETURNS trigger AS $$
            BEGIN
                RAISE EXCEPTION 'audit_logs is append-only';
            END;
            $$ LANGUAGE plpgsql;
        """)
        op.execute("""
            CREATE TRIGGER audit_logs_append_only BEFORE UPDATE OR DELETE ON audit_logs
            FOR EACH ROW EXECUTE FUNCTION medory_audit_append_only();
        """)


def downgrade() -> None:
    # Encrypted values stay encrypted: decrypting would need the application key and is deliberately not automatic.
    if op.get_bind().dialect.name == "postgresql":
        op.execute("DROP TRIGGER IF EXISTS audit_logs_append_only ON audit_logs")
        op.execute("DROP FUNCTION IF EXISTS medory_audit_append_only()")
    op.drop_table("access_grants")
    with op.batch_alter_table("audit_logs") as b:
        b.drop_column("hash")
        b.drop_column("prev_hash")
    with op.batch_alter_table("users") as b:
        b.drop_column("mfa_last_step")
        b.drop_column("mfa_enabled")
        b.drop_column("mfa_secret")
