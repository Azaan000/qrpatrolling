from datetime import datetime, timedelta
from app.extensions import db
from app.models.round import Round, RoundStatus
from app.models.shift import Shift
from app.models.roster import Roster
from app.models.site import Site
from app.notifications.events import enqueue_event


def open_round_windows_job():
    """Set rounds to 'open' when their window_opens time has passed."""
    now = datetime.utcnow()
    rounds = (Round.query
              .filter_by(status=RoundStatus.scheduled)
              .filter(Round.window_opens <= now)
              .all())
    for r in rounds:
        r.status = RoundStatus.open
        enqueue_event("round_window_open", None, r)
    if rounds:
        db.session.commit()


def miss_round_job():
    """Mark rounds as missed if must_start_by has passed and they haven't started."""
    now = datetime.utcnow()
    rounds = (Round.query
              .filter_by(status=RoundStatus.open)
              .filter(Round.must_start_by <= now)
              .all())
    for r in rounds:
        r.status = RoundStatus.missed
        enqueue_event("round_missed", None, r)
    if rounds:
        db.session.commit()


def overdue_round_job():
    """Flag rounds that are in_progress past their due_by time."""
    now = datetime.utcnow()
    rounds = (Round.query
              .filter_by(status=RoundStatus.in_progress)
              .filter(Round.due_by <= now)
              .all())
    for r in rounds:
        enqueue_event("round_overdue", r.actual_guard, r)
    # Don't change status — guard can still complete it late


def schedule_rounds_for_site(site: Site, shift: Shift, date: datetime.date):
    """
    Create Round rows for every hour of a shift on a given date.
    Called by seed and can be called manually.
    """
    import pytz
    tz = pytz.timezone(site.timezone)

    start_h, start_m = map(int, shift.start_time.split(":"))
    end_h, end_m = map(int, shift.end_time.split(":"))

    # Build local datetime for start and end
    local_start = tz.localize(datetime(date.year, date.month, date.day, start_h, start_m))
    local_end = tz.localize(datetime(date.year, date.month, date.day, end_h, end_m))

    # Get roster ordered by rotation_position
    roster = (Roster.query
              .filter_by(shift_id=shift.id)
              .order_by(Roster.rotation_position)
              .all())
    guard_ids = [r.user_id for r in roster]
    if not guard_ids:
        return

    window_minutes = 15  # TODO: load from site settings
    due_minutes = 20

    round_number = 0
    current = local_start
    while current < local_end:
        utc_open = current.astimezone(pytz.utc).replace(tzinfo=None)
        utc_start_by = utc_open + timedelta(minutes=window_minutes)
        utc_due = utc_open + timedelta(minutes=window_minutes + due_minutes)

        guard_id = guard_ids[round_number % len(guard_ids)]

        # Avoid duplicates
        exists = Round.query.filter_by(
            site_id=site.id,
            scheduled_for=utc_open,
            shift_id=shift.id,
        ).first()
        if not exists:
            r = Round(
                site_id=site.id,
                shift_id=shift.id,
                scheduled_for=utc_open,
                window_opens=utc_open,
                must_start_by=utc_start_by,
                due_by=utc_due,
                assigned_guard_id=guard_id,
                status=RoundStatus.scheduled,
            )
            db.session.add(r)

        round_number += 1
        current += timedelta(hours=1)

    db.session.commit()
