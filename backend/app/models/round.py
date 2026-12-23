import enum
from datetime import datetime
from app.extensions import db


class RoundStatus(str, enum.Enum):
    scheduled = "scheduled"
    open = "open"
    in_progress = "in_progress"
    complete = "complete"
    incomplete = "incomplete"
    missed = "missed"


class Round(db.Model):
    __tablename__ = "rounds"

    id = db.Column(db.Integer, primary_key=True)
    site_id = db.Column(db.Integer, db.ForeignKey("sites.id"), nullable=False)
    shift_id = db.Column(db.Integer, db.ForeignKey("shifts.id"), nullable=True)
    route_id = db.Column(db.Integer, db.ForeignKey("routes.id"), nullable=True)
    scheduled_for = db.Column(db.DateTime, nullable=False)
    window_opens = db.Column(db.DateTime, nullable=False)
    must_start_by = db.Column(db.DateTime, nullable=False)
    due_by = db.Column(db.DateTime, nullable=True)
    assigned_guard_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=True)
    actual_guard_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=True)
    status = db.Column(db.Enum(RoundStatus), nullable=False, default=RoundStatus.scheduled)
    started_at = db.Column(db.DateTime, nullable=True)
    closed_at = db.Column(db.DateTime, nullable=True)
    is_demo = db.Column(db.Boolean, default=False)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    site = db.relationship("Site", back_populates="rounds")
    shift = db.relationship("Shift", back_populates="rounds")
    assigned_guard = db.relationship("User", foreign_keys=[assigned_guard_id])
    actual_guard = db.relationship("User", foreign_keys=[actual_guard_id])
    scans = db.relationship("Scan", back_populates="round", lazy="dynamic",
                            order_by="Scan.server_time")

    def to_dict(self):
        return {
            "id": self.id,
            "scheduled_for": self.scheduled_for.isoformat() if self.scheduled_for else None,
            "window_opens": self.window_opens.isoformat() if self.window_opens else None,
            "must_start_by": self.must_start_by.isoformat() if self.must_start_by else None,
            "due_by": self.due_by.isoformat() if self.due_by else None,
            "status": self.status.value,
            "started_at": self.started_at.isoformat() if self.started_at else None,
            "closed_at": self.closed_at.isoformat() if self.closed_at else None,
            "assigned_guard": self.assigned_guard.to_dict() if self.assigned_guard else None,
            "actual_guard": self.actual_guard.to_dict() if self.actual_guard else None,
            "route_id": self.route_id,
            "is_demo": self.is_demo,
        }

    def __repr__(self):
        return f"<Round {self.id} {self.status.value} {self.scheduled_for}>"
