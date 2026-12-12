import uuid
import json
from collections import defaultdict
from flask import Blueprint, Response, request, jsonify
from flask_jwt_extended import verify_jwt_in_request, get_jwt_identity, decode_token
from app.auth.decorators import get_current_user
from app.models.user import User
from app.extensions import limiter
import queue
import threading
import time

# In-memory SSE connections: {client_id: {'queue': queue.Queue, 'site_id': int}}
_sse_queues: dict[str, dict] = {}
_lock = threading.Lock()


def get_client_id() -> str:
    """Client sends no ID — we generate one and client reads it from first event."""
    return str(uuid.uuid4())


def register_client(client_id: str, site_id: int) -> None:
    """Add a client's queue with site_id."""
    with _lock:
        _sse_queues[client_id] = {
            'queue': queue.Queue(maxsize=100),
            'site_id': site_id
        }


def unregister_client(client_id: str) -> None:
    """Remove a client's queue."""
    with _lock:
        _sse_queues.pop(client_id, None)


def broadcast_event(event_type: str, data: dict, site_id: int = None) -> None:
    """Push an event to all connected clients filtered by site_id."""
    with _lock:
        clients = list(_sse_queues.items())

    event = f"event: {event_type}\ndata: {json.dumps(data)}\n\n"
    for client_id, client_data in clients:
        # Filter by site_id if provided
        if site_id is not None and client_data['site_id'] != site_id:
            continue

        q = client_data['queue']
        try:
            q.put_nowait(event)
        except queue.Full:
            pass  # Drop if client is slow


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

    client_id = get_client_id()
    register_client(client_id, user.site_id)

    def event_stream():
        q = _sse_queues[client_id]['queue']
        yield f"event: connected\ndata: {{\"client_id\": \"{client_id}\"}}\n\n"

        # 30-second keepalive ping
        last_ping = time.time()
        while True:
            try:
                # Non-blocking check for new events
                try:
                    event = q.get(timeout=0.5)
                    yield event
                except queue.Empty:
                    pass

                # Keepalive
                if time.time() - last_ping > 25:
                    yield ": keepalive\n\n"
                    last_ping = time.time()

            except GeneratorExit:
                break
            except Exception:
                break

        unregister_client(client_id)

    return Response(
        event_stream(),
        mimetype="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
            "Access-Control-Allow-Origin": "*",
        },
    )


@sse_bp.route("/events/<client_id>", methods=["GET"])
def stream_events_for_client(client_id: str):
    """SSE endpoint for a specific client - deprecated, use /events instead."""
    return jsonify({"error": "Use /events endpoint instead"}), 410