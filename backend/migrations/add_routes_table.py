"""Add routes table

Revision ID: add_routes_table
Revises:
Create Date: 2026-12-11 15:55:42.781000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'add_routes_table'
down_revision = None  # Update this to your latest migration revision
branch_labels = None
depends_on = None


def upgrade():
    # Create routes table
    op.create_table('routes',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('site_id', sa.Integer(), nullable=False),
        sa.Column('name', sa.String(length=100), nullable=False),
        sa.Column('description', sa.Text(), nullable=True),
        sa.Column('checkpoint_sequence', sa.JSON(), nullable=False),
        sa.Column('is_active', sa.Boolean(), nullable=False, server_default='1'),
        sa.Column('is_default', sa.Boolean(), nullable=False, server_default='0'),
        sa.Column('created_at', sa.DateTime(), nullable=False, server_default=sa.text('CURRENT_TIMESTAMP')),
        sa.Column('updated_at', sa.DateTime(), nullable=False, server_default=sa.text('CURRENT_TIMESTAMP')),
        sa.ForeignKeyConstraint(['site_id'], ['sites.id'], ),
        sa.PrimaryKeyConstraint('id')
    )
    op.create_index(op.f('ix_routes_site_id'), 'routes', ['site_id'], unique=False)
    op.create_index(op.f('ix_routes_is_active'), 'routes', ['is_active'], unique=False)
    op.create_index(op.f('ix_routes_is_default'), 'routes', ['is_default'], unique=False)

    # Add route_id column to rounds table
    op.add_column('rounds', sa.Column('route_id', sa.Integer(), nullable=True))
    op.create_foreign_key('fk_rounds_route_id', 'rounds', 'routes', ['route_id'], ['id'])
    op.create_index(op.f('ix_rounds_route_id'), 'rounds', ['route_id'], unique=False)


def downgrade():
    # Remove route_id from rounds
    op.drop_index(op.f('ix_rounds_route_id'), table_name='rounds')
    op.drop_constraint('fk_rounds_route_id', 'rounds', type_='foreignkey')
    op.drop_column('rounds', 'route_id')

    # Drop routes table
    op.drop_index(op.f('ix_routes_is_default'), table_name='routes')
    op.drop_index(op.f('ix_routes_is_active'), table_name='routes')
    op.drop_index(op.f('ix_routes_site_id'), table_name='routes')
    op.drop_table('routes')
