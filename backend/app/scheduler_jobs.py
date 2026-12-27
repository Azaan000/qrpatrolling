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
                # Every scheduled round must belong to an active (scheduled) Schedule
                # with an assigned guard; otherwise it is an orphan from a deleted/completed shift.
                if not round_obj.assigned_guard_id:
                    db.session.delete(round_obj)
                    logger.info(f"Removed orphaned scheduled round {round_obj.id} (no assigned guard)")
                    continue

                if round_obj.scheduled_for:
                    from app.models.schedule import Schedule, ScheduleStatus
                    from app.schedules.round_generator import compute_shift_round_times
                    import pytz

                    site = db.session.get(Site, round_obj.site_id)
                    tz = pytz.timezone(site.timezone if site and site.timezone else "Asia/Karachi")
                    cand_schedules = Schedule.query.filter(
                        Schedule.site_id == round_obj.site_id,
                        Schedule.guard_id == round_obj.assigned_guard_id,
                        Schedule.status == ScheduleStatus.scheduled,
                    ).all()
                    has_active_schedule = False
                    for sched in cand_schedules:
                        if not (sched.scheduled_date and sched.start_time and sched.end_time):
                            continue
                        local_times = compute_shift_round_times(
                            sched.scheduled_date,
                            sched.start_time,
                            sched.end_time,
                            sched.effective_rounds_per_shift(),
                            sched.effective_round_interval_minutes(),
                        )
                        utc_times = [
                            tz.localize(dt).astimezone(pytz.utc).replace(tzinfo=None)
                            for dt in local_times
                        ]
                        if round_obj.scheduled_for in utc_times:
                            has_active_schedule = True
                            break
                    if not has_active_schedule:
                        db.session.delete(round_obj)
                        logger.info(f"Removed orphaned scheduled round {round_obj.id} (no active schedule)")
                        continue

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

            affected_sites = set()
            for round_obj in overdue_rounds:
                round_obj.status = RoundStatus.missed
                affected_sites.add(round_obj.site_id)
                logger.warning(f"Round {round_obj.id} missed by guard {round_obj.assigned_guard_id}")

                # Send notification
                try:
                    import pytz
                    from app.notifications.queue import send_notification
                    from app.models.user import User
                    from app.models.schedule import Schedule, ScheduleStatus

                    site = db.session.get(Site, round_obj.site_id)
                    tz = pytz.timezone(site.timezone if site and site.timezone else "Asia/Karachi")
                    if round_obj.scheduled_for:
                        sched_local = pytz.utc.localize(round_obj.scheduled_for).astimezone(tz)
                        sched_time_str = sched_local.strftime('%H:%M')
                    else:
                        sched_time_str = "unknown time"

                    guard = db.session.get(User, round_obj.assigned_guard_id) if round_obj.assigned_guard_id else None
                    if guard:
                        guard_label = guard.name
                    else:
                        # Look up any guards scheduled on this site covering this round time
                        guard_names = []
                        if round_obj.scheduled_for:
                            cand_scheds = Schedule.query.filter(
                                Schedule.site_id == round_obj.site_id,
                                Schedule.status != ScheduleStatus.cancelled,
                            ).all()
                            for sched in cand_scheds:
                                if not (sched.scheduled_date and sched.start_time and sched.end_time):
                                    continue
                                local_start = datetime.combine(sched.scheduled_date, sched.start_time)
                                local_end = datetime.combine(sched.scheduled_date, sched.end_time)
                                if local_end <= local_start:
                                    local_end += timedelta(days=1)
                                start_utc = tz.localize(local_start).astimezone(pytz.utc).replace(tzinfo=None)
                                end_utc = tz.localize(local_end).astimezone(pytz.utc).replace(tzinfo=None)
                                if start_utc - timedelta(minutes=15) <= round_obj.scheduled_for <= end_utc + timedelta(minutes=15):
                                    if sched.guard and sched.guard.name and sched.guard.name not in guard_names:
                                        guard_names.append(sched.guard.name)
                        if not guard_names and not round_obj.actual_guard_id:
                            # Orphaned round with no guard and no covering schedule (e.g. deleted guard/schedule)
                            db.session.delete(round_obj)
                            logger.info(f"Removed orphaned open round {round_obj.id} instead of alerting")
                            continue
                        guard_label = ", ".join(guard_names) if guard_names else "Unassigned Guard"

                    send_notification(
                        site_id=round_obj.site_id,
                        event_type='round_missed',
                        message=f"Patrol missed by {guard_label} (scheduled {sched_time_str}) - 0 checkpoints scanned",
                        round_id=round_obj.id,
                        guard_id=round_obj.assigned_guard_id
                    )
                except Exception as e:
                    logger.error(f"Failed to send missed round notification: {e}")

            if overdue_rounds:
                from app.schedules.round_generator import sync_schedule_completion
                for sid in affected_sites:
                    sync_schedule_completion(sid)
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
                        from app.notifications.queue import send_notification, format_round_summary
                        from app.models.user import User

                        guard = User.query.get(round_obj.actual_guard_id)
                        duration = int((now - round_obj.started_at).total_seconds() / 60)
                        summary = format_round_summary(
                            round_obj.site_id,
                            round_obj.id,
                            guard.name if guard else 'Unknown',
                            False
                        )

                        send_notification(
                            site_id=round_obj.site_id,
                            event_type='round_overdue',
                            message=f"Patrol overdue ({duration} min ago) - {summary}",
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


def job_create_scheduled_rounds():
    """
    Every hour: create Round entries from Schedule entries for the next 24 hours
    Looks at Schedule entries and creates corresponding Round entries if they don't exist
    """
    if not _flask_app:
        return

    with _flask_app.app_context():
        try:
            from app.models.schedule import Schedule, ScheduleStatus
            from datetime import date

            now = datetime.utcnow()
            tomorrow = (now + timedelta(days=1)).date()

            # Get schedules for today and tomorrow that are in scheduled status
            schedules = Schedule.query.filter(
                Schedule.status == ScheduleStatus.scheduled,
                Schedule.scheduled_date >= date.today(),
                Schedule.scheduled_date <= tomorrow
            ).all()

            created_count = 0
            from app.schedules.round_generator import ensure_rounds_for_schedule
            from app.notifications.queue import get_site_round_timing

            for schedule in schedules:
                window_minutes, due_minutes = get_site_round_timing(schedule.site_id, _flask_app.config)
                created_count += ensure_rounds_for_schedule(
                    schedule,
                    window_minutes=window_minutes,
                    due_minutes=due_minutes,
                )

            if created_count > 0:
                db.session.commit()
                logger.info(f"Created {created_count} scheduled rounds")

        except Exception as e:
            logger.error(f"Error in job_create_scheduled_rounds: {e}")
            db.session.rollback()


def _shift_bounds(schedule):
    """Return UTC (start_dt, end_dt) for a Schedule, handling site timezone and overnight shifts."""
    import pytz

    site = db.session.get(Site, schedule.site_id)
    tz_name = site.timezone if site and site.timezone else "Asia/Karachi"
    tz = pytz.timezone(tz_name)

    local_start = datetime.combine(schedule.scheduled_date, schedule.start_time)
    local_end = datetime.combine(schedule.scheduled_date, schedule.end_time)
    if local_end <= local_start:
        local_end += timedelta(days=1)

    start_utc = tz.localize(local_start).astimezone(pytz.utc).replace(tzinfo=None)
    end_utc = tz.localize(local_end).astimezone(pytz.utc).replace(tzinfo=None)
    return start_utc, end_utc


def job_shift_no_show():
    """
    Every 5 minutes: alert if a guard has not started any round 15+ min after shift start.
    """
    if not _flask_app:
        return

    with _flask_app.app_context():
        try:
            from app.models.schedule import Schedule, ScheduleStatus
            from app.models.notification import Notification
            from app.models.user import User
            from app.notifications.queue import send_notification

            now = datetime.utcnow()
            yesterday = (now - timedelta(days=1)).date()
            tomorrow = (now + timedelta(days=1)).date()
            schedules = Schedule.query.filter(
                Schedule.status == ScheduleStatus.scheduled,
                Schedule.scheduled_date >= yesterday,
                Schedule.scheduled_date <= tomorrow,
            ).all()

            for sched in schedules:
                start_dt, end_dt = _shift_bounds(sched)
                if not (start_dt + timedelta(minutes=15) <= now < end_dt):
                    continue

                started_round = Round.query.filter(
                    Round.site_id == sched.site_id,
                    Round.actual_guard_id == sched.guard_id,
                    Round.started_at >= start_dt,
                    Round.started_at <= end_dt,
                ).first()
                if started_round:
                    continue

                already_alerted = Notification.query.filter(
                    Notification.site_id == sched.site_id,
                    Notification.guard_id == sched.guard_id,
                    Notification.event_type == "shift_no_show",
                    Notification.created_at >= start_dt,
                ).first()
                if already_alerted:
                    continue

                guard = db.session.get(User, sched.guard_id)
                shift_name = sched.shift_template.name if sched.shift_template else "Shift"
                send_notification(
                    site_id=sched.site_id,
                    event_type="shift_no_show",
                    message=(
                        f"Shift alert: {guard.name if guard else 'Guard'} has not started "
                        f"{shift_name} ({sched.start_time.strftime('%H:%M')}-{sched.end_time.strftime('%H:%M')}) "
                        f"15+ min after start time"
                    ),
                    guard_id=sched.guard_id,
                )
        except Exception as e:
            logger.error(f"Error in job_shift_no_show: {e}")
            db.session.rollback()


def job_shift_summaries():
    """
    Every 5 minutes: send an end-of-shift WhatsApp summary for recently ended shifts.
    """
    if not _flask_app:
        return

    with _flask_app.app_context():
        try:
            from app.models.schedule import Schedule, ScheduleStatus
            from app.models.notification import Notification
            from app.models.incident import Incident
            from app.models.user import User
            from app.notifications.queue import send_notification

            now = datetime.utcnow()
            yesterday = (now - timedelta(days=1)).date()
            tomorrow = (now + timedelta(days=1)).date()
            schedules = Schedule.query.filter(
                Schedule.status.in_([ScheduleStatus.scheduled, ScheduleStatus.completed, ScheduleStatus.no_show]),
                Schedule.scheduled_date >= yesterday,
                Schedule.scheduled_date <= tomorrow,
            ).all()

            from app.schedules.round_generator import compute_shift_round_times, sync_schedule_completion

            for sched in schedules:
                start_dt, end_dt = _shift_bounds(sched)
                if not (end_dt <= now <= end_dt + timedelta(hours=2)):
                    continue

                already_sent = Notification.query.filter(
                    Notification.site_id == sched.site_id,
                    Notification.guard_id == sched.guard_id,
                    Notification.event_type == "shift_summary",
                    Notification.created_at >= end_dt,
                ).first()
                if already_sent:
                    continue

                rounds = Round.query.filter(
                    Round.site_id == sched.site_id,
                    (Round.assigned_guard_id == sched.guard_id) | (Round.actual_guard_id == sched.guard_id),
                    (
                        ((Round.scheduled_for >= start_dt - timedelta(minutes=15)) & (Round.scheduled_for < end_dt + timedelta(minutes=15)))
                        | ((Round.started_at >= start_dt - timedelta(minutes=15)) & (Round.started_at <= end_dt + timedelta(hours=1)))
                        | ((Round.closed_at >= start_dt - timedelta(minutes=15)) & (Round.closed_at <= end_dt + timedelta(hours=1)))
                    ),
                ).all()

                # Wait if the guard is still finishing an in_progress round
                if any(r.status == RoundStatus.in_progress for r in rounds):
                    continue

                # Ensure schedule and any leftover unstarted rounds are finalized before summarizing
                if sync_schedule_completion(sched.site_id, sched.guard_id) > 0:
                    db.session.commit()
                    rounds = Round.query.filter(
                        Round.site_id == sched.site_id,
                        (Round.assigned_guard_id == sched.guard_id) | (Round.actual_guard_id == sched.guard_id),
                        (
                            ((Round.scheduled_for >= start_dt - timedelta(minutes=15)) & (Round.scheduled_for < end_dt + timedelta(minutes=15)))
                            | ((Round.started_at >= start_dt - timedelta(minutes=15)) & (Round.started_at <= end_dt + timedelta(hours=1)))
                            | ((Round.closed_at >= start_dt - timedelta(minutes=15)) & (Round.closed_at <= end_dt + timedelta(hours=1)))
                        ),
                    ).all()

                expected_times = compute_shift_round_times(
                    sched.scheduled_date,
                    sched.start_time,
                    sched.end_time,
                    sched.effective_rounds_per_shift(),
                    sched.effective_round_interval_minutes(),
                )
                expected = len(expected_times) if expected_times else sched.effective_rounds_per_shift()
                completed = min(expected, sum(1 for r in rounds if r.status == RoundStatus.complete))
                incomplete = sum(1 for r in rounds if r.status == RoundStatus.incomplete)
                missed = sum(1 for r in rounds if r.status == RoundStatus.missed)
                unaccounted = max(0, expected - completed - incomplete - missed)
                missed += unaccounted

                incidents_count = Incident.query.filter(
                    Incident.reported_by == sched.guard_id,
                    Incident.created_at >= start_dt,
                    Incident.created_at <= end_dt + timedelta(hours=1),
                ).count()

                guard = db.session.get(User, sched.guard_id)
                shift_name = sched.shift_template.name if sched.shift_template else "Shift"
                send_notification(
                    site_id=sched.site_id,
                    event_type="shift_summary",
                    message=(
                        f"Shift Summary - {shift_name} ({sched.start_time.strftime('%H:%M')}-{sched.end_time.strftime('%H:%M')}) | "
                        f"Guard: {guard.name if guard else 'Unknown'} | "
                        f"Rounds: {completed}/{expected} complete, {missed} missed, {incomplete} incomplete | "
                        f"Incidents: {incidents_count}"
                    ),
                    guard_id=sched.guard_id,
                )
        except Exception as e:
            logger.error(f"Error in job_shift_summaries: {e}")
            db.session.rollback()
