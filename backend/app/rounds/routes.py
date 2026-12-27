import uuid
from flask import Blueprint, request, jsonify
from flask_jwt_extended import verify_jwt_in_request, get_jwt_identity
from datetime import datetime, timedelta

from app.extensions import db
from app.models.user import User
from app.models.round import Round, RoundStatus
from app.models.checkpoint import Checkpoint
from app.models.scan import Scan
from app.models.scan_detail import ScanDetail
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
    history = request.args.get("history")
    if upcoming:
        query = query.filter(Round.status.in_([RoundStatus.scheduled, RoundStatus.open,
                                               RoundStatus.in_progress]))
    elif history:
        query = query.filter(Round.status != RoundStatus.scheduled)

    date_str = request.args.get("date")
    if date_str:
        try:
            d = datetime.strptime(date_str, "%Y-%m-%d")
            query = query.filter(
                Round.scheduled_for >= d,
                Round.scheduled_for < d + timedelta(days=1),
            )
        except ValueError:
            pass

    status_filter = request.args.get("status")
    if status_filter:
        try:
            query = query.filter_by(status=RoundStatus(status_filter))
        except ValueError:
            pass

    try:
        limit = min(max(int(request.args.get("limit", 100)), 1), 200)
    except (TypeError, ValueError):
        limit = 100

    recent_ts = db.func.coalesce(Round.closed_at, Round.started_at, Round.scheduled_for)
    rounds = query.order_by(recent_ts.desc()).limit(limit).all()
    return jsonify({"rounds": [r.to_dict() for r in rounds]})


