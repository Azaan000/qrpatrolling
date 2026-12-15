"""
Tests for the scan validator — every rule in section 5 of the spec.
"""
import uuid
from datetime import datetime, timedelta
import pytest


def _ikey():
    return str(uuid.uuid4())


def _get_token(cp):
    """Get a valid HMAC token + nonce for a checkpoint."""
    from app.qr import sign_checkpoint_token, get_or_create_stable_nonce
    nonce = get_or_create_stable_nonce(cp)
    token, _ = sign_checkpoint_token(cp, nonce)
    return token, nonce


def _scan_cp(guard, cp, offset_seconds=0, ikey=None):
    """
    Scan checkpoint cp for guard.
    offset_seconds: backdate the resulting scan's server_time by this many seconds
    so subsequent CP scans are not flagged as too fast.
    Returns ScanResult.
    """
    from app.rounds.validator import validate_scan
    from app.extensions import db
    token, nonce = _get_token(cp)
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


# ── Rule 1: HMAC token ────────────────────────────────────────────────────────

def test_invalid_token_rejected(db, seed_guard, seed_roster, open_round, seed_checkpoints):
    from app.rounds.validator import validate_scan
    cp1 = seed_checkpoints[0]
    result = validate_scan(
        guard=seed_guard,
        checkpoint_id=cp1.id,
        token="deadbeef" * 8,
        nonce="badfeed",
        idempotency_key=_ikey(),
        client_time=None,
    )
    assert result.valid is False
    assert "Invalid QR token" in result.reason


def test_valid_token_accepted(db, seed_guard, seed_roster, open_round, seed_checkpoints):
    from app.rounds.validator import validate_scan
    cp1 = seed_checkpoints[0]
    token, nonce = _get_token(cp1)
    result = validate_scan(
        guard=seed_guard,
        checkpoint_id=cp1.id,
        token=token,
        nonce=nonce,
        idempotency_key=_ikey(),
        client_time=None,
    )
    assert result.valid is True
    assert result.action == "round_started"


# ── Rule 2: guard status + roster ────────────────────────────────────────────

def test_pending_guard_rejected(db, seed_site, seed_shift, seed_checkpoints, open_round):
    from app.models.user import User, UserRole, UserStatus
    from app.rounds.validator import validate_scan

    pending = User(
        site_id=seed_site.id,
        name="Pending",
        email="pending@test.com",
        phone="",
        role=UserRole.guard,
        status=UserStatus.pending,
    )
    pending.set_password("x")
    db.session.add(pending)
    db.session.commit()

    cp1 = seed_checkpoints[0]
    token, nonce = _get_token(cp1)
    result = validate_scan(
        guard=pending,
        checkpoint_id=cp1.id,
        token=token,
        nonce=nonce,
        idempotency_key=_ikey(),
    )
    assert result.valid is False
    assert "not approved" in result.reason


def test_guard_not_on_roster_rejected(db, seed_site, seed_shift, seed_checkpoints, open_round):
    from app.models.user import User, UserRole, UserStatus
    from app.rounds.validator import validate_scan

    guard2 = User(
        site_id=seed_site.id,
        name="Unrostered",
        email="unrostered@test.com",
        phone="",
        role=UserRole.guard,
        status=UserStatus.approved,
    )
    guard2.set_password("x")
    db.session.add(guard2)
    db.session.commit()

    cp1 = seed_checkpoints[0]
    token, nonce = _get_token(cp1)
    result = validate_scan(
        guard=guard2,
        checkpoint_id=cp1.id,
        token=token,
        nonce=nonce,
        idempotency_key=_ikey(),
    )
    assert result.valid is False
    assert "roster" in result.reason.lower()


# ── Rule 3: round state machine ───────────────────────────────────────────────

def test_cp1_starts_round(db, seed_guard, seed_roster, open_round, seed_checkpoints):
    from app.models.round import RoundStatus
    cp1 = seed_checkpoints[0]
    result = _scan_cp(seed_guard, cp1)
    assert result.valid is True
    assert result.action == "round_started"
    assert result.round.status == RoundStatus.in_progress
    assert result.round.actual_guard_id == seed_guard.id


def test_cp2_without_active_round_rejected(db, seed_guard, seed_roster, open_round, seed_checkpoints):
    from app.rounds.validator import validate_scan
    cp2 = seed_checkpoints[1]
    token, nonce = _get_token(cp2)
    result = validate_scan(
        guard=seed_guard,
        checkpoint_id=cp2.id,
        token=token,
        nonce=nonce,
        idempotency_key=_ikey(),
    )
    assert result.valid is False
    assert "scan Gate #01" in result.reason or "No round" in result.reason


def test_full_round_completes(db, seed_guard, seed_roster, open_round, seed_checkpoints):
    """Scan all 7 CPs in order (each backdated to satisfy walk time), then CP1 again → complete."""
    from app.models.round import RoundStatus

    # Walk CP1–7 with realistic time gaps (backdate each scan enough to pass walk check)
    # min_walk_seconds: CP1=0, CP2=17, CP3=23, CP4=14, CP5=19, CP6=26, CP7=16
    # We backdate each scan so the *next* CP's walk check passes.
    # Offset = sum of min_walk_seconds from CP1 up to this point, reversed so latest scan is oldest
    cumulative_offsets = [140, 120, 100, 77, 54, 40, 21]  # seconds in past for each CP scan
    for cp, offset in zip(seed_checkpoints, cumulative_offsets):
        r = _scan_cp(seed_guard, cp, offset_seconds=offset)
        assert r.valid is True, f"CP{cp.order} rejected: {r.reason}"

    # Scan CP1 again to close
    result = _scan_cp(seed_guard, seed_checkpoints[0])
    assert result.valid is True
    assert result.action == "round_complete"
    assert result.round.status == RoundStatus.complete


