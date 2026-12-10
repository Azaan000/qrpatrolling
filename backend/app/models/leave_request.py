from datetime import date, datetime
from enum import Enum
from app.extensions import db


class LeaveStatus(str, Enum):
    pending = "pending"
    approved = "approved"
    rejected = "rejected"


class LeaveRequest(db.Model):
    """Guard leave/time-off requests"""
    __tablename__ = 'leave_requests'

    id = db.Column(db.Integer, primary_key=True)
    guard_id = db.Column(db.Integer, db.ForeignKey('users.id'), nullable=False)
    start_date = db.Column(db.Date, nullable=False)
    end_date = db.Column(db.Date, nullable=False)
    reason = db.Column(db.Text)

    status = db.Column(db.Enum(LeaveStatus), default=LeaveStatus.pending, nullable=False)
    reviewed_by = db.Column(db.Integer, db.ForeignKey('users.id'))
    reviewed_at = db.Column(db.DateTime)
    review_notes = db.Column(db.Text)

    created_at = db.Column(db.DateTime, default=db.func.current_timestamp())
    updated_at = db.Column(db.DateTime, default=db.func.current_timestamp(), onupdate=db.func.current_timestamp())

    # Relationships
    guard = db.relationship('User', foreign_keys=[guard_id], backref='leave_requests')
    reviewer = db.relationship('User', foreign_keys=[reviewed_by])

    def to_dict(self):
        return {
            'id': self.id,
            'guard_id': self.guard_id,
            'guard_name': self.guard.name if self.guard else None,
            'guard_email': self.guard.email if self.guard else None,
            'start_date': self.start_date.isoformat() if self.start_date else None,
            'end_date': self.end_date.isoformat() if self.end_date else None,
            'days_count': (self.end_date - self.start_date).days + 1 if self.start_date and self.end_date else 0,
            'reason': self.reason,
            'status': self.status.value if self.status else None,
            'reviewed_by': self.reviewed_by,
            'reviewer_name': self.reviewer.name if self.reviewer else None,
            'reviewed_at': self.reviewed_at.isoformat() if self.reviewed_at else None,
            'review_notes': self.review_notes,
            'created_at': self.created_at.isoformat() if self.created_at else None,
            'updated_at': self.updated_at.isoformat() if self.updated_at else None
        }

    def __repr__(self):
        return f'<LeaveRequest {self.guard.name if self.guard else "?"} {self.start_date} to {self.end_date} ({self.status})>'
