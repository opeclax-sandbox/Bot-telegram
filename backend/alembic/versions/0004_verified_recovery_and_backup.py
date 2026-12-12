"""Verified recovery email and one-time 2FA backup codes."""
from alembic import op
import sqlalchemy as sa

revision = "0004_verified_recovery_and_backup"
down_revision = "0003_auth_hardening"
branch_labels = None
depends_on = None

def upgrade():
    op.add_column("admin_users", sa.Column("pending_recovery_email", sa.String(254), nullable=True))
    op.add_column("admin_users", sa.Column("recovery_email_verified", sa.Boolean(), nullable=False, server_default=sa.false()))
    op.create_table(
        "recovery_email_verifications",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("admin_id", sa.Integer(), sa.ForeignKey("admin_users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("token_hash", sa.String(64), nullable=False),
        sa.Column("email", sa.String(254), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("used_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
    )
    op.create_index("ix_recovery_email_verifications_admin_id", "recovery_email_verifications", ["admin_id"])
    op.create_index("ix_recovery_email_verifications_token_hash", "recovery_email_verifications", ["token_hash"], unique=True)
    op.create_table(
        "two_factor_backup_codes",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("admin_id", sa.Integer(), sa.ForeignKey("admin_users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("code_hash", sa.String(64), nullable=False),
        sa.Column("used_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
    )
    op.create_index("ix_two_factor_backup_codes_admin_id", "two_factor_backup_codes", ["admin_id"])
    op.create_index("ix_two_factor_backup_codes_code_hash", "two_factor_backup_codes", ["code_hash"], unique=True)

def downgrade():
    op.drop_index("ix_two_factor_backup_codes_code_hash", table_name="two_factor_backup_codes")
    op.drop_index("ix_two_factor_backup_codes_admin_id", table_name="two_factor_backup_codes")
    op.drop_table("two_factor_backup_codes")
    op.drop_index("ix_recovery_email_verifications_token_hash", table_name="recovery_email_verifications")
    op.drop_index("ix_recovery_email_verifications_admin_id", table_name="recovery_email_verifications")
    op.drop_table("recovery_email_verifications")
    op.drop_column("admin_users", "recovery_email_verified")
    op.drop_column("admin_users", "pending_recovery_email")
