import csv
import json
from io import StringIO
from flask import Blueprint, request, jsonify, Response
from flask_jwt_extended import verify_jwt_in_request
from datetime import datetime, timedelta
import pytz
from app.extensions import db
from app.models.round import Round, RoundStatus
from app.models.shift import Shift
from app.models.user import User
from app.auth.decorators import require_admin, get_current_user

reports_bp = Blueprint("reports", __name__)


@reports_bp.route("/reports", methods=["GET"])
@require_admin
def get_reports():
    """Guard-level summary with date range filter."""
    user = get_current_user()
    if not user:
        return jsonify({"error": "User not found"}), 404

    date_from = request.args.get("date_from")
    date_to = request.args.get("date_to")
    guard_id = request.args.get("guard_id")
    fmt = request.args.get("format", "json")

    # Parse dates in site's timezone (Asia/Karachi)
    site_tz = pytz.timezone('Asia/Karachi')

    try:
        if date_from:
            # Parse as site timezone date and convert to UTC for database query
            d_from_local = site_tz.localize(datetime.strptime(date_from, "%Y-%m-%d"))
            d_from = d_from_local.astimezone(pytz.UTC).replace(tzinfo=None)
        else:
            # Today in site timezone
            now_local = datetime.now(site_tz).replace(hour=0, minute=0, second=0, microsecond=0)
            d_from = now_local.astimezone(pytz.UTC).replace(tzinfo=None)

        if date_to:
            d_to_local = site_tz.localize(datetime.strptime(date_to, "%Y-%m-%d"))
            d_to = d_to_local.astimezone(pytz.UTC).replace(tzinfo=None)
        else:
            d_to = d_from + timedelta(days=1)
    except ValueError:
        # Fallback: today in site timezone
        now_local = datetime.now(site_tz).replace(hour=0, minute=0, second=0, microsecond=0)
        d_from = now_local.astimezone(pytz.UTC).replace(tzinfo=None)
        d_to = d_from + timedelta(days=1)

    query = Round.query.filter(
        Round.site_id == user.site_id,
        Round.scheduled_for >= d_from,
        Round.scheduled_for < d_to,
    )

    if guard_id:
        query = query.filter(
            (Round.assigned_guard_id == int(guard_id)) | (Round.actual_guard_id == int(guard_id))
        )

    rounds = query.all()

    # Aggregate by guard
    guard_stats = {}
    for r in rounds:
        guard = r.assigned_guard or r.actual_guard
        if not guard:
            continue
        gid = guard.id
        if gid not in guard_stats:
            guard_stats[gid] = {
                "guard_id": gid,
                "guard_name": guard.name,
                "assigned": 0,
                "completed": 0,
                "incomplete": 0,
                "missed": 0,
                "total_duration_sec": 0,
            }
        st = guard_stats[gid]
        st["assigned"] += 1
        if r.status == RoundStatus.complete:
            st["completed"] += 1
            if r.started_at and r.closed_at:
                st["total_duration_sec"] += (r.closed_at - r.started_at).total_seconds()
        elif r.status == RoundStatus.incomplete:
            st["incomplete"] += 1
        elif r.status == RoundStatus.missed:
            st["missed"] += 1

    # Compute compliance %
    for st in guard_stats.values():
        total = st["assigned"]
        st["compliance_pct"] = round(100 * st["completed"] / total, 1) if total else 0
        st["avg_duration_sec"] = round(st["total_duration_sec"] / st["completed"]) if st["completed"] else 0

    if fmt == "csv":
        output = StringIO()
        w = csv.writer(output)
        w.writerow(["guard_name", "assigned", "completed", "incomplete", "missed",
                    "compliance_pct", "avg_duration_sec"])
        for st in guard_stats.values():
            w.writerow([
                st["guard_name"], st["assigned"], st["completed"], st["incomplete"],
                st["missed"], st["compliance_pct"], st["avg_duration_sec"],
            ])
        output.seek(0)
        return Response(output.getvalue(), mimetype="text/csv",
                        headers={"Content-Disposition": "attachment; filename=report.csv"})

    return jsonify({"reports": list(guard_stats.values())})