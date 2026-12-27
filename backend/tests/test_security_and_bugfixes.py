"""Regression tests for security, auth, incidents, rounds, SSE, and demo fixes."""
from datetime import datetime, timedelta
from app.extensions import db
from app.models.round import Round, RoundStatus
from app.models.scan import Scan
from app.models.user import User, UserRole, UserStatus


def _login(client, email, password):
    resp = client.post("/api/auth/login", json={"email": email, "password": password})
    assert resp.status_code == 200, resp.get_json()
    return resp.get_json()["access_token"]


def test_pending_guard_cannot_login(client, app, seed_site):
    with app.app_context():
        u = User(
            site_id=seed_site.id,
            name="Pending Guard",
            email="pending@test.com",
            phone="+1111111111",
            role=UserRole.guard,
            status=UserStatus.pending,
        )
        u.set_password("Password1!")
        db.session.add(u)
        db.session.commit()

    resp = client.post("/api/auth/login", json={
        "email": "pending@test.com",
        "password": "Password1!",
    })
    assert resp.status_code == 403


def test_checkpoints_and_qr_require_auth(client, seed_site, seed_checkpoints):
    cp_id = seed_checkpoints[0].id
    assert client.get("/api/checkpoints").status_code == 401
    assert client.get(f"/api/checkpoints/{cp_id}").status_code == 401
    assert client.get(f"/api/checkpoints/{cp_id}/qr").status_code == 401
    assert client.get("/api/checkpoints/qr-sheet").status_code == 401


def test_guard_can_view_own_incident(client, seed_site, seed_guard, seed_checkpoints):
    token = _login(client, "guard1@test.com", "Guard1234!")
    headers = {"Authorization": f"Bearer {token}"}
    create_resp = client.post("/api/incidents", json={
        "checkpoint_id": seed_checkpoints[0].id,
        "incident_type": "safety_hazard",
        "severity": "high",
        "title": "Water leak",
        "description": "Pipe leaking near gate",
    }, headers=headers)
    assert create_resp.status_code == 201, create_resp.get_json()
    inc_id = create_resp.get_json()["id"]

    get_resp = client.get(f"/api/incidents/{inc_id}", headers=headers)
    assert get_resp.status_code == 200, get_resp.get_json()
    assert get_resp.get_json()["title"] == "Water leak"


def test_end_round_ignores_rejected_scans(client, app, seed_site, seed_guard, seed_checkpoints):
    token = _login(client, "guard1@test.com", "Guard1234!")
    headers = {"Authorization": f"Bearer {token}"}

    with app.app_context():
        now = datetime.utcnow()
        r = Round(
            site_id=seed_site.id,
            assigned_guard_id=seed_guard.id,
            actual_guard_id=seed_guard.id,
            scheduled_for=now,
            window_opens=now,
            must_start_by=now + timedelta(minutes=15),
            status=RoundStatus.in_progress,
            started_at=now,
        )
        db.session.add(r)
        db.session.flush()
        # Add 6 rejected scans for CP1 (equal to total checkpoints)
        for i in range(len(seed_checkpoints)):
            db.session.add(Scan(
                round_id=r.id,
                checkpoint_id=seed_checkpoints[0].id,
                guard_id=seed_guard.id,
                server_time=now + timedelta(seconds=i),
                valid=False,
                reject_reason="test reject",
                idempotency_key=f"rej_{r.id}_{i}",
            ))
        db.session.commit()
        round_id = r.id

    end_resp = client.post(f"/api/rounds/{round_id}/end", headers=headers)
    assert end_resp.status_code == 200, end_resp.get_json()
    assert end_resp.get_json()["status"] == "incomplete"


def test_sse_stats_allows_admin(client, seed_site, seed_admin):
    token = _login(client, "admin@test.com", "Admin1234!")
    resp = client.get("/api/events/stats", headers={"Authorization": f"Bearer {token}"})
    assert resp.status_code == 200, resp.get_json()
    assert "active_connections" in resp.get_json()


def test_demo_simulate_round_works(client, seed_site, seed_admin, seed_guard, seed_checkpoints):
    token = _login(client, "admin@test.com", "Admin1234!")
    resp = client.post("/api/demo/simulate-round", json={
        "guard_id": seed_guard.id,
        "speed": "fast",
    }, headers={"Authorization": f"Bearer {token}"})
    assert resp.status_code == 201, resp.get_json()
    assert resp.get_json()["success"] is True
    assert resp.get_json()["checkpoints_scanned"] == len(seed_checkpoints)


