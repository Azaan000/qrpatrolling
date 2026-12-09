from datetime import datetime
from app.extensions import db


class Site(db.Model):
    __tablename__ = "sites"

    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(200), nullable=False)
    timezone = db.Column(db.String(64), nullable=False, default="Asia/Karachi")
    settings_json = db.Column(db.Text, default="{}")
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    users = db.relationship("User", back_populates="site", lazy="dynamic")
    checkpoints = db.relationship("Checkpoint", back_populates="site", lazy="dynamic")
    shifts = db.relationship("Shift", back_populates="site", lazy="dynamic")
    rounds = db.relationship("Round", back_populates="site", lazy="dynamic")
    notifications = db.relationship("Notification", back_populates="site", lazy="dynamic")
    audit_logs = db.relationship("AuditLog", back_populates="site", lazy="dynamic")

    def __repr__(self):
        return f"<Site {self.id} {self.name}>"
