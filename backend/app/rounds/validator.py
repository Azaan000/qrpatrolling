import uuid
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from typing import Optional

from app.extensions import db
from app.models.user import User, UserStatus, UserRole
from app.models.checkpoint import Checkpoint
from app.models.round import Round, RoundStatus
from app.models.scan import Scan
from app.models.roster import Roster
from app.models.schedule import Schedule, ScheduleStatus
from app.qr import verify_checkpoint_token


@dataclass
class ScanResult:
    valid: bool
    reason: str = ""
    scan: Optional[object] = None
    round: Optional[object] = None
    action: str = ""  # "round_started" | "checkpoint_scanned" | "round_complete" | "round_incomplete"


def validate_scan(
    guard: User,
    checkpoint_id: int,
    token: str,
    nonce: str,
    idempotency_key: str,
    client_time: Optional[datetime] = None,
) -> ScanResult:
    """
    Apply all 6 scan validation rules in order.
    Returns a ScanResult; always creates a Scan record (valid or rejected).
    """
    server_time = datetime.utcnow()

    # ── Rule 5: idempotency ───────────────────────────────────────────────────
    existing = Scan.query.filter_by(idempotency_key=idempotency_key).first()
    if existing:
        return ScanResult(
            valid=True,
            reason="duplicate_idempotent",
            scan=existing,
            round=existing.round,
            action="duplicate",
        )

    # ── Load checkpoint ───────────────────────────────────────────────────────
    checkpoint = Checkpoint.query.get(checkpoint_id)
    if not checkpoint:
        return _reject(guard, checkpoint_id, server_time, client_time,
                       idempotency_key, "Unknown checkpoint")

    # ── Check site_id match ───────────────────────────────────────────────────
    if checkpoint.site_id != guard.site_id:
        return _reject(guard, checkpoint_id, server_time, client_time,
                       idempotency_key, "Checkpoint not in your site")

    # ── Check guard role ──────────────────────────────────────────────────────
    if guard.role != UserRole.guard:
        return _reject(guard, checkpoint_id, server_time, client_time,
                       idempotency_key, "Only guards can scan checkpoints")

    # ── Rule 1: HMAC token ────────────────────────────────────────────────────
    if not verify_checkpoint_token(token, nonce, checkpoint):
        return _reject(guard, checkpoint_id, server_time, client_time,
                       idempotency_key, "Invalid QR token")

    # ── Rule 2: guard status + roster ────────────────────────────────────────
    if guard.status != UserStatus.approved:
        return _reject(guard, checkpoint_id, server_time, client_time,
                       idempotency_key, "Guard account not approved")

    on_roster = _guard_on_active_roster(guard)
    if not on_roster:
        return _reject(guard, checkpoint_id, server_time, client_time,
                       idempotency_key, "Guard not on active shift roster")

    # ── Rule 3: round state machine ───────────────────────────────────────────
    active_round = _get_active_round(guard)

    if checkpoint.order == 1:
        if active_round is None:
            # Start a new round
            round_obj = _start_round(guard, checkpoint, server_time)
            if round_obj is None:
                return _reject(guard, checkpoint_id, server_time, client_time,
                               idempotency_key, "No open round window available")
            scan = _create_scan(round_obj, checkpoint, guard, server_time,
                                client_time, idempotency_key, valid=True)
            db.session.commit()
            return ScanResult(valid=True, scan=scan, round=round_obj,
                              action="round_started")
        else:
            # CP1 again — close the round
            return _close_round(active_round, guard, checkpoint, server_time,
                                client_time, idempotency_key)
    else:
        # CP2–7: require active round
        if active_round is None:
            return _reject(guard, checkpoint_id, server_time, client_time,
                           idempotency_key,
                           "No round in progress — scan Gate #01 (checkpoint 1) first")

        # Must be this guard's round
        if active_round.actual_guard_id != guard.id:
            return _reject(guard, checkpoint_id, server_time, client_time,
                           idempotency_key, "Round belongs to another guard")

        # Must move forward (forward skips allowed; backwards/duplicate rejected)
        last_order = _last_scanned_order(active_round)
        if checkpoint.order <= last_order:
            return _reject(guard, checkpoint_id, server_time, client_time,
                           idempotency_key,
                           f"Wrong checkpoint order: expected after checkpoint {last_order}, got {checkpoint.order}")

        # ── Rule 4: cumulative minimum walk time ──────────────────────────────
        prev_scan = (Scan.query
                     .filter_by(round_id=active_round.id, valid=True)
                     .order_by(Scan.server_time.desc())
                     .first())
        required_walk = (
            db.session.query(db.func.coalesce(db.func.sum(Checkpoint.min_walk_seconds), 0))
            .filter(
                Checkpoint.site_id == guard.site_id,
                Checkpoint.active == True,
                Checkpoint.order > last_order,
                Checkpoint.order <= checkpoint.order,
            )
            .scalar()
            or 0
        )
        if prev_scan and required_walk > 0:
            elapsed = (server_time - prev_scan.server_time).total_seconds()
            if elapsed < required_walk:
                wait = int(required_walk - elapsed)
                return _reject(guard, checkpoint_id, server_time, client_time,
                               idempotency_key,
                               f"Too fast: arrived {int(elapsed)}s after previous scan, "
                               f"minimum is {required_walk}s. Wait {wait}s.")

        scan = _create_scan(active_round, checkpoint, guard, server_time,
                            client_time, idempotency_key, valid=True)
        db.session.commit()
        return ScanResult(valid=True, scan=scan, round=active_round,
                          action="checkpoint_scanned")


