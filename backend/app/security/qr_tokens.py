"""
HMAC-signed QR token generation and validation
More secure than simple tokens - prevents tampering
"""
import hmac
import hashlib
import secrets
from typing import Tuple, Optional
from datetime import datetime, timedelta


class QRTokenManager:
    """Manages HMAC-signed QR tokens for checkpoints"""

    def __init__(self, master_secret: str = None):
        """
        Initialize with master secret
        If not provided, uses environment variable or generates one
        """
        import os
        self.master_secret = master_secret or os.getenv('QR_TOKEN_SECRET', secrets.token_hex(32))

    def generate_token(self, checkpoint_id: int, checkpoint_secret: str) -> Tuple[str, str]:
        """
        Generate HMAC-signed token and nonce for a checkpoint
        Returns: (token, nonce)
        """
        # Generate a fresh nonce (single-use identifier)
        nonce = secrets.token_urlsafe(16)

        # Create message to sign
        message = f"{checkpoint_id}:{nonce}:{checkpoint_secret}"

        # Generate HMAC signature
        signature = hmac.new(
            self.master_secret.encode(),
            message.encode(),
            hashlib.sha256
        ).hexdigest()

        # Token is checkpoint_id:signature
        token = f"{checkpoint_id}:{signature}"

        return token, nonce

    def verify_token(self, token: str, nonce: str, checkpoint_id: int,
                     checkpoint_secret: str) -> Tuple[bool, str]:
        """
        Verify HMAC-signed token
        Returns: (valid, error_message)
        """
        try:
            # Parse token
            parts = token.split(':')
            if len(parts) != 2:
                return False, "Invalid token format"

            token_checkpoint_id, signature = parts

            # Verify checkpoint ID matches
            if str(checkpoint_id) != token_checkpoint_id:
                return False, "Checkpoint ID mismatch"

            # Reconstruct message
            message = f"{checkpoint_id}:{nonce}:{checkpoint_secret}"

            # Calculate expected signature
            expected_signature = hmac.new(
                self.master_secret.encode(),
                message.encode(),
                hashlib.sha256
            ).hexdigest()

            # Compare signatures (constant-time to prevent timing attacks)
            if not hmac.compare_digest(signature, expected_signature):
                return False, "Invalid signature - token may be tampered"

            return True, ""

        except Exception as e:
            return False, f"Token verification error: {str(e)}"

    def generate_qr_url(self, checkpoint_id: int, checkpoint_secret: str,
                        base_url: str = None) -> str:
        """
        Generate complete QR code URL with signed token
        """
        token, nonce = self.generate_token(checkpoint_id, checkpoint_secret)

        if not base_url:
            import os
            base_url = os.getenv('APP_URL', 'https://app.qrpatrol.com')

        return f"{base_url}/scan?cp={checkpoint_id}&t={token}&n={nonce}"


# Global instance
qr_token_manager = QRTokenManager()


def generate_checkpoint_qr_data(checkpoint_id: int, checkpoint_secret: str) -> dict:
    """
    Generate QR code data for a checkpoint
    Returns dict with token, nonce, and URL
    """
    token, nonce = qr_token_manager.generate_token(checkpoint_id, checkpoint_secret)
    url = qr_token_manager.generate_qr_url(checkpoint_id, checkpoint_secret)

    return {
        'checkpoint_id': checkpoint_id,
        'token': token,
        'nonce': nonce,
        'url': url,
        'expires': None  # Tokens don't expire, but nonces are single-use
    }
