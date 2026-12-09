import json
from flask import Blueprint, request, jsonify
from flask_jwt_extended import verify_jwt_in_request, get_jwt_identity
from app.models.notification import Notification, NotificationStatus
from app.models.user import User
from app.extensions import db

notifications_bp = Blueprint("notifications", __name__)


@notifications_bp.route("/notifications", methods=["GET"])
def list_notifications():
    verify_jwt_in_request()
    from app.auth.decorators import require_admin
    require_admin(lambda: None)  # Just role check

    site_id = request.headers.get("X-Site-Id") or 1
    page = request.args.get("page", 1, type=int)
    per_page = request.args.get("per_page", 50, type=int)

    query = Notification.query.filter_by(site_id=site_id).order_by(Notification.created_at.desc())
    total = query.count()
    notifs = query.offset((page-1) * per_page).limit(per_page).all()

    return jsonify({
        "notifications": [n.to_dict() for n in notifs],
        "page": page,
        "per_page": per_page,
        "total": total,
    })


@notifications_bp.route("/notifications/test", methods=["POST"])
def send_test_notification():
    verify_jwt_in_request()
    user_id = int(get_jwt_identity())
    user = User.query.get(user_id)

    if not user or not user.phone:
        return jsonify({"error": "User has no phone number"}), 400

    site_id = user.site_id
    n = Notification(
        site_id=site_id,
        event_type="test",
        recipient_phone=user.phone,
        provider="mock",
        payload_json=json.dumps({"test": True, "message": "Test notification"}),
        status=NotificationStatus.pending,
    )
    db.session.add(n)
    db.session.commit()

    return jsonify({"notification": n.to_dict()})


@notifications_bp.route("/whatsapp/webhook", methods=["GET", "POST"])
def whatsapp_webhook():
    """Receive delivery status webhooks from Meta."""
    from flask import current_app

    # Verify webhook (GET request for verification)
    if request.method == "GET":
        token = request.args.get("hub.verify_token")
        challenge = request.args.get("hub.challenge")

        verify_token = current_app.config.get("WHATSAPP_VERIFY_TOKEN", "verify-token")

        if token == verify_token:
            return challenge, 200
        return jsonify({"error": "Verification failed"}), 403

    # Handle delivery status (POST)
    data = request.get_json(silent=True) or {}
    entries = data.get("entry", [])

    for entry in entries:
        for change in entry.get("changes", []):
            value = change.get("value", {})
            for msg in value.get("messages", []):
                msg_id = msg.get("id")
                if msg_id:
                    notif = Notification.query.filter_by(provider_message_id=msg_id).first()
                    if notif:
                        status = value.get("status")
                        if status in ("delivered", "read"):
                            notif.status = NotificationStatus.sent
                            db.session.commit()

    return jsonify({"status": "ok"}), 200