import enum
from datetime import datetime
from app.extensions import db


class NotificationStatus(str, enum.Enum):
    pending = "pending"
    sent = "sent"
    failed = "failed"


class Notification(db.Model):
    __tablename__ = "notifications"

    id = db.Column(db.Integer, primary_key=True)
    site_id = db.Column(db.Integer, db.ForeignKey("sites.id"), nullable=False)
    event_type = db.Column(db.String(64), nullable=False)
    recipient_phone = db.Column(db.String(32), nullable=True)
    provider = db.Column(db.String(32), nullable=False, default="mock")
    payload_json = db.Column(db.Text, default="{}")
    status = db.Column(db.Enum(NotificationStatus), nullable=False,
                       default=NotificationStatus.pending)
    attempts = db.Column(db.Integer, default=0)
    provider_message_id = db.Column(db.String(200), nullable=True)
    error = db.Column(db.Text, nullable=True)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    sent_at = db.Column(db.DateTime, nullable=True)
    next_retry_at = db.Column(db.DateTime, nullable=True)

    site = db.relationship("Site", back_populates="notifications")

    def to_dict(self):
        return {
            "id": self.id,
            "event_type": self.event_type,
            "recipient_phone": self.recipient_phone,
            "provider": self.provider,
            "status": self.status.value,
            "attempts": self.attempts,
            "provider_message_id": self.provider_message_id,
            "error": self.error,
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "sent_at": self.sent_at.isoformat() if self.sent_at else None,
        }

    def __repr__(self):
        return f"<Notification {self.id} {self.event_type} {self.status.value}>"