def test_completed_schedule_cleans_leftover_rounds_and_does_not_reopen(app, seed_site, seed_guard):
    from datetime import datetime, date, time, timedelta
    import pytz
    from app.extensions import db
    from app.models.schedule import Schedule, ScheduleStatus
    from app.models.round import Round, RoundStatus
    from app.schedules.round_generator import ensure_rounds_for_schedule, sync_schedule_completion
    import app.scheduler_jobs as scheduler_jobs

    with app.app_context():
        tz = pytz.timezone("Asia/Karachi")
        now_utc = datetime.utcnow()
        now_local = pytz.utc.localize(now_utc).astimezone(tz)
        sched_date = now_local.date()
        start_dt = (now_local - timedelta(hours=1)).replace(second=0, microsecond=0)
        end_dt = (now_local + timedelta(hours=3)).replace(second=0, microsecond=0)
        if end_dt.date() != sched_date:
            sched_date = start_dt.date()

        sched = Schedule(
            site_id=seed_site.id,
            guard_id=seed_guard.id,
            scheduled_date=sched_date,
            start_time=time(start_dt.hour, start_dt.minute),
            end_time=time(end_dt.hour, end_dt.minute),
            rounds_per_shift=2,
            status=ScheduleStatus.scheduled,
        )
        db.session.add(sched)
        db.session.flush()
        ensure_rounds_for_schedule(sched)
        db.session.commit()

        rounds = Round.query.filter_by(site_id=seed_site.id, assigned_guard_id=seed_guard.id).all()
        assert len(rounds) == 2
        second_round_scheduled_for = rounds[1].scheduled_for

        # Guard completes 2 manual rounds early within the shift window
        for idx in range(2):
            t_start = now_utc - timedelta(minutes=20 - idx * 5)
            db.session.add(Round(
                site_id=seed_site.id,
                assigned_guard_id=seed_guard.id,
                actual_guard_id=seed_guard.id,
                scheduled_for=t_start,
                window_opens=t_start,
                must_start_by=t_start + timedelta(minutes=15),
                due_by=t_start + timedelta(minutes=20),
                started_at=t_start,
                closed_at=now_utc - timedelta(minutes=18 - idx * 5),
                status=RoundStatus.complete,
            ))
        db.session.commit()

        updated = sync_schedule_completion(seed_site.id, seed_guard.id)
        db.session.commit()
        assert updated == 1

        db.session.refresh(sched)
        assert sched.status == ScheduleStatus.completed

        # Leftover scheduled/open rounds for that completed shift must be cleaned up
        leftover = Round.query.filter(
            Round.site_id == seed_site.id,
            Round.assigned_guard_id == seed_guard.id,
            Round.status.in_([RoundStatus.scheduled, RoundStatus.open]),
        ).all()
        assert leftover == []

        # Even if a stale scheduled round somehow exists for a completed schedule,
        # job_open_windows must remove it rather than opening a random patrol.
        stale = Round(
            site_id=seed_site.id,
            assigned_guard_id=seed_guard.id,
            scheduled_for=second_round_scheduled_for,
            window_opens=now_utc - timedelta(minutes=1),
            must_start_by=now_utc + timedelta(minutes=14),
            due_by=now_utc + timedelta(minutes=20),
            status=RoundStatus.scheduled,
        )
        db.session.add(stale)
        db.session.commit()
        stale_id = stale.id

        scheduler_jobs._flask_app = app
        scheduler_jobs.job_open_windows()
        db.session.expire_all()
        assert db.session.get(Round, stale_id) is None


def test_missed_round_names_assigned_guard_in_local_time_and_marks_shift_no_show(app, seed_site, seed_guard):
    from datetime import datetime, time, timedelta
    import pytz
    from app.extensions import db
    from app.models.schedule import Schedule, ScheduleStatus
    from app.models.round import Round, RoundStatus
    from app.models.notification import Notification
    from app.schedules.round_generator import sync_schedule_completion
    import app.scheduler_jobs as scheduler_jobs

    with app.app_context():
        tz = pytz.timezone("Asia/Karachi")
        now_utc = datetime.utcnow()
        now_local = pytz.utc.localize(now_utc).astimezone(tz)
        # Shift that ended 10 minutes ago
        start_dt = (now_local - timedelta(minutes=30)).replace(second=0, microsecond=0)
        end_dt = (now_local - timedelta(minutes=10)).replace(second=0, microsecond=0)
        sched = Schedule(
            site_id=seed_site.id,
            guard_id=seed_guard.id,
            scheduled_date=start_dt.date(),
            start_time=time(start_dt.hour, start_dt.minute),
            end_time=time(end_dt.hour, end_dt.minute),
            rounds_per_shift=1,
            status=ScheduleStatus.scheduled,
        )
        db.session.add(sched)
        db.session.flush()

        sched_utc = tz.localize(start_dt.replace(tzinfo=None)).astimezone(pytz.utc).replace(tzinfo=None)
        unassigned_round = Round(
            site_id=seed_site.id,
            assigned_guard_id=None,
            scheduled_for=sched_utc,
            window_opens=sched_utc,
            must_start_by=now_utc - timedelta(minutes=5),
            due_by=now_utc,
            status=RoundStatus.open,
        )
        db.session.add(unassigned_round)
        db.session.commit()
        round_id = unassigned_round.id

        scheduler_jobs._flask_app = app
        scheduler_jobs.job_miss_rounds()

        db.session.expire_all()
        notif = Notification.query.filter_by(round_id=round_id, event_type="round_missed").first()
        assert notif is not None
        assert "Unknown" not in notif.message
        assert seed_guard.name in notif.message
        assert start_dt.strftime("%H:%M") in notif.message

        sync_schedule_completion(seed_site.id, seed_guard.id)
        db.session.commit()
        db.session.refresh(sched)
        assert sched.status == ScheduleStatus.no_show


