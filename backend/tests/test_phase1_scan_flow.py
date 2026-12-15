"""
Phase 1 Tests: One Scan Path with HMAC-SHA256 validation
Tests the consolidated scan flow through /rounds/scan with proper token validation.
"""
import pytest
import secrets
from datetime import datetime, timedelta
from app.qr import sign_checkpoint_token, get_or_create_stable_nonce
from app.models.round import Round, RoundStatus
from app.models.scan import Scan


def get_auth_headers(client, email, password):
    """Helper: login and return Bearer token header"""
    resp = client.post('/api/auth/login', json={
        'email': email,
        'password': password
    })
    assert resp.status_code == 200
    token = resp.json['access_token']
    return {'Authorization': f'Bearer {token}'}


def test_valid_token_scan_starts_round(client, db, seed_guard, seed_roster, seed_checkpoints, open_round):
    """Valid HMAC token on CP1 starts a round"""
    headers = get_auth_headers(client, 'guard1@test.com', 'Guard1234!')
    cp1 = seed_checkpoints[0]

    # Generate valid token
    token, nonce = sign_checkpoint_token(cp1, get_or_create_stable_nonce(cp1))

    resp = client.post('/api/rounds/scan', json={
        'token': token,
        'nonce': nonce,
        'checkpoint_id': cp1.id,
        'idempotency_key': f'test_{secrets.token_hex(8)}',
        'client_time': datetime.utcnow().isoformat()
    }, headers=headers)

    assert resp.status_code == 200
    data = resp.json
    assert data['valid'] is True
    assert data['action'] == 'round_started'
    assert data['scan'] is not None
    assert data['round'] is not None

    # Verify round is now in_progress
    round_obj = Round.query.get(open_round.id)
    assert round_obj.status == RoundStatus.in_progress
    assert round_obj.actual_guard_id == seed_guard.id


def test_wrong_token_rejected_422(client, db, seed_guard, seed_roster, seed_checkpoints, open_round):
    """Invalid HMAC token is rejected with 422"""
    headers = get_auth_headers(client, 'guard1@test.com', 'Guard1234!')
    cp1 = seed_checkpoints[0]

    # Use wrong token
    fake_token = secrets.token_hex(32)
    nonce = secrets.token_hex(16)

    resp = client.post('/api/rounds/scan', json={
        'token': fake_token,
        'nonce': nonce,
        'checkpoint_id': cp1.id,
        'idempotency_key': f'test_{secrets.token_hex(8)}'
    }, headers=headers)

    assert resp.status_code == 422
    data = resp.json
    assert data['valid'] is False
    assert 'Invalid QR token' in data['reason']


def test_forward_skip_and_backward_rejected(client, db, seed_guard, seed_roster, seed_checkpoints, open_round):
    """Forward skip CP1->CP3 succeeds (marking CP2 missed), while backward CP3->CP2 is rejected"""
    headers = get_auth_headers(client, 'guard1@test.com', 'Guard1234!')

    # Start round with CP1
    cp1 = seed_checkpoints[0]
    token1, nonce1 = sign_checkpoint_token(cp1, get_or_create_stable_nonce(cp1))
    resp = client.post('/api/rounds/scan', json={
        'token': token1,
        'nonce': nonce1,
        'checkpoint_id': cp1.id,
        'idempotency_key': f'test_{secrets.token_hex(8)}'
    }, headers=headers)
    assert resp.status_code == 200

    # Backdate CP1 scan so cumulative walk time to CP3 (17+23=40s) is satisfied
    cp1_scan = Scan.query.filter_by(checkpoint_id=cp1.id).first()
    cp1_scan.server_time = datetime.utcnow() - timedelta(seconds=60)
    db.session.commit()

    # Forward skip to CP3 (order 3) succeeds and marks CP2 as missed
    cp3 = seed_checkpoints[2]
    token3, nonce3 = sign_checkpoint_token(cp3, get_or_create_stable_nonce(cp3))
    resp = client.post('/api/rounds/scan', json={
        'token': token3,
        'nonce': nonce3,
        'checkpoint_id': cp3.id,
        'idempotency_key': f'test_{secrets.token_hex(8)}'
    }, headers=headers)
    assert resp.status_code == 200
    assert resp.json['valid'] is True

    # /rounds/current reports CP2 in missed_checkpoints
    cur = client.get('/api/rounds/current', headers=headers)
    assert cur.status_code == 200
    missed_ids = [cp['id'] for cp in cur.json['missed_checkpoints']]
    assert seed_checkpoints[1].id in missed_ids

    # Trying to scan CP2 backwards after CP3 is rejected
    cp2 = seed_checkpoints[1]
    token2, nonce2 = sign_checkpoint_token(cp2, get_or_create_stable_nonce(cp2))
    resp = client.post('/api/rounds/scan', json={
        'token': token2,
        'nonce': nonce2,
        'checkpoint_id': cp2.id,
        'idempotency_key': f'test_{secrets.token_hex(8)}'
    }, headers=headers)
    assert resp.status_code == 422
    assert resp.json['valid'] is False
    assert 'Wrong checkpoint order' in resp.json['reason']


