from flask import Blueprint, request, jsonify
from flask_jwt_extended import verify_jwt_in_request
from datetime import datetime, date, time, timedelta

from app.extensions import db
from app.models.schedule import Schedule, ScheduleStatus
from app.models.shift_template import ShiftTemplate
from app.models.guard_availability import GuardAvailability
from app.models.leave_request import LeaveRequest, LeaveStatus
from app.auth.decorators import require_admin, get_current_user
from app.models.user import UserRole

schedules_bp = Blueprint("schedules", __name__)


@schedules_bp.route("/schedules", methods=["GET"])
def list_schedules():
    """List schedules with filtering"""
    try:
        verify_jwt_in_request()
    except Exception:
        return jsonify({"error": "Authentication required"}), 401

    user = get_current_user()
    if not user:
        return jsonify({"error": "User not found"}), 404

    query = Schedule.query.filter_by(site_id=user.site_id)

    # Guards see only their own schedules
    if user.role == UserRole.guard:
        query = query.filter_by(guard_id=user.id)

    # Filter by guard_id (for admins)
    guard_id = request.args.get("guard_id")
    if guard_id and user.role == UserRole.admin:
        query = query.filter_by(guard_id=int(guard_id))

    # Filter by date range
    start_date_str = request.args.get("start_date")
    end_date_str = request.args.get("end_date")

    if start_date_str:
        try:
            start_date = datetime.strptime(start_date_str, "%Y-%m-%d").date()
            query = query.filter(Schedule.scheduled_date >= start_date)
        except ValueError:
            pass

    if end_date_str:
        try:
            end_date = datetime.strptime(end_date_str, "%Y-%m-%d").date()
            query = query.filter(Schedule.scheduled_date <= end_date)
        except ValueError:
            pass

    # Filter by status
    status = request.args.get("status")
    if status:
        try:
            query = query.filter_by(status=ScheduleStatus(status))
        except ValueError:
            pass

    from app.schedules.round_generator import sync_schedule_completion
    if sync_schedule_completion(
        user.site_id, user.id if user.role == UserRole.guard else None
    ) > 0:
        db.session.commit()

    schedules = query.order_by(Schedule.scheduled_date, Schedule.start_time).all()

    return jsonify({
        "schedules": [s.to_dict() for s in schedules]
    })


@schedules_bp.route("/schedules/<int:schedule_id>", methods=["GET"])
def get_schedule(schedule_id):
    """Get a specific schedule"""
    try:
        verify_jwt_in_request()
    except Exception:
        return jsonify({"error": "Authentication required"}), 401

    user = get_current_user()
    schedule = Schedule.query.get_or_404(schedule_id)

    if schedule.site_id != user.site_id:
        return jsonify({"error": "Access denied"}), 403

    # Guards can only see their own schedules
    if user.role == UserRole.guard and schedule.guard_id != user.id:
        return jsonify({"error": "Access denied"}), 403

    return jsonify(schedule.to_dict())


