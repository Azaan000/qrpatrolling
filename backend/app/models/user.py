import enum
from datetime import datetime
from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from app.extensions import db

_ph = PasswordHasher()


class UserRole(str, enum.Enum):
    admin = "admin"
    guard = "guard"


class UserStatus(str, enum.Enum):
    pending = "pending"
    approved = "approved"
    rejected = "rejected"
    inactive = "inactive"


class User(db.Model):
    __tablename__ = "users"

    id = db.Column(db.Integer, primary_key=True)
    site_id = db.Column(db.Integer, db.ForeignKey("sites.id"), nullable=False)
    name = db.Column(db.String(200), nullable=False)
    phone = db.Column(db.String(32), nullable=False, default="")
    email = db.Column(db.String(200), nullable=True)
    password_hash = db.Column(db.String(512), nullable=False)
    role = db.Column(db.Enum(UserRole), nullable=False, default=UserRole.guard)
    status = db.Column(db.Enum(UserStatus), nullable=False, default=UserStatus.pending)
    invite_code = db.Column(db.String(16), nullable=True, unique=True)
    invited_by = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=True)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    last_seen_at = db.Column(db.DateTime, nullable=True)

    site = db.relationship("Site", back_populates="users")
    inviter = db.relationship("User", remote_side=[id], foreign_keys=[invited_by])
    roster_entries = db.relationship("Roster", back_populates="user", lazy="dynamic")

    def set_password(self, plaintext: str):
        self.password_hash = _ph.hash(plaintext)

    def check_password(self, plaintext: str) -> bool:
        try:
            return _ph.verify(self.password_hash, plaintext)
        except VerifyMismatchError:
            return False

    @property
    def guard_id(self) -> str:
        return f"GRD-{self.id:04d}"

    def to_dict(self):
        return {
            "id": self.id,
            "guard_id": f"GRD-{self.id:04d}",
            "name": self.name,
            "email": self.email,
            "phone": self.phone,
            "role": self.role.value,
            "status": self.status.value,
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "last_seen_at": self.last_seen_at.isoformat() if self.last_seen_at else None,
        }

    def __repr__(self):
        return f"<User {self.id} {self.email} {self.role.value}>"
