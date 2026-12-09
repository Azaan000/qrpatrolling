from datetime import datetime
from app.extensions import db


class RefreshToken(db.Model):
    """Persisted refresh tokens for revocation support."""
    __tablename__ = "refresh_tokens"

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)
    jti = db.Column(db.String(64), nullable=False, unique=True)  # JWT ID claim
    revoked = db.Column(db.Boolean, default=False)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    expires_at = db.Column(db.DateTime, nullable=False)

    user = db.relationship("User")

    def __repr__(self):
        return f"<RefreshToken {self.jti} revoked={self.revoked}>"


class QrNonce(db.Model):
    """Single-use nonces for QR token replay prevention."""
    __tablename__ = "qr_nonces"

    id = db.Column(db.Integer, primary_key=True)
    checkpoint_id = db.Column(db.Integer, db.ForeignKey("checkpoints.id"), nullable=False)
    nonce = db.Column(db.String(64), nullable=False)
    used = db.Column(db.Boolean, default=False)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    expires_at = db.Column(db.DateTime, nullable=False)

    checkpoint = db.relationship("Checkpoint")

    __table_args__ = (
        db.UniqueConstraint("checkpoint_id", "nonce", name="uq_qr_nonce"),
    )
