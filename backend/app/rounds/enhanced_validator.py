"""
Enhanced scan validator with minimum walk time and HMAC tokens
"""
from datetime import datetime, timedelta
from typing import Optional, NamedTuple
from app.extensions import db
from app.models.user import User, UserRole, UserStatus
from app.models.checkpoint import Checkpoint
from app.models.round import Round, RoundStatus
from app.models.scan import Scan
from app.models.tokens import QrNonce
from app.security.qr_tokens import qr_token_manager
import logging

logger = logging.getLogger(__name__)


class ScanResult(NamedTuple):
    valid: bool
    scan: Optional[Scan]
    round: Optional[Round]
    action: str  # 'round_started', 'checkpoint_scanned', 'round_completed'
    error: Optional[str]
    reject_reason: Optional[str]


def validate_scan(guard: User, checkpoint_id: int, token: str, nonce: str,
                  idempotency_key: str, client_time: Optional[datetime] = None) -> ScanResult:
    """
    Validate scan with all security checks:
    1. HMAC-signed QR token verification
    2. Guard authorization
    3. Round state machine
    4. Minimum walk time between checkpoints
    5. Idempotency (duplicate protection)
    """

    # Check 1: Guard must be approved and active
    if guard.role != UserRole.guard:
        return ScanResult(False, None, None, '', 'User is not a guard', 'not_a_guard')

    if guard.status != UserStatus.approved:
        return ScanResult(False, None, None, '', 'Guard not approved', 'not_approved')

    # Check 2: Checkpoint exists
    checkpoint = Checkpoint.query.get(checkpoint_id)
    if not checkpoint:
        return ScanResult(False, None, None, '', 'Checkpoint not found', 'invalid_checkpoint')

    if checkpoint.site_id != guard.site_id:
        return ScanResult(False, None, None, '', 'Checkpoint not in guard site', 'wrong_site')

    # Check 3: Verify HMAC-signed token
    token_valid, token_error = qr_token_manager.verify_token(
        token, nonce, checkpoint_id, checkpoint.token_secret
    )

    if not token_valid:
        logger.warning(f"Invalid token for checkpoint {checkpoint_id}: {token_error}")
        return ScanResult(False, None, None, '', f'Invalid QR token: {token_error}', 'invalid_token')

    # Check 4: Verify nonce hasn't been used (idempotency)
    existing_nonce = QrNonce.query.filter_by(nonce=nonce).first()
    if existing_nonce:
        # Nonce already used - return the original scan
        original_scan = Scan.query.filter_by(idempotency_key=idempotency_key).first()
        if original_scan:
            return ScanResult(True, original_scan, original_scan.round, 'duplicate', None, None)
        return ScanResult(False, None, None, '', 'Nonce already used', 'duplicate_nonce')

    # Check 5: Check for duplicate idempotency_key
    existing_scan = Scan.query.filter_by(idempotency_key=idempotency_key).first()
    if existing_scan:
        return ScanResult(True, existing_scan, existing_scan.round, 'duplicate', None, None)

    server_time = datetime.utcnow()

    # Determine what action to take based on checkpoint order
    is_first_checkpoint = (checkpoint.order == 1)

    if is_first_checkpoint:
        return _handle_first_checkpoint_scan(
            guard, checkpoint, token, nonce, idempotency_key,
            server_time, client_time
        )
    else:
        return _handle_regular_checkpoint_scan(
            guard, checkpoint, token, nonce, idempotency_key,
            server_time, client_time
        )


