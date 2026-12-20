from datetime import datetime
from app.extensions import db


class ScanDetail(db.Model):
    """Extended details for each scan"""
    __tablename__ = "scan_details"

    id = db.Column(db.Integer, primary_key=True)
    scan_id = db.Column(db.Integer, db.ForeignKey("scans.id"), nullable=False, unique=True)

    # Location tracking
    latitude = db.Column(db.Float, nullable=True)
    longitude = db.Column(db.Float, nullable=True)
    distance_meters = db.Column(db.Float, nullable=True)
    gps_out_of_range = db.Column(db.Boolean, default=False, nullable=False)

    # Timing details
    time_at_checkpoint_seconds = db.Column(db.Integer, nullable=True)  # How long guard spent there
    time_from_previous_seconds = db.Column(db.Integer, nullable=True)  # Time taken from previous checkpoint
    expected_time_seconds = db.Column(db.Integer, nullable=True)  # Expected time based on route

    # Scan metadata
    notes = db.Column(db.Text, nullable=True)
    battery_level = db.Column(db.Integer, nullable=True)  # 0-100
    network_type = db.Column(db.String(20), nullable=True)  # wifi, 4g, 3g, etc.
    app_version = db.Column(db.String(20), nullable=True)

    # Sequence validation
    out_of_sequence = db.Column(db.Boolean, default=False, nullable=False)
    sequence_deviation = db.Column(db.Integer, nullable=True)  # How many checkpoints off

    # QR code condition
    qr_scan_method = db.Column(db.String(20), nullable=True)  # camera, manual, file
    qr_condition_reported = db.Column(db.String(100), nullable=True)  # damaged, faded, good

    created_at = db.Column(db.DateTime, default=datetime.utcnow, nullable=False)

    # Relationships
    scan = db.relationship("Scan", backref=db.backref("details", uselist=False))

    def to_dict(self):
        return {
            "id": self.id,
            "scan_id": self.scan_id,
            "latitude": self.latitude,
            "longitude": self.longitude,
            "distance_meters": self.distance_meters,
            "gps_out_of_range": self.gps_out_of_range,
            "time_at_checkpoint_seconds": self.time_at_checkpoint_seconds,
            "time_from_previous_seconds": self.time_from_previous_seconds,
            "expected_time_seconds": self.expected_time_seconds,
            "notes": self.notes,
            "battery_level": self.battery_level,
            "network_type": self.network_type,
            "app_version": self.app_version,
            "out_of_sequence": self.out_of_sequence,
            "sequence_deviation": self.sequence_deviation,
            "qr_scan_method": self.qr_scan_method,
            "qr_condition_reported": self.qr_condition_reported,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }

    def __repr__(self):
        return f"<ScanDetail scan_id={self.scan_id}>"
