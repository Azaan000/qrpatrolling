from flask import Blueprint, request, jsonify
from flask_jwt_extended import verify_jwt_in_request
from datetime import datetime

from app.extensions import db
from app.models.guard_availability import GuardAvailability
from app.auth.decorators import get_current_user
from app.models.user import UserRole

availability_bp = Blueprint("availability", __name__)


@availability_bp.route("/availability", methods=["GET"])
def list_availability():
    """List guard availability"""
    try:
        verify_jwt_in_request()
    except Exception:
        return jsonify({"error": "Authentication required"}), 401

    user = get_current_user()
    if not user:
        return jsonify({"error": "User not found"}), 404

    from app.models.user import User
    query = GuardAvailability.query.join(GuardAvailability.guard).filter(User.site_id == user.site_id)

    # Guards see only their own availability
    if user.role == UserRole.guard:
        query = query.filter(GuardAvailability.guard_id == user.id)

    # Filter by guard (admin only)
    guard_id = request.args.get("guard_id")
    if guard_id and user.role == UserRole.admin:
        query = query.filter(GuardAvailability.guard_id == int(guard_id))

    # Filter by date range
    start_date_str = request.args.get("start_date")
    end_date_str = request.args.get("end_date")

    if start_date_str:
        try:
            start_date = datetime.strptime(start_date_str, "%Y-%m-%d").date()
            query = query.filter(GuardAvailability.date >= start_date)
        except ValueError:
            pass

    if end_date_str:
        try:
            end_date = datetime.strptime(end_date_str, "%Y-%m-%d").date()
            query = query.filter(GuardAvailability.date <= end_date)
        except ValueError:
            pass

    availability_records = query.order_by(GuardAvailability.date).all()

    return jsonify({
        "availability": [a.to_dict() for a in availability_records]
    })


@availability_bp.route("/availability", methods=["POST"])
def set_availability():
    """Set guard availability for a date"""
    try:
        verify_jwt_in_request()
    except Exception:
        return jsonify({"error": "Authentication required"}), 401

    user = get_current_user()
    if not user:
        return jsonify({"error": "User not found"}), 404

    data = request.get_json(silent=True) or {}

    # Validate required fields
    date_str = data.get("date")
    available = data.get("available")

    if not date_str or available is None:
        return jsonify({"error": "date and available are required"}), 400

    # Parse date
    try:
        date_obj = datetime.strptime(date_str, "%Y-%m-%d").date()
    except ValueError:
        return jsonify({"error": "Invalid date format. Use YYYY-MM-DD"}), 400

    # Determine guard_id (guards set their own, admins can set for others)
    guard_id = user.id
    if user.role == UserRole.admin and "guard_id" in data:
        from app.models.user import User
        guard = User.query.get(data["guard_id"])
        if not guard or guard.site_id != user.site_id:
            return jsonify({"error": "Invalid guard_id"}), 400
        guard_id = guard.id

    # Check if availability record exists
    availability = GuardAvailability.query.filter_by(
        guard_id=guard_id,
        date=date_obj
    ).first()

    if availability:
        # Update existing
        availability.available = available
        availability.reason = data.get("reason")
    else:
        # Create new
        availability = GuardAvailability(
            guard_id=guard_id,
            date=date_obj,
            available=available,
            reason=data.get("reason")
        )
        db.session.add(availability)

    db.session.commit()

    return jsonify(availability.to_dict()), 201 if not availability else 200


@availability_bp.route("/availability/<int:availability_id>", methods=["DELETE"])
def delete_availability(availability_id):
    """Delete an availability record"""
    try:
        verify_jwt_in_request()
    except Exception:
        return jsonify({"error": "Authentication required"}), 401

    user = get_current_user()
    availability = GuardAvailability.query.get_or_404(availability_id)

    # Guards can only delete their own
    if user.role == UserRole.guard and availability.guard_id != user.id:
        return jsonify({"error": "Access denied"}), 403

    # Admins can delete any from their site
    if user.role == UserRole.admin and availability.guard.site_id != user.site_id:
        return jsonify({"error": "Access denied"}), 403

    db.session.delete(availability)
    db.session.commit()

    return jsonify({"message": "Availability record deleted successfully"})
