"""
Demo mode API - simulate patrol rounds for client presentations
"""
import secrets
from flask import Blueprint, jsonify, request
from flask_jwt_extended import verify_jwt_in_request
from datetime import datetime, timedelta
from app.extensions import db
from app.models.user import User, UserRole
from app.models.checkpoint import Checkpoint
from app.models.round import Round, RoundStatus
from app.models.scan import Scan
from app.models.tokens import QrNonce
from app.auth.decorators import get_current_user
from app.qr import sign_checkpoint_token, get_or_create_stable_nonce

demo_bp = Blueprint('demo', __name__)


@demo_bp.before_request
def _require_demo_mode():
    from flask import current_app
    if current_app.config.get('TESTING'):
        return None
    if not current_app.config.get('ENABLE_DEMO_MODE', False):
        return jsonify({'error': 'Demo mode is disabled'}), 403


@demo_bp.route('/simulate-round', methods=['POST'])
def simulate_round():
    """
    Simulate a complete patrol round for demo purposes
    Creates a round with realistic scan timings
    """
    try:
        verify_jwt_in_request()
    except Exception:
        return jsonify({"error": "Authentication required"}), 401

    user = get_current_user()
    if not user or user.role != UserRole.admin:
        return jsonify({"error": "Admin access required"}), 403

    data = request.get_json() or {}
    guard_id = data.get('guard_id')
    speed = data.get('speed', 'normal')  # fast, normal, slow

    # Speed multipliers for walk times
    speed_multipliers = {
        'fast': 0.5,
        'normal': 1.0,
        'slow': 1.5
    }
    multiplier = speed_multipliers.get(speed, 1.0)

    # Get guard
    guard = User.query.get(guard_id)
    if not guard or guard.site_id != user.site_id:
        return jsonify({"error": "Invalid guard"}), 400

    # Get all checkpoints in order
    checkpoints = Checkpoint.query.filter_by(
        site_id=user.site_id,
        active=True
    ).order_by(Checkpoint.order).all()

    if not checkpoints:
        return jsonify({"error": "No checkpoints found"}), 400

    # Create round
    start_time = datetime.utcnow()
    new_round = Round(
        site_id=user.site_id,
        assigned_guard_id=guard_id,
        actual_guard_id=guard_id,
        scheduled_for=start_time,
        window_opens=start_time,
        must_start_by=start_time + timedelta(minutes=15),
        status=RoundStatus.in_progress,
        started_at=start_time,
        is_demo=True,
    )
    db.session.add(new_round)
    db.session.flush()

    # Create scans for each checkpoint
    current_time = start_time
    scans_created = []

    for i, checkpoint in enumerate(checkpoints):
        # Generate realistic token and nonce
        token, nonce = sign_checkpoint_token(checkpoint)

        # Record nonce as used
        qr_nonce = QrNonce(
            nonce=nonce,
            checkpoint_id=checkpoint.id,
            used=True,
            expires_at=current_time + timedelta(hours=48),
        )
        db.session.add(qr_nonce)

        # Create scan
        scan = Scan(
            round_id=new_round.id,
            checkpoint_id=checkpoint.id,
            guard_id=guard_id,
            server_time=current_time,
            client_time=current_time,
            synced_late=False,
            valid=True,
            idempotency_key=f"demo_{new_round.id}_{checkpoint.id}_{secrets.token_hex(8)}"
        )
        db.session.add(scan)
        scans_created.append({
            'checkpoint': checkpoint.name,
            'time': current_time.isoformat(),
            'order': checkpoint.order
        })

        # Calculate time to next checkpoint based on min_walk_seconds
        if i < len(checkpoints) - 1:
            walk_time = checkpoint.min_walk_seconds * multiplier
            # Add some randomness (±10%)
            import random
            walk_time = walk_time * random.uniform(0.9, 1.1)
            current_time = current_time + timedelta(seconds=walk_time)

    # Complete the round
    new_round.closed_at = current_time
    new_round.status = RoundStatus.complete

    db.session.commit()

    # Send notifications
    try:
        from app.notifications.queue import send_notification

        send_notification(
            site_id=user.site_id,
            event_type='round_started',
            message=f"[DEMO] Round started by {guard.name}",
            round_id=new_round.id,
            guard_id=guard_id
        )

        send_notification(
            site_id=user.site_id,
            event_type='round_completed',
            message=f"[DEMO] Round completed by {guard.name} - {len(scans_created)} checkpoints scanned",
            round_id=new_round.id,
            guard_id=guard_id
        )
    except Exception as e:
        print(f"Demo notification error: {e}")

    duration_minutes = (current_time - start_time).total_seconds() / 60

    return jsonify({
        'success': True,
        'round': new_round.to_dict(),
        'scans': scans_created,
        'duration_minutes': round(duration_minutes, 1),
        'checkpoints_scanned': len(scans_created),
        'message': f'Demo round completed in {duration_minutes:.1f} minutes'
    }), 201


