from flask import Blueprint, request, jsonify
from flask_jwt_extended import verify_jwt_in_request
from app.auth.decorators import get_current_user
from app.models.user import UserRole
from app.models.notification import Notification
from app.notifications.queue import send_notification
from app.extensions import db
import os

notifications_bp = Blueprint('notifications', __name__)


@notifications_bp.route('/notifications', methods=['GET'])
def list_notifications():
    """List notifications with filters"""
    try:
        verify_jwt_in_request()
    except Exception:
        return jsonify({"error": "Authentication required"}), 401

    user = get_current_user()
    if not user or user.role != UserRole.admin:
        return jsonify({"error": "Admin access required"}), 403

    # Filters
    status = request.args.get('status')
    event_type = request.args.get('event_type')
    limit = min(int(request.args.get('limit', 50)), 200)

    query = Notification.query.filter_by(site_id=user.site_id)

    if status:
        query = query.filter(Notification.status == status)
    if event_type:
        query = query.filter(Notification.event_type == event_type)

    notifications = query.order_by(Notification.created_at.desc()).limit(limit).all()

    return jsonify({
        'notifications': [n.to_dict() for n in notifications],
        'count': len(notifications)
    })


@notifications_bp.route('/notifications/settings', methods=['GET'])
def get_notification_settings():
    """Get current notification settings"""
    try:
        verify_jwt_in_request()
    except Exception:
        return jsonify({"error": "Authentication required"}), 401

    user = get_current_user()
    if not user or user.role != UserRole.admin:
        return jsonify({"error": "Admin access required"}), 403

    import json
    from app.models.site import Site
    from app.notifications.queue import resolve_site_recipients, get_site_notification_mode, get_site_round_timing

    site = db.session.get(Site, user.site_id)
    site_settings = {}
    if site and site.settings_json:
        try:
            site_settings = json.loads(site.settings_json)
        except Exception:
            site_settings = {}

    round_window_minutes, round_due_minutes = get_site_round_timing(user.site_id)

    return jsonify({
        'provider': os.getenv('WHATSAPP_PROVIDER', 'mock'),
        'mode': get_site_notification_mode(user.site_id),
        'phone_id_configured': bool(os.getenv('WHATSAPP_PHONE_NUMBER_ID')),
        'group_id_configured': bool(os.getenv('WHATSAPP_GROUP_ID')),
        'available_providers': ['mock', 'cloud_direct', 'cloud_group'],
        'available_modes': ['every_scan', 'summary_and_exceptions'],
        'extra_notification_phones': site_settings.get('extra_notification_phones', ''),
        'resolved_recipients': resolve_site_recipients(user.site_id),
        'round_window_minutes': round_window_minutes,
        'round_due_minutes': round_due_minutes,
        'timezone': site.timezone if site and site.timezone else os.getenv('TZ', 'Asia/Karachi'),
    })


@notifications_bp.route('/notifications/settings', methods=['PUT'])
def update_notification_settings():
    """Update site notification recipients and geofence settings"""
    try:
        verify_jwt_in_request()
    except Exception:
        return jsonify({"error": "Authentication required"}), 401

    user = get_current_user()
    if not user or user.role != UserRole.admin:
        return jsonify({"error": "Admin access required"}), 403

    import json
    from app.models.site import Site
    from app.notifications.queue import resolve_site_recipients, get_site_notification_mode, get_site_round_timing

    data = request.get_json() or {}
    site = db.session.get(Site, user.site_id)
    if not site:
        return jsonify({"error": "Site not found"}), 404

    try:
        settings = json.loads(site.settings_json) if site.settings_json else {}
    except Exception:
        settings = {}

    if 'extra_notification_phones' in data:
        raw_extra = str(data['extra_notification_phones'] or '').strip()
        settings['extra_notification_phones'] = raw_extra
        added_phones = {p.strip() for p in raw_extra.split(',') if p.strip()}
        excluded = [
            p for p in (settings.get('excluded_notification_phones') or [])
            if p not in added_phones
        ]
        settings['excluded_notification_phones'] = excluded
    if 'remove_recipient_phone' in data and data['remove_recipient_phone']:
        target = str(data['remove_recipient_phone']).strip()
        extra_list = [
            p.strip() for p in str(settings.get('extra_notification_phones', '')).split(',')
            if p.strip() and p.strip() != target
        ]
        settings['extra_notification_phones'] = ', '.join(extra_list)
        excluded = list(settings.get('excluded_notification_phones') or [])
        if target and target not in excluded:
            excluded.append(target)
        settings['excluded_notification_phones'] = excluded
    if 'mode' in data and data['mode'] in ('every_scan', 'summary_and_exceptions'):
        settings['notification_mode'] = data['mode']
    if 'round_window_minutes' in data and data['round_window_minutes'] not in (None, ''):
        settings['round_window_minutes'] = max(1, min(240, int(data['round_window_minutes'])))
    if 'round_due_minutes' in data and data['round_due_minutes'] not in (None, ''):
        settings['round_due_minutes'] = max(1, min(480, int(data['round_due_minutes'])))
    if 'timezone' in data and str(data['timezone'] or '').strip():
        site.timezone = str(data['timezone']).strip()

    site.settings_json = json.dumps(settings)
    db.session.commit()

    round_window_minutes, round_due_minutes = get_site_round_timing(user.site_id)

    return jsonify({
        'extra_notification_phones': settings.get('extra_notification_phones', ''),
        'resolved_recipients': resolve_site_recipients(user.site_id),
        'mode': get_site_notification_mode(user.site_id),
        'round_window_minutes': round_window_minutes,
        'round_due_minutes': round_due_minutes,
        'timezone': site.timezone,
    })


@notifications_bp.route('/notifications/test', methods=['POST'])
def send_test_notification():
    """Send a test notification"""
    try:
        verify_jwt_in_request()
    except Exception:
        return jsonify({"error": "Authentication required"}), 401

    user = get_current_user()
    if not user or user.role != UserRole.admin:
        return jsonify({"error": "Admin access required"}), 403

    data = request.get_json() or {}
    recipient_phone = data.get('recipient_phone', user.phone)

    # Send test notification
    notification_id = send_notification(
        site_id=user.site_id,
        event_type='checkpoint_scanned',
        message='Test notification from QR Patrol System',
        template_params=['Test Checkpoint', 'Test Area', 'Admin', 'Now', 'Test Round'],
        recipient_phone=recipient_phone,
        force=True
    )

    if notification_id:
        return jsonify({
            'message': 'Test notification queued',
            'notification_id': notification_id
        }), 201
    else:
        return jsonify({'error': 'Failed to queue notification'}), 500