# ── Helpers ────────────────────────────────────────────────────────────────────

def _guard_on_active_roster(guard: User) -> bool:
    """Check if guard is on any shift roster or has a non-cancelled shift schedule."""
    if Roster.query.filter_by(user_id=guard.id).count() > 0:
        return True
    return (
        Schedule.query.filter(
            Schedule.guard_id == guard.id,
            Schedule.status != ScheduleStatus.cancelled,
        ).count()
        > 0
    )


def guard_shift_all_completed(guard: User) -> bool:
    """Return True if the guard has schedules for today/active shift and all are already completed."""
    import pytz
    from app.models.site import Site

    site = db.session.get(Site, guard.site_id)
    tz_name = site.timezone if site and site.timezone else "Asia/Karachi"
    tz = pytz.timezone(tz_name)
    now_local = pytz.utc.localize(datetime.utcnow()).astimezone(tz)
    today_local = now_local.date()
    yesterday_local = today_local - timedelta(days=1)

    candidates = Schedule.query.filter(
        Schedule.site_id == guard.site_id,
        Schedule.guard_id == guard.id,
        Schedule.status != ScheduleStatus.cancelled,
        Schedule.scheduled_date >= yesterday_local,
        Schedule.scheduled_date <= today_local,
    ).all()

    relevant = []
    for s in candidates:
        if s.scheduled_date == today_local:
            relevant.append(s)
        elif s.scheduled_date == yesterday_local and s.start_time and s.end_time and s.end_time <= s.start_time:
            if s.status == ScheduleStatus.scheduled:
                relevant.append(s)

    if not relevant:
        return False
    return (
        any(s.status == ScheduleStatus.completed for s in relevant)
        and all(s.status != ScheduleStatus.scheduled for s in relevant)
    )


def _get_active_round(guard: User) -> Optional[Round]:
    """Return the guard's current in_progress round, if any."""
    return (Round.query
            .filter_by(actual_guard_id=guard.id, status=RoundStatus.in_progress)
            .first())


def _start_round(guard: User, checkpoint: Checkpoint, server_time: datetime) -> Optional[Round]:
    """
    Find the open round assigned to this guard (or any open round) and start it.
    Returns the Round or None if no open window.
    """
    # Prefer round assigned to this guard
    round_obj = (Round.query
                 .filter_by(assigned_guard_id=guard.id, status=RoundStatus.open)
                 .order_by(Round.window_opens)
                 .first())
    if round_obj is None:
        if guard_shift_all_completed(guard):
            return None
        # Allow any open round (takeover) only if this guard isn't already done with their shift
        round_obj = (Round.query
                     .filter_by(site_id=guard.site_id, status=RoundStatus.open)
                     .order_by(Round.window_opens)
                     .first())

    if round_obj is None:
        return None

    round_obj.status = RoundStatus.in_progress
    round_obj.actual_guard_id = guard.id
    round_obj.started_at = server_time
    if round_obj.assigned_guard_id != guard.id:
        # Takeover — log it
        from app.models.audit_log import AuditLog
        import json
        log = AuditLog(
            site_id=guard.site_id,
            actor_id=guard.id,
            action="round_takeover",
            target_type="round",
            target_id=round_obj.id,
            detail_json=json.dumps({
                "assigned_guard_id": round_obj.assigned_guard_id,
                "actual_guard_id": guard.id,
            }),
        )
        db.session.add(log)
        # Enqueue takeover notification
        _enqueue_notification("round_takeover", guard, round_obj)
    return round_obj


