import json
from datetime import datetime, timedelta
from flask import Blueprint, request, jsonify, current_app
from flask_jwt_extended import verify_jwt_in_request, get_jwt_identity
from app.extensions import db
from app.models.user import User, UserRole, UserStatus
from app.models.audit_log import AuditLog
from app.auth.decorators import require_admin

guards_bp = Blueprint("guards", __name__)


@guards_bp.route("/guards", methods=["GET"])
@require_admin
def list_guards():
    site_id = request.headers.get("X-Site-Id") or 1
    status = request.args.get("status")
    query = User.query.filter_by(site_id=site_id)
    if status:
        query = query.filter_by(status=UserStatus(status))
    guards = query.order_by(User.created_at.desc()).all()
    return jsonify({"guards": [g.to_dict() for g in guards]})


@guards_bp.route("/guards/<int:guard_id>/status", methods=["PATCH"])
@require_admin
def update_guard_status(guard_id):
    data = request.get_json(silent=True) or {}
    new_status = data.get("status")
    if new_status not in [s.value for s in UserStatus]:
        return jsonify({"error": "Invalid status"}), 400

    guard = User.query.get_or_404(guard_id)
    old_status = guard.status.value
    guard.status = UserStatus(new_status)
    guard.last_seen_at = datetime.utcnow()

    # Audit log
    from flask_jwt_extended import get_jwt_identity
    actor_id = int(get_jwt_identity())
    log = AuditLog(
        site_id=guard.site_id,
        actor_id=actor_id,
        action=f"guard_status_change",
        target_type="user",
        target_id=guard.id,
        detail_json=json.dumps({"old": old_status, "new": new_status}),
    )
    db.session.add(log)
    db.session.commit()

    return jsonify({"guard": guard.to_dict()})


@guards_bp.route("/guards/invite", methods=["POST"])
@require_admin
def invite_guard():
    site_id = request.headers.get("X-Site-Id") or 1
    import secrets
    code = secrets.token_urlsafe(6)[:8]

    # Store invite code on a pending user record (or just return code for sharing)
    # For simplicity: generate code and optionally pre-create a pending user
    data = request.get_json(silent=True) or {}
    name = data.get("name", "").strip()
    phone = data.get("phone", "").strip()

    if name and phone:
        user = User(
            site_id=site_id,
            name=name,
            phone=phone,
            email=f"pending_{code}@invited.local",
            role=UserRole.guard,
            status=UserStatus.pending,
            invite_code=code,
        )
        # Password will be set by user on signup
        user.set_password(secrets.token_hex(16))
        db.session.add(user)
        db.session.commit()

    return jsonify({"invite_code": code, "invite_link": f"/signup?invite={code}"})


@guards_bp.route("/guards/invite-link", methods=["GET"])
@require_admin
def get_invite_link():
    site_id = request.headers.get("X-Site-Id") or 1
    import secrets
    code = secrets.token_urlsafe(6)[:8]

    # Create a simple invite record in Settings or just return code
    return jsonify({
        "invite_code": code,
        "invite_link": f"/signup?invite={code}",
    })


@guards_bp.route("/guards/pending", methods=["GET"])
@require_admin
def get_pending_guards():
    site_id = request.headers.get("X-Site-Id") or 1
    guards = User.query.filter_by(
        site_id=site_id,
        status=UserStatus.pending,
        role=UserRole.guard
    ).order_by(User.created_at.desc()).all()
    return jsonify([g.to_dict() for g in guards])


@guards_bp.route("/guards/<int:guard_id>/approve", methods=["POST"])
@require_admin
def approve_guard(guard_id):
    guard = User.query.get_or_404(guard_id)

    if guard.status != UserStatus.pending:
        return jsonify({"error": "Guard is not pending approval"}), 400

    old_status = guard.status.value
    guard.status = UserStatus.approved
    guard.last_seen_at = datetime.utcnow()

    # Audit log
    actor_id = int(get_jwt_identity())
    log = AuditLog(
        site_id=guard.site_id,
        actor_id=actor_id,
        action="guard_approved",
        target_type="user",
        target_id=guard.id,
        detail_json=json.dumps({"old_status": old_status, "new_status": "approved"}),
    )
    db.session.add(log)
    db.session.commit()

    return jsonify({"guard": guard.to_dict(), "message": "Guard approved successfully"})


@guards_bp.route("/guards/<int:guard_id>/reject", methods=["POST"])
@require_admin
def reject_guard(guard_id):
    guard = User.query.get_or_404(guard_id)

    if guard.status != UserStatus.pending:
        return jsonify({"error": "Guard is not pending approval"}), 400

    old_status = guard.status.value
    guard.status = UserStatus.rejected

    # Audit log
    actor_id = int(get_jwt_identity())
    log = AuditLog(
        site_id=guard.site_id,
        actor_id=actor_id,
        action="guard_rejected",
        target_type="user",
        target_id=guard.id,
        detail_json=json.dumps({"old_status": old_status, "new_status": "rejected"}),
    )
    db.session.add(log)
    db.session.commit()

    return jsonify({"message": "Guard rejected successfully"})