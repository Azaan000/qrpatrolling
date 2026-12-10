"""
QR Token nonce tracking for idempotency
Prevents replay attacks by ensuring each nonce is used only once
"""
from app.extensions import db
from datetime import datetime


class QrNonce(db.Model):
    """Track used QR token nonces to prevent replay attacks"""
    __tablename__ = 'qr_nonces'

    id = db.Column(db.Integer, primary_key=True)
    nonce = db.Column(db.String(32), unique=True, nullable=False, index=True)
    checkpoint_id = db.Column(db.Integer, db.ForeignKey('checkpoints.id'), nullable=False)
    guard_id = db.Column(db.Integer, db.ForeignKey('users.id'), nullable=False)
    used_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow)

    # Relationships
    checkpoint = db.relationship('Checkpoint', backref='used_nonces')
    guard = db.relationship('User', backref='used_nonces')

    def __repr__(self):
        return f'<QrNonce {self.nonce} used by guard {self.guard_id}>'

    def to_dict(self):
        return {
            'id': self.id,
            'nonce': self.nonce,
            'checkpoint_id': self.checkpoint_id,
            'guard_id': self.guard_id,
            'used_at': self.used_at.isoformat() if self.used_at else None
        }
