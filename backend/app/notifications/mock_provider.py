import logging

logger = logging.getLogger(__name__)


class MockProvider:
    """Logs messages to console and DB; no external calls."""

    def send(self, event: str, recipients: list[str], payload: dict) -> dict:
        logger.info(f"[MOCK WA] event={event} recipients={recipients} payload={payload}")
        return {"status": "sent", "message_id": f"mock-{hash(str(payload)) % 100000}"}


class BaseProvider:
    def send(self, event: str, recipients: list[str], payload: dict) -> dict:
        raise NotImplementedError