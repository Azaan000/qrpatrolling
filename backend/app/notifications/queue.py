"""
Notification queue processor
Runs in background via APScheduler
Processes pending notifications with retries and backoff
"""
import logging
from datetime import datetime, timedelta
from app.extensions import db
from app.models.notification import Notification, NotificationStatus
from app.notifications.providers import get_provider
import os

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
            access_token = os.getenv('WHATSAPP_TOKEN')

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


def send_notification(site_id: int, event_type: str, message: str,
                     template_params: list = None,
                     round_id: int = None,
                     checkpoint_id: int = None,
                     guard_id: int = None,
                     recipient_phone: str = None,
                     recipient_group: str = None):
    """
    Queue a notification for sending.
    If recipient_phone is None, resolves to all admins with phone numbers for the site.
    Non-blocking - returns immediately.
    """
    try:
        provider_type = os.getenv('WHATSAPP_PROVIDER', 'mock')

        # Resolve recipients if not specified
        if not recipient_phone and not recipient_group:
            from app.models.user import User, UserRole
            admins = User.query.filter_by(site_id=site_id, role=UserRole.admin).all()
            admin_phones = [admin.phone for admin in admins if admin.phone]

            if admin_phones:
                # Send to first admin (or implement multi-send logic)
                recipient_phone = admin_phones[0]
                logger.info(f"Resolved recipient to admin: {recipient_phone}")

        notification = Notification(
            site_id=site_id,
            event_type=event_type,
            message=message,
            template_params=template_params,
            round_id=round_id,
            checkpoint_id=checkpoint_id,
            guard_id=guard_id,
            recipient_phone=recipient_phone,
            recipient_group=recipient_group,
            provider_type=provider_type,
            status=NotificationStatus.pending
        )

        db.session.add(notification)
        db.session.commit()

        logger.info(f"Notification queued: {event_type} for site {site_id}")
        return notification.id

    except Exception as e:
        logger.error(f"Failed to queue notification: {e}")
        return None
