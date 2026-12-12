import csv
from io import StringIO
from flask import Blueprint, request, jsonify, Response
from datetime import datetime, timedelta
import pytz
from app.extensions import db
from app.models.round import Round, RoundStatus
from app.models.checkpoint import Checkpoint
from app.models.scan import Scan
from app.models.user import User
from app.auth.decorators import require_admin, get_current_user

reports_bp = Blueprint("reports", __name__)


def _generate_report_data(user, date_from_str, date_to_str, guard_filter=None, route_filter=None):
    site_tz = pytz.timezone('Asia/Karachi')

    try:
        if date_from_str:
            d_from_local = site_tz.localize(datetime.strptime(date_from_str, "%Y-%m-%d"))
            d_from = d_from_local.astimezone(pytz.UTC).replace(tzinfo=None)
        else:
            now_local = datetime.now(site_tz).replace(hour=0, minute=0, second=0, microsecond=0)
            d_from = (now_local - timedelta(days=7)).astimezone(pytz.UTC).replace(tzinfo=None)

        if date_to_str:
            # End date is inclusive of the entire day (up to end of day)
            d_to_local = site_tz.localize(datetime.strptime(date_to_str, "%Y-%m-%d")) + timedelta(days=1)
            d_to = d_to_local.astimezone(pytz.UTC).replace(tzinfo=None)
        else:
            now_local = datetime.now(site_tz).replace(hour=0, minute=0, second=0, microsecond=0)
            d_to = (now_local + timedelta(days=1)).astimezone(pytz.UTC).replace(tzinfo=None)
    except ValueError:
        now_local = datetime.now(site_tz).replace(hour=0, minute=0, second=0, microsecond=0)
        d_from = (now_local - timedelta(days=7)).astimezone(pytz.UTC).replace(tzinfo=None)
        d_to = (now_local + timedelta(days=1)).astimezone(pytz.UTC).replace(tzinfo=None)

    round_time = db.func.coalesce(Round.started_at, Round.scheduled_for, Round.created_at)
    query = Round.query.filter(
        Round.site_id == user.site_id,
        round_time >= d_from,
        round_time < d_to,
    )

    if guard_filter:
        query = query.filter(
            (Round.assigned_guard_id == int(guard_filter)) | (Round.actual_guard_id == int(guard_filter))
        )

    if route_filter:
        query = query.filter(Round.route_id == int(route_filter))

    rounds = query.order_by(round_time.desc()).all()
    site_cp_count = Checkpoint.query.filter_by(site_id=user.site_id, active=True).count() or 1

    daily_stats = {}
    guard_summaries = {}

    for r in rounds:
        guard = r.actual_guard or r.assigned_guard
        if not guard:
            continue

        r_dt = r.started_at or r.scheduled_for or r.created_at
        if r_dt:
            if r_dt.tzinfo is None:
                r_dt_local = pytz.UTC.localize(r_dt).astimezone(site_tz)
            else:
                r_dt_local = r_dt.astimezone(site_tz)
            date_str = r_dt_local.strftime("%Y-%m-%d")
        else:
            date_str = datetime.now(site_tz).strftime("%Y-%m-%d")

        scanned = Scan.query.filter_by(round_id=r.id, valid=True).count()
        missed = max(0, site_cp_count - scanned) if r.status in [RoundStatus.incomplete, RoundStatus.missed] else 0

        # Daily guard stats
        key = (date_str, guard.id)
        if key not in daily_stats:
            daily_stats[key] = {
                "date": date_str,
                "guard_id": guard.guard_id,
                "guard_name": guard.name,
                "rounds_completed": 0,
                "rounds_incomplete": 0,
                "rounds_missed": 0,
                "total_rounds": 0,
                "checkpoints_scanned": 0,
                "missed_checkpoints": 0,
                "total_duration_sec": 0,
            }
        d_st = daily_stats[key]
        d_st["total_rounds"] += 1
        d_st["checkpoints_scanned"] += scanned
        d_st["missed_checkpoints"] += missed

        if r.status == RoundStatus.complete:
            d_st["rounds_completed"] += 1
            if r.started_at and r.closed_at:
                d_st["total_duration_sec"] += (r.closed_at - r.started_at).total_seconds()
        elif r.status == RoundStatus.incomplete:
            d_st["rounds_incomplete"] += 1
        elif r.status == RoundStatus.missed:
            d_st["rounds_missed"] += 1

        # Overall guard summary
        gid = guard.id
        if gid not in guard_summaries:
            guard_summaries[gid] = {
                "guard_id": guard.guard_id,
                "guard_name": guard.name,
                "assigned": 0,
                "completed": 0,
                "incomplete": 0,
                "missed": 0,
                "total_duration_sec": 0,
                "checkpoints_scanned": 0,
                "missed_checkpoints": 0,
            }
        g_st = guard_summaries[gid]
        g_st["assigned"] += 1
        g_st["checkpoints_scanned"] += scanned
        g_st["missed_checkpoints"] += missed
        if r.status == RoundStatus.complete:
            g_st["completed"] += 1
            if r.started_at and r.closed_at:
                g_st["total_duration_sec"] += (r.closed_at - r.started_at).total_seconds()
        elif r.status == RoundStatus.incomplete:
            g_st["incomplete"] += 1
        elif r.status == RoundStatus.missed:
            g_st["missed"] += 1

    # Calculate completion rates
    report_list = []
    for d_st in daily_stats.values():
        total_req = d_st["checkpoints_scanned"] + d_st["missed_checkpoints"]
        d_st["completion_rate"] = round(100.0 * d_st["checkpoints_scanned"] / total_req, 1) if total_req else (
            100.0 if d_st["rounds_completed"] > 0 else 0.0
        )
        report_list.append(d_st)

    # Sort report by date descending, then guard name
    report_list.sort(key=lambda x: (x["date"], x["guard_name"]), reverse=True)

    for g_st in guard_summaries.values():
        total = g_st["assigned"]
        g_st["compliance_pct"] = round(100 * g_st["completed"] / total, 1) if total else 0
        g_st["avg_duration_sec"] = round(g_st["total_duration_sec"] / g_st["completed"]) if g_st["completed"] else 0

    return report_list, list(guard_summaries.values())


