import secrets
from datetime import datetime
from flask import Blueprint, request, jsonify, current_app
from flask_jwt_extended import (
    verify_jwt_in_request, get_jwt, get_jwt_identity
)
from app.extensions import db, limiter
from app.models.user import User, UserRole, UserStatus
from app.models.site import Site
from app.checkpoints.defaults import ensure_default_checkpoints
from app.auth.tokens import make_tokens, rotate_refresh_token, is_refresh_token_valid, revoke_refresh_token

auth_bp = Blueprint("auth", __name__)


@auth_bp.route("/register", methods=["POST", "OPTIONS"])
@limiter.limit("10 per minute")
def register():
    if request.method == "OPTIONS":
        return jsonify({}), 200
    data = request.get_json(silent=True) or {}
    name = (data.get("name") or "").strip()
    email = (data.get("email") or "").strip().lower()
    password = data.get("password") or ""
    phone = (data.get("phone") or "").strip()
    invite_code = (data.get("invite_code") or "").strip()

    if not name or not password:
        return jsonify({"error": "name and password are required"}), 400
    if len(password) < 8:
        return jsonify({"error": "Password must be at least 8 characters"}), 400

    # Determine site (single-site MVP: use or create site 1)
    site = Site.query.first()
    if not site:
        # First registration: create site + make user admin
        site = Site(name="Factory Ground Floor", timezone="Asia/Karachi")
        db.session.add(site)
        db.session.flush()
        ensure_default_checkpoints(site.id, commit=False)

    # Check email uniqueness only if email is provided
    if email:
        existing = User.query.filter_by(site_id=site.id, email=email).first()
        if existing:
            return jsonify({"error": "Email already registered"}), 409

    # Decide role and status
    is_first_user = User.query.filter_by(site_id=site.id).count() == 0

    # First-user admin signup only when ALLOW_FIRST_ADMIN_SIGNUP env var is true
    from flask import current_app
    allow_first_admin = current_app.config.get('ALLOW_FIRST_ADMIN_SIGNUP', False)

    if is_first_user and allow_first_admin:
        role = UserRole.admin
        status = UserStatus.approved
        invited_by = None
    else:
        role = UserRole.guard
        status = UserStatus.pending
        invited_by = None
        # Check invite code
        if invite_code:
            invited_record = User.query.filter_by(invite_code=invite_code, site_id=site.id).first()
            if invited_record and invited_record.role == UserRole.admin:
                invited_by = invited_record.id
            elif (
                invited_record
                and invited_record.role == UserRole.guard
                and invited_record.status == UserStatus.pending
                and (invited_record.email or "").endswith("@invited.local")
            ):
                # Claim pre-created invited guard record
                invited_record.name = name
                invited_record.email = email if email else None
                if phone:
                    invited_record.phone = phone
                invited_record.set_password(password)
                invited_record.invite_code = None
                db.session.commit()
                try:
                    from app.sse import broadcast_event
                    broadcast_event("guard_registered", {"user_id": invited_record.id, "name": invited_record.name}, site_id=site.id)
                except Exception:
                    pass
                return jsonify({"user": invited_record.to_dict(), "message": "Account pending approval"}), 201
            # Still pending — admin must approve

    user = User(
        site_id=site.id,
        name=name,
        email=email if email else None,
        phone=phone,
        role=role,
        status=status,
        invited_by=invited_by,
    )
    user.set_password(password)
    db.session.add(user)
    db.session.commit()

    if status == UserStatus.approved:
        tokens = make_tokens(user)
        return jsonify({
            "user": user.to_dict(),
            "access_token": tokens["access_token"],
            "refresh_token": tokens["refresh_token"],
        }), 201

    try:
        from app.sse import broadcast_event
        broadcast_event("guard_registered", {"user_id": user.id, "name": user.name}, site_id=site.id)
    except Exception:
        pass
    return jsonify({"user": user.to_dict(), "message": "Account pending approval"}), 201


