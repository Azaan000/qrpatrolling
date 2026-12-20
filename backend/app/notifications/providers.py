"""
WhatsApp notification provider abstraction
Supports: mock, cloud_direct, cloud_group
"""
from abc import ABC, abstractmethod
from typing import Dict, List, Optional
import logging
import os
from datetime import datetime
import requests
from app.extensions import db
from app.models.notification import Notification, NotificationStatus

logger = logging.getLogger(__name__)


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
            # Just log it
            logger.info(f"[MOCK WHATSAPP] {notification.event_type}: {notification.message}")
            logger.info(f"  Recipient: {notification.recipient_phone or notification.recipient_group}")

            # Mark as sent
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


class CloudDirectProvider(NotificationProvider):
    """WhatsApp Cloud API - send to individual phone numbers"""

    def __init__(self, phone_id: str, access_token: str, template_namespace: str = None):
        self.phone_id = phone_id
        self.access_token = access_token
        self.template_namespace = template_namespace
        graph_version = os.getenv("WHATSAPP_GRAPH_VERSION", "v25.0")
        self.base_url = f"https://graph.facebook.com/{graph_version}/{phone_id}/messages"

    def get_name(self) -> str:
        return "cloud_direct"

    def _build_payload(self, notification: Notification) -> Dict:
        """Build WhatsApp Cloud API request payload (text mode, test template, or production template)."""
        if os.getenv("WHATSAPP_USE_TEXT", "false").lower() == "true":
            return {
                "messaging_product": "whatsapp",
                "to": notification.recipient_phone,
                "type": "text",
                "text": {"body": notification.message or ""},
            }

        test_template = os.getenv("WHATSAPP_TEST_TEMPLATE", "").strip()
        if test_template:
            return {
                "messaging_product": "whatsapp",
                "to": notification.recipient_phone,
                "type": "template",
                "template": {
                    "name": test_template,
                    "language": {"code": "en_US"},
                },
            }

        payload = {
            "messaging_product": "whatsapp",
            "to": notification.recipient_phone,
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

    def send(self, notification: Notification) -> bool:
        """Send via WhatsApp Cloud API"""
        if not notification.recipient_phone:
            logger.error("CloudDirect requires recipient_phone")
            return False

        try:
            payload = self._build_payload(notification)

            headers = {
                "Authorization": f"Bearer {self.access_token}",
                "Content-Type": "application/json"
            }

            response = requests.post(
                self.base_url,
                json=payload,
                headers=headers,
                timeout=10
            )

            if response.status_code == 200:
                result = response.json()
                notification.status = NotificationStatus.sent
                notification.sent_at = datetime.utcnow()
                notification.provider_message_id = result.get('messages', [{}])[0].get('id')
                notification.attempts += 1
                db.session.commit()
                logger.info(f"WhatsApp sent to {notification.recipient_phone}: {notification.provider_message_id}")
                return True
            else:
                raise Exception(f"WhatsApp API error: {response.status_code} - {response.text}")

        except Exception as e:
            logger.error(f"CloudDirect send error: {e}")
            notification.status = NotificationStatus.failed
            notification.error_message = str(e)[:500]
            notification.attempts += 1
            db.session.commit()
            return False

    def _get_template_name(self, event_type: str) -> str:
        """Map event types to WhatsApp template names"""
        template_map = {
            'round_started': 'round_started',
            'checkpoint_scanned': 'checkpoint_scan',
            'round_completed': 'round_complete',
            'round_incomplete': 'round_incomplete',
            'round_missed': 'round_missed',
            'round_overdue': 'round_overdue',
            'guard_takeover': 'guard_takeover',
            'scan_rejected': 'scan_rejected'
        }
        return template_map.get(event_type, 'general_alert')


class CloudGroupProvider(NotificationProvider):
    """WhatsApp Groups API - send to a group"""

    def __init__(self, phone_id: str, access_token: str, group_id: Optional[str] = None):
        self.phone_id = phone_id
        self.access_token = access_token
        self.group_id = group_id
        graph_version = os.getenv("WHATSAPP_GRAPH_VERSION", "v25.0")
        self.base_url = f"https://graph.facebook.com/{graph_version}/{phone_id}/messages"

    def get_name(self) -> str:
        return "cloud_group"

    def send(self, notification: Notification) -> bool:
        """Send to WhatsApp group"""
        target_group = notification.recipient_group or self.group_id

        if not target_group:
            logger.error("CloudGroup requires recipient_group or configured group_id")
            return False

        try:
            payload = {
                "messaging_product": "whatsapp",
                "to": target_group,
                "type": "template",
                "template": {
                    "name": self._get_template_name(notification.event_type),
                    "language": {"code": "en"}
                }
            }

            if notification.template_params:
                payload["template"]["components"] = [{
                    "type": "body",
                    "parameters": [
                        {"type": "text", "text": str(val)}
                        for val in notification.template_params
                    ]
                }]

            headers = {
                "Authorization": f"Bearer {self.access_token}",
                "Content-Type": "application/json"
            }

            response = requests.post(
                self.base_url,
                json=payload,
                headers=headers,
                timeout=10
            )

            if response.status_code == 200:
                result = response.json()
                notification.status = NotificationStatus.sent
                notification.sent_at = datetime.utcnow()
                notification.provider_message_id = result.get('messages', [{}])[0].get('id')
                notification.attempts += 1
                db.session.commit()
                logger.info(f"WhatsApp sent to group {target_group}: {notification.provider_message_id}")
                return True
            else:
                raise Exception(f"WhatsApp API error: {response.status_code} - {response.text}")

        except Exception as e:
            logger.error(f"CloudGroup send error: {e}")
            notification.status = NotificationStatus.failed
            notification.error_message = str(e)[:500]
            notification.attempts += 1
            db.session.commit()
            return False

    def _get_template_name(self, event_type: str) -> str:
        """Map event types to WhatsApp template names"""
        template_map = {
            'round_started': 'round_started',
            'checkpoint_scanned': 'checkpoint_scan',
            'round_completed': 'round_complete',
            'round_incomplete': 'round_incomplete',
            'round_missed': 'round_missed',
            'round_overdue': 'round_overdue',
            'guard_takeover': 'guard_takeover',
            'scan_rejected': 'scan_rejected'
        }
        return template_map.get(event_type, 'general_alert')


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
