"""Add qr_nonces table for replay attack prevention

Revision ID: add_qr_nonces
Revises: add_notifications
Create Date: 2026-12-10 18:27:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'add_qr_nonces'
down_revision = 'add_notifications'
branch_labels = None
depends_on = None


def upgrade():
    # Create qr_nonces table
    op.create_table('qr_nonces',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('nonce', sa.String(32), nullable=False),
        sa.Column('checkpoint_id', sa.Integer(), nullable=False),
        sa.Column('guard_id', sa.Integer(), nullable=False),
        sa.Column('used_at', sa.DateTime(), nullable=False),
        sa.PrimaryKeyConstraint('id'),
        sa.ForeignKeyConstraint(['checkpoint_id'], ['checkpoints.id'], ),
        sa.ForeignKeyConstraint(['guard_id'], ['users.id'], )
    )

    # Add unique index on nonce for fast lookup
    op.create_index('idx_qr_nonces_nonce', 'qr_nonces', ['nonce'], unique=True)
    op.create_index('idx_qr_nonces_checkpoint', 'qr_nonces', ['checkpoint_id'])
    op.create_index('idx_qr_nonces_used_at', 'qr_nonces', ['used_at'])


def downgrade():
    op.drop_index('idx_qr_nonces_used_at')
    op.drop_index('idx_qr_nonces_checkpoint')
    op.drop_index('idx_qr_nonces_nonce')
    op.drop_table('qr_nonces')
