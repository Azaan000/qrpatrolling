"""
Tests for auth endpoints: register, login, refresh, logout, role enforcement.
"""
import pytest


def test_first_user_becomes_admin(client, app, monkeypatch):
    # Set ALLOW_FIRST_ADMIN_SIGNUP to true for this test (restored afterwards)
    monkeypatch.setitem(app.config, 'ALLOW_FIRST_ADMIN_SIGNUP', True)

    resp = client.post("/api/auth/register", json={
        "name": "First User",
        "email": "first@test.com",
        "password": "Password1!",
        "phone": "+1000000000",
    })
    assert resp.status_code == 201
    data = resp.get_json()
    assert data["user"]["role"] == "admin"
    assert data["user"]["status"] == "approved"
    assert "access_token" in data


def test_subsequent_user_is_pending_guard(client, app, seed_site, seed_admin):
    resp = client.post("/api/auth/register", json={
        "name": "Guard Reg",
        "email": "guard_new@test.com",
        "password": "Password1!",
        "phone": "+1000000001",
    })
    assert resp.status_code == 201
    data = resp.get_json()
    assert data["user"]["role"] == "guard"
    assert data["user"]["status"] == "pending"
    assert "access_token" not in data


def test_login_success(client, app, seed_site, seed_admin):
    resp = client.post("/api/auth/login", json={
        "email": "admin@test.com",
        "password": "Admin1234!",
    })
    assert resp.status_code == 200, resp.get_json()
    data = resp.get_json()
    assert "access_token" in data
    assert "refresh_token" in data
    assert data["user"]["email"] == "admin@test.com"
    # No cookies - header-only JWT
    set_cookie = resp.headers.get("Set-Cookie", "")
    assert set_cookie == ""


def test_login_wrong_password(client, app, seed_site, seed_admin):
    resp = client.post("/api/auth/login", json={
        "email": "admin@test.com",
        "password": "wrongpassword",
    })
    assert resp.status_code == 401


def test_login_nonexistent_user(client, app, seed_site):
    resp = client.post("/api/auth/login", json={
        "email": "nobody@test.com",
        "password": "Password1!",
    })
    assert resp.status_code == 401


def test_me_requires_auth(client):
    resp = client.get("/api/auth/me")
    assert resp.status_code == 401


def test_me_returns_user(client, app, seed_site, seed_admin):
    login = client.post("/api/auth/login", json={
        "email": "admin@test.com",
        "password": "Admin1234!",
    })
    assert login.status_code == 200, login.get_json()
    token = login.get_json()["access_token"]
    resp = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert resp.status_code == 200
    assert resp.get_json()["user"]["email"] == "admin@test.com"


def test_guard_cannot_access_admin_route(client, app, seed_site, seed_guard):
    login = client.post("/api/auth/login", json={
        "email": "guard1@test.com",
        "password": "Guard1234!",
    })
    assert login.status_code == 200, login.get_json()
    token = login.get_json()["access_token"]
    resp = client.get(
        "/api/admin/guards",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 403


def test_logout_clears_cookie(client, app, seed_site, seed_admin):
    login = client.post("/api/auth/login", json={
        "email": "admin@test.com",
        "password": "Admin1234!",
    })
    assert login.status_code == 200
    refresh_token = login.get_json()["refresh_token"]

    # Logout with refresh token in header
    resp = client.post("/api/auth/logout", headers={
        "Authorization": f"Bearer {refresh_token}"
    })
    assert resp.status_code == 200

    # Try to use refresh token after logout - should fail
    refresh_resp = client.post("/api/auth/refresh", headers={
        "Authorization": f"Bearer {refresh_token}"
    })
    assert refresh_resp.status_code == 401


def test_role_enforcement_admin_can_access_guards(client, app, seed_site, seed_admin):
    login = client.post("/api/auth/login", json={
        "email": "admin@test.com",
        "password": "Admin1234!",
    })
    token = login.get_json()["access_token"]
    resp = client.get(
        "/api/admin/guards",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 200
