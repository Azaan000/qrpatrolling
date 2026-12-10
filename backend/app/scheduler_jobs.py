"""
APScheduler background jobs for round monitoring
Runs checks for missed rounds, overdue rounds, and notification queue
"""
import logging
from datetime import datetime, timedelta
from app.extensions import db
from app.models.round import Round, RoundStatus
from app.models.site import Site

logger = logging.getLogger(__name__)

# Global reference to Flask app (set by create_app)
_flask_app = None


def job_open_windows():
    """
    Every minute: open rounds whose window_opens time has arrived
    Status: scheduled -> open
    """
    if not _flask_app:
        return

    with _flask_app.app_context():
        try:
            now = datetime.utcnow()
            scheduled_rounds = Round.query.filter(
                Round.status == RoundStatus.scheduled,
                Round.window_opens <= now
            ).all()

            for round_obj in scheduled_rounds:
                round_obj.status = RoundStatus.open
                logger.info(f"Opened round {round_obj.id} for guard {round_obj.assigned_guard_id}")

            if scheduled_rounds:
                db.session.commit()

        except Exception as e:
            logger.error(f"Error in job_open_windows: {e}")
            db.session.rollback()


def job_miss_rounds():
    """
    Every minute: mark rounds as missed if must_start_by time passed
    Status: open -> missed (if not started)
    """
    if not _flask_app:
        return

    with _flask_app.app_context():
        try:
            now = datetime.utcnow()
            overdue_rounds = Round.query.filter(
                Round.status == RoundStatus.open,
                Round.must_start_by < now
            ).all()

            for round_obj in overdue_rounds:
                round_obj.status = RoundStatus.missed
                logger.warning(f"Round {round_obj.id} missed by guard {round_obj.assigned_guard_id}")

                # Send notification
                try:
                    from app.notifications.queue import send_notification
                    from app.models.user import User

                    guard = User.query.get(round_obj.assigned_guard_id)
                    send_notification(
                        site_id=round_obj.site_id,
                        event_type='round_missed',
                        message=f"Round missed by {guard.name if guard else 'Unknown'} - scheduled for {round_obj.scheduled_for.strftime('%H:%M')}",
                        round_id=round_obj.id,
                        guard_id=round_obj.assigned_guard_id
                    )
                except Exception as e:
                    logger.error(f"Failed to send missed round notification: {e}")

            if overdue_rounds:
                db.session.commit()

        except Exception as e:
            logger.error(f"Error in job_miss_rounds: {e}")
            db.session.rollback()


def job_overdue_rounds():
    """
    Every minute: notify about rounds that are in_progress but overdue
    """
    if not _flask_app:
        return

    with _flask_app.app_context():
        try:
            now = datetime.utcnow()

            # Find rounds in_progress for more than 2 hours
            overdue_threshold = now - timedelta(hours=2)
            overdue_rounds = Round.query.filter(
                Round.status == RoundStatus.in_progress,
                Round.started_at < overdue_threshold
            ).all()

            for round_obj in overdue_rounds:
                # Check if we already sent overdue notification in last hour
                from app.models.notification import Notification
                recent_notification = Notification.query.filter(
                    Notification.round_id == round_obj.id,
                    Notification.event_type == 'round_overdue',
                    Notification.created_at > now - timedelta(hours=1)
                ).first()

                if not recent_notification:
                    logger.warning(f"Round {round_obj.id} is overdue (started {round_obj.started_at})")

                    try:
                        from app.notifications.queue import send_notification
                        from app.models.user import User

                        guard = User.query.get(round_obj.actual_guard_id)
                        duration = int((now - round_obj.started_at).total_seconds() / 60)

                        send_notification(
                            site_id=round_obj.site_id,
                            event_type='round_overdue',
                            message=f"Round overdue - {guard.name if guard else 'Unknown'} started {duration} minutes ago",
                            round_id=round_obj.id,
                            guard_id=round_obj.actual_guard_id
                        )
                    except Exception as e:
                        logger.error(f"Failed to send overdue notification: {e}")

        except Exception as e:
            logger.error(f"Error in job_overdue_rounds: {e}")
            db.session.rollback()


def job_notify_queue():
    """
    Every 30 seconds: process pending notifications
    """
    if not _flask_app:
        return

    with _flask_app.app_context():
        try:
            from app.notifications.queue import NotificationQueue
            queue = NotificationQueue()
            queue.process_pending()
        except Exception as e:
            logger.error(f"Error in job_notify_queue: {e}")
