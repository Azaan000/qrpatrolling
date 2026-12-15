import uuid
import json
from collections import defaultdict
from flask import Blueprint, Response, request, jsonify
from flask_jwt_extended import verify_jwt_in_request, get_jwt_identity, decode_token
from app.auth.decorators import get_current_user
from app.models.user import User, UserRole, UserStatus
from app.extensions import limiter
import queue
import threading
import time

# In-memory SSE connections: {client_id: {'queue': queue.Queue, 'site_id': int, 'user_id': int, 'connected_at': float}}
_sse_queues: dict[str, dict] = {}
_lock = threading.Lock()

# Connection statistics
_stats = {
    'total_connections': 0,
    'active_connections': 0,
    'messages_sent': 0,
    'messages_dropped': 0
}


def get_client_id() -> str:
    """Client sends no ID — we generate one and client reads it from first event."""
    return str(uuid.uuid4())


def register_client(client_id: str, site_id: int, user_id: int) -> None:
    """Add a client's queue with site_id and user_id."""
    with _lock:
        _sse_queues[client_id] = {
            'queue': queue.Queue(maxsize=200),  # Increased from 100 to 200
            'site_id': site_id,
            'user_id': user_id,
            'connected_at': time.time()
        }
        _stats['total_connections'] += 1
        _stats['active_connections'] = len(_sse_queues)


def unregister_client(client_id: str) -> None:
    """Remove a client's queue."""
    with _lock:
        _sse_queues.pop(client_id, None)
        _stats['active_connections'] = len(_sse_queues)


def broadcast_event(event_type: str, data: dict, site_id: int = None, target_user_id: int = None) -> None:
    """
    Push an event to all connected clients filtered by site_id or user_id.

    Args:
        event_type: Type of event (scan, round_started, etc.)
        data: Event data dictionary
        site_id: If provided, only send to clients of this site
        target_user_id: If provided, only send to this specific user
    """
    # Snapshot clients outside the lock for minimal lock time
    with _lock:
        clients = list(_sse_queues.items())

    event = f"event: {event_type}\ndata: {json.dumps(data)}\n\n"

    sent_count = 0
    dropped_count = 0

    for client_id, client_data in clients:
        # Filter by site_id if provided
        if site_id is not None and client_data['site_id'] != site_id:
            continue

        # Filter by user_id if provided (for user-specific notifications)
        if target_user_id is not None and client_data['user_id'] != target_user_id:
            continue

        q = client_data['queue']
        try:
            q.put_nowait(event)
            sent_count += 1
        except queue.Full:
            dropped_count += 1
            # Log dropped events (consider adding proper logging here)
            print(f"Warning: Queue full for client {client_id}, dropping event {event_type}")

    # Update stats
    with _lock:
        _stats['messages_sent'] += sent_count
        _stats['messages_dropped'] += dropped_count


def get_stats() -> dict:
    """Get current SSE connection statistics."""
    with _lock:
        return dict(_stats)


def get_active_connections() -> int:
    """Get number of active SSE connections."""
    with _lock:
        return len(_sse_queues)


def cleanup_stale_connections(max_age_seconds: int = 3600) -> int:
    """
    Remove connections older than max_age_seconds.
    Returns number of connections removed.
    """
    now = time.time()
    stale_clients = []

    with _lock:
        for client_id, client_data in _sse_queues.items():
            if now - client_data['connected_at'] > max_age_seconds:
                stale_clients.append(client_id)

    for client_id in stale_clients:
        unregister_client(client_id)

    return len(stale_clients)


sse_bp = Blueprint("sse", __name__)


@sse_bp.route("/events", methods=["GET"])
@limiter.exempt
def stream_events():
    """SSE endpoint - supports JWT via Authorization header or ?token= query parameter."""
    token = request.args.get("token")
    user = None

    if token:
        try:
            decoded = decode_token(token)
            user_id = int(decoded.get("sub", 0))
            user = User.query.get(user_id)
        except Exception:
            return jsonify({"error": "Invalid token"}), 401
    else:
        try:
            verify_jwt_in_request()
            user = get_current_user()
        except Exception:
            return jsonify({"error": "Authentication required"}), 401

    if not user:
        return jsonify({"error": "User not found"}), 404
    if user.status != UserStatus.approved:
        return jsonify({"error": "Account not active"}), 403

    client_id = get_client_id()
    register_client(client_id, user.site_id, user.id)

    def event_stream():
        q = _sse_queues[client_id]['queue']

        # Send connection info
        connection_info = {
            "client_id": client_id,
            "user_id": user.id,
            "site_id": user.site_id,
            "active_connections": get_active_connections()
        }
        yield f"event: connected\ndata: {json.dumps(connection_info)}\n\n"

        # 25-second keepalive ping (slightly less than 30 to ensure no timeout)
        last_ping = time.time()

        while True:
            try:
                # Check if client still exists (might have been cleaned up)
                if client_id not in _sse_queues:
                    break

                # Non-blocking check for new events
                try:
                    event = q.get(timeout=0.5)
                    yield event
                except queue.Empty:
                    pass

                # Keepalive ping
                if time.time() - last_ping > 25:
                    yield ": keepalive\n\n"
                    last_ping = time.time()

            except GeneratorExit:
                break
            except Exception as e:
                print(f"SSE stream error for client {client_id}: {e}")
                break

        unregister_client(client_id)

    return Response(
        event_stream(),
        mimetype="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
            "Connection": "keep-alive",
        },
    )


@sse_bp.route("/events/stats", methods=["GET"])
@limiter.exempt
def get_connection_stats():
    """Get SSE connection statistics - admin only."""
    try:
        verify_jwt_in_request()
        user = get_current_user()

        if not user or user.role != UserRole.admin:
            return jsonify({"error": "Admin access required"}), 403

        stats = get_stats()

        # Add connection details
        with _lock:
            connections = []
            for client_id, client_data in _sse_queues.items():
                connections.append({
                    'client_id': client_id,
                    'user_id': client_data['user_id'],
                    'site_id': client_data['site_id'],
                    'connected_at': client_data['connected_at'],
                    'queue_size': client_data['queue'].qsize()
                })

        stats['connections'] = connections
        return jsonify(stats)

    except Exception as e:
        return jsonify({"error": str(e)}), 401


@sse_bp.route("/events/<client_id>", methods=["GET"])
def stream_events_for_client(client_id: str):
    """SSE endpoint for a specific client - deprecated, use /events instead."""
    return jsonify({"error": "Use /events endpoint instead"}), 410