@schedules_bp.route("/schedules", methods=["POST"])
@require_admin
def create_schedule():
    """Create a new schedule"""
    user = get_current_user()
    data = request.get_json(silent=True) or {}

    # Validate required fields
    guard_id = data.get("guard_id")
    scheduled_date_str = data.get("scheduled_date")
    start_time_str = data.get("start_time")
    end_time_str = data.get("end_time")

    if not all([guard_id, scheduled_date_str, start_time_str, end_time_str]):
        return jsonify({
            "error": "guard_id, scheduled_date, start_time, and end_time are required"
        }), 400

    # Parse date and times
    try:
        scheduled_date = datetime.strptime(scheduled_date_str, "%Y-%m-%d").date()
        start_time = datetime.strptime(start_time_str, "%H:%M").time()
        end_time = datetime.strptime(end_time_str, "%H:%M").time()
    except ValueError as e:
        return jsonify({"error": f"Invalid date/time format: {str(e)}"}), 400

    # Validate guard belongs to this site
    from app.models.user import User
    guard = User.query.get(guard_id)
    if not guard or guard.site_id != user.site_id:
        return jsonify({"error": "Invalid guard_id"}), 400

    # Check for conflicts (same guard, same date, overlapping times)
    conflict = Schedule.query.filter_by(
        guard_id=guard_id,
        scheduled_date=scheduled_date,
        status=ScheduleStatus.scheduled
    ).filter(
        db.or_(
            db.and_(Schedule.start_time <= start_time, Schedule.end_time > start_time),
            db.and_(Schedule.start_time < end_time, Schedule.end_time >= end_time),
            db.and_(Schedule.start_time >= start_time, Schedule.end_time <= end_time)
        )
    ).first()

    if conflict:
        return jsonify({
            "error": "Schedule conflict detected",
            "conflicting_schedule": conflict.to_dict()
        }), 409

    # Check if guard is available
    availability = GuardAvailability.query.filter_by(
        guard_id=guard_id,
        date=scheduled_date
    ).first()

    if availability and not availability.available:
        return jsonify({
            "error": f"Guard is unavailable on this date: {availability.reason}"
        }), 400

    # Check for approved leave
    leave = LeaveRequest.query.filter_by(
        guard_id=guard_id,
        status=LeaveStatus.approved
    ).filter(
        LeaveRequest.start_date <= scheduled_date,
        LeaveRequest.end_date >= scheduled_date
    ).first()

    if leave:
        return jsonify({
            "error": f"Guard has approved leave from {leave.start_date} to {leave.end_date}"
        }), 400

    # Validate route if provided
    route_id = data.get("route_id")
    if route_id is not None:
        from app.models.route import Route
        route = Route.query.get(route_id)
        if not route or route.site_id != user.site_id:
            return jsonify({"error": "Invalid route_id"}), 400

    # Create schedule
    schedule = Schedule(
        site_id=user.site_id,
        guard_id=guard_id,
        shift_template_id=data.get("shift_template_id"),
        route_id=route_id,
        scheduled_date=scheduled_date,
        start_time=start_time,
        end_time=end_time,
        rounds_per_shift=data.get("rounds_per_shift"),
        round_interval_minutes=data.get("round_interval_minutes"),
        status=ScheduleStatus.scheduled,
        notes=data.get("notes"),
        created_by=user.id
    )

    db.session.add(schedule)
    db.session.flush()

    from app.schedules.round_generator import ensure_rounds_for_schedule
    from app.notifications.queue import get_site_round_timing
    window_minutes, due_minutes = get_site_round_timing(user.site_id)
    ensure_rounds_for_schedule(
        schedule,
        window_minutes=window_minutes,
        due_minutes=due_minutes,
    )

    db.session.commit()

    return jsonify(schedule.to_dict()), 201


@schedules_bp.route("/schedules/<int:schedule_id>", methods=["PUT"])
@require_admin
def update_schedule(schedule_id):
    """Update a schedule"""
    user = get_current_user()
    schedule = Schedule.query.get_or_404(schedule_id)

    if schedule.site_id != user.site_id:
        return jsonify({"error": "Access denied"}), 403

    data = request.get_json(silent=True) or {}

    # Update fields if provided
    if "scheduled_date" in data:
        try:
            schedule.scheduled_date = datetime.strptime(data["scheduled_date"], "%Y-%m-%d").date()
        except ValueError:
            return jsonify({"error": "Invalid scheduled_date format"}), 400

    if "start_time" in data:
        try:
            schedule.start_time = datetime.strptime(data["start_time"], "%H:%M").time()
        except ValueError:
            return jsonify({"error": "Invalid start_time format"}), 400

    if "end_time" in data:
        try:
            schedule.end_time = datetime.strptime(data["end_time"], "%H:%M").time()
        except ValueError:
            return jsonify({"error": "Invalid end_time format"}), 400

    if "status" in data:
        try:
            schedule.status = ScheduleStatus(data["status"])
        except ValueError:
            return jsonify({"error": "Invalid status"}), 400

    if "notes" in data:
        schedule.notes = data["notes"]

    if "shift_template_id" in data:
        schedule.shift_template_id = data["shift_template_id"]

    if "rounds_per_shift" in data:
        schedule.rounds_per_shift = data["rounds_per_shift"]

    if "round_interval_minutes" in data:
        schedule.round_interval_minutes = data["round_interval_minutes"]

    db.session.commit()

    return jsonify(schedule.to_dict())


