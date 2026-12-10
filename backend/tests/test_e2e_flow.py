"""
End-to-end test: Complete guard patrol flow
Tests the full workflow from registration through scanning to round completion.
"""
import pytest
from app.models.user import User, UserRole, UserStatus
from app.models.site import Site
from app.models.checkpoint import Checkpoint
from app.models.shift import Shift
from app.models.roster import Roster
from app.qr import sign_checkpoint_token, get_or_create_stable_nonce
from datetime import datetime


def test_complete_patrol_flow(client, db):
    """
    E2E test: Admin creates checkpoints, guard scans them in order, completes round
    """
    # 1. Setup: Create site
    site = Site(name="Factory Floor", timezone="Asia/Karachi")
    db.session.add(site)
    db.session.flush()

    # 2. Create admin user
    admin = User(
        site_id=site.id,
        name="Admin User",
        email="admin@factory.com",
        phone="+923001234567",
        role=UserRole.admin,
        status=UserStatus.approved
    )
    admin.set_password("Admin123!")
    db.session.add(admin)
    db.session.flush()

    # 3. Create guard user
    guard = User(
        site_id=site.id,
        name="Guard Ali",
        email="ali@factory.com",
        phone="+923007654321",
        role=UserRole.guard,
        status=UserStatus.approved
    )
    guard.set_password("Guard123!")
    db.session.add(guard)
    db.session.flush()

    # 4. Create shift and roster for guard
    shift = Shift(
        site_id=site.id,
        name="Night Shift",
        start_time="20:00",
        end_time="04:00"
    )
    db.session.add(shift)
    db.session.flush()

    roster = Roster(
        shift_id=shift.id,
        user_id=guard.id,
        rotation_position=1
    )
    db.session.add(roster)
    db.session.commit()
    db.session.commit()

    # 5. Admin creates 3 checkpoints
    checkpoints = []
    for i in range(1, 4):
        cp = Checkpoint(
            site_id=site.id,
            name=f"Checkpoint {i}",
            area=f"Zone {i}",
            order=i,
            active=True
        )
        db.session.add(cp)
        db.session.flush()
        checkpoints.append(cp)
    db.session.commit()

    # 6. Guard logs in
    login_resp = client.post('/api/auth/login', json={
        'email': 'ali@factory.com',
        'password': 'Guard123!'
    })
    assert login_resp.status_code == 200
    guard_token = login_resp.json['access_token']

    # 7. Guard starts a round
    start_resp = client.post('/api/rounds/start', headers={
        'Authorization': f'Bearer {guard_token}'
    })
    assert start_resp.status_code == 201
    round_data = start_resp.json
    round_id = round_data['id']
    assert round_data['status'] == 'open'

    # 8. Guard scans checkpoints in order
    for cp in checkpoints:
        # Generate valid QR token
        token, nonce = sign_checkpoint_token(cp, get_or_create_stable_nonce(cp))

        scan_resp = client.post('/api/rounds/scan', headers={
            'Authorization': f'Bearer {guard_token}'
        }, json={
            'token': token,
            'checkpoint_id': cp.id,
            'nonce': nonce,
            'idempotency_key': f'test_scan_{cp.id}_{round_id}',
            'client_time': datetime.utcnow().isoformat()
        })

        assert scan_resp.status_code == 200, f"Scan failed: {scan_resp.json}"
        assert scan_resp.json['valid'] is True

        if cp == checkpoints[0]:
            assert scan_resp.json['action'] == 'round_started'
        else:
            assert scan_resp.json['action'] in ['checkpoint_scanned', 'round_complete']

    # 9. Verify round is complete
    round_resp = client.get(f'/api/rounds/{round_id}', headers={
        'Authorization': f'Bearer {guard_token}'
    })
    assert round_resp.status_code == 200
    final_round = round_resp.json
    assert final_round['status'] == 'complete'
    assert len(final_round['scans']) == 3

    # 10. Admin views completed round
    admin_login = client.post('/api/auth/login', json={
        'email': 'admin@factory.com',
        'password': 'Admin123!'
    })
    admin_token = admin_login.json['access_token']

    rounds_resp = client.get('/api/rounds', headers={
        'Authorization': f'Bearer {admin_token}'
    })
    assert rounds_resp.status_code == 200
    rounds = rounds_resp.json['rounds']
    completed_rounds = [r for r in rounds if r['status'] == 'complete']
    assert len(completed_rounds) >= 1


def test_guard_cannot_scan_wrong_order(client, db):
    """
    E2E test: Guard attempts to scan checkpoints out of order - should be rejected
    """
    # Setup
    site = Site(name="Test Site", timezone="Asia/Karachi")
    db.session.add(site)
    db.session.flush()

    guard = User(
        site_id=site.id,
        name="Test Guard",
        email="guard@test.com",
        phone="+923001111111",
        role=UserRole.guard,
        status=UserStatus.approved
    )
    guard.set_password("Guard123!")
    db.session.add(guard)
    db.session.flush()

    # Create shift and roster
    shift = Shift(
        site_id=site.id,
        name="Day Shift",
        start_time="08:00",
        end_time="16:00"
    )
    db.session.add(shift)
    db.session.flush()

    roster = Roster(
        shift_id=shift.id,
        user_id=guard.id,
        rotation_position=1
    )
    db.session.add(roster)
    db.session.commit()

    # Create checkpoints
    cp1 = Checkpoint(site_id=site.id, name="CP1", area="Zone 1", order=1, active=True)
    cp2 = Checkpoint(site_id=site.id, name="CP2", area="Zone 2", order=2, active=True)
    db.session.add_all([cp1, cp2])
    db.session.commit()

    # Login
    login_resp = client.post('/api/auth/login', json={
        'email': 'guard@test.com',
        'password': 'Guard123!'
    })
    guard_token = login_resp.json['access_token']

    # Start round
    start_resp = client.post('/api/rounds/start', headers={
        'Authorization': f'Bearer {guard_token}'
    })
    round_id = start_resp.json['id']

    # Try to scan CP2 first (should fail - wrong order)
    token2, nonce2 = sign_checkpoint_token(cp2, get_or_create_stable_nonce(cp2))
    scan_resp = client.post('/api/rounds/scan', headers={
        'Authorization': f'Bearer {guard_token}'
    }, json={
        'token': token2,
        'checkpoint_id': cp2.id,
        'nonce': nonce2,
        'idempotency_key': f'test_scan_cp2_{round_id}',
        'client_time': datetime.utcnow().isoformat()
    })

    assert scan_resp.status_code == 422
    assert scan_resp.json['valid'] is False
    assert 'wrong order' in scan_resp.json['reason'].lower()
