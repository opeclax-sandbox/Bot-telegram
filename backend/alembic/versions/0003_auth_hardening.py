"""Add login lockout, recovery email, revocable sessions and reset tokens."""
from alembic import op
import sqlalchemy as sa

revision = "0003_auth_hardening"
down_revision = "0002_admin_schedule_media"
branch_labels = None
depends_on = None

def upgrade():
    op.add_column("admin_users", sa.Column("recovery_email", sa.String(254), nullable=True))
    op.add_column("admin_users", sa.Column("failed_login_attempts", sa.Integer(), nullable=False, server_default="0"))
    op.add_column("admin_users", sa.Column("lockout_count", sa.Integer(), nullable=False, server_default="0"))
    op.add_column("admin_users", sa.Column("locked_until", sa.DateTime(timezone=True), nullable=True))
    op.add_column("admin_users", sa.Column("token_version", sa.Integer(), nullable=False, server_default="0"))
    op.create_table(
        "password_reset_tokens",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("admin_id", sa.Integer(), sa.ForeignKey("admin_users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("token_hash", sa.String(64), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("used_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
    )
    op.create_index("ix_password_reset_tokens_admin_id", "password_reset_tokens", ["admin_id"])
    op.create_index("ix_password_reset_tokens_token_hash", "password_reset_tokens", ["token_hash"], unique=True)

def downgrade():
    op.drop_index("ix_password_reset_tokens_token_hash", table_name="password_reset_tokens")
    op.drop_index("ix_password_reset_tokens_admin_id", table_name="password_reset_tokens")
    op.drop_table("password_reset_tokens")
    op.drop_column("admin_users", "token_version")
    op.drop_column("admin_users", "locked_until")
    op.drop_column("admin_users", "lockout_count")
    op.drop_column("admin_users", "failed_login_attempts")
    op.drop_column("admin_users", "recovery_email")
