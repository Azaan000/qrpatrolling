from datetime import datetime
from app.extensions import db


class Scan(db.Model):
    __tablename__ = "scans"

    id = db.Column(db.Integer, primary_key=True)
    round_id = db.Column(db.Integer, db.ForeignKey("rounds.id"), nullable=False)
    checkpoint_id = db.Column(db.Integer, db.ForeignKey("checkpoints.id"), nullable=False)
    guard_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)
    server_time = db.Column(db.DateTime, nullable=False, default=datetime.utcnow)
    client_time = db.Column(db.DateTime, nullable=True)
    synced_late = db.Column(db.Boolean, default=False)
    valid = db.Column(db.Boolean, nullable=False, default=True)
    reject_reason = db.Column(db.String(500), nullable=True)
    idempotency_key = db.Column(db.String(64), nullable=False, unique=True)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    round = db.relationship("Round", back_populates="scans")
    checkpoint = db.relationship("Checkpoint", back_populates="scans")
    guard = db.relationship("User")

    def to_dict(self):
        return {
            "id": self.id,
            "round_id": self.round_id,
            "checkpoint_id": self.checkpoint_id,
            "checkpoint_name": self.checkpoint.name if self.checkpoint else None,
            "checkpoint_order": self.checkpoint.order if self.checkpoint else None,
            "guard_id": self.guard_id,
            "guard_name": self.guard.name if self.guard else None,
            "server_time": self.server_time.isoformat() if self.server_time else None,
            "client_time": self.client_time.isoformat() if self.client_time else None,
            "synced_late": self.synced_late,
            "valid": self.valid,
            "reject_reason": self.reject_reason,
        }

    def __repr__(self):
        return f"<Scan {self.id} round={self.round_id} cp={self.checkpoint_id} valid={self.valid}>"
