import secrets
from datetime import datetime
from app.extensions import db


class Checkpoint(db.Model):
    __tablename__ = "checkpoints"

    id = db.Column(db.Integer, primary_key=True)
    site_id = db.Column(db.Integer, db.ForeignKey("sites.id"), nullable=False)
    order = db.Column(db.Integer, nullable=False)
    name = db.Column(db.String(200), nullable=False)
    area = db.Column(db.String(200), default="")
    token_secret = db.Column(db.String(64), nullable=False, default=lambda: secrets.token_hex(32))
    map_x = db.Column(db.Float, nullable=False, default=0.0)
    map_y = db.Column(db.Float, nullable=False, default=0.0)
    min_walk_seconds = db.Column(db.Integer, nullable=False, default=0)
    to_next_ft = db.Column(db.Integer, nullable=False, default=0)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    # Additional fields for frontend compatibility
    qr_code = db.Column(db.String(100), nullable=True)
    location = db.Column(db.String(200), nullable=True)
    floor = db.Column(db.String(50), nullable=True)
    instructions = db.Column(db.Text, nullable=True)
    active = db.Column(db.Boolean, default=True, nullable=False)

    site = db.relationship("Site", back_populates="checkpoints")
    scans = db.relationship("Scan", back_populates="checkpoint", lazy="dynamic")

    __table_args__ = (
        db.UniqueConstraint("site_id", "order", name="uq_checkpoint_site_order"),
    )

    def __repr__(self):
        return f"<Checkpoint {self.order} {self.name}>"

    def to_dict(self):
        """Convert to dictionary format for API responses"""
        return {
            "id": self.id,
            "site_id": self.site_id,
            "sequence": self.order,  # Map 'order' to 'sequence' for frontend
            "name": self.name,
            "qr_code": self.qr_code or f"CP-{self.id:04d}",
            "location": self.location or self.area,
            "floor": self.floor,
            "instructions": self.instructions,
            "active": self.active,
            "x": self.map_x,
            "y": self.map_y,
        }