def test_too_fast_rejected(client, db, seed_guard, seed_roster, seed_checkpoints, open_round):
    """Scanning too quickly is rejected by min_walk_seconds"""
    headers = get_auth_headers(client, 'guard1@test.com', 'Guard1234!')

    # Start round with CP1
    cp1 = seed_checkpoints[0]
    token1, nonce1 = sign_checkpoint_token(cp1, get_or_create_stable_nonce(cp1))
    resp = client.post('/api/rounds/scan', json={
        'token': token1,
        'nonce': nonce1,
        'checkpoint_id': cp1.id,
        'idempotency_key': f'test_{secrets.token_hex(8)}'
    }, headers=headers)
    assert resp.status_code == 200

    # Immediately try CP2 (should have min_walk_seconds > 0)
    cp2 = seed_checkpoints[1]
    token2, nonce2 = sign_checkpoint_token(cp2, get_or_create_stable_nonce(cp2))
    resp = client.post('/api/rounds/scan', json={
        'token': token2,
        'nonce': nonce2,
        'checkpoint_id': cp2.id,
        'idempotency_key': f'test_{secrets.token_hex(8)}'
    }, headers=headers)

    assert resp.status_code == 422
    data = resp.json
    assert data['valid'] is False
    assert 'Too fast' in data['reason']


def test_idempotency_key_returns_same_scan(client, db, seed_guard, seed_roster, seed_checkpoints, open_round):
    """Same idempotency_key returns the same scan without creating a duplicate"""
    headers = get_auth_headers(client, 'guard1@test.com', 'Guard1234!')
    cp1 = seed_checkpoints[0]
    token, nonce = sign_checkpoint_token(cp1, get_or_create_stable_nonce(cp1))

    idempotency_key = f'test_{secrets.token_hex(8)}'

    # First scan
    resp1 = client.post('/api/rounds/scan', json={
        'token': token,
        'nonce': nonce,
        'checkpoint_id': cp1.id,
        'idempotency_key': idempotency_key
    }, headers=headers)
    assert resp1.status_code == 200
    scan1_id = resp1.json['scan']['id']

    # Second scan with same idempotency_key
    resp2 = client.post('/api/rounds/scan', json={
        'token': token,
        'nonce': nonce,
        'checkpoint_id': cp1.id,
        'idempotency_key': idempotency_key
    }, headers=headers)
    assert resp2.status_code == 200
    scan2_id = resp2.json['scan']['id']

    # Should return the same scan
    assert scan1_id == scan2_id

    # Should only have one scan record
    scans = Scan.query.filter_by(idempotency_key=idempotency_key).all()
    assert len(scans) == 1


def test_guard_from_another_site_rejected(client, db, seed_guard, seed_roster, seed_checkpoints, open_round):
    """Guard from a different site cannot scan checkpoints"""
    from app.models.site import Site
    from app.models.checkpoint import Checkpoint

    # Create another site with its own checkpoint
    site2 = Site(name="Other Site", timezone="Asia/Karachi")
    db.session.add(site2)
    db.session.flush()

    cp_other = Checkpoint(
        site_id=site2.id,
        order=1,
        name="Other Site Gate",
        map_x=0, map_y=0
    )
    db.session.add(cp_other)
    db.session.commit()

    # Login as guard from site1
    headers = get_auth_headers(client, 'guard1@test.com', 'Guard1234!')

    # Try to scan checkpoint from site2
    token, nonce = sign_checkpoint_token(cp_other, get_or_create_stable_nonce(cp_other))

    resp = client.post('/api/rounds/scan', json={
        'token': token,
        'nonce': nonce,
        'checkpoint_id': cp_other.id,
        'idempotency_key': f'test_{secrets.token_hex(8)}'
    }, headers=headers)

    assert resp.status_code == 422
    data = resp.json
    assert data['valid'] is False
    assert 'not in your site' in data['reason']