@rounds_bp.route("/rounds/<int:round_id>", methods=["GET"])
def get_round(round_id):
    try:
        verify_jwt_in_request()
    except Exception:
        return jsonify({"error": "Authentication required"}), 401

    user = get_current_user()
    if not user:
        return jsonify({"error": "User not found"}), 404
    round_obj = Round.query.get_or_404(round_id)
    if round_obj.site_id != user.site_id:
        return jsonify({"error": "Access denied"}), 403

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

    # Extract additional scan details
    scan_details = {
        "latitude": data.get("latitude"),
        "longitude": data.get("longitude"),
        "notes": data.get("notes"),
        "battery_level": data.get("battery_level"),
        "network_type": data.get("network_type"),
        "app_version": data.get("app_version"),
        "qr_scan_method": data.get("qr_scan_method", "camera"),
        "qr_condition_reported": data.get("qr_condition_reported"),
    }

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
        # Save additional scan details
        # Skip for idempotent replays: the original scan already has its detail row
        # (scan_details.scan_id is UNIQUE, so a second insert would raise IntegrityError).
        if result.scan and result.action != "duplicate":
            scan_detail = ScanDetail(
                scan_id=result.scan.id,
                latitude=scan_details.get("latitude"),
                longitude=scan_details.get("longitude"),
                notes=scan_details.get("notes"),
                battery_level=scan_details.get("battery_level"),
                network_type=scan_details.get("network_type"),
                app_version=scan_details.get("app_version"),
                qr_scan_method=scan_details.get("qr_scan_method"),
                qr_condition_reported=scan_details.get("qr_condition_reported"),
            )

            # Calculate sequence validation (skip for closing CP1 scan)
            if result.round and result.action not in ("round_complete", "round_incomplete"):
                scans_before = Scan.query.filter_by(round_id=result.round.id, valid=True).filter(
                    Scan.server_time < result.scan.server_time
                ).count()

                checkpoint = Checkpoint.query.get(checkpoint_id)
                expected_sequence = checkpoint.order - 1 if checkpoint else 0

                if scans_before != expected_sequence:
                    scan_detail.out_of_sequence = True
                    scan_detail.sequence_deviation = abs(scans_before - expected_sequence)

            # GPS geofence check if site geofence and scan coordinates are provided
            if scan_detail.latitude is not None and scan_detail.longitude is not None:
                import json, math
                from app.models.site import Site
                site = db.session.get(Site, user.site_id)
                if site and site.settings_json:
                    try:
                        cfg = json.loads(site.settings_json)
                        g_lat = cfg.get("geofence_lat")
                        g_lng = cfg.get("geofence_lng")
                        radius_m = float(cfg.get("geofence_radius_m") or 200)
                        if g_lat is not None and g_lng is not None:
                            r = 6371000.0
                            p1, p2 = math.radians(float(g_lat)), math.radians(float(scan_detail.latitude))
                            dp = math.radians(float(scan_detail.latitude) - float(g_lat))
                            dl = math.radians(float(scan_detail.longitude) - float(g_lng))
                            a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
                            dist = 2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a))
                            scan_detail.distance_meters = round(dist, 1)
                            if dist > radius_m:
                                scan_detail.gps_out_of_range = True
                    except Exception:
                        pass

            db.session.add(scan_detail)
            db.session.commit()

            if scan_detail.gps_out_of_range:
                try:
                    from app.notifications.queue import send_notification
                    cp = Checkpoint.query.get(checkpoint_id)
                    send_notification(
                        site_id=user.site_id,
                        event_type="gps_out_of_range",
                        message=(
                            f"GPS alert: {user.name} scanned Checkpoint #{cp.order if cp else checkpoint_id} "
                            f"({cp.name if cp else ''}) {int(scan_detail.distance_meters)}m away from site"
                        ),
                        round_id=result.round.id if result.round else None,
                        checkpoint_id=checkpoint_id,
                        guard_id=user.id,
                    )
                except Exception:
                    pass

        # Broadcast SSE event
        broadcast_event("scan", {
            "action": result.action,
            "scan": result.scan.to_dict() if result.scan else None,
            "round": result.round.to_dict() if result.round else None,
        }, site_id=user.site_id)
        # Enqueue notification
        try:
            from app.notifications.queue import send_notification, format_round_summary
            checkpoint = Checkpoint.query.get(checkpoint_id)

            if result.action == "round_started":
                send_notification(
                    site_id=user.site_id,
                    event_type='round_started',
                    message=f"Patrol started by {user.name} at Checkpoint #{checkpoint.order} ({checkpoint.name})",
                    round_id=result.round.id,
                    checkpoint_id=checkpoint_id,
                    guard_id=user.id
                )
            elif result.action == "checkpoint_scanned":
                send_notification(
                    site_id=user.site_id,
                    event_type='checkpoint_scanned',
                    message=f"{user.name} scanned Checkpoint #{checkpoint.order}: {checkpoint.name} ({checkpoint.area})",
                    round_id=result.round.id,
                    checkpoint_id=checkpoint_id,
                    guard_id=user.id
                )
            elif result.action in ["round_complete", "round_incomplete"]:
                is_complete = result.action == "round_complete"
                send_notification(
                    site_id=user.site_id,
                    event_type='round_completed' if is_complete else 'round_incomplete',
                    message=format_round_summary(user.site_id, result.round.id, user.name, is_complete),
                    round_id=result.round.id,
                    guard_id=user.id
                )
        except Exception as e:
            print(f"Notification error: {e}")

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
        }), 422


@rounds_bp.route("/rounds/current", methods=["GET"])
@require_active_guard
def get_current_round():
    """Get the guard's current active round with status"""
    user = get_current_user()

    # Find the most recent open or in_progress round for this guard
    round_obj = Round.query.filter(
        (Round.assigned_guard_id == user.id) | (Round.actual_guard_id == user.id),
        Round.status.in_([RoundStatus.open, RoundStatus.in_progress])
    ).order_by(Round.scheduled_for.desc()).first()

    if not round_obj:
        return jsonify({"error": "No active round found"}), 404

    # Get all checkpoints for this site
    checkpoints = Checkpoint.query.filter_by(
        site_id=user.site_id,
        active=True
    ).order_by(Checkpoint.order).all()

    # Get valid scans for this round
    scans = round_obj.scans.filter_by(valid=True).order_by(Scan.server_time).all()
    scanned_checkpoint_ids = {s.checkpoint_id for s in scans}
    max_scanned_order = max(
        (s.checkpoint.order for s in scans if s.checkpoint),
        default=0,
    )

    # Determine missed, remaining, and next checkpoints
    missed_checkpoints = []
    remaining_checkpoints = []

    for cp in checkpoints:
        if cp.id not in scanned_checkpoint_ids:
            if cp.order < max_scanned_order:
                missed_checkpoints.append(cp)
            else:
                remaining_checkpoints.append(cp)

    next_checkpoint = remaining_checkpoints[0] if remaining_checkpoints else None

    return jsonify({
        "round": round_obj.to_dict(),
        "next_checkpoint": next_checkpoint.to_dict() if next_checkpoint else None,
        "missed_checkpoints": [cp.to_dict() for cp in missed_checkpoints],
        "remaining_checkpoints": [cp.to_dict() for cp in remaining_checkpoints],
        "scans": [s.to_dict() for s in scans]
    })


