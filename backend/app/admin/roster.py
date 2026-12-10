from flask import Blueprint, request, jsonify
from flask_jwt_extended import verify_jwt_in_request, get_jwt_identity
from app.extensions import db
from app.models.roster import Roster
from app.models.shift import Shift
from app.models.user import User, UserRole
from app.auth.decorators import require_admin, get_current_user
import json

roster_bp = Blueprint("roster", __name__)


@roster_bp.route("/roster", methods=["GET"])
@require_admin
def get_roster():
    user = get_current_user()
    if not user:
        return jsonify({"error": "User not found"}), 404

    shift_id = request.args.get("shift_id")

    query = Roster.query.join(User).filter(User.site_id == user.site_id)
    if shift_id:
        query = query.filter(Roster.shift_id == int(shift_id))

    entries = query.order_by(Roster.rotation_position).all()
    return jsonify({"roster": [
        {
            "id": r.id,
            "shift_id": r.shift_id,
            "shift_name": r.shift.name if r.shift else None,
            "guard_id": r.user_id,
            "guard_name": r.user.name if r.user else None,
            "guard_phone": r.user.phone if r.user else None,
            "rotation_position": r.rotation_position,
        }
        for r in entries
    ]})


@roster_bp.route("/roster", methods=["PUT"])
@require_admin
def update_roster():
    user = get_current_user()
    if not user:
        return jsonify({"error": "User not found"}), 404

    data = request.get_json(silent=True) or {}
    shift_id = data.get("shift_id")
    positions = data.get("positions", [])  # list of {user_id, rotation_position}

    # Update positions
    for pos in positions:
        entry = Roster.query.filter_by(
            shift_id=shift_id,
            user_id=pos.get("user_id")
        ).first()
        if entry:
            entry.rotation_position = pos.get("rotation_position", entry.rotation_position)

    db.session.commit()
    return jsonify({"success": True})