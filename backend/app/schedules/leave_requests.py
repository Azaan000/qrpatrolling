from flask import Blueprint, request, jsonify
from flask_jwt_extended import verify_jwt_in_request
from datetime import datetime

from app.extensions import db
from app.models.leave_request import LeaveRequest, LeaveStatus
from app.auth.decorators import require_admin, get_current_user
from app.models.user import UserRole

leave_requests_bp = Blueprint("leave_requests", __name__)


@leave_requests_bp.route("/leave-requests", methods=["GET"])
def list_leave_requests():
    """List leave requests"""
    try:
        verify_jwt_in_request()
    except Exception:
        return jsonify({"error": "Authentication required"}), 401

    user = get_current_user()
    if not user:
        return jsonify({"error": "User not found"}), 404

    from app.models.user import User
    query = LeaveRequest.query.join(LeaveRequest.guard).filter(User.site_id == user.site_id)

    # Guards see only their own leave requests
    if user.role == UserRole.guard:
        query = query.filter(LeaveRequest.guard_id == user.id)

    # Filter by status
    status = request.args.get("status")
    if status:
        try:
            query = query.filter(LeaveRequest.status == LeaveStatus(status))
        except ValueError:
            pass

    # Filter by guard (admin only)
    guard_id = request.args.get("guard_id")
    if guard_id and user.role == UserRole.admin:
        query = query.filter(LeaveRequest.guard_id == int(guard_id))

    leave_requests = query.order_by(LeaveRequest.created_at.desc()).all()

    return jsonify({
        "leave_requests": [lr.to_dict() for lr in leave_requests]
    })


@leave_requests_bp.route("/leave-requests/<int:request_id>", methods=["GET"])
def get_leave_request(request_id):
    """Get a specific leave request"""
    try:
        verify_jwt_in_request()
    except Exception:
        return jsonify({"error": "Authentication required"}), 401

    user = get_current_user()
    leave_request = LeaveRequest.query.get_or_404(request_id)

    # Check access
    if user.role == UserRole.guard and leave_request.guard_id != user.id:
        return jsonify({"error": "Access denied"}), 403

    if leave_request.guard.site_id != user.site_id:
        return jsonify({"error": "Access denied"}), 403

    return jsonify(leave_request.to_dict())


@leave_requests_bp.route("/leave-requests", methods=["POST"])
def create_leave_request():
    """Create a new leave request (guards submit for themselves)"""
    try:
        verify_jwt_in_request()
    except Exception:
        return jsonify({"error": "Authentication required"}), 401

    user = get_current_user()
    if not user:
        return jsonify({"error": "User not found"}), 404

    data = request.get_json(silent=True) or {}

    # Validate required fields
    start_date_str = data.get("start_date")
    end_date_str = data.get("end_date")
    reason = data.get("reason")

    if not all([start_date_str, end_date_str]):
        return jsonify({"error": "start_date and end_date are required"}), 400

    # Parse dates
    try:
        start_date = datetime.strptime(start_date_str, "%Y-%m-%d").date()
        end_date = datetime.strptime(end_date_str, "%Y-%m-%d").date()
    except ValueError:
        return jsonify({"error": "Invalid date format. Use YYYY-MM-DD"}), 400

    # Validate date range
    if end_date < start_date:
        return jsonify({"error": "end_date must be after start_date"}), 400

    # Check for overlapping leave requests
    overlap = LeaveRequest.query.filter_by(
        guard_id=user.id
    ).filter(
        LeaveRequest.status.in_([LeaveStatus.pending, LeaveStatus.approved])
    ).filter(
        db.or_(
            db.and_(LeaveRequest.start_date <= start_date, LeaveRequest.end_date >= start_date),
            db.and_(LeaveRequest.start_date <= end_date, LeaveRequest.end_date >= end_date),
            db.and_(LeaveRequest.start_date >= start_date, LeaveRequest.end_date <= end_date)
        )
    ).first()

    if overlap:
        return jsonify({
            "error": "Overlapping leave request exists",
            "existing_request": overlap.to_dict()
        }), 409

    # Create leave request
    leave_request = LeaveRequest(
        guard_id=user.id,
        start_date=start_date,
        end_date=end_date,
        reason=reason,
        status=LeaveStatus.pending
    )

    db.session.add(leave_request)
    db.session.commit()

    try:
        from app.sse import broadcast_event
        broadcast_event("leave_requested", {
            "leave_request_id": leave_request.id,
            "guard_id": user.id,
            "guard_name": user.name,
            "start_date": start_date.isoformat(),
            "end_date": end_date.isoformat(),
        }, site_id=user.site_id)
    except Exception:
        pass

    return jsonify(leave_request.to_dict()), 201


