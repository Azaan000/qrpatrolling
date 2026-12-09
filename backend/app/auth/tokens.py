import uuid
from datetime import datetime, timedelta
from flask import current_app
from flask_jwt_extended import create_access_token, create_refresh_token, decode_token
from app.extensions import db
from app.models.tokens import RefreshToken


def make_tokens(user) -> dict:
    """Create access + refresh tokens for a user. Persist the refresh token."""
    additional_claims = {
        "role": user.role.value,
        "site_id": user.site_id,
        "name": user.name,
    }
    access = create_access_token(
        identity=str(user.id),
        additional_claims=additional_claims,
    )
    refresh = create_refresh_token(identity=str(user.id))

    # Persist refresh token for revocation
    decoded = decode_token(refresh)
    jti = decoded["jti"]
    expires_at = datetime.utcfromtimestamp(decoded["exp"])

    # Remove any old non-revoked tokens for this user
    RefreshToken.query.filter_by(user_id=user.id, revoked=False).update({"revoked": True})

    record = RefreshToken(
        user_id=user.id,
        jti=jti,
        expires_at=expires_at,
    )
    db.session.add(record)
    db.session.commit()

    return {"access_token": access, "refresh_token": refresh}


def rotate_refresh_token(old_jti: str, user) -> dict:
    """Revoke old refresh token, issue new one."""
    old = RefreshToken.query.filter_by(jti=old_jti, user_id=user.id).first()
    if old:
        old.revoked = True
        db.session.commit()
    return make_tokens(user)


def is_refresh_token_valid(jti: str) -> bool:
    record = RefreshToken.query.filter_by(jti=jti, revoked=False).first()
    if not record:
        return False
    if record.expires_at < datetime.utcnow():
        return False
    return True


def revoke_refresh_token(jti: str):
    record = RefreshToken.query.filter_by(jti=jti).first()
    if record:
        record.revoked = True
        db.session.commit()
