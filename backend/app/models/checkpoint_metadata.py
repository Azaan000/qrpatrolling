from datetime import datetime
from app.extensions import db


class CheckpointMetadata(db.Model):
    """Additional metadata and statistics for checkpoints"""
    __tablename__ = "checkpoint_metadata"

    id = db.Column(db.Integer, primary_key=True)
    checkpoint_id = db.Column(db.Integer, db.ForeignKey("checkpoints.id"), nullable=False, unique=True)

    # Status tracking
    qr_code_condition = db.Column(db.String(50), default="good", nullable=False)  # good, faded, damaged
    last_maintenance_date = db.Column(db.Date, nullable=True)
    next_maintenance_date = db.Column(db.Date, nullable=True)
    maintenance_notes = db.Column(db.Text, nullable=True)

    # Statistics (updated periodically)
    total_scans = db.Column(db.Integer, default=0, nullable=False)
    total_missed = db.Column(db.Integer, default=0, nullable=False)
    total_incidents = db.Column(db.Integer, default=0, nullable=False)
    avg_time_seconds = db.Column(db.Integer, nullable=True)  # Average time spent at checkpoint
    last_scan_at = db.Column(db.DateTime, nullable=True)

    # Requirements
    is_required = db.Column(db.Boolean, default=True, nullable=False)  # Required vs optional checkpoint
    requires_incident_check = db.Column(db.Boolean, default=False, nullable=False)  # Must report status

    created_at = db.Column(db.DateTime, default=datetime.utcnow, nullable=False)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)

    # Relationships
    checkpoint = db.relationship("Checkpoint", backref=db.backref("metadata", uselist=False))

    def to_dict(self):
        return {
            "id": self.id,
            "checkpoint_id": self.checkpoint_id,
            "qr_code_condition": self.qr_code_condition,
            "last_maintenance_date": self.last_maintenance_date.isoformat() if self.last_maintenance_date else None,
            "next_maintenance_date": self.next_maintenance_date.isoformat() if self.next_maintenance_date else None,
            "maintenance_notes": self.maintenance_notes,
            "total_scans": self.total_scans,
            "total_missed": self.total_missed,
            "total_incidents": self.total_incidents,
            "avg_time_seconds": self.avg_time_seconds,
            "last_scan_at": self.last_scan_at.isoformat() if self.last_scan_at else None,
            "is_required": self.is_required,
            "requires_incident_check": self.requires_incident_check,
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
        }

    def __repr__(self):
        return f"<CheckpointMetadata checkpoint_id={self.checkpoint_id} condition={self.qr_code_condition}>"