def test_orphan_unassigned_round_deleted_without_alert(app, seed_site):
    from datetime import datetime, timedelta
    from app.extensions import db
    from app.models.round import Round, RoundStatus
    from app.models.notification import Notification
    import app.scheduler_jobs as scheduler_jobs

    with app.app_context():
        now_utc = datetime.utcnow()
        orphan = Round(
            site_id=seed_site.id,
            assigned_guard_id=None,
            actual_guard_id=None,
            scheduled_for=now_utc - timedelta(minutes=20),
            window_opens=now_utc - timedelta(minutes=20),
            must_start_by=now_utc - timedelta(minutes=5),
            due_by=now_utc,
            status=RoundStatus.open,
        )
        db.session.add(orphan)
        db.session.commit()
        orphan_id = orphan.id

        scheduler_jobs._flask_app = app
        scheduler_jobs.job_miss_rounds()
        db.session.expire_all()

        assert db.session.get(Round, orphan_id) is None
        assert Notification.query.filter_by(round_id=orphan_id, event_type="round_missed").first() is None


def test_shift_summary_waits_for_in_progress_round_and_counts_missed(app, seed_site, seed_guard):
    from datetime import datetime, time, timedelta
    import pytz
    from app.extensions import db
    from app.models.schedule import Schedule, ScheduleStatus
    from app.models.round import Round, RoundStatus
    from app.models.notification import Notification
    import app.scheduler_jobs as scheduler_jobs

    with app.app_context():
        tz = pytz.timezone("Asia/Karachi")
        now_utc = datetime.utcnow()
        now_local = pytz.utc.localize(now_utc).astimezone(tz)
        # Shift ended 2 minutes ago (e.g. 05:02 - 05:10, now 05:12)
        start_dt = (now_local - timedelta(minutes=10)).replace(second=0, microsecond=0)
        end_dt = (now_local - timedelta(minutes=2)).replace(second=0, microsecond=0)
        sched = Schedule(
            site_id=seed_site.id,
            guard_id=seed_guard.id,
            scheduled_date=start_dt.date(),
            start_time=time(start_dt.hour, start_dt.minute),
            end_time=time(end_dt.hour, end_dt.minute),
            rounds_per_shift=2,
            status=ScheduleStatus.scheduled,
        )
        db.session.add(sched)
        db.session.flush()

        # Guard started a round 1 min before shift end and is still walking
        active_round = Round(
            site_id=seed_site.id,
            assigned_guard_id=seed_guard.id,
            actual_guard_id=seed_guard.id,
            scheduled_for=now_utc - timedelta(minutes=3),
            window_opens=now_utc - timedelta(minutes=3),
            must_start_by=now_utc + timedelta(minutes=12),
            due_by=now_utc + timedelta(minutes=17),
            started_at=now_utc - timedelta(minutes=3),
            status=RoundStatus.in_progress,
        )
        db.session.add(active_round)
        db.session.commit()

        scheduler_jobs._flask_app = app
        # Must NOT send shift summary while round is still in_progress
        scheduler_jobs.job_shift_summaries()
        assert Notification.query.filter_by(guard_id=seed_guard.id, event_type="shift_summary").first() is None

        # Guard finishes the round at 05:12
        active_round.status = RoundStatus.complete
        active_round.closed_at = now_utc
        db.session.commit()

        scheduler_jobs.job_shift_summaries()
        notif = Notification.query.filter_by(guard_id=seed_guard.id, event_type="shift_summary").first()
        assert notif is not None
        assert "1/2 complete" in notif.message
        assert "1 missed" in notif.message
        assert "0 incomplete" in notif.message