@demo_bp.route('/simulate-scan', methods=['POST'])
def simulate_scan():
    """
    Simulate scanning the next checkpoint in an active round
    For testing at home without physical QR codes
    """
    try:
        verify_jwt_in_request()
    except Exception:
        return jsonify({"error": "Authentication required"}), 401

    user = get_current_user()
    if not user:
        return jsonify({"error": "User not found"}), 404

    data = request.get_json() or {}
    round_id = data.get('round_id')

    if not round_id:
        return jsonify({"error": "round_id is required"}), 400

    # Get the round
    patrol_round = Round.query.get_or_404(round_id)

    # Verify access - allow assigned guard, actual guard, or admin
    if patrol_round.actual_guard_id != user.id and patrol_round.assigned_guard_id != user.id and user.role != UserRole.admin:
        return jsonify({"error": "Access denied"}), 403

    if not patrol_round.actual_guard_id:
        patrol_round.actual_guard_id = user.id

    # Check round status
    if patrol_round.status not in [RoundStatus.in_progress, RoundStatus.open]:
        return jsonify({"error": "Round is not active"}), 400

    # Get all active checkpoints for this site
    checkpoints = Checkpoint.query.filter_by(
        site_id=user.site_id,
        active=True
    ).order_by(Checkpoint.order).all()

    if not checkpoints:
        return jsonify({"error": "No checkpoints found"}), 404

    # Get already scanned checkpoint IDs for this round
    scans = Scan.query.filter_by(round_id=round_id, valid=True).order_by(Scan.server_time).all()
    scanned_checkpoint_ids = [s.checkpoint_id for s in scans]

    # Find the next checkpoint to scan
    next_checkpoint = None
    is_closing_scan = False

    for cp in checkpoints:
        if cp.id not in scanned_checkpoint_ids:
            next_checkpoint = cp
            break

    # If all checkpoints 1-7 have been scanned, the final closing scan is CP 1
    if not next_checkpoint:
        cp1 = next((cp for cp in checkpoints if cp.order == 1), None)
        if cp1 and len(scanned_checkpoint_ids) >= len(checkpoints):
            next_checkpoint = cp1
            is_closing_scan = True
        else:
            return jsonify({"error": "All checkpoints already scanned"}), 400

    # Generate valid token and nonce
    token, nonce = sign_checkpoint_token(next_checkpoint)

    # Record nonce as used
    current_time = datetime.utcnow()
    qr_nonce = QrNonce(
        checkpoint_id=next_checkpoint.id,
        nonce=nonce,
        used=True,
        expires_at=current_time + timedelta(hours=48)
    )
    db.session.add(qr_nonce)

    # Create the scan
    scan = Scan(
        round_id=round_id,
        checkpoint_id=next_checkpoint.id,
        guard_id=user.id,
        server_time=current_time,
        client_time=current_time,
        synced_late=False,
        valid=True,
        idempotency_key=f"sim_{round_id}_{next_checkpoint.id}_{secrets.token_hex(8)}"
    )
    db.session.add(scan)

    # Update round status
    was_open = patrol_round.status == RoundStatus.open
    if was_open:
        patrol_round.status = RoundStatus.in_progress
        patrol_round.started_at = current_time

    if is_closing_scan:
        patrol_round.status = RoundStatus.complete
        patrol_round.closed_at = current_time

    db.session.commit()

    # Enqueue WhatsApp notification
    try:
        from app.notifications.queue import send_notification, format_round_summary

        if was_open:
            send_notification(
                site_id=user.site_id,
                event_type='round_started',
                message=f"Patrol started by {user.name} at Checkpoint #{next_checkpoint.order} ({next_checkpoint.name})",
                round_id=round_id,
                checkpoint_id=next_checkpoint.id,
                guard_id=user.id
            )
        elif is_closing_scan:
            send_notification(
                site_id=user.site_id,
                event_type='round_completed',
                message=format_round_summary(user.site_id, round_id, user.name, True),
                round_id=round_id,
                guard_id=user.id
            )
        else:
            send_notification(
                site_id=user.site_id,
                event_type='checkpoint_scanned',
                message=f"{user.name} scanned Checkpoint #{next_checkpoint.order}: {next_checkpoint.name} ({next_checkpoint.area})",
                round_id=round_id,
                checkpoint_id=next_checkpoint.id,
                guard_id=user.id
            )
    except Exception as e:
        print(f"Notification error: {e}")

    # Broadcast event via SSE
    try:
        from app.sse import broadcast_event
        broadcast_event("scan_recorded", {
            "round_id": round_id,
            "checkpoint_id": next_checkpoint.id,
            "checkpoint_name": next_checkpoint.name,
            "guard_id": user.id,
            "status": patrol_round.status.value,
        })
    except Exception as e:
        print(f"SSE error: {e}")

    return jsonify({
        'success': True,
        'scan': scan.to_dict(),
        'checkpoint': next_checkpoint.to_dict(),
        'round_status': patrol_round.status.value,
        'is_complete': patrol_round.status == RoundStatus.complete,
        'message': f'Successfully simulated scan of {next_checkpoint.name}' + (' (Round Completed!)' if is_closing_scan else '')
    }), 201


