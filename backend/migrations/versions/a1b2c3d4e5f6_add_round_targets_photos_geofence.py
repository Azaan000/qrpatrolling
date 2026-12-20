"""add round targets, incident photo_data, and scan gps geofence columns

Revision ID: a1b2c3d4e5f6
Revises: 3158fd2ce943
Create Date: 2026-12-20 23:33:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'a1b2c3d4e5f6'
down_revision = '3158fd2ce943'
branch_labels = None
depends_on = None


def _existing_columns(table_name: str) -> set:
    inspector = sa.inspect(op.get_bind())
    return {col['name'] for col in inspector.get_columns(table_name)}


def upgrade():
    st_cols = _existing_columns('shift_templates')
    with op.batch_alter_table('shift_templates') as batch_op:
        if 'rounds_per_shift' not in st_cols:
            batch_op.add_column(sa.Column('rounds_per_shift', sa.Integer(), nullable=False, server_default='1'))
        if 'round_interval_minutes' not in st_cols:
            batch_op.add_column(sa.Column('round_interval_minutes', sa.Integer(), nullable=True))

    sched_cols = _existing_columns('schedules')
    with op.batch_alter_table('schedules') as batch_op:
        if 'rounds_per_shift' not in sched_cols:
            batch_op.add_column(sa.Column('rounds_per_shift', sa.Integer(), nullable=True))
        if 'round_interval_minutes' not in sched_cols:
            batch_op.add_column(sa.Column('round_interval_minutes', sa.Integer(), nullable=True))

    inc_cols = _existing_columns('incidents')
    with op.batch_alter_table('incidents') as batch_op:
        if 'photo_data' not in inc_cols:
            batch_op.add_column(sa.Column('photo_data', sa.Text(), nullable=True))

    sd_cols = _existing_columns('scan_details')
    with op.batch_alter_table('scan_details') as batch_op:
        if 'distance_meters' not in sd_cols:
            batch_op.add_column(sa.Column('distance_meters', sa.Float(), nullable=True))
        if 'gps_out_of_range' not in sd_cols:
            batch_op.add_column(sa.Column('gps_out_of_range', sa.Boolean(), nullable=False, server_default=sa.false()))


def downgrade():
    with op.batch_alter_table('scan_details') as batch_op:
        batch_op.drop_column('gps_out_of_range')
        batch_op.drop_column('distance_meters')

    with op.batch_alter_table('incidents') as batch_op:
        batch_op.drop_column('photo_data')

    with op.batch_alter_table('schedules') as batch_op:
        batch_op.drop_column('round_interval_minutes')
        batch_op.drop_column('rounds_per_shift')

    with op.batch_alter_table('shift_templates') as batch_op:
        batch_op.drop_column('round_interval_minutes')
        batch_op.drop_column('rounds_per_shift')
