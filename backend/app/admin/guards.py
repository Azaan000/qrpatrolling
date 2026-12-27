import json
from datetime import datetime, timedelta
from flask import Blueprint, request, jsonify, current_app
from flask_jwt_extended import verify_jwt_in_request, get_jwt_identity
from app.extensions import db
from app.models.user import User, UserRole, UserStatus
from app.models.audit_log import AuditLog
from app.models.tokens import RefreshToken
from app.auth.decorators import require_admin, get_current_user

guards_bp = Blueprint("guards", __name__)


@guards_bp.route("/guards", methods=["GET"])
@require_admin
def list_guards():
    user = get_current_user()
    if not user:
        return jsonify({"error": "User not found"}), 404
    status = request.args.get("status")
    query = User.query.filter_by(site_id=user.site_id, role=UserRole.guard)
    if status:
        try:
            query = query.filter_by(status=UserStatus(status))
        except ValueError:
            return jsonify({"error": "Invalid status"}), 400
    guards = query.order_by(User.created_at.desc()).all()
    return jsonify({"guards": [g.to_dict() for g in guards]})


@guards_bp.route("/guards", methods=["POST"])
@require_admin
def create_guard():
    admin = get_current_user()
    if not admin:
        return jsonify({"error": "User not found"}), 404
    data = request.get_json(silent=True) or {}
    name = (data.get("name") or "").strip()
    email = (data.get("email") or data.get("username") or "").strip().lower()
    password = data.get("password") or ""
    phone = (data.get("phone") or "").strip()

    if not name or not email or not password:
        return jsonify({"error": "name, email, and password are required"}), 400
    if len(password) < 8:
        return jsonify({"error": "Password must be at least 8 characters"}), 400

    existing = User.query.filter_by(site_id=admin.site_id, email=email).first()
    if existing:
        return jsonify({"error": "Email already registered"}), 409

    guard = User(
        site_id=admin.site_id,
        name=name,
        email=email,
        phone=phone,
        role=UserRole.guard,
        status=UserStatus.approved,
        invited_by=admin.id,
    )
    guard.set_password(password)
    db.session.add(guard)
    db.session.commit()
    return jsonify(guard.to_dict()), 201


@guards_bp.route("/guards/<int:guard_id>", methods=["PUT", "PATCH"])
@require_admin
def update_guard(guard_id):
    admin = get_current_user()
    if not admin:
        return jsonify({"error": "User not found"}), 404
    guard = User.query.get_or_404(guard_id)
    if guard.site_id != admin.site_id:
        return jsonify({"error": "Access denied"}), 403

    data = request.get_json(silent=True) or {}
    if "name" in data and data["name"]:
        guard.name = data["name"].strip()
    if "phone" in data:
        guard.phone = (data["phone"] or "").strip()
    raw_email = data.get("email") or data.get("username")
    if raw_email:
        new_email = raw_email.strip().lower()
        if new_email != guard.email:
            existing = User.query.filter_by(site_id=admin.site_id, email=new_email).first()
            if existing:
                return jsonify({"error": "Email already registered"}), 409
            guard.email = new_email
    if "active" in data:
        if not data["active"] and guard.id == admin.id:
            return jsonify({"error": "Cannot deactivate your own account"}), 400
        guard.status = UserStatus.approved if data["active"] else UserStatus.inactive
    elif "status" in data and data["status"] in [s.value for s in UserStatus]:
        if data["status"] == UserStatus.inactive.value and guard.id == admin.id:
            return jsonify({"error": "Cannot deactivate your own account"}), 400
        guard.status = UserStatus(data["status"])

    if guard.status == UserStatus.inactive:
        RefreshToken.query.filter_by(user_id=guard.id, revoked=False).update(
            {RefreshToken.revoked: True}, synchronize_session=False
        )

    db.session.commit()
    return jsonify(guard.to_dict())


