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

    site = db.relationship("Site", back_populates="checkpoints")
    scans = db.relationship("Scan", back_populates="checkpoint", lazy="dynamic")

    __table_args__ = (
        db.UniqueConstraint("site_id", "order", name="uq_checkpoint_site_order"),
    )

    def __repr__(self):
        return f"<Checkpoint {self.order} {self.name}>"