@demo_bp.route('/generate-qr/<int:checkpoint_id>', methods=['GET'])
def generate_qr_code(checkpoint_id):
    """
    Generate QR code data for a checkpoint (for printing/display)
    Returns token, nonce, and URL
    """
    try:
        verify_jwt_in_request()
    except Exception:
        return jsonify({"error": "Authentication required"}), 401

    user = get_current_user()
    if not user or user.role != UserRole.admin:
        return jsonify({"error": "Admin access required"}), 403

    checkpoint = Checkpoint.query.get_or_404(checkpoint_id)
    if checkpoint.site_id != user.site_id:
        return jsonify({"error": "Access denied"}), 403

    # Generate signed QR data
    token, nonce = sign_checkpoint_token(checkpoint, get_or_create_stable_nonce(checkpoint))
    qr_data = {
        'token': token,
        'nonce': nonce,
        'checkpoint_id': checkpoint.id,
        'url': f'/scan?t={token}&cp={checkpoint.id}&n={nonce}'
    }

    return jsonify({
        'checkpoint': checkpoint.to_dict(),
        'qr_data': qr_data,
        'instructions': 'Display this QR code at the checkpoint location'
    })


@demo_bp.route('/reset-demo-data', methods=['POST'])
def reset_demo_data():
    """
    Reset demo data - delete all rounds and scans marked as demo
    """
    try:
        verify_jwt_in_request()
    except Exception:
        return jsonify({"error": "Authentication required"}), 401

    user = get_current_user()
    if not user or user.role != UserRole.admin:
        return jsonify({"error": "Admin access required"}), 403

    # Delete demo rounds and their scans
    demo_rounds = Round.query.filter(
        Round.site_id == user.site_id,
        Round.is_demo == True
    ).all()

    rounds_deleted = 0
    scans_deleted = 0

    for round_obj in demo_rounds:
        scans_count = round_obj.scans.count()
        scans_deleted += scans_count

        # Delete scans first
        Scan.query.filter_by(round_id=round_obj.id).delete()
        db.session.delete(round_obj)
        rounds_deleted += 1

    db.session.commit()

    return jsonify({
        'success': True,
        'rounds_deleted': rounds_deleted,
        'scans_deleted': scans_deleted
    })
