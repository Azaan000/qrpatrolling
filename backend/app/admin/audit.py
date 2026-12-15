import json
from flask import Blueprint, request, jsonify
from flask_jwt_extended import verify_jwt_in_request
from app.models.audit_log import AuditLog
from app.auth.decorators import require_admin, get_current_user

audit_bp = Blueprint("audit", __name__)


@audit_bp.route("/audit-log", methods=["GET"])
@require_admin
def get_audit_log():
    user = get_current_user()
    if not user:
        return jsonify({"error": "User not found"}), 404
    page = request.args.get("page", 1, type=int)
    per_page = request.args.get("per_page", request.args.get("limit", 50, type=int), type=int)

    query = AuditLog.query.filter_by(site_id=user.site_id).order_by(AuditLog.created_at.desc())
    total = query.count()
    logs = query.offset((page-1) * per_page).limit(per_page).all()

    return jsonify({
        "logs": [l.to_dict() for l in logs],
        "page": page,
        "per_page": per_page,
        "total": total,
    })