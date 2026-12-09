from datetime import datetime
from app.extensions import db


class Shift(db.Model):
    __tablename__ = "shifts"

    id = db.Column(db.Integer, primary_key=True)
    site_id = db.Column(db.Integer, db.ForeignKey("sites.id"), nullable=False)
    name = db.Column(db.String(100), nullable=False)
    # Stored as HH:MM strings in local site time
    start_time = db.Column(db.String(5), nullable=False, default="08:00")
    end_time = db.Column(db.String(5), nullable=False, default="20:00")
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    site = db.relationship("Site", back_populates="shifts")
    roster_entries = db.relationship("Roster", back_populates="shift", lazy="dynamic")
    rounds = db.relationship("Round", back_populates="shift", lazy="dynamic")

    def __repr__(self):
        return f"<Shift {self.name} {self.start_time}-{self.end_time}>"
