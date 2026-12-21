"""
WhatsApp notification provider abstraction (outbound-only Meta Cloud API v21.0)
Supports: mock, cloud_direct, cloud_group
"""
from abc import ABC, abstractmethod
from typing import Dict, Optional
import logging
from datetime import datetime
import requests
from app.extensions import db
from app.models.notification import Notification, NotificationStatus

logger = logging.getLogger(__name__)

GRAPH_API_VERSION = "v21.0"

TEMPLATE_MAP = {
    'round_started': 'round_started',
    'checkpoint_scanned': 'checkpoint_scan',
    'round_completed': 'round_complete',
    'round_incomplete': 'round_incomplete',
    'round_missed': 'round_missed',
    'round_overdue': 'round_overdue',
    'guard_takeover': 'guard_takeover',
    'scan_rejected': 'scan_rejected',
}


class NotificationProvider(ABC):
    """Base provider interface"""

    @abstractmethod
    def send(self, notification: Notification) -> bool:
        """Send notification, return success status"""
        pass

    @abstractmethod
    def get_name(self) -> str:
        """Provider name"""
        pass


class MockProvider(NotificationProvider):
    """Mock provider - logs to database and console only"""

    def get_name(self) -> str:
        return "mock"

    def send(self, notification: Notification) -> bool:
        """Log notification without sending"""
        try:
            logger.info(f"[MOCK WHATSAPP] {notification.event_type}: {notification.message}")
            logger.info(f"  Recipient: {notification.recipient_phone or notification.recipient_group}")

            notification.status = NotificationStatus.sent
            notification.sent_at = datetime.utcnow()
            notification.attempts += 1
            db.session.commit()

            return True
        except Exception as e:
            logger.error(f"Mock provider error: {e}")
            notification.status = NotificationStatus.failed
            notification.error_message = str(e)
            notification.attempts += 1
            db.session.commit()
            return False


class _MetaCloudProviderBase(NotificationProvider):
    """Shared outbound-only Meta WhatsApp Cloud API v21.0 client."""

    def __init__(self, phone_id: str, access_token: str):
        self.phone_id = phone_id
        self.access_token = access_token
        self.base_url = f"https://graph.facebook.com/{GRAPH_API_VERSION}/{phone_id}/messages"

    def _get_template_name(self, event_type) -> str:
        """Map event types to approved WhatsApp template names."""
        event_key = event_type.value if hasattr(event_type, "value") else str(event_type)
        return TEMPLATE_MAP.get(event_key, 'general_alert')

    def _build_template_payload(self, to: str, notification: Notification) -> Dict:
        """Build approved WhatsApp template payload (type: template)."""
        payload = {
            "messaging_product": "whatsapp",
            "to": to,
            "type": "template",
            "template": {
                "name": self._get_template_name(notification.event_type),
                "language": {"code": "en"},
            },
        }
        if notification.template_params:
            payload["template"]["components"] = [{
                "type": "body",
                "parameters": [
                    {"type": "text", "text": str(val)}
                    for val in notification.template_params
                ],
            }]
        return payload

    @staticmethod
    def _extract_error_message(response: requests.Response) -> str:
        """Extract Meta JSON error message, falling back to raw response text."""
        try:
            err_json = response.json()
            if isinstance(err_json, dict) and isinstance(err_json.get("error"), dict):
                msg = err_json["error"].get("message")
                if msg:
                    return str(msg)
        except ValueError:
            pass
        return response.text or "Unknown error"

    def _post_message(self, notification: Notification, to: str) -> bool:
        """POST template payload to Meta Graph API and log SENT/FAILED from immediate HTTP response."""
        payload = self._build_template_payload(to, notification)
        headers = {
            "Authorization": f"Bearer {self.access_token}",
            "Content-Type": "application/json",
        }

        try:
            response = requests.post(
                self.base_url,
                json=payload,
                headers=headers,
                timeout=10,
            )

            if response.status_code == 200:
                result = response.json()
                messages = result.get("messages") or []
                message_id = messages[0].get("id") if messages else None
                notification.status = NotificationStatus.sent
                notification.sent_at = datetime.utcnow()
                notification.provider_message_id = message_id
                notification.error_message = None
                notification.attempts += 1
                db.session.commit()
                logger.info(
                    "WhatsApp status=SENT to=%s message_id=%s",
                    to,
                    message_id,
                )
                return True

            error_msg = self._extract_error_message(response)
            notification.status = NotificationStatus.failed
            notification.error_message = f"HTTP {response.status_code}: {error_msg}"[:500]
            notification.attempts += 1
            db.session.commit()
            logger.error(
                "WhatsApp status=FAILED status_code=%s error=%s",
                response.status_code,
                error_msg,
            )
            return False

        except Exception as e:
            logger.error("WhatsApp status=FAILED error=%s", e)
            notification.status = NotificationStatus.failed
            notification.error_message = str(e)[:500]
            notification.attempts += 1
            db.session.commit()
            return False


class CloudDirectProvider(_MetaCloudProviderBase):
    """WhatsApp Cloud API - send outbound template messages to individual phone numbers."""

    def get_name(self) -> str:
        return "cloud_direct"

    def send(self, notification: Notification) -> bool:
        """Send via WhatsApp Cloud API"""
        if not notification.recipient_phone:
            logger.error("CloudDirect requires recipient_phone")
            return False
        return self._post_message(notification, notification.recipient_phone)


class CloudGroupProvider(_MetaCloudProviderBase):
    """WhatsApp Cloud API - send outbound template messages to a group."""

    def __init__(self, phone_id: str, access_token: str, group_id: Optional[str] = None):
        super().__init__(phone_id, access_token)
        self.group_id = group_id

    def get_name(self) -> str:
        return "cloud_group"

    def send(self, notification: Notification) -> bool:
        """Send to WhatsApp group"""
        target_group = notification.recipient_group or self.group_id
        if not target_group:
            logger.error("CloudGroup requires recipient_group or configured group_id")
            return False
        return self._post_message(notification, target_group)


def get_provider(provider_type: str, **kwargs) -> NotificationProvider:
    """Factory to get the configured provider"""

    if provider_type == "mock":
        return MockProvider()

    elif provider_type == "cloud_direct":
        phone_id = kwargs.get('phone_id')
        access_token = kwargs.get('access_token')
        if not phone_id or not access_token:
            raise ValueError("cloud_direct requires phone_id and access_token")
        return CloudDirectProvider(phone_id, access_token)

    elif provider_type == "cloud_group":
        phone_id = kwargs.get('phone_id')
        access_token = kwargs.get('access_token')
        group_id = kwargs.get('group_id')
        if not phone_id or not access_token:
            raise ValueError("cloud_group requires phone_id and access_token")
        return CloudGroupProvider(phone_id, access_token, group_id)

    else:
        raise ValueError(f"Unknown provider type: {provider_type}")
