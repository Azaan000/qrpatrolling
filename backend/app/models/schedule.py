from datetime import datetime, date, time
from enum import Enum
from app.extensions import db


class ScheduleStatus(str, Enum):
    scheduled = "scheduled"
    completed = "completed"
    cancelled = "cancelled"
    no_show = "no_show"


class Schedule(db.Model):
    """Guard shift schedules"""
    __tablename__ = 'schedules'

    id = db.Column(db.Integer, primary_key=True)
    site_id = db.Column(db.Integer, db.ForeignKey('sites.id'), nullable=False)
    guard_id = db.Column(db.Integer, db.ForeignKey('users.id'), nullable=False)
    shift_template_id = db.Column(db.Integer, db.ForeignKey('shift_templates.id'), nullable=True)

    scheduled_date = db.Column(db.Date, nullable=False)
    start_time = db.Column(db.Time, nullable=False)
    end_time = db.Column(db.Time, nullable=False)

    status = db.Column(db.Enum(ScheduleStatus), default=ScheduleStatus.scheduled, nullable=False)
    notes = db.Column(db.Text)

    # Tracking
    actual_start_time = db.Column(db.DateTime)
    actual_end_time = db.Column(db.DateTime)

    created_at = db.Column(db.DateTime, default=db.func.current_timestamp())
    updated_at = db.Column(db.DateTime, default=db.func.current_timestamp(), onupdate=db.func.current_timestamp())
    created_by = db.Column(db.Integer, db.ForeignKey('users.id'))

    # Relationships
    site = db.relationship('Site', backref='schedules')
    guard = db.relationship('User', foreign_keys=[guard_id], backref='schedules')
    shift_template = db.relationship('ShiftTemplate', back_populates='schedules')
    creator = db.relationship('User', foreign_keys=[created_by])

    def to_dict(self):
        return {
            'id': self.id,
            'site_id': self.site_id,
            'guard_id': self.guard_id,
            'guard_name': self.guard.name if self.guard else None,
            'shift_template_id': self.shift_template_id,
            'shift_template_name': self.shift_template.name if self.shift_template else None,
            'shift_template_color': self.shift_template.color if self.shift_template else '#3B82F6',
            'scheduled_date': self.scheduled_date.isoformat() if self.scheduled_date else None,
            'start_time': self.start_time.strftime('%H:%M') if self.start_time else None,
            'end_time': self.end_time.strftime('%H:%M') if self.end_time else None,
            'status': self.status.value if self.status else None,
            'notes': self.notes,
            'actual_start_time': self.actual_start_time.isoformat() if self.actual_start_time else None,
            'actual_end_time': self.actual_end_time.isoformat() if self.actual_end_time else None,
            'created_at': self.created_at.isoformat() if self.created_at else None,
            'created_by': self.created_by
        }

    def __repr__(self):
        return f'<Schedule {self.guard.name if self.guard else "?"} on {self.scheduled_date}>'