@auth_bp.route("/login", methods=["POST", "OPTIONS"])
@limiter.limit("10 per minute")
def login():
    if request.method == "OPTIONS":
        return jsonify({}), 200
    data = request.get_json(silent=True) or {}
    identifier = (data.get("email") or data.get("username") or "").strip()
    password = data.get("password") or ""

    if not identifier or not password:
        return jsonify({"error": "email or name and password required"}), 400

    site = Site.query.first()
    if not site:
        return jsonify({"error": "No site configured"}), 404

    ident_lower = identifier.lower()
    user = User.query.filter_by(site_id=site.id, email=ident_lower).first()
    if not user:
        candidates = User.query.filter(
            User.site_id == site.id,
            db.func.lower(User.name) == ident_lower,
        ).all()
        user = next((u for u in candidates if u.check_password(password)), candidates[0] if candidates else None)

    if not user or not user.check_password(password):
        return jsonify({"error": "Invalid email/name or password"}), 401

    if user.status == UserStatus.pending:
        return jsonify({"error": "Account pending approval"}), 403
    if user.status == UserStatus.rejected:
        return jsonify({"error": "Account rejected"}), 403
    if user.status == UserStatus.inactive:
        return jsonify({"error": "Account deactivated"}), 403

    user.last_seen_at = datetime.utcnow()
    db.session.commit()

    tokens = make_tokens(user)
    return jsonify({
        "user": user.to_dict(),
        "access_token": tokens["access_token"],
        "refresh_token": tokens["refresh_token"],
    })


@auth_bp.route("/refresh", methods=["POST", "OPTIONS"])
def refresh():
    if request.method == "OPTIONS":
        return jsonify({}), 200
    try:
        verify_jwt_in_request(refresh=True)
    except Exception:
        return jsonify({"error": "Invalid or expired refresh token"}), 401

    claims = get_jwt()
    jti = claims["jti"]
    if not is_refresh_token_valid(jti):
        return jsonify({"error": "Refresh token revoked"}), 401

    user_id = int(get_jwt_identity())
    user = User.query.get(user_id)
    if not user:
        return jsonify({"error": "User not found"}), 404
    if user.status != UserStatus.approved:
        return jsonify({"error": "Account not active"}), 403

    tokens = rotate_refresh_token(jti, user)
    return jsonify({
        "access_token": tokens["access_token"],
        "refresh_token": tokens["refresh_token"],
    })


@auth_bp.route("/logout", methods=["POST", "OPTIONS"])
def logout():
    if request.method == "OPTIONS":
        return jsonify({}), 200
    try:
        verify_jwt_in_request(refresh=True, optional=True)
        claims = get_jwt()
        if claims:
            revoke_refresh_token(claims.get("jti", ""))
    except Exception:
        pass
    return jsonify({"message": "Logged out"})


@auth_bp.route("/me", methods=["GET", "PATCH", "PUT"])
def me():
    try:
        verify_jwt_in_request()
    except Exception:
        return jsonify({"error": "Not authenticated"}), 401
    user_id = int(get_jwt_identity())
    user = User.query.get(user_id)
    if not user:
        return jsonify({"error": "User not found"}), 404
    if user.status != UserStatus.approved:
        return jsonify({"error": "Account not active"}), 403
    if request.method in ("PATCH", "PUT"):
        data = request.get_json(silent=True) or {}
        if "phone" in data:
            phone = (data.get("phone") or "").strip()
            if len(phone) > 30:
                return jsonify({"error": "Phone number must be 30 characters or fewer"}), 400
            user.phone = phone
    user.last_seen_at = datetime.utcnow()
    db.session.commit()
    return jsonify({"user": user.to_dict()})


@auth_bp.route("/change-password", methods=["POST"])
def change_password():
    try:
        verify_jwt_in_request()
    except Exception:
        return jsonify({"error": "Not authenticated"}), 401

    user_id = int(get_jwt_identity())
    user = User.query.get(user_id)
    if not user:
        return jsonify({"error": "User not found"}), 404

    data = request.get_json(silent=True) or {}
    current_password = data.get("current_password") or ""
    new_password = data.get("new_password") or ""

    if not current_password or not new_password:
        return jsonify({"error": "current_password and new_password are required"}), 400
    if len(new_password) < 6:
        return jsonify({"error": "New password must be at least 6 characters"}), 400
    if not user.check_password(current_password):
        return jsonify({"error": "Current password is incorrect"}), 401

    user.set_password(new_password)
    db.session.commit()
    return jsonify({"message": "Password updated successfully"})


@auth_bp.route("/setup-status", methods=["GET"])
def setup_status():
    """Return whether initial first-time admin registration and demo mode are enabled."""
    has_admin = User.query.filter_by(role=UserRole.admin).first() is not None
    allow_first_admin = bool(current_app.config.get("ALLOW_FIRST_ADMIN_SIGNUP", False))
    demo_mode = bool(current_app.config.get("ENABLE_DEMO_MODE", False))
    return jsonify({
        "first_admin_available": (not has_admin) and allow_first_admin,
        "has_admin": has_admin,
        "demo_mode": demo_mode,
    })
