"""
Notification queue processor
Runs in background via APScheduler
Processes pending notifications with retries and backoff
"""
import logging
import os
import threading
from datetime import datetime, timedelta
from flask import current_app
from app.extensions import db
from app.models.notification import Notification, NotificationStatus
from app.notifications.providers import get_provider

logger = logging.getLogger(__name__)


class NotificationQueue:
    """Background queue processor for notifications"""

    def __init__(self):
        self.max_attempts = 3
        self.retry_delays = [60, 300, 900]  # 1 min, 5 min, 15 min

    def process_pending(self):
        """
        Process all pending notifications.
        MUST be called within an active Flask app context (from scheduler job).
        """
        try:
            # Get pending notifications that are ready to retry
            pending = Notification.query.filter(
                Notification.status.in_([NotificationStatus.pending, NotificationStatus.failed]),
                Notification.attempts < self.max_attempts
            ).all()

            logger.info(f"Processing {len(pending)} pending notifications")

            for notification in pending:
                # Check if we should retry based on backoff
                if notification.attempts > 0 and notification.sent_at:
                    delay = self.retry_delays[min(notification.attempts - 1, len(self.retry_delays) - 1)]
                    next_retry = notification.sent_at + timedelta(seconds=delay)
                    if datetime.utcnow() < next_retry:
                        continue

                # Get the provider
                try:
                    provider = self._get_configured_provider()
                    success = provider.send(notification)

                    if success:
                        logger.info(f"Notification {notification.id} sent successfully")
                    else:
                        logger.warning(f"Notification {notification.id} failed")

                except Exception as e:
                    logger.error(f"Error processing notification {notification.id}: {e}")
                    notification.status = NotificationStatus.failed
                    notification.error_message = str(e)[:500]
                    notification.attempts += 1
                    db.session.commit()

        except Exception as e:
            logger.error(f"Queue processing error: {e}")

    def _get_configured_provider(self):
        """Get provider based on environment config"""
        provider_type = os.getenv('WHATSAPP_PROVIDER', 'mock')

        if provider_type == 'mock':
            from app.notifications.providers import MockProvider
            return MockProvider()

        elif provider_type in ['cloud_direct', 'cloud_group']:
            phone_id = os.getenv('WHATSAPP_PHONE_NUMBER_ID')
            access_token = os.getenv('WHATSAPP_ACCESS_TOKEN')

            if provider_type == 'cloud_direct':
                from app.notifications.providers import CloudDirectProvider
                return CloudDirectProvider(phone_id, access_token)
            else:
                group_id = os.getenv('WHATSAPP_GROUP_ID')
                from app.notifications.providers import CloudGroupProvider
                return CloudGroupProvider(phone_id, access_token, group_id)

        else:
            # Fallback to mock
            from app.notifications.providers import MockProvider
            return MockProvider()


# Global queue instance
notification_queue = NotificationQueue()


def format_round_summary(site_id: int, round_id: int, guard_name: str, is_complete: bool) -> str:
    """Build a detailed patrol summary message with scanned/missed checkpoint counts and numbers."""
    from app.models.checkpoint import Checkpoint
    from app.models.scan import Scan

    checkpoints = Checkpoint.query.filter_by(site_id=site_id, active=True).order_by(Checkpoint.order).all()
    scanned_ids = {
        row[0]
        for row in db.session.query(db.func.distinct(Scan.checkpoint_id))
        .filter(Scan.round_id == round_id, Scan.valid == True)
        .all()
    }
    total = len(checkpoints)
    scanned = sum(1 for cp in checkpoints if cp.id in scanned_ids)
    missed = [cp for cp in checkpoints if cp.id not in scanned_ids]

    if is_complete and not missed:
        return f"Patrol ended (Complete) by {guard_name} - {scanned}/{total} checkpoints scanned"

    missed_nums = ", ".join(f"#{cp.order}" for cp in missed) if missed else "none"
    return (
        f"Patrol ended (Incomplete) by {guard_name} - "
        f"{scanned}/{total} scanned, {len(missed)} missed ({missed_nums})"
    )


def _send_async(app, notification_id: int):
    """Send a single queued notification immediately in a background thread."""
    with app.app_context():
        try:
            notification = db.session.get(Notification, notification_id)
            if not notification or notification.status == NotificationStatus.sent:
                return
            provider = notification_queue._get_configured_provider()
            provider.send(notification)
        except Exception as e:
            logger.error(f"Immediate send error for notification {notification_id}: {e}")


