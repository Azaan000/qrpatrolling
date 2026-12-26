"""
Regression tests for security, access control, multi-site isolation,
anti-cheat, and schedule/round edge cases.
"""
from datetime import datetime, timedelta
import uuid


def test_incident_stats_scoped_to_admin_site(app, db):
    """GET /api/incidents/stats must not leak incident counts from other sites."""
    from app.models import Site, User, UserRole, UserStatus, Checkpoint, Incident, IncidentType, IncidentSeverity
    from app.auth.tokens import make_tokens

    site1 = Site(name="Site One", timezone="Asia/Karachi")
    site2 = Site(name="Site Two", timezone="Asia/Karachi")
    db.session.add_all([site1, site2])
    db.session.flush()

    admin1 = User(
        site_id=site1.id, name="Admin 1", email="a1@site1.com",
        phone="", role=UserRole.admin, status=UserStatus.approved,
    )
    admin1.set_password("Admin1234!")
    guard2 = User(
        site_id=site2.id, name="Guard 2", email="g2@site2.com",
        phone="", role=UserRole.guard, status=UserStatus.approved,
    )
    guard2.set_password("Guard1234!")
    db.session.add_all([admin1, guard2])
    db.session.flush()

    cp1 = Checkpoint(site_id=site1.id, order=1, name="S1 CP1", area="")
    cp2 = Checkpoint(site_id=site2.id, order=1, name="S2 CP1", area="")
    db.session.add_all([cp1, cp2])
    db.session.flush()

    inc1 = Incident(
        checkpoint_id=cp1.id, reported_by=admin1.id,
        incident_type=IncidentType.OTHER, severity=IncidentSeverity.LOW,
        title="Site 1 Issue", description="Desc 1",
    )
    inc2 = Incident(
        checkpoint_id=cp2.id, reported_by=guard2.id,
        incident_type=IncidentType.OTHER, severity=IncidentSeverity.HIGH,
        title="Site 2 Issue", description="Desc 2",
    )
    db.session.add_all([inc1, inc2])
    db.session.commit()

    client = app.test_client()
    token = make_tokens(admin1)["access_token"]
    resp = client.get("/api/incidents/stats", headers={"Authorization": f"Bearer {token}"})
    assert resp.status_code == 200
    data = resp.get_json()
    assert data["total"] == 1
    assert data["open"] == 1
    assert data["by_severity"]["high"] == 0
    assert data["by_severity"]["low"] == 1


def test_guard_cannot_access_admin_endpoints(app, db, seed_guard):
    """Guards must be rejected (403) from admin-only endpoints."""
    from app.auth.tokens import make_tokens

    client = app.test_client()
    token = make_tokens(seed_guard)["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    for method, path in [
        ("GET", "/api/admin/guards"),
        ("GET", "/api/incidents/stats"),
        ("GET", "/api/reports"),
        ("GET", "/api/admin/audit-log"),
        ("POST", "/api/checkpoints"),
    ]:
        r = client.open(path, method=method, headers=headers, json={})
        assert r.status_code == 403, f"{method} {path} returned {r.status_code}"


def test_public_signup_cannot_create_admin_when_user_exists(app, db, seed_admin):
    """Even if ALLOW_FIRST_ADMIN_SIGNUP=true, subsequent signups must be pending guards."""
    app.config["ALLOW_FIRST_ADMIN_SIGNUP"] = True
    client = app.test_client()
    r = client.post(
        "/api/auth/register",
        json={"name": "Attacker", "email": "att@test.com", "password": "Password123!"},
    )
    assert r.status_code == 201
    user = r.get_json()["user"]
    assert user["role"] == "guard"
    assert user["status"] == "pending"


def test_clock_spoof_client_time_uses_server_time(db, seed_guard, seed_roster, open_round, seed_checkpoints):
    """Spoofing client_time into the future/past must not bypass server_time or walk-time checks."""
    from app.rounds.validator import validate_scan
    from app.qr import get_or_create_stable_nonce, sign_checkpoint_token

    cp1, cp2 = seed_checkpoints[0], seed_checkpoints[1]
    cp2.min_walk_seconds = 60
    db.session.commit()

    n1 = get_or_create_stable_nonce(cp1)
    t1, _ = sign_checkpoint_token(cp1, n1)
    r1 = validate_scan(seed_guard, cp1.id, t1, n1, str(uuid.uuid4()))
    assert r1.valid is True

    # Guard spoofs phone clock 2 hours ahead to try to bypass 60s min_walk_seconds
    n2 = get_or_create_stable_nonce(cp2)
    t2, _ = sign_checkpoint_token(cp2, n2)
    spoofed_client_time = datetime.utcnow() + timedelta(hours=2)
    r2 = validate_scan(seed_guard, cp2.id, t2, n2, str(uuid.uuid4()), client_time=spoofed_client_time)
    assert r2.valid is False
    assert "Too fast" in r2.reason
