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
        notes="Demo simulation"
    )
    db.session.add(new_round)
    db.session.flush()

    # Create scans for each checkpoint
    current_time = start_time
    scans_created = []

    for i, checkpoint in enumerate(checkpoints):
        # Generate realistic token and nonce
        token, nonce = sign_checkpoint_token(checkpoint.id, checkpoint.token_secret)

        # Record nonce as used
        qr_nonce = QrNonce(
            nonce=nonce,
            checkpoint_id=checkpoint.id,
            guard_id=guard_id,
            used_at=current_time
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
        Round.notes.like('%Demo%')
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