@schedules_bp.route("/schedules/<int:schedule_id>", methods=["DELETE"])
@require_admin
def delete_schedule(schedule_id):
    """Delete a schedule"""
    user = get_current_user()
    schedule = Schedule.query.get_or_404(schedule_id)

    if schedule.site_id != user.site_id:
        return jsonify({"error": "Access denied"}), 403

    force = request.args.get("force", "false").lower() == "true"

    # By default only scheduled shifts can be deleted; completed/missed require ?force=true
    if schedule.status != ScheduleStatus.scheduled and not force:
        return jsonify({
            "error": f"Cannot delete {schedule.status.value} schedule unless force delete is enabled"
        }), 400

    # Clean up unstarted rounds generated for this schedule
    if schedule.scheduled_date and schedule.start_time and schedule.end_time:
        import pytz
        from app.models.round import Round, RoundStatus
        from app.models.site import Site
        from app.schedules.round_generator import compute_shift_round_times

        site = Site.query.get(schedule.site_id)
        tz = pytz.timezone(site.timezone if site and site.timezone else "Asia/Karachi")
        local_times = compute_shift_round_times(
            schedule.scheduled_date,
            schedule.start_time,
            schedule.end_time,
            schedule.effective_rounds_per_shift(),
            schedule.effective_round_interval_minutes(),
        )
        utc_times = [tz.localize(dt).astimezone(pytz.utc).replace(tzinfo=None) for dt in local_times]
        if utc_times:
            Round.query.filter(
                Round.site_id == schedule.site_id,
                Round.assigned_guard_id == schedule.guard_id,
                Round.scheduled_for.in_(utc_times),
                Round.status.in_([RoundStatus.scheduled, RoundStatus.open, RoundStatus.missed]),
                Round.started_at.is_(None),
            ).delete(synchronize_session=False)

    db.session.delete(schedule)
    db.session.commit()

    return jsonify({"message": "Schedule deleted successfully"})


@schedules_bp.route("/schedules/bulk", methods=["POST"])
@require_admin
def bulk_create_schedules():
    """Create multiple schedules at once"""
    user = get_current_user()
    data = request.get_json(silent=True) or {}

    schedules_data = data.get("schedules", [])
    if not schedules_data:
        return jsonify({"error": "schedules array is required"}), 400

    created_schedules = []
    errors = []

    for idx, schedule_data in enumerate(schedules_data):
        try:
            guard_id = schedule_data.get("guard_id")
            scheduled_date = datetime.strptime(schedule_data["scheduled_date"], "%Y-%m-%d").date()
            start_time = datetime.strptime(schedule_data["start_time"], "%H:%M").time()
            end_time = datetime.strptime(schedule_data["end_time"], "%H:%M").time()

            # Basic validation
            from app.models.user import User
            guard = User.query.get(guard_id)
            if not guard or guard.site_id != user.site_id:
                errors.append(f"Schedule {idx}: Invalid guard_id")
                continue

            route_id = schedule_data.get("route_id")
            if route_id is not None:
                from app.models.route import Route
                route = Route.query.get(route_id)
                if not route or route.site_id != user.site_id:
                    errors.append(f"Schedule {idx}: Invalid route_id")
                    continue

            schedule = Schedule(
                site_id=user.site_id,
                guard_id=guard_id,
                shift_template_id=schedule_data.get("shift_template_id"),
                route_id=route_id,
                scheduled_date=scheduled_date,
                start_time=start_time,
                end_time=end_time,
                rounds_per_shift=schedule_data.get("rounds_per_shift"),
                round_interval_minutes=schedule_data.get("round_interval_minutes"),
                status=ScheduleStatus.scheduled,
                notes=schedule_data.get("notes"),
                created_by=user.id
            )

            db.session.add(schedule)
            db.session.flush()
            from app.schedules.round_generator import ensure_rounds_for_schedule
            from app.notifications.queue import get_site_round_timing
            window_minutes, due_minutes = get_site_round_timing(user.site_id)
            ensure_rounds_for_schedule(
                schedule,
                window_minutes=window_minutes,
                due_minutes=due_minutes,
            )
            created_schedules.append(schedule)

        except (ValueError, KeyError) as e:
            errors.append(f"Schedule {idx}: {str(e)}")

    if created_schedules:
        db.session.commit()

    return jsonify({
        "created": len(created_schedules),
        "schedules": [s.to_dict() for s in created_schedules],
        "errors": errors
    }), 201 if created_schedules else 400
