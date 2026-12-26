"""
Full end-to-end walkthrough test covering:
- First-time admin signup & 7 default checkpoints
- Guard signup, admin approval, login by Name (no email required)
- Shift template + Schedule creation (with local -> UTC conversion)
- Active patrol scanning (CP1 start -> CP2..7 -> CP1 close)
- Incidents & SOS, Leave requests, Reports (JSON, CSV, PDF)
- Admin password reset for guard
"""
import uuid
from datetime import datetime, timedelta
import pytz


def test_full_end_to_end_walkthrough(app, db):
    from app.models.checkpoint import Checkpoint
    from app.models.scan import Scan
    from app.qr import get_or_create_stable_nonce, sign_checkpoint_token

    app.config["ALLOW_FIRST_ADMIN_SIGNUP"] = True
    client = app.test_client()

    # 1. First-time Admin registration -> creates Site + 7 default checkpoints
    r = client.post(
        "/api/auth/register",
        json={
            "name": "Site Admin",
            "email": "admin@site.com",
            "password": "AdminPassword123!",
        },
    )
    assert r.status_code == 201, r.get_json()
    admin_token = r.get_json()["access_token"]
    admin_headers = {"Authorization": f"Bearer {admin_token}"}

    # Verify 7 default checkpoints exist via GET /api/checkpoints
    r = client.get("/api/checkpoints", headers=admin_headers)
    assert r.status_code == 200
    cps = r.get_json()["checkpoints"]
    assert len(cps) == 7

    # 2. Guard registration (no email) + Admin approval
    r = client.post(
        "/api/auth/register",
        json={
            "name": "Walkthrough Guard",
            "password": "GuardPassword123!",
            "phone": "+923001112233",
        },
    )
    assert r.status_code == 201, r.get_json()
    guard_id = r.get_json()["user"]["id"]

    r = client.post(f"/api/admin/guards/{guard_id}/approve", headers=admin_headers)
    assert r.status_code == 200, r.get_json()

    # Guard logs in using their Name (not email)
    r = client.post(
        "/api/auth/login",
        json={"email": "Walkthrough Guard", "password": "GuardPassword123!"},
    )
    assert r.status_code == 200, r.get_json()
    guard_headers = {"Authorization": f"Bearer {r.get_json()['access_token']}"}

    # 3. Admin creates Shift Template & assigns Schedule starting now (Asia/Karachi)
    tz = pytz.timezone("Asia/Karachi")
    now_local = datetime.now(tz)
    start_local = (now_local - timedelta(minutes=2)).strftime("%H:%M")
    end_local = (now_local + timedelta(hours=4)).strftime("%H:%M")
    today_local = now_local.strftime("%Y-%m-%d")

    r = client.post(
        "/api/shift-templates",
        headers=admin_headers,
        json={
            "name": "Walkthrough Shift",
            "start_time": start_local,
            "end_time": end_local,
            "rounds_per_shift": 1,
        },
    )
    assert r.status_code == 201, r.get_json()
    template_id = r.get_json()["id"]

    r = client.post(
        "/api/schedules",
        headers=admin_headers,
        json={
            "guard_id": guard_id,
            "shift_template_id": template_id,
            "scheduled_date": today_local,
            "start_time": start_local,
            "end_time": end_local,
            "rounds_per_shift": 1,
        },
    )
    assert r.status_code == 201, r.get_json()

    # Guard sees the open round immediately
    r = client.get("/api/rounds/current", headers=guard_headers)
    assert r.status_code == 200, r.get_json()
    assert r.get_json()["round"]["status"] == "open"

    # 4. Guard scans CP1 -> CP2..7 -> CP1 to complete the round
    db_cps = Checkpoint.query.order_by(Checkpoint.order).all()
    for cp in db_cps:
        cp.min_walk_seconds = 0
    db.session.commit()

    def scan_cp(cp):
        nonce = get_or_create_stable_nonce(cp)
        token, _ = sign_checkpoint_token(cp, nonce)
        return client.post(
            "/api/rounds/scan",
            headers=guard_headers,
            json={
                "checkpoint_id": cp.id,
                "token": token,
                "nonce": nonce,
                "idempotency_key": str(uuid.uuid4()),
            },
        )

    r = scan_cp(db_cps[0])
    assert r.status_code == 200 and r.get_json()["action"] == "round_started", r.get_json()

    for cp in db_cps[1:]:
        r = scan_cp(cp)
        assert r.status_code == 200 and r.get_json()["action"] == "checkpoint_scanned", r.get_json()

    r = scan_cp(db_cps[0])
    assert r.status_code == 200 and r.get_json()["action"] == "round_complete", r.get_json()

    # 5. Incident + SOS + Leave Request
    r = client.post(
        "/api/incidents",
        headers=guard_headers,
        json={
            "checkpoint_id": db_cps[0].id,
            "incident_type": "other",
            "title": "Unlocked gate",
            "description": "Gate #01 latch loose",
            "severity": "medium",
        },
    )
    assert r.status_code == 201, r.get_json()

    r = client.post("/api/incidents/sos", headers=guard_headers, json={})
    assert r.status_code == 201, r.get_json()

    r = client.post(
        "/api/leave-requests",
        headers=guard_headers,
        json={
            "start_date": (now_local + timedelta(days=2)).strftime("%Y-%m-%d"),
            "end_date": (now_local + timedelta(days=3)).strftime("%Y-%m-%d"),
            "reason": "Family event",
        },
    )
    assert r.status_code == 201, r.get_json()
    leave_id = r.get_json()["id"]

    r = client.post(
        f"/api/leave-requests/{leave_id}/review",
        headers=admin_headers,
        json={"action": "approve"},
    )
    assert r.status_code == 200, r.get_json()

    # 6. Reports (JSON, CSV, PDF)
    r = client.get(
        f"/api/reports?start_date={today_local}&end_date={today_local}",
        headers=admin_headers,
    )
    assert r.status_code == 200, r.get_json()
    rows = r.get_json()["reports"]
    assert len(rows) == 1
    assert rows[0]["rounds_completed"] == 1
    assert rows[0]["completion_rate"] == 100.0

    r = client.get(
        f"/api/reports/export?start_date={today_local}&end_date={today_local}",
        headers=admin_headers,
    )
    assert r.status_code == 200 and "Walkthrough Guard" in r.get_data(as_text=True)

    r = client.get(
        f"/api/reports/pdf?start_date={today_local}&end_date={today_local}",
        headers=admin_headers,
    )
    assert r.status_code == 200 and r.data.startswith(b"%PDF")

    # 7. Admin resets guard password -> Guard logs in with new password
    r = client.post(
        f"/api/admin/guards/{guard_id}/reset-password",
        headers=admin_headers,
        json={"new_password": "TempPass999!"},
    )
    assert r.status_code == 200, r.get_json()

    r = client.post(
        "/api/auth/login",
        json={"email": "Walkthrough Guard", "password": "TempPass999!"},
    )
    assert r.status_code == 200, r.get_json()
