import uuid
from flask import Blueprint, request, jsonify
from flask_jwt_extended import verify_jwt_in_request, get_jwt_identity
from datetime import datetime

from app.extensions import db
from app.models.user import User
from app.models.round import Round, RoundStatus
from app.models.checkpoint import Checkpoint
from app.auth.decorators import require_active_guard, get_current_user
from app.rounds.validator import validate_scan
from app.sse import broadcast_event

rounds_bp = Blueprint("rounds", __name__)


@rounds_bp.route("/rounds", methods=["GET"])
def list_rounds():
    try:
        verify_jwt_in_request()
    except Exception:
        return jsonify({"error": "Authentication required"}), 401

    user = get_current_user()
    if not user:
        return jsonify({"error": "User not found"}), 404

    from app.models.user import UserRole
    query = Round.query.filter_by(site_id=user.site_id)

    # Guards see only their own rounds
    if user.role == UserRole.guard:
        query = query.filter(
            (Round.assigned_guard_id == user.id) | (Round.actual_guard_id == user.id)
        )

    # Filters
    my = request.args.get("my")
    if my:
        query = query.filter(
            (Round.assigned_guard_id == user.id) | (Round.actual_guard_id == user.id)
        )

    upcoming = request.args.get("upcoming")
    if upcoming:
        query = query.filter(Round.status.in_([RoundStatus.scheduled, RoundStatus.open,
                                               RoundStatus.in_progress]))

    date_str = request.args.get("date")
    if date_str:
        try:
            d = datetime.strptime(date_str, "%Y-%m-%d")
            query = query.filter(
                Round.scheduled_for >= d,
                Round.scheduled_for < d.replace(hour=23, minute=59),
            )
        except ValueError:
            pass

    status_filter = request.args.get("status")
    if status_filter:
        try:
            query = query.filter_by(status=RoundStatus(status_filter))
        except ValueError:
            pass

    rounds = query.order_by(Round.scheduled_for.desc()).limit(100).all()
    return jsonify({"rounds": [r.to_dict() for r in rounds]})


@rounds_bp.route("/rounds/<int:round_id>", methods=["GET"])
def get_round(round_id):
    try:
        verify_jwt_in_request()
    except Exception:
        return jsonify({"error": "Authentication required"}), 401

    user = get_current_user()
    round_obj = Round.query.get_or_404(round_id)

    from app.models.user import UserRole
    if user.role == UserRole.guard:
        if round_obj.assigned_guard_id != user.id and round_obj.actual_guard_id != user.id:
            return jsonify({"error": "Access denied"}), 403

    scans = round_obj.scans.all()
    data = round_obj.to_dict()
    data["scans"] = [s.to_dict() for s in scans]
    return jsonify(data)


@rounds_bp.route("/rounds/scan", methods=["POST", "OPTIONS"])
def scan_checkpoint():
    if request.method == "OPTIONS":
        return jsonify({}), 200
    try:
        verify_jwt_in_request()
    except Exception:
        return jsonify({"error": "Authentication required"}), 401

    user = get_current_user()
    if not user:
        return jsonify({"error": "User not found"}), 404

    data = request.get_json(silent=True) or {}
    token = data.get("token") or data.get("t") or ""
    nonce = data.get("nonce") or data.get("n") or ""
    checkpoint_id = data.get("checkpoint_id") or data.get("cp")
    idempotency_key = data.get("idempotency_key") or str(uuid.uuid4())
    client_time_str = data.get("client_time")

    if not token or not nonce or not checkpoint_id:
        return jsonify({"error": "token, nonce, and checkpoint_id are required"}), 400

    try:
        checkpoint_id = int(checkpoint_id)
    except (TypeError, ValueError):
        return jsonify({"error": "Invalid checkpoint_id"}), 400

    client_time = None
    if client_time_str:
        try:
            client_time = datetime.fromisoformat(client_time_str.replace("Z", "+00:00"))
            client_time = client_time.replace(tzinfo=None)
        except ValueError:
            pass

    result = validate_scan(
        guard=user,
        checkpoint_id=checkpoint_id,
        token=token,
        nonce=nonce,
        idempotency_key=idempotency_key,
        client_time=client_time,
    )

    if result.valid:
        # Broadcast SSE event
        broadcast_event("scan", {
            "action": result.action,
            "scan": result.scan.to_dict() if result.scan else None,
            "round": result.round.to_dict() if result.round else None,
        })
        # Enqueue notification
        try:
            from app.notifications.events import enqueue_event
            if result.action == "round_started":
                enqueue_event("round_started", user, result.round)
            elif result.action == "checkpoint_scanned":
                enqueue_event("checkpoint_scanned", user, result.round, result.scan)
            elif result.action == "round_complete":
                enqueue_event("round_complete", user, result.round)
            elif result.action == "round_incomplete":
                enqueue_event("round_incomplete", user, result.round)
        except Exception:
            pass

        return jsonify({
            "valid": True,
            "action": result.action,
            "scan": result.scan.to_dict() if result.scan else None,
            "round": result.round.to_dict() if result.round else None,
        })
    else:
        return jsonify({
            "valid": False,
            "reason": result.reason,
            "scan": result.scan.to_dict() if result.scan else None,
        }), 422
