from datetime import datetime, timedelta
from app.extensions import db
from app.models.notification import Notification, NotificationStatus
from app.notifications.mock_provider import MockProvider
from app.notifications.cloud_direct import CloudDirectProvider
from app.notifications.cloud_group import CloudGroupProvider


def process_notification_queue():
    """APScheduler job: send pending notifications with retry backoff."""
    from flask import current_app

    pending = Notification.query.filter(
        Notification.status == NotificationStatus.pending,
        Notification.attempts < 3,
    ).filter(
        (Notification.next_retry_at == None) | (Notification.next_retry_at <= datetime.utcnow())
    ).limit(10).all()

    for n in pending:
        n.attempts += 1

        provider_name = n.provider
        if provider_name == "mock":
            provider = MockProvider()
        elif provider_name == "cloud_direct":
            provider = CloudDirectProvider()
        elif provider_name == "cloud_group":
            provider = CloudGroupProvider()
        else:
            provider = MockProvider()

        try:
            payload = {"event_type": n.event_type, **eval(n.payload_json)}
        except Exception:
            payload = {"event_type": n.event_type}

        result = provider.send(n.event_type, [n.recipient_phone], payload)

        if result.get("status") == "sent":
            n.status = NotificationStatus.sent
            n.sent_at = datetime.utcnow()
            n.provider_message_id = result.get("message_id")
        else:
            n.error = result.get("error", "Unknown error")
            # Backoff: 2 min after first fail, 10 min after second
            delay = 2 if n.attempts < 2 else 10
            n.next_retry_at = datetime.utcnow() + timedelta(minutes=delay)

    db.session.commit()