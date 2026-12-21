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
    from app.notifications.queue import resolve_site_recipients

    site = db.session.get(Site, user.site_id)
    site_settings = {}
    if site and site.settings_json:
        try:
            site_settings = json.loads(site.settings_json)
        except Exception:
            site_settings = {}

    return jsonify({
        'provider': os.getenv('WHATSAPP_PROVIDER', 'mock'),
        'mode': os.getenv('NOTIFICATION_MODE', 'summary_and_exceptions'),
        'phone_id_configured': bool(os.getenv('WHATSAPP_PHONE_NUMBER_ID')),
        'group_id_configured': bool(os.getenv('WHATSAPP_GROUP_ID')),
        'available_providers': ['mock', 'cloud_direct', 'cloud_group'],
        'available_modes': ['every_scan', 'summary_and_exceptions'],
        'extra_notification_phones': site_settings.get('extra_notification_phones', ''),
        'resolved_recipients': resolve_site_recipients(user.site_id),
        'geofence_lat': site_settings.get('geofence_lat'),
        'geofence_lng': site_settings.get('geofence_lng'),
        'geofence_radius_m': site_settings.get('geofence_radius_m', 200),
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
    from app.notifications.queue import resolve_site_recipients

    data = request.get_json() or {}
    site = db.session.get(Site, user.site_id)
    if not site:
        return jsonify({"error": "Site not found"}), 404

    try:
        settings = json.loads(site.settings_json) if site.settings_json else {}
    except Exception:
        settings = {}

    if 'extra_notification_phones' in data:
        settings['extra_notification_phones'] = str(data['extra_notification_phones'] or '').strip()
    if 'geofence_lat' in data:
        settings['geofence_lat'] = float(data['geofence_lat']) if data['geofence_lat'] not in (None, '') else None
    if 'geofence_lng' in data:
        settings['geofence_lng'] = float(data['geofence_lng']) if data['geofence_lng'] not in (None, '') else None
    if 'geofence_radius_m' in data:
        settings['geofence_radius_m'] = int(data['geofence_radius_m']) if data['geofence_radius_m'] not in (None, '') else 200

    site.settings_json = json.dumps(settings)
    db.session.commit()

    return jsonify({
        'extra_notification_phones': settings.get('extra_notification_phones', ''),
        'resolved_recipients': resolve_site_recipients(user.site_id),
        'geofence_lat': settings.get('geofence_lat'),
        'geofence_lng': settings.get('geofence_lng'),
        'geofence_radius_m': settings.get('geofence_radius_m', 200),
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
