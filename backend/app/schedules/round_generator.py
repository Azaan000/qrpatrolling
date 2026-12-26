from datetime import datetime, timedelta
from typing import List, Optional
import pytz
from app.extensions import db
from app.models.round import Round, RoundStatus
from app.models.site import Site


def compute_shift_round_times(
    scheduled_date,
    start_time,
    end_time,
    rounds_per_shift: Optional[int] = None,
    round_interval_minutes: Optional[int] = None,
) -> List[datetime]:
    """Compute the scheduled start datetimes for all rounds in a shift."""
    start_dt = datetime.combine(scheduled_date, start_time)
    end_dt = datetime.combine(scheduled_date, end_time)
    if end_dt <= start_dt:
        end_dt += timedelta(days=1)

    total_minutes = int((end_dt - start_dt).total_seconds() // 60)

    if round_interval_minutes and round_interval_minutes > 0:
        times = []
        current = start_dt
        while current < end_dt:
            times.append(current)
            current += timedelta(minutes=round_interval_minutes)
            if rounds_per_shift and rounds_per_shift > 0 and len(times) >= rounds_per_shift:
                break
        return times or [start_dt]

    count = max(1, rounds_per_shift or 1)
    if count == 1:
        return [start_dt]

    step = total_minutes / count
    return [start_dt + timedelta(minutes=round(i * step)) for i in range(count)]


def ensure_rounds_for_schedule(schedule, window_minutes: int = 15, due_minutes: int = 20) -> int:
    """Create any missing Round rows for a Schedule based on its round count/interval."""
    site = Site.query.get(schedule.site_id)
    tz_name = site.timezone if site and site.timezone else "Asia/Karachi"
    tz = pytz.timezone(tz_name)

    round_times = compute_shift_round_times(
        schedule.scheduled_date,
        schedule.start_time,
        schedule.end_time,
        schedule.effective_rounds_per_shift(),
        schedule.effective_round_interval_minutes(),
    )

    now = datetime.utcnow()
    created = 0
    for local_dt in round_times:
        scheduled_for = tz.localize(local_dt).astimezone(pytz.utc).replace(tzinfo=None)
        existing = Round.query.filter(
            Round.site_id == schedule.site_id,
            Round.assigned_guard_id == schedule.guard_id,
            Round.scheduled_for == scheduled_for,
        ).first()
        if existing:
            continue

        must_start_by = scheduled_for + timedelta(minutes=window_minutes)
        initial_status = (
            RoundStatus.open
            if scheduled_for <= now <= must_start_by
            else RoundStatus.scheduled
        )

        new_round = Round(
            site_id=schedule.site_id,
            assigned_guard_id=schedule.guard_id,
            route_id=schedule.route_id,
            scheduled_for=scheduled_for,
            window_opens=scheduled_for,
            must_start_by=must_start_by,
            due_by=scheduled_for + timedelta(minutes=due_minutes),
            status=initial_status,
        )
        db.session.add(new_round)
        created += 1

    return created


def sync_schedule_completion(site_id: int, guard_id: Optional[int] = None) -> int:
    """Mark scheduled shifts as completed when all their expected rounds are complete."""
    from app.models.schedule import Schedule, ScheduleStatus

    site = db.session.get(Site, site_id)
    tz_name = site.timezone if site and site.timezone else "Asia/Karachi"
    tz = pytz.timezone(tz_name)

    query = Schedule.query.filter(
        Schedule.site_id == site_id,
        Schedule.status == ScheduleStatus.scheduled,
    )
    if guard_id is not None:
        query = query.filter(Schedule.guard_id == guard_id)

    updated = 0
    now = datetime.utcnow()
    for sched in query.all():
        if not (sched.scheduled_date and sched.start_time and sched.end_time):
            continue
        local_times = compute_shift_round_times(
            sched.scheduled_date,
            sched.start_time,
            sched.end_time,
            sched.effective_rounds_per_shift(),
            sched.effective_round_interval_minutes(),
        )
        if not local_times:
            continue

        utc_times = [tz.localize(dt).astimezone(pytz.utc).replace(tzinfo=None) for dt in local_times]
        local_start = datetime.combine(sched.scheduled_date, sched.start_time)
        local_end = datetime.combine(sched.scheduled_date, sched.end_time)
        if local_end <= local_start:
            local_end += timedelta(days=1)
        start_utc = tz.localize(local_start).astimezone(pytz.utc).replace(tzinfo=None)
        end_utc = tz.localize(local_end).astimezone(pytz.utc).replace(tzinfo=None)

        completed_count = Round.query.filter(
            Round.site_id == site_id,
            Round.status == RoundStatus.complete,
            (Round.assigned_guard_id == sched.guard_id) | (Round.actual_guard_id == sched.guard_id),
            (
                Round.scheduled_for.in_(utc_times)
                | ((Round.started_at >= start_utc - timedelta(minutes=15)) & (Round.started_at <= end_utc + timedelta(hours=1)))
                | ((Round.closed_at >= start_utc - timedelta(minutes=15)) & (Round.closed_at <= end_utc + timedelta(hours=1)))
            ),
        ).count()

        required = len(utc_times)
        if completed_count >= required:
            sched.status = ScheduleStatus.completed
            if not sched.actual_end_time:
                sched.actual_end_time = now
            # Remove any remaining unstarted rounds for this completed shift so
            # background jobs don't re-open a patrol window later.
            Round.query.filter(
                Round.site_id == site_id,
                Round.assigned_guard_id == sched.guard_id,
                Round.scheduled_for.in_(utc_times),
                Round.status.in_([RoundStatus.scheduled, RoundStatus.open]),
            ).delete(synchronize_session=False)
            updated += 1
        elif now > end_utc:
            in_progress_count = Round.query.filter(
                Round.site_id == site_id,
                Round.status == RoundStatus.in_progress,
                (Round.assigned_guard_id == sched.guard_id) | (Round.actual_guard_id == sched.guard_id),
                (
                    Round.scheduled_for.in_(utc_times)
                    | ((Round.started_at >= start_utc - timedelta(minutes=15)) & (Round.started_at <= end_utc + timedelta(hours=1)))
                ),
            ).count()
            if in_progress_count == 0:
                sched.status = ScheduleStatus.no_show
                if utc_times:
                    Round.query.filter(
                        Round.site_id == site_id,
                        Round.assigned_guard_id == sched.guard_id,
                        Round.scheduled_for.in_(utc_times),
                        Round.status.in_([RoundStatus.scheduled, RoundStatus.open]),
                    ).update({Round.status: RoundStatus.missed}, synchronize_session=False)
                updated += 1

    return updated