def get_site_settings(site_id: int) -> dict:
    """Load parsed JSON settings for a site."""
    import json
    from app.models.site import Site

    site = db.session.get(Site, site_id)
    if site and site.settings_json:
        try:
            parsed = json.loads(site.settings_json)
            if isinstance(parsed, dict):
                return parsed
        except Exception:
            pass
    return {}


def get_site_notification_mode(site_id: int) -> str:
    """Return effective notification mode for a site."""
    settings = get_site_settings(site_id)
    mode = settings.get("notification_mode")
    if mode in ("every_scan", "summary_and_exceptions"):
        return mode
    return os.getenv("NOTIFICATION_MODE", "summary_and_exceptions")


def get_site_round_timing(site_id: int, app_config=None) -> tuple[int, int]:
    """Return (round_window_minutes, round_due_minutes) for a site."""
    cfg = app_config or current_app.config
    default_window = int(cfg.get("ROUND_WINDOW_MINUTES", 15))
    default_due = int(cfg.get("ROUND_DUE_MINUTES", 20))
    settings = get_site_settings(site_id)
    try:
        window_m = int(settings["round_window_minutes"]) if settings.get("round_window_minutes") is not None else default_window
    except (TypeError, ValueError):
        window_m = default_window
    try:
        due_m = int(settings["round_due_minutes"]) if settings.get("round_due_minutes") is not None else default_due
    except (TypeError, ValueError):
        due_m = default_due
    return max(1, window_m), max(1, due_m)


def resolve_site_recipients(site_id: int) -> list:
    """Resolve all unique phone numbers for a site (admins + extra configured recipients)."""
    import json
    from app.models.user import User, UserRole
    from app.models.site import Site

    phones = []
    seen = set()
    settings = get_site_settings(site_id)
    excluded = {
        str(p).strip()
        for p in (settings.get("excluded_notification_phones") or [])
        if str(p).strip()
    }

    def _add(p):
        if p and isinstance(p, str):
            p = p.strip()
            if p and p not in seen and p not in excluded:
                seen.add(p)
                phones.append(p)

    admins = User.query.filter_by(site_id=site_id, role=UserRole.admin).all()
    for admin in admins:
        _add(admin.phone)

    extra = settings.get("extra_notification_phones", "")
    for part in str(extra).split(","):
        _add(part)

    env_extra = os.getenv("NOTIFICATION_RECIPIENTS", "")
    for part in env_extra.split(","):
        _add(part)

    return phones


def send_notification(site_id: int, event_type: str, message: str,
                     template_params: list = None,
                     round_id: int = None,
                     checkpoint_id: int = None,
                     guard_id: int = None,
                     recipient_phone: str = None,
                     recipient_group: str = None,
                     force: bool = False):
    """
    Queue a notification and dispatch it immediately in the background.
    Respects NOTIFICATION_MODE ('summary_and_exceptions' skips routine checkpoint_scanned).
    Sends to all resolved site recipients when recipient_phone/group is omitted.
    """
    try:
        mode = get_site_notification_mode(site_id)
        if not force and mode == 'summary_and_exceptions' and event_type == 'checkpoint_scanned':
            logger.debug(f"Skipping routine checkpoint_scanned notification in {mode} mode")
            return None

        provider_type = os.getenv('WHATSAPP_PROVIDER', 'mock')

        if recipient_group:
            targets = [(None, recipient_group)]
        elif recipient_phone:
            targets = [(recipient_phone, None)]
        else:
            resolved = resolve_site_recipients(site_id)
            targets = [(p, None) for p in resolved] if resolved else [(None, None)]

        first_id = None
        for phone, group in targets:
            notification = Notification(
                site_id=site_id,
                event_type=event_type,
                message=message,
                template_params=template_params,
                round_id=round_id,
                checkpoint_id=checkpoint_id,
                guard_id=guard_id,
                recipient_phone=phone,
                recipient_group=group,
                provider_type=provider_type,
                status=NotificationStatus.pending
            )
            db.session.add(notification)
            db.session.commit()
            if first_id is None:
                first_id = notification.id

            logger.info(f"Notification queued: {event_type} for site {site_id} -> {phone or group}")

            if not current_app.config.get("TESTING"):
                app = current_app._get_current_object()
                threading.Thread(
                    target=_send_async,
                    args=(app, notification.id),
                    daemon=True
                ).start()

        return first_id

    except Exception as e:
        logger.error(f"Failed to queue notification: {e}")
        return None
