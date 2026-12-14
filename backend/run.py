#!/usr/bin/env python
"""Run the Flask development server."""
import os
import sys

# Add backend to path
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from app import create_app


def main():
    app = create_app()
    port = int(os.environ.get("PORT", 5000))
    host = os.environ.get("HOST", "127.0.0.1")
    print(f"Starting QR Floor Patrol backend on http://{host}:{port}")
    print(f"Instance path: {app.instance_path}")
    # threaded=True for SSE support on Windows dev server.
    # use_reloader=False: the Werkzeug reloader runs create_app() in two processes,
    # which would start the APScheduler jobs twice (duplicate notifications).
    app.run(host=host, port=port, debug=True, threaded=True, use_reloader=False)


if __name__ == "__main__":
    main()