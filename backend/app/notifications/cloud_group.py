from app.notifications.mock_provider import BaseProvider


class CloudGroupProvider(BaseProvider):
    """WhatsApp Groups API — stub implementation.

    Requires:
    - Official Business Account (OBA)
    - A group JID created via API
    - Members joined via invite link

    Implementation notes (see README for full setup):
    1. Create group: POST /{phone-number-id}/messages with
       {"messaging_product":"whatsapp","type":"group","group":{"name":"..."}}
    2. Store the returned group JID
    3. Get invite link: GET /{group-id}/messages
    4. Send to group: POST to group JID with template message
    """

    def send(self, event: str, recipients: list[str], payload: dict) -> dict:
        # Stub — not implemented yet
        raise NotImplementedError(
            "CloudGroupProvider is not yet implemented. "
            "See README for WhatsApp Groups API setup instructions."
        )