def _close_round(
    round_obj: Round,
    guard: User,
    checkpoint: Checkpoint,
    server_time: datetime,
    client_time: Optional[datetime],
    idempotency_key: str,
) -> ScanResult:
    """CP1 scanned again — close the round as complete or incomplete."""
    # Collect scanned CP orders (excluding CP1 start scan)
    scanned_orders = set(
        s.checkpoint.order
        for s in round_obj.scans.filter_by(valid=True).all()
        if s.checkpoint and s.checkpoint.order != 1
    )

    # All active checkpoints 2–7 expected
    all_checkpoints = Checkpoint.query.filter_by(site_id=guard.site_id, active=True).all()
    expected_orders = {cp.order for cp in all_checkpoints if cp.order != 1}
    missing_orders = sorted(expected_orders - scanned_orders)

    if missing_orders:
        new_status = RoundStatus.incomplete
        action = "round_incomplete"
    else:
        new_status = RoundStatus.complete
        action = "round_complete"

    round_obj.status = new_status
    round_obj.closed_at = server_time

    scan = _create_scan(round_obj, checkpoint, guard, server_time,
                        client_time, idempotency_key, valid=True)
    if new_status == RoundStatus.complete:
        from app.schedules.round_generator import sync_schedule_completion
        sync_schedule_completion(guard.site_id, guard.id)
    db.session.commit()

    return ScanResult(
        valid=True,
        scan=scan,
        round=round_obj,
        action=action,
        reason=f"missing:{','.join(map(str, missing_orders))}" if missing_orders else "",
    )


def _last_scanned_order(round_obj: Round) -> int:
    last = (Scan.query
            .filter_by(round_id=round_obj.id, valid=True)
            .order_by(Scan.server_time.desc())
            .first())
    if not last or not last.checkpoint:
        return 0
    return last.checkpoint.order


def _create_scan(
    round_obj: Round,
    checkpoint: Checkpoint,
    guard: User,
    server_time: datetime,
    client_time: Optional[datetime],
    idempotency_key: str,
    valid: bool,
    reject_reason: str = "",
) -> Scan:
    synced_late = False
    if client_time and abs((server_time - client_time).total_seconds()) > 30:
        synced_late = True

    scan = Scan(
        round_id=round_obj.id,
        checkpoint_id=checkpoint.id,
        guard_id=guard.id,
        server_time=server_time,
        client_time=client_time,
        synced_late=synced_late,
        valid=valid,
        reject_reason=reject_reason or None,
        idempotency_key=idempotency_key,
    )
    db.session.add(scan)
    return scan


def _reject(
    guard: User,
    checkpoint_id: int,
    server_time: datetime,
    client_time: Optional[datetime],
    idempotency_key: str,
    reason: str,
) -> ScanResult:
    """Create a rejected scan record and return failure result."""
    # Find the guard's active round (or most recent) for FK
    active_round = _get_active_round(guard)
    if active_round is None:
        # Need a round FK — use last round or skip
        active_round = (Round.query
                        .filter_by(site_id=guard.site_id)
                        .order_by(Round.id.desc())
                        .first())

    if active_round:
        checkpoint = Checkpoint.query.get(checkpoint_id)
        if checkpoint:
            scan = Scan(
                round_id=active_round.id,
                checkpoint_id=checkpoint_id,
                guard_id=guard.id,
                server_time=server_time,
                client_time=client_time,
                valid=False,
                reject_reason=reason,
                idempotency_key=idempotency_key,
            )
            db.session.add(scan)
            db.session.commit()
            return ScanResult(valid=False, reason=reason, scan=scan,
                              round=active_round)

    db.session.commit()
    return ScanResult(valid=False, reason=reason)


def _enqueue_notification(event_type: str, guard: User, round_obj: Round):
    """Fire-and-forget: add notification to queue."""
    try:
        from app.notifications.queue import send_notification
        send_notification(
            site_id=guard.site_id,
            event_type=event_type,
            message=f"{guard.name} took over a round assigned to another guard",
            round_id=round_obj.id,
            guard_id=guard.id,
        )
    except Exception:
        pass  # Never block scan on notification failure
