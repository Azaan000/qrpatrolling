from datetime import datetime
from app.extensions import db


class Roster(db.Model):
    __tablename__ = "roster"

    id = db.Column(db.Integer, primary_key=True)
    shift_id = db.Column(db.Integer, db.ForeignKey("shifts.id"), nullable=False)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)
    rotation_position = db.Column(db.Integer, nullable=False)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    shift = db.relationship("Shift", back_populates="roster_entries")
    user = db.relationship("User", back_populates="roster_entries")

    __table_args__ = (
        db.UniqueConstraint("shift_id", "user_id", name="uq_roster_shift_user"),
        db.UniqueConstraint("shift_id", "rotation_position", name="uq_roster_shift_pos"),
    )

    def __repr__(self):
        return f"<Roster shift={self.shift_id} user={self.user_id} pos={self.rotation_position}>"