def test_complete_round_in_order_becomes_complete(client, db, seed_guard, seed_roster, seed_checkpoints, open_round):
    """Scanning all checkpoints in order marks round as complete"""
    headers = get_auth_headers(client, 'guard1@test.com', 'Guard1234!')

    # Scan checkpoints 1-6 in order, manipulating time for each
    from app.models.scan import Scan

    for i, cp in enumerate(seed_checkpoints):
        token, nonce = sign_checkpoint_token(cp, get_or_create_stable_nonce(cp))
        resp = client.post('/api/rounds/scan', json={
            'token': token,
            'nonce': nonce,
            'checkpoint_id': cp.id,
            'idempotency_key': f'test_{i}_{secrets.token_hex(8)}',
            'client_time': datetime.utcnow().isoformat()
        }, headers=headers)

        if i == 0:
            assert resp.status_code == 200
            assert resp.json['action'] == 'round_started'
        else:
            # After each checkpoint, backdate the previous scan to pass min_walk_seconds
            if resp.status_code == 422 and 'Too fast' in resp.json.get('reason', ''):
                # Backdate all previous scans
                all_scans = Scan.query.order_by(Scan.id).all()
                for j, scan in enumerate(all_scans):
                    scan.server_time = datetime.utcnow() - timedelta(seconds=(len(all_scans) - j) * 30)
                db.session.commit()

                # Retry this checkpoint
                resp = client.post('/api/rounds/scan', json={
                    'token': token,
                    'nonce': nonce,
                    'checkpoint_id': cp.id,
                    'idempotency_key': f'test_{i}_{secrets.token_hex(8)}',
                    'client_time': datetime.utcnow().isoformat()
                }, headers=headers)

            assert resp.status_code == 200
            assert resp.json['action'] == 'checkpoint_scanned'

    # Backdate all scans to allow CP1 again
    all_scans = Scan.query.order_by(Scan.id).all()
    for j, scan in enumerate(all_scans):
        scan.server_time = datetime.utcnow() - timedelta(seconds=200 - j * 10)
    db.session.commit()

    # Scan CP1 again to close the round
    cp1 = seed_checkpoints[0]
    token1, nonce1 = sign_checkpoint_token(cp1, get_or_create_stable_nonce(cp1))
    resp = client.post('/api/rounds/scan', json={
        'token': token1,
        'nonce': nonce1,
        'checkpoint_id': cp1.id,
        'idempotency_key': f'test_final_{secrets.token_hex(8)}',
        'client_time': datetime.utcnow().isoformat()
    }, headers=headers)

    assert resp.status_code == 200
    data = resp.json
    assert data['valid'] is True
    assert data['action'] == 'round_complete'

    # Verify round status
    round_obj = Round.query.get(open_round.id)
    assert round_obj.status == RoundStatus.complete
    assert round_obj.closed_at is not None


def test_skipped_checkpoint_marks_incomplete(client, db, seed_guard, seed_roster, seed_checkpoints, open_round):
    """Skipping a checkpoint and closing the round marks it incomplete"""
    headers = get_auth_headers(client, 'guard1@test.com', 'Guard1234!')

    # Scan CP1 to start
    cp1 = seed_checkpoints[0]
    token1, nonce1 = sign_checkpoint_token(cp1, get_or_create_stable_nonce(cp1))
    resp = client.post('/api/rounds/scan', json={
        'token': token1,
        'nonce': nonce1,
        'checkpoint_id': cp1.id,
        'idempotency_key': f'test_{secrets.token_hex(8)}',
        'client_time': datetime.utcnow().isoformat()
    }, headers=headers)
    assert resp.status_code == 200

    # Scan CP2
    cp2 = seed_checkpoints[1]
    token2, nonce2 = sign_checkpoint_token(cp2, get_or_create_stable_nonce(cp2))

    # Manipulate the first scan's time to be far enough in the past
    from app.models.scan import Scan
    first_scan = Scan.query.filter_by(checkpoint_id=cp1.id).first()
    first_scan.server_time = datetime.utcnow() - timedelta(seconds=100)
    db.session.commit()

    resp = client.post('/api/rounds/scan', json={
        'token': token2,
        'nonce': nonce2,
        'checkpoint_id': cp2.id,
        'idempotency_key': f'test_{secrets.token_hex(8)}',
        'client_time': datetime.utcnow().isoformat()
    }, headers=headers)
    assert resp.status_code == 200

    # Skip CP3-6, go back to CP1 to close
    # Manipulate the second scan's time
    second_scan = Scan.query.filter_by(checkpoint_id=cp2.id).first()
    second_scan.server_time = datetime.utcnow() - timedelta(seconds=50)
    db.session.commit()

    resp = client.post('/api/rounds/scan', json={
        'token': token1,
        'nonce': nonce1,
        'checkpoint_id': cp1.id,
        'idempotency_key': f'test_close_{secrets.token_hex(8)}',
        'client_time': datetime.utcnow().isoformat()
    }, headers=headers)

    assert resp.status_code == 200
    data = resp.json
    assert data['valid'] is True
    assert data['action'] == 'round_incomplete'

    # Verify round status
    round_obj = Round.query.get(open_round.id)
    assert round_obj.status == RoundStatus.incomplete
    assert round_obj.closed_at is not None
