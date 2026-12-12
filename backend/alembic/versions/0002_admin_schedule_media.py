"""Add admin security and scheduled campaign delivery."""
from alembic import op
import sqlalchemy as sa

revision = "0002_admin_schedule_media"
down_revision = "0001_initial"
branch_labels = None
depends_on = None

def upgrade():
    op.create_table(
        "admin_users",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("username", sa.String(80), nullable=False),
        sa.Column("password_hash", sa.String(255), nullable=False),
        sa.Column("role", sa.String(20), nullable=False, server_default="operator"),
        sa.Column("totp_secret", sa.String(255), nullable=True),
        sa.Column("totp_enabled", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("enabled", sa.Boolean(), nullable=False, server_default=sa.true()),
    )
    op.create_index("ux_admin_users_username", "admin_users", ["username"], unique=True)
    op.add_column("campaigns", sa.Column("media_id", sa.Integer(), nullable=True))
    op.add_column("campaigns", sa.Column("scheduled_at", sa.DateTime(timezone=True), nullable=True))
    op.create_foreign_key("fk_campaigns_media_id", "campaigns", "media", ["media_id"], ["id"], ondelete="SET NULL")
    op.create_index("ix_campaigns_status", "campaigns", ["status"])
    op.create_index("ix_campaigns_scheduled_at", "campaigns", ["scheduled_at"])
    op.add_column("campaign_deliveries", sa.Column("attempts", sa.Integer(), nullable=False, server_default="0"))
    op.create_index("ix_campaign_deliveries_status", "campaign_deliveries", ["status"])

def downgrade():
    op.drop_index("ix_campaign_deliveries_status", table_name="campaign_deliveries")
    op.drop_column("campaign_deliveries", "attempts")
    op.drop_index("ix_campaigns_scheduled_at", table_name="campaigns")
    op.drop_index("ix_campaigns_status", table_name="campaigns")
    op.drop_constraint("fk_campaigns_media_id", "campaigns", type_="foreignkey")
    op.drop_column("campaigns", "scheduled_at")
    op.drop_column("campaigns", "media_id")
    op.drop_index("ux_admin_users_username", table_name="admin_users")
    op.drop_table("admin_users")