def test_incomplete_round_missing_cp(db, seed_guard, seed_roster, open_round, seed_checkpoints):
    """Scan CP1–CP3, skip CP4, then scan CP1 again → incomplete."""
    from app.models.round import RoundStatus

    offsets = [120, 100, 77]  # only scan 3 CPs
    for cp, offset in zip(seed_checkpoints[:3], offsets):
        r = _scan_cp(seed_guard, cp, offset_seconds=offset)
        assert r.valid is True, f"CP{cp.order}: {r.reason}"

    # Close the round early (CP1 again)
    result = _scan_cp(seed_guard, seed_checkpoints[0])
    assert result.valid is True
    assert result.action == "round_incomplete"
    assert result.round.status == RoundStatus.incomplete


def test_forward_skip_allowed_and_backward_rejected(db, seed_guard, seed_roster, open_round, seed_checkpoints):
    """Forward skip CP1->CP3 is allowed when cumulative walk time passes; backward CP3->CP2 is rejected."""
    from app.rounds.validator import validate_scan
    # Start round with CP1 (backdated 60s so CP2+CP3 = 40s walk time passes)
    r1 = _scan_cp(seed_guard, seed_checkpoints[0], offset_seconds=60)
    assert r1.valid is True

    # Forward skip to CP3
    cp3 = seed_checkpoints[2]
    token3, nonce3 = _get_token(cp3)
    r3 = validate_scan(
        guard=seed_guard,
        checkpoint_id=cp3.id,
        token=token3,
        nonce=nonce3,
        idempotency_key=_ikey(),
    )
    assert r3.valid is True, r3.reason

    # Backwards scan to CP2 is rejected
    cp2 = seed_checkpoints[1]
    token2, nonce2 = _get_token(cp2)
    r2 = validate_scan(
        guard=seed_guard,
        checkpoint_id=cp2.id,
        token=token2,
        nonce=nonce2,
        idempotency_key=_ikey(),
    )
    assert r2.valid is False
    assert "order" in r2.reason.lower() or "expected" in r2.reason.lower()


# ── Rule 4: minimum walk time ────────────────────────────────────────────────

def test_too_fast_scan_rejected(db, seed_guard, seed_roster, open_round, seed_checkpoints):
    """Scan CP2 within 5s of CP1 → rejected (min is 17s)."""
    from app.rounds.validator import validate_scan

    # Start round (CP1) backdated only 5s
    r1 = _scan_cp(seed_guard, seed_checkpoints[0], offset_seconds=5)
    assert r1.valid is True

    # CP2 immediately after → too fast
    cp2 = seed_checkpoints[1]
    token, nonce = _get_token(cp2)
    result = validate_scan(
        guard=seed_guard,
        checkpoint_id=cp2.id,
        token=token,
        nonce=nonce,
        idempotency_key=_ikey(),
    )
    assert result.valid is False
    assert "fast" in result.reason.lower() or "minimum" in result.reason.lower()


def test_sufficient_walk_time_accepted(db, seed_guard, seed_roster, open_round, seed_checkpoints):
    """CP2 after 30s of CP1 passes (min is 17s)."""
    r1 = _scan_cp(seed_guard, seed_checkpoints[0], offset_seconds=30)
    assert r1.valid is True

    result = _scan_cp(seed_guard, seed_checkpoints[1])
    assert result.valid is True


# ── Rule 5: idempotency ───────────────────────────────────────────────────────

def test_duplicate_idempotency_key_returns_existing(db, seed_guard, seed_roster, open_round, seed_checkpoints):
    cp1 = seed_checkpoints[0]
    key = _ikey()

    r1 = _scan_cp(seed_guard, cp1, ikey=key)
    assert r1.valid is True
    scan_id = r1.scan.id

    # Same key again
    r2 = _scan_cp(seed_guard, cp1, ikey=key)
    assert r2.valid is True
    assert r2.scan.id == scan_id  # same record returned
    assert r2.action == "duplicate"


# ── Rule 6: server time / synced_late ────────────────────────────────────────

def test_synced_late_flagged_when_client_time_differs(db, seed_guard, seed_roster, open_round, seed_checkpoints):
    from app.rounds.validator import validate_scan
    cp1 = seed_checkpoints[0]
    token, nonce = _get_token(cp1)
    client_time = datetime.utcnow() - timedelta(seconds=60)
    result = validate_scan(
        guard=seed_guard,
        checkpoint_id=cp1.id,
        token=token,
        nonce=nonce,
        idempotency_key=_ikey(),
        client_time=client_time,
    )
    assert result.valid is True
    assert result.scan.synced_late is True


def test_synced_late_not_set_when_times_close(db, seed_guard, seed_roster, open_round, seed_checkpoints):
    from app.rounds.validator import validate_scan
    cp1 = seed_checkpoints[0]
    token, nonce = _get_token(cp1)
    client_time = datetime.utcnow()
    result = validate_scan(
        guard=seed_guard,
        checkpoint_id=cp1.id,
        token=token,
        nonce=nonce,
        idempotency_key=_ikey(),
        client_time=client_time,
    )
    assert result.valid is True
    assert result.scan.synced_late is False