@reports_bp.route("/reports", methods=["GET"])
@require_admin
def get_reports():
    """Patrol reports with flexible date range filters."""
    user = get_current_user()
    if not user:
        return jsonify({"error": "User not found"}), 404

    date_from = request.args.get("date_from") or request.args.get("start_date")
    date_to = request.args.get("date_to") or request.args.get("end_date")
    guard_id = request.args.get("guard_id")
    route_id = request.args.get("route_id")
    fmt = request.args.get("format", "json")

    report_list, guard_summaries = _generate_report_data(user, date_from, date_to, guard_id, route_id)

    if fmt == "csv":
        output = StringIO()
        w = csv.writer(output)
        w.writerow(["Date", "Guard ID", "Guard Name", "Rounds Completed", "Rounds Incomplete", "Rounds Missed", "Checkpoints Scanned", "Missed Checkpoints", "Completion Rate (%)"])
        for r in report_list:
            w.writerow([
                r["date"],
                r["guard_id"],
                r["guard_name"],
                r["rounds_completed"],
                r["rounds_incomplete"],
                r["rounds_missed"],
                r["checkpoints_scanned"],
                r["missed_checkpoints"],
                r["completion_rate"],
            ])
        output.seek(0)
        return Response(output.getvalue(), mimetype="text/csv",
                        headers={"Content-Disposition": f"attachment; filename=patrol_report_{date_from or 'start'}_to_{date_to or 'end'}.csv"})

    return jsonify({
        "reports": report_list,
        "guard_summaries": guard_summaries,
    })


@reports_bp.route("/reports/export", methods=["GET"])
@require_admin
def export_reports():
    """Direct export endpoint for CSV downloads."""
    user = get_current_user()
    if not user:
        return jsonify({"error": "User not found"}), 404

    date_from = request.args.get("date_from") or request.args.get("start_date")
    date_to = request.args.get("date_to") or request.args.get("end_date")
    guard_id = request.args.get("guard_id")
    route_id = request.args.get("route_id")

    report_list, _ = _generate_report_data(user, date_from, date_to, guard_id, route_id)

    output = StringIO()
    w = csv.writer(output)
    w.writerow(["Date", "Guard ID", "Guard Name", "Rounds Completed", "Rounds Incomplete", "Rounds Missed", "Checkpoints Scanned", "Missed Checkpoints", "Completion Rate (%)"])
    for r in report_list:
        w.writerow([
            r["date"],
            r["guard_id"],
            r["guard_name"],
            r["rounds_completed"],
            r["rounds_incomplete"],
            r["rounds_missed"],
            r["checkpoints_scanned"],
            r["missed_checkpoints"],
            r["completion_rate"],
        ])
    output.seek(0)
    return Response(output.getvalue(), mimetype="text/csv",
                    headers={"Content-Disposition": f"attachment; filename=patrol_report_{date_from or 'start'}_to_{date_to or 'end'}.csv"})
