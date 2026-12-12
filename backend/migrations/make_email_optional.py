"""Make email optional for guards

Revision ID: make_email_optional
Revises: add_routes_table
Create Date: 2026-12-11 16:12:34

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'make_email_optional'
down_revision = 'add_routes_table'
branch_labels = None
depends_on = None


def upgrade():
    # Drop the unique constraint on site_id and email
    try:
        op.drop_constraint('uq_user_site_email', 'users', type_='unique')
    except:
        pass  # Constraint might not exist

    # Make email nullable
    op.alter_column('users', 'email',
                    existing_type=sa.String(length=200),
                    nullable=True)


def downgrade():
    # Make email non-nullable again
    op.alter_column('users', 'email',
                    existing_type=sa.String(length=200),
                    nullable=False)

    # Recreate the unique constraint
    op.create_unique_constraint('uq_user_site_email', 'users', ['site_id', 'email'])
