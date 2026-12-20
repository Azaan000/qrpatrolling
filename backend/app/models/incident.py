from datetime import datetime
from enum import Enum
from app.extensions import db


class IncidentSeverity(str, Enum):
    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"
    CRITICAL = "critical"


class IncidentStatus(str, Enum):
    REPORTED = "reported"
    IN_PROGRESS = "in_progress"
    RESOLVED = "resolved"
    CLOSED = "closed"


class IncidentType(str, Enum):
    EQUIPMENT_MALFUNCTION = "equipment_malfunction"
    SAFETY_HAZARD = "safety_hazard"
    SUSPICIOUS_ACTIVITY = "suspicious_activity"
    MAINTENANCE_NEEDED = "maintenance_needed"
    SECURITY_BREACH = "security_breach"
    OTHER = "other"


class Incident(db.Model):
    __tablename__ = "incidents"

    id = db.Column(db.Integer, primary_key=True)
    checkpoint_id = db.Column(db.Integer, db.ForeignKey("checkpoints.id"), nullable=False)
    round_id = db.Column(db.Integer, db.ForeignKey("rounds.id"), nullable=True)
    scan_id = db.Column(db.Integer, db.ForeignKey("scans.id"), nullable=True)
    reported_by = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)

    incident_type = db.Column(db.Enum(IncidentType), nullable=False)
    severity = db.Column(db.Enum(IncidentSeverity), nullable=False, default=IncidentSeverity.MEDIUM)
    status = db.Column(db.Enum(IncidentStatus), nullable=False, default=IncidentStatus.REPORTED)

    title = db.Column(db.String(200), nullable=False)
    description = db.Column(db.Text, nullable=False)
    photo_data = db.Column(db.Text, nullable=True)

    # Resolution tracking
    resolved_by = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=True)
    resolved_at = db.Column(db.DateTime, nullable=True)
    resolution_notes = db.Column(db.Text, nullable=True)

    created_at = db.Column(db.DateTime, default=datetime.utcnow, nullable=False)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)

    # Relationships
    checkpoint = db.relationship("Checkpoint", backref="incidents")
    round = db.relationship("Round", backref="incidents")
    scan = db.relationship("Scan", backref="incidents")
    reporter = db.relationship("User", foreign_keys=[reported_by], backref="reported_incidents")
    resolver = db.relationship("User", foreign_keys=[resolved_by], backref="resolved_incidents")

    def to_dict(self):
        return {
            "id": self.id,
            "checkpoint_id": self.checkpoint_id,
            "checkpoint_name": self.checkpoint.name if self.checkpoint else None,
            "round_id": self.round_id,
            "scan_id": self.scan_id,
            "reported_by": self.reported_by,
            "reporter_name": self.reporter.name if self.reporter else None,
            "incident_type": self.incident_type.value,
            "severity": self.severity.value,
            "status": self.status.value,
            "title": self.title,
            "description": self.description,
            "photo_data": self.photo_data,
            "resolved_by": self.resolved_by,
            "resolver_name": self.resolver.name if self.resolver else None,
            "resolved_at": self.resolved_at.isoformat() if self.resolved_at else None,
            "resolution_notes": self.resolution_notes,
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
        }

    def __repr__(self):
        return f"<Incident {self.id} {self.title} severity={self.severity.value} status={self.status.value}>"
