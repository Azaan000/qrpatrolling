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
