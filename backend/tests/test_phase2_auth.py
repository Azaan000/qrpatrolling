"""
Phase 2 Tests: Authentication and Authorization with header-only JWT
Tests Bearer token authentication without cookies.
"""
import pytest
import json
from app.models.user import User, UserRole, UserStatus
from app.models.site import Site


def test_login_returns_tokens_no_cookies(client, db):
    """Login returns access_token and refresh_token in JSON, not cookies"""
    # Create site and user
    site = Site(name="Test Site", timezone="Asia/Karachi")
    db.session.add(site)
    db.session.flush()

    user = User(
        site_id=site.id,
        name="Test User",
        email="test@example.com",
        phone="+1234567890",
        role=UserRole.admin,
        status=UserStatus.approved
    )
    user.set_password("Password123!")
    db.session.add(user)
    db.session.commit()

    # Login
    resp = client.post('/api/auth/login', json={
        'email': 'test@example.com',
        'password': 'Password123!'
    })

    assert resp.status_code == 200
    data = resp.json
    assert 'access_token' in data
    assert 'refresh_token' in data
    assert 'user' in data

    # Verify NO cookies were set
    cookies = resp.headers.getlist('Set-Cookie')
    assert len(cookies) == 0, "Should not set any cookies - using header-only auth"


def test_bearer_token_authentication(client, db):
    """Bearer token in Authorization header works for protected routes"""
    # Create site and user
    site = Site(name="Test Site", timezone="Asia/Karachi")
    db.session.add(site)
    db.session.flush()

    user = User(
        site_id=site.id,
        name="Admin User",
        email="admin@example.com",
        phone="+1234567890",
        role=UserRole.admin,
        status=UserStatus.approved
    )
    user.set_password("Admin123!")
    db.session.add(user)
    db.session.commit()

    # Login to get token
    resp = client.post('/api/auth/login', json={
        'email': 'admin@example.com',
        'password': 'Admin123!'
    })
    assert resp.status_code == 200
    access_token = resp.json['access_token']

    # Use Bearer token to access protected route
    resp = client.get('/api/auth/me', headers={
        'Authorization': f'Bearer {access_token}'
    })

    assert resp.status_code == 200
    data = resp.json
    assert data['user']['email'] == 'admin@example.com'


def test_no_token_returns_401(client):
    """Protected routes return 401 without Bearer token"""
    resp = client.get('/api/auth/me')
    assert resp.status_code == 401


def test_invalid_token_returns_401(client):
    """Invalid Bearer token returns 401"""
    resp = client.get('/api/auth/me', headers={
        'Authorization': 'Bearer invalid_token_here'
    })
    assert resp.status_code == 401


def test_refresh_token_returns_new_tokens_no_cookies(client, db):
    """Refresh returns new tokens in JSON, not cookies"""
    # Create site and user
    site = Site(name="Test Site", timezone="Asia/Karachi")
    db.session.add(site)
    db.session.flush()

    user = User(
        site_id=site.id,
        name="Test User",
        email="test@example.com",
        phone="+1234567890",
        role=UserRole.guard,
        status=UserStatus.approved
    )
    user.set_password("Password123!")
    db.session.add(user)
    db.session.commit()

    # Login
    login_resp = client.post('/api/auth/login', json={
        'email': 'test@example.com',
        'password': 'Password123!'
    })
    refresh_token = login_resp.json['refresh_token']

    # Refresh
    resp = client.post('/api/auth/refresh', headers={
        'Authorization': f'Bearer {refresh_token}'
    })

    assert resp.status_code == 200
    data = resp.json
    assert 'access_token' in data
    assert 'refresh_token' in data

    # Verify NO cookies were set
    cookies = resp.headers.getlist('Set-Cookie')
    assert len(cookies) == 0, "Refresh should not set cookies"


def test_logout_revokes_refresh_token(client, db):
    """Logout revokes the refresh token"""
    # Create site and user
    site = Site(name="Test Site", timezone="Asia/Karachi")
    db.session.add(site)
    db.session.flush()

    user = User(
        site_id=site.id,
        name="Test User",
        email="test@example.com",
        phone="+1234567890",
        role=UserRole.guard,
        status=UserStatus.approved
    )
    user.set_password("Password123!")
    db.session.add(user)
    db.session.commit()

    # Login
    login_resp = client.post('/api/auth/login', json={
        'email': 'test@example.com',
        'password': 'Password123!'
    })
    refresh_token = login_resp.json['refresh_token']

    # Logout
    logout_resp = client.post('/api/auth/logout', headers={
        'Authorization': f'Bearer {refresh_token}'
    })
    assert logout_resp.status_code == 200

    # Try to use the refresh token after logout
    refresh_resp = client.post('/api/auth/refresh', headers={
        'Authorization': f'Bearer {refresh_token}'
    })
    assert refresh_resp.status_code == 401


def test_first_user_admin_requires_env_var(client, db, app, monkeypatch):
    """First user becomes admin only when ALLOW_FIRST_ADMIN_SIGNUP=true"""
    # Create site
    site = Site(name="Test Site", timezone="Asia/Karachi")
    db.session.add(site)
    db.session.commit()

    # The flag is read into app.config at startup, so override the config value
    # (monkeypatch restores it afterwards so other tests are not affected)
    monkeypatch.setitem(app.config, "ALLOW_FIRST_ADMIN_SIGNUP", False)

    # Register first user
    resp = client.post('/api/auth/register', json={
        'name': 'First User',
        'email': 'first@example.com',
        'password': 'Password123!',
        'phone': '+1234567890'
    })

    assert resp.status_code == 201
    data = resp.json

    # First user should be pending guard, not auto-approved admin
    assert data['user']['role'] == 'guard'
    assert data['user']['status'] == 'pending'
    assert 'access_token' not in data  # Not approved = no token
    assert data['message'] == 'Account pending approval'


def test_first_user_admin_with_env_var_true(client, db, app, monkeypatch):
    """First user becomes admin when ALLOW_FIRST_ADMIN_SIGNUP=true"""
    # Set the config flag (restored automatically after the test)
    monkeypatch.setitem(app.config, 'ALLOW_FIRST_ADMIN_SIGNUP', True)

    # Create site
    site = Site(name="Test Site", timezone="Asia/Karachi")
    db.session.add(site)
    db.session.commit()

    # Register first user
    resp = client.post('/api/auth/register', json={
        'name': 'First Admin',
        'email': 'admin@example.com',
        'password': 'Password123!',
        'phone': '+1234567890'
    })

    assert resp.status_code == 201
    data = resp.json

    # First user should be auto-approved admin
    assert data['user']['role'] == 'admin'
    assert data['user']['status'] == 'approved'
    assert 'access_token' in data  # Approved = gets token
