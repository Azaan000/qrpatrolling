"""
Tests for the round engine: state transitions, rotation, overdue/missed logic.
"""
import pytest
from datetime import datetime, timedelta, date
import uuid


def _ikey():
    return str(uuid.uuid4())


def _scan_cp(guard, cp, offset_seconds=0, ikey=None):
    """Scan a checkpoint, optionally backdating the resulting scan's server_time."""
    from app.rounds.validator import validate_scan
    from app.qr import sign_checkpoint_token, get_or_create_stable_nonce
    from app.extensions import db
    nonce = get_or_create_stable_nonce(cp)
    token, _ = sign_checkpoint_token(cp, nonce)
    result = validate_scan(
        guard=guard,
        checkpoint_id=cp.id,
        token=token,
        nonce=nonce,
        idempotency_key=ikey or _ikey(),
    )
    if result.scan and offset_seconds:
        result.scan.server_time = datetime.utcnow() - timedelta(seconds=offset_seconds)
        db.session.flush()
    return result


def test_open_round_windows_job(db, seed_site, seed_shift, seed_guard, seed_roster, seed_checkpoints):
    """Rounds with window_opens in the past get set to 'open'."""
    from app.models.round import Round, RoundStatus
    from app.rounds.engine import open_round_windows_job

    now = datetime.utcnow()
    r = Round(
        site_id=seed_site.id,
        shift_id=seed_shift.id,
        scheduled_for=now - timedelta(minutes=5),
        window_opens=now - timedelta(minutes=5),
        must_start_by=now + timedelta(minutes=10),
        due_by=now + timedelta(minutes=15),
        status=RoundStatus.scheduled,
    )
    db.session.add(r)
    db.session.commit()

    open_round_windows_job()
    db.session.refresh(r)
    assert r.status == RoundStatus.open


def test_miss_round_job(db, seed_site, seed_shift, seed_guard, seed_checkpoints):
    """Open rounds past must_start_by become missed."""
    from app.models.round import Round, RoundStatus
    from app.rounds.engine import miss_round_job

    now = datetime.utcnow()
    r = Round(
        site_id=seed_site.id,
        shift_id=seed_shift.id,
        scheduled_for=now - timedelta(minutes=20),
        window_opens=now - timedelta(minutes=20),
        must_start_by=now - timedelta(minutes=5),
        due_by=now,
        status=RoundStatus.open,
    )
    db.session.add(r)
    db.session.commit()

    miss_round_job()
    db.session.refresh(r)
    assert r.status == RoundStatus.missed


def test_round_not_missed_if_within_window(db, seed_site, seed_shift, seed_checkpoints):
    """Round must_start_by in the future should not be marked missed."""
    from app.models.round import Round, RoundStatus
    from app.rounds.engine import miss_round_job

    now = datetime.utcnow()
    r = Round(
        site_id=seed_site.id,
        shift_id=seed_shift.id,
        scheduled_for=now,
        window_opens=now,
        must_start_by=now + timedelta(minutes=15),
        due_by=now + timedelta(minutes=35),
        status=RoundStatus.open,
    )
    db.session.add(r)
    db.session.commit()

    miss_round_job()
    db.session.refresh(r)
    assert r.status == RoundStatus.open


def test_schedule_rounds_creates_hourly_entries(db, seed_site, seed_shift,
                                                 seed_guard, seed_roster, seed_checkpoints):
    """schedule_rounds_for_site creates one round per shift hour."""
    from app.rounds.engine import schedule_rounds_for_site
    from app.models.round import Round

    target = date(2026, 12, 10)
    schedule_rounds_for_site(seed_site, seed_shift, target)

    rounds = Round.query.filter_by(site_id=seed_site.id).all()
    # Day Shift 08:00–20:00 = 12 hourly rounds
    assert len(rounds) == 12


def test_rotation_cycles_through_guards(db, seed_site, seed_shift, seed_guard,
                                         seed_roster, seed_checkpoints):
    """Assigned guard cycles across roster positions."""
    from app.models.user import User, UserRole, UserStatus
    from app.models.roster import Roster
    from app.rounds.engine import schedule_rounds_for_site
    from app.models.round import Round

    g2 = User(
        site_id=seed_site.id, name="Guard 2", email="g2@test.com",
        phone="", role=UserRole.guard, status=UserStatus.approved,
    )
    g2.set_password("x")
    db.session.add(g2)
    db.session.flush()
    db.session.add(Roster(shift_id=seed_shift.id, user_id=g2.id, rotation_position=2))
    db.session.commit()

    target = date(2026, 12, 11)
    schedule_rounds_for_site(seed_site, seed_shift, target)

    rounds = (Round.query.filter_by(site_id=seed_site.id)
              .order_by(Round.scheduled_for).all())
    guard_ids = [r.assigned_guard_id for r in rounds]

    assert guard_ids[0] != guard_ids[1]   # alternates
    assert guard_ids[0] == guard_ids[2]   # cycles back


def test_overdue_job_does_not_change_status(db, seed_site, seed_shift, seed_guard,
                                             seed_roster, seed_checkpoints, open_round):
    """overdue_round_job enqueues notification but does NOT change round status."""
    from app.models.round import Round, RoundStatus
    from app.rounds.engine import overdue_round_job

    now = datetime.utcnow()
    open_round.status = RoundStatus.in_progress
    open_round.actual_guard_id = seed_guard.id
    open_round.started_at = now - timedelta(minutes=25)
    open_round.due_by = now - timedelta(minutes=5)
    db.session.commit()

    overdue_round_job()
    db.session.refresh(open_round)
    # Guard can still complete it — status must stay in_progress
    assert open_round.status == RoundStatus.in_progress


def test_complete_round_state(db, seed_guard, seed_roster, open_round, seed_checkpoints):
    """Scanning all 6 CPs in order (with realistic time gaps) then CP1 → complete."""
    from app.models.round import RoundStatus

    # Backdate each scan so min_walk_seconds checks pass for the next CP.
    # Offsets in seconds in the past:  CP1=120, CP2=100, CP3=77, CP4=54, CP5=40, CP6=21
    offsets = [120, 100, 77, 54, 40, 21]
    for cp, offset in zip(seed_checkpoints, offsets):
        r = _scan_cp(seed_guard, cp, offset_seconds=offset)
        assert r.valid is True, f"CP{cp.order} rejected: {r.reason}"

    # Close round with CP1 again
    result = _scan_cp(seed_guard, seed_checkpoints[0])
    assert result.valid is True
    assert result.round.status == RoundStatus.complete
