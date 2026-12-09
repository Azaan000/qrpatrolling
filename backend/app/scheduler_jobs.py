"""
Module-level APScheduler job functions.
APScheduler with MemoryJobStore references these by module path,
so they must be top-level (no closures).

_flask_app is set by create_app before the scheduler starts.
"""
from __future__ import annotations

_flask_app = None


def job_open_windows():
    if _flask_app is None:
        return
    with _flask_app.app_context():
        from app.rounds.engine import open_round_windows_job
        open_round_windows_job()


def job_miss_rounds():
    if _flask_app is None:
        return
    with _flask_app.app_context():
        from app.rounds.engine import miss_round_job
        miss_round_job()


def job_overdue_rounds():
    if _flask_app is None:
        return
    with _flask_app.app_context():
        from app.rounds.engine import overdue_round_job
        overdue_round_job()


def job_notify_queue():
    if _flask_app is None:
        return
    with _flask_app.app_context():
        from app.notifications.queue import process_notification_queue
        process_notification_queue()
