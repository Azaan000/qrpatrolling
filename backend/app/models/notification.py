from sqlalchemy import Column, Integer, String, Text, DateTime, Enum, JSON, Boolean
from app.extensions import db
from datetime import datetime
import enum


class NotificationStatus(enum.Enum):
    pending = "pending"
    sent = "sent"
    failed = "failed"
    delivered = "delivered"  # From webhook confirmation


class NotificationEventType(enum.Enum):
    round_started = "round_started"
    checkpoint_scanned = "checkpoint_scanned"
    round_completed = "round_completed"
    round_incomplete = "round_incomplete"
    round_missed = "round_missed"
    round_overdue = "round_overdue"
    guard_takeover = "guard_takeover"
    scan_rejected = "scan_rejected"
    incident_reported = "incident_reported"
    shift_no_show = "shift_no_show"
    shift_summary = "shift_summary"
    gps_out_of_range = "gps_out_of_range"
    leave_reviewed = "leave_reviewed"


class Notification(db.Model):
    __tablename__ = 'notifications'

    id = db.Column(db.Integer, primary_key=True)
    site_id = db.Column(db.Integer, db.ForeignKey('sites.id'), nullable=False)

    # Event details
    event_type = db.Column(db.Enum(NotificationEventType), nullable=False)
    round_id = db.Column(db.Integer, db.ForeignKey('rounds.id'), nullable=True)
    checkpoint_id = db.Column(db.Integer, db.ForeignKey('checkpoints.id'), nullable=True)
    guard_id = db.Column(db.Integer, db.ForeignKey('users.id'), nullable=True)

    # Message
    message = db.Column(db.Text, nullable=False)
    template_params = db.Column(db.JSON, nullable=True)  # For WhatsApp template variables

    # Recipients
    recipient_phone = db.Column(db.String(20), nullable=True)  # For direct messages
    recipient_group = db.Column(db.String(100), nullable=True)  # For group messages

    # Provider & delivery
    provider_type = db.Column(db.String(20), nullable=False)  # mock, cloud_direct, cloud_group
    status = db.Column(db.Enum(NotificationStatus), default=NotificationStatus.pending)
    attempts = db.Column(db.Integer, default=0)
    provider_message_id = db.Column(db.String(100), nullable=True)  # From WhatsApp API
    error_message = db.Column(db.Text, nullable=True)

    # Timestamps
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    sent_at = db.Column(db.DateTime, nullable=True)
    delivered_at = db.Column(db.DateTime, nullable=True)

    # Relationships
    site = db.relationship('Site', back_populates='notifications')
    round = db.relationship('Round', backref='round_notifications', foreign_keys=[round_id])
    checkpoint = db.relationship('Checkpoint', backref='checkpoint_notifications', foreign_keys=[checkpoint_id])
    guard = db.relationship('User', backref='guard_notifications', foreign_keys=[guard_id])

    def to_dict(self):
        def _iso_utc(dt):
            if not dt:
                return None
            return dt.isoformat() + ("Z" if dt.tzinfo is None else "")

        return {
            'id': self.id,
            'event_type': self.event_type.value,
            'message': self.message,
            'recipient_phone': self.recipient_phone,
            'recipient_group': self.recipient_group,
            'provider_type': self.provider_type,
            'status': self.status.value,
            'attempts': self.attempts,
            'provider_message_id': self.provider_message_id,
            'error_message': self.error_message,
            'created_at': _iso_utc(self.created_at),
            'sent_at': _iso_utc(self.sent_at),
            'delivered_at': _iso_utc(self.delivered_at),
            'round_id': self.round_id,
            'checkpoint_id': self.checkpoint_id,
            'guard_id': self.guard_id
        }
