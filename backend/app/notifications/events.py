import json
from app.extensions import db
from app.models.notification import Notification, NotificationStatus
from app.models.user import User, UserRole


def get_provider():
    from flask import current_app
    prov = current_app.config.get("WHATSAPP_PROVIDER", "mock")
    if prov == "mock":
        from app.notifications.mock_provider import MockProvider
        return MockProvider()
    elif prov == "cloud_direct":
        from app.notifications.cloud_direct import CloudDirectProvider
        return CloudDirectProvider()
    elif prov == "cloud_group":
        from app.notifications.cloud_group import CloudGroupProvider
        return CloudGroupProvider()
    else:
        from app.notifications.mock_provider import MockProvider
        return MockProvider()


def enqueue_event(event_type: str, guard: User | None, round_obj=None, scan=None):
    """Add a notification to the queue based on an event."""
    from flask import current_app

    # Determine recipients (all admins for now)
    admins = User.query.filter_by(site_id=guard.site_id if guard else 1, role=UserRole.admin).all()
    if not admins:
        return

    provider = current_app.config.get("WHATSAPP_PROVIDER", "mock")
    notification_mode = "every_scan"  # TODO: load from site settings

    # Build payload
    payload = {
        "event_type": event_type,
    }
    if guard:
        payload["guard_name"] = guard.name
    if round_obj:
        payload["round_id"] = round_obj.id
        payload["scheduled_for"] = round_obj.scheduled_for.isoformat() if round_obj.scheduled_for else None
        payload["round_status"] = round_obj.status.value
    if scan:
        payload["checkpoint_id"] = scan.checkpoint_id
        payload["scan_time"] = scan.server_time.isoformat() if scan.server_time else None

    # Decide if we should send based on mode
    should_send = True
    if notification_mode == "summary_and_exceptions":
        # Only send on: complete, incomplete, missed, overdue, takeover, rejected
        if event_type not in [
            "round_complete", "round_incomplete", "round_missed",
            "round_overdue", "round_takeover", "rejected_scan",
        ]:
            should_send = False

    if not should_send:
        return

    for admin in admins:
        n = Notification(
            site_id=guard.site_id if guard else admin.site_id,
            event_type=event_type,
            recipient_phone=admin.phone,
            provider=provider,
            payload_json=json.dumps(payload),
            status=NotificationStatus.pending,
        )
        db.session.add(n)
    db.session.commit()