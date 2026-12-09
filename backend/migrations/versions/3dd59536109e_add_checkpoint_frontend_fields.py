"""Add checkpoint frontend fields

Revision ID: 3dd59536109e
Revises: a6e78365e152
Create Date: 2026-12-10 00:10:18.911467

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = '3dd59536109e'
down_revision = 'a6e78365e152'
branch_labels = None
depends_on = None


def upgrade():
    # Add new columns to checkpoints table
    op.add_column('checkpoints', sa.Column('qr_code', sa.String(100), nullable=True))
    op.add_column('checkpoints', sa.Column('location', sa.String(200), nullable=True))
    op.add_column('checkpoints', sa.Column('floor', sa.String(50), nullable=True))
    op.add_column('checkpoints', sa.Column('instructions', sa.Text(), nullable=True))
    op.add_column('checkpoints', sa.Column('active', sa.Boolean(), nullable=False, server_default='1'))


def downgrade():
    # Remove added columns
    op.drop_column('checkpoints', 'active')
    op.drop_column('checkpoints', 'instructions')
    op.drop_column('checkpoints', 'floor')
    op.drop_column('checkpoints', 'location')
    op.drop_column('checkpoints', 'qr_code')