@leave_requests_bp.route("/leave-requests/<int:request_id>/review", methods=["POST"])
@require_admin
def review_leave_request(request_id):
    """Approve or reject a leave request"""
    user = get_current_user()
    leave_request = LeaveRequest.query.get_or_404(request_id)

    # Check access
    if leave_request.guard.site_id != user.site_id:
        return jsonify({"error": "Access denied"}), 403

    # Can only review pending requests
    if leave_request.status != LeaveStatus.pending:
        return jsonify({
            "error": f"Cannot review {leave_request.status.value} request"
        }), 400

    data = request.get_json(silent=True) or {}
    action = data.get("action")  # "approve" or "reject"
    review_notes = data.get("review_notes")

    if action not in ["approve", "reject"]:
        return jsonify({"error": "action must be 'approve' or 'reject'"}), 400

    # Update leave request
    leave_request.status = LeaveStatus.approved if action == "approve" else LeaveStatus.rejected
    leave_request.reviewed_by = user.id
    leave_request.reviewed_at = datetime.utcnow()
    leave_request.review_notes = review_notes

    db.session.commit()

    try:
        from app.sse import broadcast_event
        broadcast_event("leave_reviewed", {
            "leave_request_id": leave_request.id,
            "guard_id": leave_request.guard_id,
            "status": leave_request.status.value,
            "start_date": leave_request.start_date.isoformat(),
            "end_date": leave_request.end_date.isoformat(),
            "review_notes": review_notes,
        }, site_id=user.site_id, target_user_id=leave_request.guard_id)
    except Exception:
        pass

    if leave_request.guard and leave_request.guard.phone:
        try:
            from app.notifications.queue import send_notification
            note_suffix = f" Note: {review_notes}" if review_notes else ""
            send_notification(
                site_id=user.site_id,
                event_type="leave_reviewed",
                message=(
                    f"Leave request ({leave_request.start_date} to {leave_request.end_date}) "
                    f"has been {leave_request.status.value}.{note_suffix}"
                ),
                guard_id=leave_request.guard_id,
                recipient_phone=leave_request.guard.phone,
                force=True,
            )
        except Exception:
            pass

    return jsonify(leave_request.to_dict())


@leave_requests_bp.route("/leave-requests/<int:request_id>", methods=["DELETE"])
def delete_leave_request(request_id):
    """Delete a leave request (only pending requests by the guard who created them)"""
    try:
        verify_jwt_in_request()
    except Exception:
        return jsonify({"error": "Authentication required"}), 401

    user = get_current_user()
    leave_request = LeaveRequest.query.get_or_404(request_id)

    # Guards can only delete their own pending requests
    if user.role == UserRole.guard:
        if leave_request.guard_id != user.id:
            return jsonify({"error": "Access denied"}), 403
        if leave_request.status != LeaveStatus.pending:
            return jsonify({"error": "Can only delete pending requests"}), 400

    # Admins can delete any request from their site
    if user.role == UserRole.admin:
        if leave_request.guard.site_id != user.site_id:
            return jsonify({"error": "Access denied"}), 403

    db.session.delete(leave_request)
    db.session.commit()

    return jsonify({"message": "Leave request deleted successfully"})
