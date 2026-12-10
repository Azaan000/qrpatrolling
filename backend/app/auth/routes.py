import secrets
from datetime import datetime
from flask import Blueprint, request, jsonify, make_response
from flask_jwt_extended import (
    verify_jwt_in_request, get_jwt, get_jwt_identity,
    set_access_cookies, set_refresh_cookies, unset_jwt_cookies,
)
from app.extensions import db, limiter
from app.models.user import User, UserRole, UserStatus
from app.models.site import Site
from app.auth.tokens import make_tokens, rotate_refresh_token, is_refresh_token_valid, revoke_refresh_token

auth_bp = Blueprint("auth", __name__)


@auth_bp.route("/register", methods=["POST", "OPTIONS"])
def register():
    if request.method == "OPTIONS":
        return jsonify({}), 200
    data = request.get_json(silent=True) or {}
    name = (data.get("name") or "").strip()
    email = (data.get("email") or "").strip().lower()
    password = data.get("password") or ""
    phone = (data.get("phone") or "").strip()
    invite_code = (data.get("invite_code") or "").strip()

    if not name or not email or not password:
        return jsonify({"error": "name, email and password are required"}), 400
    if len(password) < 8:
        return jsonify({"error": "Password must be at least 8 characters"}), 400

    # Determine site (single-site MVP: use or create site 1)
    site = Site.query.first()
    if not site:
        # First registration: create site + make user admin
        site = Site(name="Factory Ground Floor", timezone="Asia/Karachi")
        db.session.add(site)
        db.session.flush()

    # Check email uniqueness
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
            inviter = User.query.filter_by(invite_code=invite_code, site_id=site.id).first()
            if inviter and inviter.role == UserRole.admin:
                invited_by = inviter.id
            # Still pending — admin must approve

    user = User(
        site_id=site.id,
        name=name,
        email=email,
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
        resp = make_response(jsonify({
            "user": user.to_dict(),
            "access_token": tokens["access_token"],
        }), 201)
        set_access_cookies(resp, tokens["access_token"])
        set_refresh_cookies(resp, tokens["refresh_token"])
        return resp

    return jsonify({"user": user.to_dict(), "message": "Account pending approval"}), 201


@auth_bp.route("/login", methods=["POST", "OPTIONS"])
@limiter.limit("10 per minute")
def login():
    if request.method == "OPTIONS":
        return jsonify({}), 200
    data = request.get_json(silent=True) or {}
    email = (data.get("email") or "").strip().lower()
    password = data.get("password") or ""

    if not email or not password:
        return jsonify({"error": "email and password required"}), 400

    site = Site.query.first()
    if not site:
        return jsonify({"error": "No site configured"}), 404

    user = User.query.filter_by(site_id=site.id, email=email).first()
    if not user or not user.check_password(password):
        return jsonify({"error": "Invalid email or password"}), 401

    if user.status == UserStatus.rejected:
        return jsonify({"error": "Account rejected"}), 403
    if user.status == UserStatus.inactive:
        return jsonify({"error": "Account deactivated"}), 403

    user.last_seen_at = datetime.utcnow()
    db.session.commit()

    tokens = make_tokens(user)
    resp = make_response(jsonify({
        "user": user.to_dict(),
        "access_token": tokens["access_token"],
    }))
    set_access_cookies(resp, tokens["access_token"])
    set_refresh_cookies(resp, tokens["refresh_token"])
    return resp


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

    tokens = rotate_refresh_token(jti, user)
    resp = make_response(jsonify({"access_token": tokens["access_token"]}))
    set_access_cookies(resp, tokens["access_token"])
    set_refresh_cookies(resp, tokens["refresh_token"])
    return resp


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
    resp = make_response(jsonify({"message": "Logged out"}))
    unset_jwt_cookies(resp)
    return resp


@auth_bp.route("/me", methods=["GET"])
def me():
    try:
        verify_jwt_in_request()
    except Exception:
        return jsonify({"error": "Not authenticated"}), 401
    user_id = int(get_jwt_identity())
    user = User.query.get(user_id)
    if not user:
        return jsonify({"error": "User not found"}), 404
    user.last_seen_at = datetime.utcnow()
    db.session.commit()
    return jsonify({"user": user.to_dict()})
