from datetime import date
from app.extensions import db


class GuardAvailability(db.Model):
    """Track guard availability for scheduling"""
    __tablename__ = 'guard_availability'

    id = db.Column(db.Integer, primary_key=True)
    guard_id = db.Column(db.Integer, db.ForeignKey('users.id'), nullable=False)
    date = db.Column(db.Date, nullable=False)
    available = db.Column(db.Boolean, default=True)
    reason = db.Column(db.String(200))
    created_at = db.Column(db.DateTime, default=db.func.current_timestamp())

    # Relationships
    guard = db.relationship('User', backref='availability')

    # Composite unique constraint
    __table_args__ = (
        db.UniqueConstraint('guard_id', 'date', name='unique_guard_date_availability'),
    )

    def to_dict(self):
        return {
            'id': self.id,
            'guard_id': self.guard_id,
            'guard_name': self.guard.name if self.guard else None,
            'date': self.date.isoformat() if self.date else None,
            'available': self.available,
            'reason': self.reason,
            'created_at': self.created_at.isoformat() if self.created_at else None
        }

    def __repr__(self):
        status = "available" if self.available else "unavailable"
        return f'<GuardAvailability {self.guard.name if self.guard else "?"} {status} on {self.date}>'