@rounds_bp.route("/rounds/start", methods=["POST"])
@require_active_guard
def start_round():
    """
    Start a new patrol round with proper scheduling window.
    Creates a round that opens immediately and must be started within configured window.
    """
    user = get_current_user()
    from flask import current_app

    # Check if guard already has an active round
    existing = Round.query.filter(
        (Round.assigned_guard_id == user.id) | (Round.actual_guard_id == user.id),
        Round.status.in_([RoundStatus.open, RoundStatus.in_progress])
    ).first()

    if existing:
        return jsonify({"error": "You already have an active round"}), 400

    from app.rounds.validator import guard_shift_all_completed
    if guard_shift_all_completed(user):
        return jsonify({"error": "All scheduled rounds for your shift are already completed"}), 400

    # Create new round with proper scheduling window
    now = datetime.utcnow()
    from app.notifications.queue import get_site_round_timing
    window_minutes, due_minutes = get_site_round_timing(user.site_id)

    new_round = Round(
        site_id=user.site_id,
        assigned_guard_id=user.id,
        actual_guard_id=user.id,
        scheduled_for=now,
        window_opens=now,
        must_start_by=now + timedelta(minutes=window_minutes),
        due_by=now + timedelta(minutes=due_minutes),
        status=RoundStatus.open
    )

    db.session.add(new_round)
    db.session.commit()

    # Broadcast event
    broadcast_event("round_started", {
        "round": new_round.to_dict(),
        "guard": user.name
    }, site_id=user.site_id)

    return jsonify(new_round.to_dict()), 201


@rounds_bp.route("/rounds/<int:round_id>/end", methods=["POST"])
@require_active_guard
def end_round(round_id):
    """End a patrol round"""
    user = get_current_user()

    # Verify round belongs to this guard
    round_obj = Round.query.get_or_404(round_id)
    if round_obj.assigned_guard_id != user.id and round_obj.actual_guard_id != user.id:
        return jsonify({"error": "Access denied"}), 403

    if round_obj.status not in [RoundStatus.open, RoundStatus.in_progress]:
        return jsonify({"error": "Round is not active"}), 400

    # Count distinct valid scanned checkpoints
    scans_count = (
        db.session.query(db.func.count(db.func.distinct(Scan.checkpoint_id)))
        .filter(Scan.round_id == round_obj.id, Scan.valid == True)
        .scalar()
        or 0
    )
    if round_obj.status == RoundStatus.open and scans_count == 0:
        return jsonify({"error": "Round has not been started yet"}), 400
    total_checkpoints = Checkpoint.query.filter_by(
        site_id=user.site_id,
        active=True
    ).count()

    # Determine completion status
    if scans_count >= total_checkpoints:
        round_obj.status = RoundStatus.complete
    else:
        round_obj.status = RoundStatus.incomplete

    round_obj.closed_at = datetime.utcnow()
    if round_obj.status == RoundStatus.complete:
        from app.schedules.round_generator import sync_schedule_completion
        sync_schedule_completion(user.site_id, user.id)

    db.session.commit()

    # Broadcast event
    broadcast_event("round_ended", {
        "round": round_obj.to_dict(),
        "complete": round_obj.status == RoundStatus.complete
    }, site_id=user.site_id)

    # Enqueue WhatsApp summary notification
    try:
        from app.notifications.queue import send_notification, format_round_summary
        is_complete = round_obj.status == RoundStatus.complete
        send_notification(
            site_id=user.site_id,
            event_type='round_completed' if is_complete else 'round_incomplete',
            message=format_round_summary(user.site_id, round_obj.id, user.name, is_complete),
            round_id=round_obj.id,
            guard_id=user.id
        )
    except Exception as e:
        print(f"Notification error: {e}")

    return jsonify(round_obj.to_dict())
