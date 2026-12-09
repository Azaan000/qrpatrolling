import secrets
import hmac
import hashlib
from datetime import datetime, timedelta
import io
import qrcode
from app.extensions import db
from app.models.tokens import QrNonce


def _sign(secret: str, message: str) -> str:
    """HMAC-SHA256 signature, hex-encoded."""
    return hmac.new(secret.encode(), message.encode(), hashlib.sha256).hexdigest()


def sign_checkpoint_token(checkpoint, nonce: str | None = None) -> tuple[str, str]:
    """
    Return (token_hex, nonce).
    token = HMAC-SHA256(checkpoint.token_secret, f"{checkpoint.id}:{nonce}")
    """
    if nonce is None:
        nonce = secrets.token_hex(16)
    message = f"{checkpoint.id}:{nonce}"
    token = _sign(checkpoint.token_secret, message)
    return token, nonce


def issue_qr_nonce(checkpoint, ttl_hours: int = 48) -> str:
    """Create and persist a nonce; return it."""
    nonce = secrets.token_hex(16)
    expires = datetime.utcnow() + timedelta(hours=ttl_hours)
    record = QrNonce(
        checkpoint_id=checkpoint.id,
        nonce=nonce,
        expires_at=expires,
    )
    db.session.add(record)
    db.session.commit()
    return nonce


def get_or_create_stable_nonce(checkpoint) -> str:
    """
    For printed QR codes: return the same nonce until it expires
    so QR stickers don't need reprinting on every server restart.
    Creates a new one with a 365-day TTL if none exists.
    """
    existing = QrNonce.query.filter_by(
        checkpoint_id=checkpoint.id,
        used=False,
    ).filter(QrNonce.expires_at > datetime.utcnow()).order_by(
        QrNonce.expires_at.desc()
    ).first()
    if existing:
        return existing.nonce
    return issue_qr_nonce(checkpoint, ttl_hours=365 * 24)


def verify_checkpoint_token(token: str, nonce: str, checkpoint) -> bool:
    """
    Verify token against checkpoint secret + nonce.
    Does NOT consume the nonce (scan validator handles that).
    Returns True if valid.
    """
    expected = _sign(checkpoint.token_secret, f"{checkpoint.id}:{nonce}")
    return hmac.compare_digest(expected, token)


def generate_qr_image(checkpoint, host: str, size: int = 300) -> bytes:
    """Return PNG bytes for the checkpoint QR code."""
    nonce = get_or_create_stable_nonce(checkpoint)
    token, _ = sign_checkpoint_token(checkpoint, nonce)
    url = f"{host}/scan?t={token}&cp={checkpoint.id}&n={nonce}"

    qr = qrcode.QRCode(
        version=None,
        error_correction=qrcode.constants.ERROR_CORRECT_H,
        box_size=10,
        border=4,
    )
    qr.add_data(url)
    qr.make(fit=True)
    img = qr.make_image(fill_color="black", back_color="white")

    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def prune_expired_nonces():
    """Clean up expired QrNonce rows — called periodically."""
    QrNonce.query.filter(QrNonce.expires_at < datetime.utcnow()).delete()
    db.session.commit()