def _permanently_delete_guard(guard: User, admin: User):
    """Remove a guard account and clean up all dependent foreign-key records."""
    from app.models import (
        GuardAvailability,
        Incident,
        LeaveRequest,
        Notification,
        Roster,
        Round,
        Scan,
        ScanDetail,
        Schedule,
    )

    guard_id = guard.id
    guard_name = guard.name
    guard_email = guard.email
    site_id = guard.site_id

    guard_scan_ids = [row[0] for row in db.session.query(Scan.id).filter(Scan.guard_id == guard_id).all()]

    if guard_scan_ids:
        Incident.query.filter(Incident.scan_id.in_(guard_scan_ids)).update(
            {Incident.scan_id: None}, synchronize_session=False
        )
        ScanDetail.query.filter(ScanDetail.scan_id.in_(guard_scan_ids)).delete(synchronize_session=False)
        Scan.query.filter(Scan.id.in_(guard_scan_ids)).delete(synchronize_session=False)

    Incident.query.filter(Incident.reported_by == guard_id).delete(synchronize_session=False)
    Incident.query.filter(Incident.resolved_by == guard_id).update(
        {Incident.resolved_by: None}, synchronize_session=False
    )
    LeaveRequest.query.filter(LeaveRequest.guard_id == guard_id).delete(synchronize_session=False)
    LeaveRequest.query.filter(LeaveRequest.reviewed_by == guard_id).update(
        {LeaveRequest.reviewed_by: None}, synchronize_session=False
    )
    GuardAvailability.query.filter(GuardAvailability.guard_id == guard_id).delete(synchronize_session=False)
    Schedule.query.filter(Schedule.guard_id == guard_id).delete(synchronize_session=False)
    Schedule.query.filter(Schedule.created_by == guard_id).update(
        {Schedule.created_by: None}, synchronize_session=False
    )
    Roster.query.filter(Roster.user_id == guard_id).delete(synchronize_session=False)
    from app.models.round import RoundStatus
    Round.query.filter(
        Round.assigned_guard_id == guard_id,
        Round.status == RoundStatus.scheduled,
        Round.started_at.is_(None),
    ).delete(synchronize_session=False)
    Round.query.filter(Round.assigned_guard_id == guard_id).update(
        {Round.assigned_guard_id: None}, synchronize_session=False
    )
    Round.query.filter(Round.actual_guard_id == guard_id).update(
        {Round.actual_guard_id: None}, synchronize_session=False
    )
    Notification.query.filter(Notification.guard_id == guard_id).update(
        {Notification.guard_id: None}, synchronize_session=False
    )
    AuditLog.query.filter(AuditLog.actor_id == guard_id).update(
        {AuditLog.actor_id: None}, synchronize_session=False
    )
    RefreshToken.query.filter(RefreshToken.user_id == guard_id).delete(synchronize_session=False)
    User.query.filter(User.invited_by == guard_id).update(
        {User.invited_by: None}, synchronize_session=False
    )

    log = AuditLog(
        site_id=site_id,
        actor_id=admin.id,
        action="guard_deleted",
        target_type="user",
        target_id=guard_id,
        detail_json=json.dumps({"name": guard_name, "email": guard_email}),
    )
    db.session.add(log)
    db.session.delete(guard)
    db.session.commit()


@guards_bp.route("/guards/<int:guard_id>", methods=["DELETE"])
@require_admin
def delete_guard(guard_id):
    admin = get_current_user()
    if not admin:
        return jsonify({"error": "User not found"}), 404
    guard = User.query.get_or_404(guard_id)
    if guard.site_id != admin.site_id:
        return jsonify({"error": "Access denied"}), 403
    if guard.id == admin.id:
        return jsonify({"error": "Cannot delete or deactivate your own account"}), 400
    if guard.role == UserRole.admin:
        return jsonify({"error": "Cannot delete an admin account"}), 400

    if request.args.get("mode") == "deactivate":
        guard.status = UserStatus.inactive
        RefreshToken.query.filter_by(user_id=guard.id, revoked=False).update(
            {RefreshToken.revoked: True}, synchronize_session=False
        )
        db.session.commit()
        return jsonify({"message": "Guard deactivated"})

    _permanently_delete_guard(guard, admin)
    return jsonify({"message": "Guard account permanently deleted"})


