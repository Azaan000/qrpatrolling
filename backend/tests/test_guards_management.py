"""Tests for guard deactivation and permanent account deletion."""
from datetime import date, datetime, time, timedelta
from flask_jwt_extended import create_access_token

from app.models import (
    AuditLog,
    GuardAvailability,
    Incident,
    IncidentSeverity,
    IncidentType,
    LeaveRequest,
    Notification,
    NotificationStatus,
    RefreshToken,
    Roster,
    Round,
    Scan,
    ScanDetail,
    Schedule,
    User,
    UserStatus,
)
from app.models.notification import NotificationEventType


def _admin_headers(admin):
    token = create_access_token(identity=str(admin.id), additional_claims={"role": "admin"})
    return {"Authorization": f"Bearer {token}"}


def test_deactivate_guard_sets_inactive_and_revokes_tokens(client, db, seed_admin, seed_guard):
    rt = RefreshToken(
        user_id=seed_guard.id,
        jti="guard-refresh-jti-1",
        expires_at=datetime.utcnow() + timedelta(days=7),
    )
    db.session.add(rt)
    db.session.commit()

    resp = client.put(
        f"/api/admin/guards/{seed_guard.id}",
        json={"active": False},
        headers=_admin_headers(seed_admin),
    )
    assert resp.status_code == 200
    assert resp.get_json()["status"] == "inactive"

    db.session.refresh(seed_guard)
    db.session.refresh(rt)
    assert seed_guard.status == UserStatus.inactive
    assert rt.revoked is True

    # Guard still exists and can be reactivated
    resp2 = client.put(
        f"/api/admin/guards/{seed_guard.id}",
        json={"active": True},
        headers=_admin_headers(seed_admin),
    )
    assert resp2.status_code == 200
    assert resp2.get_json()["status"] == "approved"


def test_delete_guard_permanently_removes_account_and_dependencies(
    client, db, seed_site, seed_admin, seed_guard, seed_checkpoints, open_round, seed_roster
):
    # Enable SQLite foreign-key enforcement to match PostgreSQL behavior
    db.session.execute(db.text("PRAGMA foreign_keys = ON"))

    cp = seed_checkpoints[0]
    scan = Scan(
        round_id=open_round.id,
        checkpoint_id=cp.id,
        guard_id=seed_guard.id,
        idempotency_key="del-guard-scan-1",
        valid=True,
    )
    db.session.add(scan)
    db.session.flush()

    detail = ScanDetail(scan_id=scan.id, latitude=24.8, longitude=67.0)
    incident = Incident(
        checkpoint_id=cp.id,
        round_id=open_round.id,
        scan_id=scan.id,
        reported_by=seed_guard.id,
        incident_type=IncidentType.OTHER,
        severity=IncidentSeverity.LOW,
        title="Broken latch",
        description="Needs repair",
    )
    leave = LeaveRequest(
        guard_id=seed_guard.id,
        start_date=date.today(),
        end_date=date.today(),
        reason="Personal",
    )
    avail = GuardAvailability(guard_id=seed_guard.id, date=date.today(), available=False, reason="Off")
    sched = Schedule(
        site_id=seed_site.id,
        guard_id=seed_guard.id,
        scheduled_date=date.today(),
        start_time=time(8, 0),
        end_time=time(16, 0),
    )
    notif = Notification(
        site_id=seed_site.id,
        event_type=NotificationEventType.round_started,
        message="Started",
        guard_id=seed_guard.id,
        provider_type="mock",
        status=NotificationStatus.sent,
    )
    rt = RefreshToken(
        user_id=seed_guard.id,
        jti="guard-refresh-jti-2",
        expires_at=datetime.utcnow() + timedelta(days=7),
    )
    db.session.add_all([detail, incident, leave, avail, sched, notif, rt])
    db.session.commit()

    guard_id = seed_guard.id
    resp = client.delete(
        f"/api/admin/guards/{guard_id}",
        headers=_admin_headers(seed_admin),
    )
    assert resp.status_code == 200
    assert resp.get_json()["message"] == "Guard account permanently deleted"

    assert db.session.get(User, guard_id) is None
    assert Scan.query.filter_by(guard_id=guard_id).count() == 0
    assert Incident.query.filter_by(reported_by=guard_id).count() == 0
    assert LeaveRequest.query.filter_by(guard_id=guard_id).count() == 0
    assert Schedule.query.filter_by(guard_id=guard_id).count() == 0
    assert Roster.query.filter_by(user_id=guard_id).count() == 0
    assert RefreshToken.query.filter_by(user_id=guard_id).count() == 0

    refreshed_round = db.session.get(Round, open_round.id)
    assert refreshed_round is not None
    assert refreshed_round.assigned_guard_id is None

    audit = AuditLog.query.filter_by(action="guard_deleted", target_id=guard_id).first()
    assert audit is not None


def test_cannot_delete_self_or_admin(client, seed_admin):
    resp = client.delete(
        f"/api/admin/guards/{seed_admin.id}",
        headers=_admin_headers(seed_admin),
    )
    assert resp.status_code == 400