def _handle_first_checkpoint_scan(guard: User, checkpoint: Checkpoint, token: str,
                                   nonce: str, idempotency_key: str,
                                   server_time: datetime, client_time: Optional[datetime]) -> ScanResult:
    """Handle scanning checkpoint 1 (Gate #01) - starts or completes round"""

    # Check if guard has an in-progress round
    active_round = Round.query.filter_by(
        site_id=guard.site_id,
        status=RoundStatus.in_progress
    ).filter(
        (Round.assigned_guard_id == guard.id) | (Round.actual_guard_id == guard.id)
    ).first()

    if active_round:
        # Completing a round - verify all checkpoints scanned
        scan_count = active_round.scans.count()
        total_checkpoints = Checkpoint.query.filter_by(site_id=guard.site_id).count()

        # Mark nonce as used
        qr_nonce = QrNonce(nonce=nonce, checkpoint_id=checkpoint.id,
                           guard_id=guard.id, used_at=server_time)
        db.session.add(qr_nonce)

        # Create closing scan
        scan = Scan(
            round_id=active_round.id,
            checkpoint_id=checkpoint.id,
            guard_id=guard.id,
            server_time=server_time,
            client_time=client_time,
            synced_late=(client_time is not None),
            valid=True,
            idempotency_key=idempotency_key
        )
        db.session.add(scan)

        # Complete the round
        active_round.closed_at = server_time

        if scan_count + 1 >= total_checkpoints:
            active_round.status = RoundStatus.complete
            action = 'round_completed'
        else:
            active_round.status = RoundStatus.incomplete
            active_round.notes = f"Completed with {scan_count + 1}/{total_checkpoints} checkpoints"
            action = 'round_incomplete'

        db.session.commit()
        return ScanResult(True, scan, active_round, action, None, None)

    else:
        # Starting a new round
        # Find or create a round for this guard
        upcoming_round = Round.query.filter_by(
            site_id=guard.site_id,
            status=RoundStatus.open
        ).filter(
            Round.assigned_guard_id == guard.id
        ).first()

        if not upcoming_round:
            # Create ad-hoc round
            upcoming_round = Round(
                site_id=guard.site_id,
                assigned_guard_id=guard.id,
                actual_guard_id=guard.id,
                scheduled_for=server_time,
                status=RoundStatus.in_progress,
                started_at=server_time
            )
            db.session.add(upcoming_round)
        else:
            upcoming_round.status = RoundStatus.in_progress
            upcoming_round.started_at = server_time
            upcoming_round.actual_guard_id = guard.id

        # Mark nonce as used
        qr_nonce = QrNonce(nonce=nonce, checkpoint_id=checkpoint.id,
                           guard_id=guard.id, used_at=server_time)
        db.session.add(qr_nonce)

        # Create scan
        scan = Scan(
            round_id=upcoming_round.id,
            checkpoint_id=checkpoint.id,
            guard_id=guard.id,
            server_time=server_time,
            client_time=client_time,
            synced_late=(client_time is not None),
            valid=True,
            idempotency_key=idempotency_key
        )
        db.session.add(scan)
        db.session.commit()

        return ScanResult(True, scan, upcoming_round, 'round_started', None, None)


def _handle_regular_checkpoint_scan(guard: User, checkpoint: Checkpoint, token: str,
                                     nonce: str, idempotency_key: str,
                                     server_time: datetime, client_time: Optional[datetime]) -> ScanResult:
    """Handle scanning checkpoints 2-7"""

    # Must have an active round
    active_round = Round.query.filter_by(
        site_id=guard.site_id,
        status=RoundStatus.in_progress
    ).filter(
        (Round.assigned_guard_id == guard.id) | (Round.actual_guard_id == guard.id)
    ).first()

    if not active_round:
        return ScanResult(False, None, None, '', 'No active round. Scan checkpoint 1 first.',
                         'no_active_round')

    # Check checkpoint order - must scan in sequence
    last_scan = active_round.scans.order_by(Scan.server_time.desc()).first()

    if last_scan:
        expected_order = last_scan.checkpoint.order + 1
        if checkpoint.order != expected_order:
            return ScanResult(False, None, None, '',
                            f'Must scan checkpoints in order. Expected checkpoint {expected_order}, got {checkpoint.order}',
                            'wrong_sequence')

        # Check 6: Minimum walk time validation
        time_since_last = (server_time - last_scan.server_time).total_seconds()

        if checkpoint.min_walk_seconds > 0 and time_since_last < checkpoint.min_walk_seconds:
            logger.warning(f"Scan too fast: {time_since_last}s < {checkpoint.min_walk_seconds}s minimum")
            return ScanResult(False, None, None, '',
                            f'Too fast. Minimum walk time: {checkpoint.min_walk_seconds}s, actual: {int(time_since_last)}s',
                            'too_fast')

    # Mark nonce as used
    qr_nonce = QrNonce(nonce=nonce, checkpoint_id=checkpoint.id,
                       guard_id=guard.id, used_at=server_time)
    db.session.add(qr_nonce)

    # Create scan
    scan = Scan(
        round_id=active_round.id,
        checkpoint_id=checkpoint.id,
        guard_id=guard.id,
        server_time=server_time,
        client_time=client_time,
        synced_late=(client_time is not None),
        valid=True,
        idempotency_key=idempotency_key
    )
    db.session.add(scan)
    db.session.commit()

    return ScanResult(True, scan, active_round, 'checkpoint_scanned', None, None)
