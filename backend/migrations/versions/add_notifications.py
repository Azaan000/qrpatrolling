"""Add notifications table

Revision ID: add_notifications
Revises: 7972acaf493b
Create Date: 2026-12-10 18:21:45.478000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'add_notifications'
down_revision = '7972acaf493b'
branch_labels = None
depends_on = None


def upgrade():
    # Create notifications table
    op.create_table('notifications',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('site_id', sa.Integer(), nullable=False),
        sa.Column('event_type', sa.String(50), nullable=False),
        sa.Column('round_id', sa.Integer(), nullable=True),
        sa.Column('checkpoint_id', sa.Integer(), nullable=True),
        sa.Column('guard_id', sa.Integer(), nullable=True),
        sa.Column('message', sa.Text(), nullable=False),
        sa.Column('template_params', sa.JSON(), nullable=True),
        sa.Column('recipient_phone', sa.String(20), nullable=True),
        sa.Column('recipient_group', sa.String(100), nullable=True),
        sa.Column('provider_type', sa.String(20), nullable=False),
        sa.Column('status', sa.String(20), nullable=False),
        sa.Column('attempts', sa.Integer(), default=0),
        sa.Column('provider_message_id', sa.String(100), nullable=True),
        sa.Column('error_message', sa.Text(), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.Column('sent_at', sa.DateTime(), nullable=True),
        sa.Column('delivered_at', sa.DateTime(), nullable=True),
        sa.PrimaryKeyConstraint('id'),
        sa.ForeignKeyConstraint(['site_id'], ['sites.id'], ),
        sa.ForeignKeyConstraint(['round_id'], ['rounds.id'], ),
        sa.ForeignKeyConstraint(['checkpoint_id'], ['checkpoints.id'], ),
        sa.ForeignKeyConstraint(['guard_id'], ['users.id'], )
    )

    # Add indexes for performance
    op.create_index('idx_notifications_status', 'notifications', ['status'])
    op.create_index('idx_notifications_created', 'notifications', ['created_at'])
    op.create_index('idx_notifications_site', 'notifications', ['site_id'])

    # Add HMAC token secret to checkpoints
    op.add_column('checkpoints', sa.Column('token_secret', sa.String(64), nullable=True))

    # Add minimum walk time to checkpoints
    op.add_column('checkpoints', sa.Column('min_walk_seconds', sa.Integer(), default=0))

    # Add map coordinates to checkpoints
    op.add_column('checkpoints', sa.Column('map_x', sa.Float(), nullable=True))
    op.add_column('checkpoints', sa.Column('map_y', sa.Float(), nullable=True))

    # Add distance to next checkpoint
    op.add_column('checkpoints', sa.Column('distance_to_next', sa.Float(), nullable=True))


def downgrade():
    op.drop_index('idx_notifications_site')
    op.drop_index('idx_notifications_created')
    op.drop_index('idx_notifications_status')
    op.drop_table('notifications')

    op.drop_column('checkpoints', 'distance_to_next')
    op.drop_column('checkpoints', 'map_y')
    op.drop_column('checkpoints', 'map_x')
    op.drop_column('checkpoints', 'min_walk_seconds')
    op.drop_column('checkpoints', 'token_secret')
