import secrets
from datetime import datetime, timedelta
from flask import Blueprint, jsonify
from flask_jwt_extended import verify_jwt_in_request, get_jwt_identity
from app.extensions import db
from app.models.user import User, UserRole, UserStatus
from app.models.round import Round, RoundStatus
from app.models.checkpoint import Checkpoint
from app.models.scan import Scan
from app.auth.decorators import require_admin
from app.rounds.engine import schedule_rounds_for_site
from app.sse import broadcast_event
import time

demo_bp = Blueprint("demo", __name__)


@demo_bp.route("/simulate-round", methods=["POST"])
@require_admin
def simulate_round():
    """Simulate a complete round for demo purposes."""
    user_id = int(get_jwt_identity())
    user = User.query.get(user_id)
    site_id = user.site_id

    # Get all checkpoints in order
    checkpoints = Checkpoint.query.filter_by(site_id=site_id).order_by(Checkpoint.order).all()
    if len(checkpoints) < 6:
        return jsonify({"error": "Need 6 checkpoints configured"}), 400

    # Create a new demo round
    now = datetime.utcnow()
    guard = (User.query
             .filter_by(site_id=site_id, role=UserRole.guard, status=UserStatus.approved)
             .first())
    if not guard:
        return jsonify({"error": "No approved guards"}), 400

    round_obj = Round(
        site_id=site_id,
        scheduled_for=now,
        window_opens=now,
        must_start_by=now + timedelta(minutes=5),
        due_by=now + timedelta(minutes=10),
        assigned_guard_id=guard.id,
        actual_guard_id=guard.id,
        status=RoundStatus.in_progress,
        started_at=now,
        is_demo=True,
    )
    db.session.add(round_obj)
    db.session.flush()

    # Simulate scans with delays (2 seconds apart)
    delay = 2
    for i, cp in enumerate(checkpoints):
        scan = Scan(
            round_id=round_obj.id,
            checkpoint_id=cp.id,
            guard_id=guard.id,
            server_time=now + timedelta(seconds=delay * (i + 1)),
            valid=True,
            idempotency_key=f"demo-{round_obj.id}-{cp.id}-{secrets.token_hex(8)}",
        )
        db.session.add(scan)
        db.session.flush()

        # Broadcast each scan
        broadcast_event("scan", {
            "action": "checkpoint_scanned" if i < len(checkpoints) - 1 else "round_complete",
            "scan": scan.to_dict(),
            "round": round_obj.to_dict(),
        })

    # Close round
    round_obj.status = RoundStatus.complete
    round_obj.closed_at = now + timedelta(seconds=delay * len(checkpoints))
    db.session.commit()

    # Final broadcast
    broadcast_event("scan", {
        "action": "round_complete",
        "round": round_obj.to_dict(),
    })

    return jsonify({
        "success": True,
        "round": round_obj.to_dict(),
        "scans": len(checkpoints),
    })