from app.notifications.mock_provider import BaseProvider


class CloudDirectProvider(BaseProvider):
    """WhatsApp Cloud API — template messages to admin phones."""

    def __init__(self):
        from flask import current_app
        self.phone_number_id = current_app.config.get("WHATSAPP_PHONE_NUMBER_ID", "")
        self.access_token = current_app.config.get("WHATSAPP_TOKEN", "")

    def send(self, event: str, recipients: list[str], payload: dict) -> dict:
        import requests
        if not self.phone_number_id or not self.access_token:
            return {"status": "error", "error": "Missing WHATSAPP_PHONE_NUMBER_ID or WHATSAPP_TOKEN"}

        # Map event to template name
        template_map = {
            "round_started": "round_started",
            "checkpoint_scanned": "checkpoint_scanned",
            "round_complete": "round_complete",
            "round_incomplete": "round_incomplete",
            "round_missed": "round_missed",
            "round_overdue": "round_overdue",
            "round_takeover": "round_takeover",
            "rejected_scan": "rejected_scan",
        }
        template_name = template_map.get(event, "round_started")

        # Build template components (simplified — real impl needs Meta template setup)
        url = f"https://graph.facebook.com/v18.0/{self.phone_number_id}/messages"
        headers = {
            "Authorization": f"Bearer {self.access_token}",
            "Content-Type": "application/json",
        }
        body = {
            "messaging_product": "whatsapp",
            "to": recipients[0],  # TODO: loop over all
            "type": "template",
            "template": {
                "name": template_name,
                "language": {"code": "en_US"},
                "components": [
                    {
                        "type": "body",
                        "parameters": [
                            {"type": "text", "parameter_name": "1", "text": payload.get("guard_name", "Guard")},
                            {"type": "text", "parameter_name": "2", "text": payload.get("round_id", "")},
                        ],
                    }
                ],
            },
        }

        try:
            resp = requests.post(url, json=body, headers=headers, timeout=10)
            data = resp.json()
            if resp.status_code >= 200 and resp.status_code < 300:
                msg_id = data.get("messages", [{}])[0].get("id", "")
                return {"status": "sent", "message_id": msg_id}
            else:
                return {"status": "error", "error": data.get("error", {}).get("message", "Unknown")}
        except Exception as e:
            return {"status": "error", "error": str(e)}