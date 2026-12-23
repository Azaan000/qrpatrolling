"""Tests for outbound-only Meta WhatsApp Cloud API v21.0 integration."""
import logging
from unittest.mock import MagicMock, patch

from app.models.notification import Notification, NotificationEventType, NotificationStatus
from app.notifications.providers import CloudDirectProvider
from app.notifications.queue import NotificationQueue


def _make_notification(db, site_id, event_type=NotificationEventType.checkpoint_scanned):
    notif = Notification(
        site_id=site_id,
        event_type=event_type,
        message="Checkpoint Gate A scanned by Guard 1",
        template_params=["Gate A", "Lobby", "Guard 1", "19:00", "Round 1"],
        recipient_phone="+923001234567",
        provider_type="cloud_direct",
        status=NotificationStatus.pending,
    )
    db.session.add(notif)
    db.session.commit()
    return notif


def test_cloud_direct_sends_template_to_v21_endpoint_and_logs_sent(db, seed_site, caplog):
    notif = _make_notification(db, seed_site.id)
    provider = CloudDirectProvider(phone_id="1528365483695538", access_token="test-access-token")

    mock_response = MagicMock()
    mock_response.status_code = 200
    mock_response.json.return_value = {"messages": [{"id": "wamid.HBgNOTIzMDAxMjM0NTY3"}]}

    with caplog.at_level(logging.INFO):
        with patch("app.notifications.providers.requests.post", return_value=mock_response) as mock_post:
            ok = provider.send(notif)

    assert ok is True
    mock_post.assert_called_once()
    call_args, call_kwargs = mock_post.call_args
    assert call_args[0] == "https://graph.facebook.com/v21.0/1528365483695538/messages"
    assert call_kwargs["headers"]["Authorization"] == "Bearer test-access-token"
    assert call_kwargs["json"]["type"] == "template"
    assert call_kwargs["json"]["template"]["name"] == "checkpoint_scan"
    assert call_kwargs["json"]["template"]["components"][0]["parameters"][0]["text"] == "Gate A"

    assert notif.status == NotificationStatus.sent
    assert notif.provider_message_id == "wamid.HBgNOTIzMDAxMjM0NTY3"
    assert notif.error_message is None
    assert notif.attempts == 1
    assert "SENT" in caplog.text
    assert "wamid.HBgNOTIzMDAxMjM0NTY3" in caplog.text


def test_cloud_direct_logs_failed_with_status_code_and_meta_error(db, seed_site, caplog):
    notif = _make_notification(db, seed_site.id)
    provider = CloudDirectProvider(phone_id="1528365483695538", access_token="bad-token")

    mock_response = MagicMock()
    mock_response.status_code = 401
    mock_response.text = '{"error":{"message":"Invalid OAuth access token."}}'
    mock_response.json.return_value = {
        "error": {
            "message": "Invalid OAuth access token.",
            "type": "OAuthException",
            "code": 190,
        }
    }

    with caplog.at_level(logging.ERROR):
        with patch("app.notifications.providers.requests.post", return_value=mock_response):
            ok = provider.send(notif)

    assert ok is False
    assert notif.status == NotificationStatus.failed
    assert notif.attempts == 1
    assert "401" in notif.error_message
    assert "Invalid OAuth access token." in notif.error_message
    assert "FAILED" in caplog.text
    assert "401" in caplog.text
    assert "Invalid OAuth access token." in caplog.text


def test_queue_uses_whatsapp_access_token_and_phone_number_id(monkeypatch):
    monkeypatch.setenv("WHATSAPP_PROVIDER", "cloud_direct")
    monkeypatch.setenv("WHATSAPP_PHONE_NUMBER_ID", "1528365483695538")
    monkeypatch.setenv("WHATSAPP_ACCESS_TOKEN", "perm-sys-user-token")

    queue = NotificationQueue()
    provider = queue._get_configured_provider()

    assert isinstance(provider, CloudDirectProvider)
    assert provider.phone_id == "1528365483695538"
    assert provider.access_token == "perm-sys-user-token"
    assert provider.base_url == "https://graph.facebook.com/v21.0/1528365483695538/messages"


def test_webhook_routes_removed(client):
    get_resp = client.get("/api/notifications/webhook?hub.mode=subscribe&hub.verify_token=any&hub.challenge=123")
    post_resp = client.post("/api/notifications/webhook", json={"statuses": []})
    assert get_resp.status_code == 404
    assert post_resp.status_code == 404


def test_other_events_use_general_alert_with_message_param(db, seed_site):
    notif = Notification(
        site_id=seed_site.id,
        event_type=NotificationEventType.round_incomplete,
        message="Patrol ended (Incomplete) by Guard 1 - 2/5 scanned",
        recipient_phone="+923001234567",
        provider_type="cloud_direct",
        status=NotificationStatus.pending,
    )
    db.session.add(notif)
    db.session.commit()

    provider = CloudDirectProvider(phone_id="1528365483695538", access_token="test-access-token")
    mock_response = MagicMock()
    mock_response.status_code = 200
    mock_response.json.return_value = {"messages": [{"id": "wamid.general123"}]}

    with patch("app.notifications.providers.requests.post", return_value=mock_response) as mock_post:
        ok = provider.send(notif)

    assert ok is True
    _, call_kwargs = mock_post.call_args
    assert call_kwargs["json"]["template"]["name"] == "general_alert"
    assert call_kwargs["json"]["template"]["components"] == [{
        "type": "body",
        "parameters": [{"type": "text", "text": "Patrol ended (Incomplete) by Guard 1 - 2/5 scanned"}],
    }]


def test_queue_processes_incident_and_shift_event_types(db, seed_site, monkeypatch):
    monkeypatch.setenv("WHATSAPP_PROVIDER", "mock")
    for evt in ("incident_reported", "shift_no_show", "shift_summary", "gps_out_of_range"):
        db.session.add(Notification(
            site_id=seed_site.id,
            event_type=NotificationEventType(evt),
            message=f"Test {evt}",
            recipient_phone="+923001234567",
            provider_type="mock",
            status=NotificationStatus.pending,
        ))
    db.session.commit()

    NotificationQueue().process_pending()

    rows = Notification.query.filter_by(site_id=seed_site.id).all()
    assert len(rows) == 4
    assert all(r.status == NotificationStatus.sent for r in rows)
