from flask import Blueprint, request, jsonify
from flask_jwt_extended import verify_jwt_in_request
from datetime import datetime, time

from app.extensions import db
from app.models.shift_template import ShiftTemplate
from app.auth.decorators import require_admin, get_current_user

shift_templates_bp = Blueprint("shift_templates", __name__)


@shift_templates_bp.route("/shift-templates", methods=["GET"])
def list_shift_templates():
    """List all shift templates for the site"""
    try:
        verify_jwt_in_request()
    except Exception:
        return jsonify({"error": "Authentication required"}), 401

    user = get_current_user()
    if not user:
        return jsonify({"error": "User not found"}), 404

    # Get active templates by default, or all if requested
    active_only = request.args.get("active_only", "true").lower() == "true"

    query = ShiftTemplate.query.filter_by(site_id=user.site_id)

    if active_only:
        query = query.filter_by(active=True)

    templates = query.order_by(ShiftTemplate.start_time).all()

    return jsonify({
        "shift_templates": [t.to_dict() for t in templates]
    })


@shift_templates_bp.route("/shift-templates/<int:template_id>", methods=["GET"])
def get_shift_template(template_id):
    """Get a specific shift template"""
    try:
        verify_jwt_in_request()
    except Exception:
        return jsonify({"error": "Authentication required"}), 401

    user = get_current_user()
    template = ShiftTemplate.query.get_or_404(template_id)

    if template.site_id != user.site_id:
        return jsonify({"error": "Access denied"}), 403

    return jsonify(template.to_dict())


@shift_templates_bp.route("/shift-templates", methods=["POST"])
@require_admin
def create_shift_template():
    """Create a new shift template"""
    user = get_current_user()
    data = request.get_json(silent=True) or {}

    # Validate required fields
    name = data.get("name")
    start_time_str = data.get("start_time")
    end_time_str = data.get("end_time")

    if not all([name, start_time_str, end_time_str]):
        return jsonify({"error": "name, start_time, and end_time are required"}), 400

    # Parse time strings (HH:MM format)
    try:
        start_time = datetime.strptime(start_time_str, "%H:%M").time()
        end_time = datetime.strptime(end_time_str, "%H:%M").time()
    except ValueError:
        return jsonify({"error": "Invalid time format. Use HH:MM (e.g., 09:00)"}), 400

    # Allow overnight shifts (end_time < start_time means shift crosses midnight)
    # Only reject if times are equal
    if end_time == start_time:
        return jsonify({"error": "end_time cannot be the same as start_time"}), 400

    # Create template
    template = ShiftTemplate(
        site_id=user.site_id,
        name=name,
        start_time=start_time,
        end_time=end_time,
        break_duration=data.get("break_duration", 0),
        color=data.get("color", "#3B82F6"),
        active=data.get("active", True)
    )

    db.session.add(template)
    db.session.commit()

    return jsonify(template.to_dict()), 201


@shift_templates_bp.route("/shift-templates/<int:template_id>", methods=["PUT"])
@require_admin
def update_shift_template(template_id):
    """Update a shift template"""
    user = get_current_user()
    template = ShiftTemplate.query.get_or_404(template_id)

    if template.site_id != user.site_id:
        return jsonify({"error": "Access denied"}), 403

    data = request.get_json(silent=True) or {}

    # Update fields if provided
    if "name" in data:
        template.name = data["name"]

    if "start_time" in data:
        try:
            template.start_time = datetime.strptime(data["start_time"], "%H:%M").time()
        except ValueError:
            return jsonify({"error": "Invalid start_time format. Use HH:MM"}), 400

    if "end_time" in data:
        try:
            template.end_time = datetime.strptime(data["end_time"], "%H:%M").time()
        except ValueError:
            return jsonify({"error": "Invalid end_time format. Use HH:MM"}), 400

    # Allow overnight shifts (end_time < start_time means shift crosses midnight)
    # Only reject if times are equal
    if template.end_time == template.start_time:
        return jsonify({"error": "end_time cannot be the same as start_time"}), 400

    if "break_duration" in data:
        template.break_duration = data["break_duration"]

    if "color" in data:
        template.color = data["color"]

    if "active" in data:
        template.active = data["active"]

    db.session.commit()

    return jsonify(template.to_dict())


@shift_templates_bp.route("/shift-templates/<int:template_id>", methods=["DELETE"])
@require_admin
def delete_shift_template(template_id):
    """Soft delete a shift template (set active=False)"""
    user = get_current_user()
    template = ShiftTemplate.query.get_or_404(template_id)

    if template.site_id != user.site_id:
        return jsonify({"error": "Access denied"}), 403

    # Check if template is in use
    if template.schedules.filter_by(status="scheduled").count() > 0:
        return jsonify({
            "error": "Cannot delete template with active schedules. Set inactive instead."
        }), 400

    # Soft delete
    template.active = False
    db.session.commit()

    return jsonify({"message": "Shift template deactivated successfully"})
