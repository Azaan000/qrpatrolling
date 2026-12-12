from datetime import datetime
from app.extensions import db


class Route(db.Model):
    """Patrol route model - defines different checkpoint sequences"""
    __tablename__ = 'routes'

    id = db.Column(db.Integer, primary_key=True)
    site_id = db.Column(db.Integer, db.ForeignKey('sites.id'), nullable=False)
    name = db.Column(db.String(100), nullable=False)
    description = db.Column(db.Text)
    checkpoint_sequence = db.Column(db.JSON, nullable=False)  # List of checkpoint IDs in order
    is_active = db.Column(db.Boolean, default=True, nullable=False)
    is_default = db.Column(db.Boolean, default=False, nullable=False)
    created_at = db.Column(db.DateTime, default=datetime.utcnow, nullable=False)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)

    # Relationships
    site = db.relationship('Site', backref='routes')
    rounds = db.relationship('Round', backref='route', lazy='dynamic')

    def to_dict(self):
        """Convert route to dictionary"""
        return {
            'id': self.id,
            'site_id': self.site_id,
            'name': self.name,
            'description': self.description,
            'checkpoint_sequence': self.checkpoint_sequence,
            'is_active': self.is_active,
            'is_default': self.is_default,
            'checkpoint_count': len(self.checkpoint_sequence) if self.checkpoint_sequence else 0,
            'created_at': self.created_at.isoformat() if self.created_at else None,
            'updated_at': self.updated_at.isoformat() if self.updated_at else None
        }

    def __repr__(self):
        return f'<Route {self.name}>'