@guards_bp.route("/guards/<int:guard_id>/status", methods=["PATCH"])
@require_admin
def update_guard_status(guard_id):
    admin = get_current_user()
    if not admin:
        return jsonify({"error": "User not found"}), 404
    data = request.get_json(silent=True) or {}
    new_status = data.get("status")
    if new_status not in [s.value for s in UserStatus]:
        return jsonify({"error": "Invalid status"}), 400

    guard = User.query.get_or_404(guard_id)
    if guard.site_id != admin.site_id:
        return jsonify({"error": "Access denied"}), 403
    old_status = guard.status.value
    guard.status = UserStatus(new_status)
    guard.last_seen_at = datetime.utcnow()
    if guard.status == UserStatus.inactive:
        RefreshToken.query.filter_by(user_id=guard.id, revoked=False).update(
            {RefreshToken.revoked: True}, synchronize_session=False
        )

    # Audit log
    log = AuditLog(
        site_id=guard.site_id,
        actor_id=admin.id,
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
    admin = get_current_user()
    if not admin:
        return jsonify({"error": "User not found"}), 404
    import secrets
    code = secrets.token_urlsafe(6)[:8]

    data = request.get_json(silent=True) or {}
    name = data.get("name", "").strip()
    phone = data.get("phone", "").strip()

    if name and phone:
        user = User(
            site_id=admin.site_id,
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
    import secrets
    code = secrets.token_urlsafe(6)[:8]

    return jsonify({
        "invite_code": code,
        "invite_link": f"/signup?invite={code}",
    })


@guards_bp.route("/guards/pending", methods=["GET"])
@require_admin
def get_pending_guards():
    admin = get_current_user()
    if not admin:
        return jsonify({"error": "User not found"}), 404
    guards = User.query.filter_by(
        site_id=admin.site_id,
        status=UserStatus.pending,
        role=UserRole.guard
    ).order_by(User.created_at.desc()).all()
    return jsonify([g.to_dict() for g in guards])


@guards_bp.route("/guards/<int:guard_id>/approve", methods=["POST"])
@require_admin
def approve_guard(guard_id):
    admin = get_current_user()
    if not admin:
        return jsonify({"error": "User not found"}), 404
    guard = User.query.get_or_404(guard_id)
    if guard.site_id != admin.site_id:
        return jsonify({"error": "Access denied"}), 403

    if guard.status != UserStatus.pending:
        return jsonify({"error": "Guard is not pending approval"}), 400

    old_status = guard.status.value
    guard.status = UserStatus.approved
    guard.last_seen_at = datetime.utcnow()

    # Audit log
    log = AuditLog(
        site_id=guard.site_id,
        actor_id=admin.id,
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
    admin = get_current_user()
    if not admin:
        return jsonify({"error": "User not found"}), 404
    guard = User.query.get_or_404(guard_id)
    if guard.site_id != admin.site_id:
        return jsonify({"error": "Access denied"}), 403

    if guard.status != UserStatus.pending:
        return jsonify({"error": "Guard is not pending approval"}), 400

    old_status = guard.status.value
    guard.status = UserStatus.rejected

    # Audit log
    log = AuditLog(
        site_id=guard.site_id,
        actor_id=admin.id,
        action="guard_rejected",
        target_type="user",
        target_id=guard.id,
        detail_json=json.dumps({"old_status": old_status, "new_status": "rejected"}),
    )
    db.session.add(log)
    db.session.commit()

    return jsonify({"message": "Guard rejected successfully"})


@guards_bp.route("/guards/<int:guard_id>/reset-password", methods=["POST"])
@require_admin
def reset_guard_password(guard_id):
    """Allow an admin to set a new temporary password for a guard in their site."""
    admin = get_current_user()
    if not admin:
        return jsonify({"error": "User not found"}), 404

    guard = User.query.get_or_404(guard_id)
    if guard.site_id != admin.site_id:
        return jsonify({"error": "Access denied"}), 403
    if guard.role == UserRole.admin and guard.id != admin.id:
        return jsonify({"error": "Cannot reset another admin's password"}), 403

    data = request.get_json(silent=True) or {}
    new_password = data.get("new_password") or ""
    if len(new_password) < 6:
        return jsonify({"error": "New password must be at least 6 characters"}), 400

    guard.set_password(new_password)
    RefreshToken.query.filter_by(user_id=guard.id, revoked=False).update(
        {RefreshToken.revoked: True}, synchronize_session=False
    )
    db.session.add(
        AuditLog(
            site_id=guard.site_id,
            actor_id=admin.id,
            action="guard_password_reset",
            target_type="user",
            target_id=guard.id,
            detail_json=json.dumps({"guard_email": guard.email}),
        )
    )
    db.session.commit()
    return jsonify({"message": "Password reset successfully"})


@guards_bp.route("/sites", methods=["GET"])
@require_admin
def list_sites():
    """List all sites so an admin can switch between sites."""
    from app.models.site import Site
    admin = get_current_user()
    sites = Site.query.order_by(Site.id).all()
    return jsonify({
        "sites": [{"id": s.id, "name": s.name, "timezone": s.timezone} for s in sites],
        "active_site_id": admin.site_id if admin else None,
    })


@guards_bp.route("/sites", methods=["POST"])
@require_admin
def create_site():
    """Create a new site and optionally switch to it."""
    from app.models.site import Site
    admin = get_current_user()
    data = request.get_json(silent=True) or {}
    name = (data.get("name") or "").strip()
    if not name:
        return jsonify({"error": "Site name is required"}), 400

    site = Site(
        name=name,
        timezone=(data.get("timezone") or "Asia/Karachi").strip(),
    )
    db.session.add(site)
    db.session.flush()
    if data.get("switch_to", True) and admin:
        admin.site_id = site.id
    db.session.commit()

    return jsonify({
        "site": {"id": site.id, "name": site.name, "timezone": site.timezone},
        "active_site_id": admin.site_id if admin else site.id,
    }), 201


@guards_bp.route("/sites/<int:site_id>/switch", methods=["POST"])
@require_admin
def switch_site(site_id):
    """Switch the current admin's active site."""
    from app.models.site import Site
    admin = get_current_user()
    site = Site.query.get_or_404(site_id)
    admin.site_id = site.id
    db.session.commit()
    return jsonify({
        "active_site_id": site.id,
        "site": {"id": site.id, "name": site.name, "timezone": site.timezone},
    })