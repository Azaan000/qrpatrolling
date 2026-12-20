from datetime import time
from app.extensions import db


class ShiftTemplate(db.Model):
    """Reusable shift template for scheduling"""
    __tablename__ = 'shift_templates'

    id = db.Column(db.Integer, primary_key=True)
    site_id = db.Column(db.Integer, db.ForeignKey('sites.id'), nullable=False)
    name = db.Column(db.String(100), nullable=False)
    start_time = db.Column(db.Time, nullable=False)
    end_time = db.Column(db.Time, nullable=False)
    break_duration = db.Column(db.Integer, default=0)  # minutes
    rounds_per_shift = db.Column(db.Integer, default=1, nullable=False)
    round_interval_minutes = db.Column(db.Integer, nullable=True)
    color = db.Column(db.String(20), default='#3B82F6')  # Hex color for calendar
    active = db.Column(db.Boolean, default=True)
    created_at = db.Column(db.DateTime, default=db.func.current_timestamp())
    updated_at = db.Column(db.DateTime, default=db.func.current_timestamp(), onupdate=db.func.current_timestamp())

    # Relationships
    site = db.relationship('Site', backref='shift_templates')
    schedules = db.relationship('Schedule', back_populates='shift_template', lazy='dynamic')

    def to_dict(self):
        return {
            'id': self.id,
            'site_id': self.site_id,
            'name': self.name,
            'start_time': self.start_time.strftime('%H:%M') if self.start_time else None,
            'end_time': self.end_time.strftime('%H:%M') if self.end_time else None,
            'break_duration': self.break_duration,
            'rounds_per_shift': self.rounds_per_shift or 1,
            'round_interval_minutes': self.round_interval_minutes,
            'color': self.color,
            'active': self.active,
            'created_at': self.created_at.isoformat() if self.created_at else None,
            'updated_at': self.updated_at.isoformat() if self.updated_at else None
        }

    def __repr__(self):
        return f'<ShiftTemplate {self.name} ({self.start_time}-{self.end_time})>'
