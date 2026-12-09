import uuid
import json
from collections import defaultdict
from flask import Blueprint, Response, request
from flask_jwt_extended import verify_jwt_in_request, get_jwt_identity
import queue
import threading
import time

# In-memory SSE connections: {client_id: queue.Queue}
_sse_queues: dict[str, queue.Queue] = {}
_lock = threading.Lock()


def get_client_id() -> str:
    """Client sends no ID — we generate one and client reads it from first event."""
    return str(uuid.uuid4())


def register_client(client_id: str) -> None:
    """Add a client's queue."""
    with _lock:
        _sse_queues[client_id] = queue.Queue(maxsize=100)


def unregister_client(client_id: str) -> None:
    """Remove a client's queue."""
    with _lock:
        _sse_queues.pop(client_id, None)


def broadcast_event(event_type: str, data: dict) -> None:
    """Push an event to all connected clients."""
    with _lock:
        queues = list(_sse_queues.values())

    event = f"event: {event_type}\ndata: {json.dumps(data)}\n\n"
    for q in queues:
        try:
            q.put_nowait(event)
        except queue.Full:
            pass  # Drop if client is slow


sse_bp = Blueprint("sse", __name__)


@sse_bp.route("/events", methods=["GET"])
def stream_events():
    """SSE endpoint."""
    client_id = get_client_id()
    register_client(client_id)

    def event_stream():
        q = _sse_queues[client_id]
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
        },
    )


@sse_bp.route("/events/<client_id>", methods=["GET"])
def stream_events_for_client(client_id: str):
    """SSE endpoint for a specific client (optional)."""
    verify_jwt_in_request()
    register_client(client_id)

    def event_stream():
        q = _sse_queues[client_id]
        yield f"event: connected\ndata: {{\"client_id\": \"{client_id}\"}}\n\n"

        last_ping = time.time()
        while True:
            try:
                try:
                    event = q.get(timeout=0.5)
                    yield event
                except queue.Empty:
                    pass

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
        },
    )