def test_completed_guard_cannot_start_extra_round_or_steal_other_guards_round(app, client, seed_site, seed_guard, seed_checkpoints):
    from datetime import datetime, time, timedelta
    import pytz
    from app.extensions import db
    from app.models.user import User, UserRole, UserStatus
    from app.models.schedule import Schedule, ScheduleStatus
    from app.models.round import Round, RoundStatus
    from app.qr import sign_checkpoint_token

    with app.app_context():
        guard2 = User(
            site_id=seed_site.id,
            name="Guard Two",
            email="guard2@test.com",
            role=UserRole.guard,
            status=UserStatus.approved,
        )
        guard2.set_password("Guard1234!")
        db.session.add(guard2)
        db.session.flush()

        tz = pytz.timezone("Asia/Karachi")
        now_utc = datetime.utcnow()
        now_local = pytz.utc.localize(now_utc).astimezone(tz)
        sched1 = Schedule(
            site_id=seed_site.id,
            guard_id=seed_guard.id,
            scheduled_date=now_local.date(),
            start_time=time(now_local.hour, now_local.minute),
            end_time=time((now_local + timedelta(hours=2)).hour, (now_local + timedelta(hours=2)).minute),
            rounds_per_shift=1,
            status=ScheduleStatus.completed,
        )
        sched2 = Schedule(
            site_id=seed_site.id,
            guard_id=guard2.id,
            scheduled_date=now_local.date(),
            start_time=time(now_local.hour, now_local.minute),
            end_time=time((now_local + timedelta(hours=2)).hour, (now_local + timedelta(hours=2)).minute),
            rounds_per_shift=1,
            status=ScheduleStatus.scheduled,
        )
        db.session.add_all([sched1, sched2])
        guard2_open_round = Round(
            site_id=seed_site.id,
            assigned_guard_id=guard2.id,
            scheduled_for=now_utc,
            window_opens=now_utc - timedelta(minutes=1),
            must_start_by=now_utc + timedelta(minutes=14),
            due_by=now_utc + timedelta(minutes=20),
            status=RoundStatus.open,
        )
        db.session.add(guard2_open_round)
        db.session.commit()
        guard2_id = guard2.id
        guard2_round_id = guard2_open_round.id

    token = _login(client, "guard1@test.com", "Guard1234!")
    headers = {"Authorization": f"Bearer {token}"}

    # Guard 1 cannot start another round after completing shift
    start_resp = client.post("/api/rounds/start", headers=headers)
    assert start_resp.status_code == 400

    # Guard 1 scanning CP1 must NOT steal Guard 2's open round
    cp1 = seed_checkpoints[0]
    qr_token, qr_nonce = sign_checkpoint_token(cp1)
    scan_resp = client.post("/api/rounds/scan", json={
        "checkpoint_id": cp1.id,
        "token": qr_token,
        "nonce": qr_nonce,
    }, headers=headers)
    assert scan_resp.status_code in (400, 422)
    assert scan_resp.get_json().get("valid") is False

    with app.app_context():
        r2 = db.session.get(Round, guard2_round_id)
        assert r2.status == RoundStatus.open
        assert r2.assigned_guard_id == guard2_id


def test_delete_completed_schedule_requires_force_flag(app, client, seed_site, seed_admin, seed_guard):
    from datetime import date, time
    from app.extensions import db
    from app.models.schedule import Schedule, ScheduleStatus

    with app.app_context():
        sched = Schedule(
            site_id=seed_site.id,
            guard_id=seed_guard.id,
            scheduled_date=date(2026, 12, 27),
            start_time=time(9, 0),
            end_time=time(17, 0),
            rounds_per_shift=1,
            status=ScheduleStatus.completed,
        )
        db.session.add(sched)
        db.session.commit()
        sched_id = sched.id

    token = _login(client, "admin@test.com", "Admin1234!")
    headers = {"Authorization": f"Bearer {token}"}

    # Default delete refuses completed schedule to prevent accidents
    resp1 = client.delete(f"/api/schedules/{sched_id}", headers=headers)
    assert resp1.status_code == 400

    # Force delete succeeds when explicitly enabled
    resp2 = client.delete(f"/api/schedules/{sched_id}?force=true", headers=headers)
    assert resp2.status_code == 200
    with app.app_context():
        assert db.session.get(Schedule, sched_id) is None


def test_guard_can_update_own_phone_via_me(client, seed_site, seed_guard):
    token = _login(client, "guard1@test.com", "Guard1234!")
    headers = {"Authorization": f"Bearer {token}"}

    resp = client.patch("/api/auth/me", json={"phone": "+92 300 9998877"}, headers=headers)
    assert resp.status_code == 200, resp.get_json()
    user = resp.get_json()["user"]
    assert user["phone"] == "+92 300 9998877"
    assert user["guard_id"].startswith("GRD-")
