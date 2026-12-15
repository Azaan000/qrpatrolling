#!/usr/bin/env python
"""Seed the database with demo data for 2026-12-09."""
import sys
import os

# Add backend to path
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from datetime import datetime, date, timedelta
import pytz

from app import create_app
from app.extensions import db
from app.models.site import Site
from app.models.user import User, UserRole, UserStatus
from app.models.checkpoint import Checkpoint
from app.models.shift import Shift
from app.models.roster import Roster
from app.models.round import Round, RoundStatus


def seed():
    app = create_app()
    with app.app_context():
        # Only wipe data when explicitly asked: python seed.py --reset
        if "--reset" in sys.argv:
            db.drop_all()
        db.create_all()

        # ── Site ─────────────────────────────────────────────────────────────────
        site = Site.query.first()
        if not site:
            site = Site(
                name="Factory Ground Floor Demo",
                timezone="Asia/Karachi",
            )
            db.session.add(site)
            db.session.flush()
            print(f"Created site: {site.name}")

        # ── Admin ────────────────────────────────────────────────────────────────
        admin = User.query.filter_by(email="admin@demo.com", site_id=site.id).first()
        if not admin:
            admin = User(
                site_id=site.id,
                name="Admin",
                email="admin@demo.com",
                phone="+923001234567",
                role=UserRole.admin,
                status=UserStatus.approved,
            )
            admin.set_password("Admin1234!")
            db.session.add(admin)
            print("Created admin: admin@demo.com / Admin1234!")

        # ── Guards ────────────────────────────────────────────────────────────────
        guard_data = [
            ("Guard 1", "guard1@demo.com", "+923001234571"),
            ("Guard 2", "guard2@demo.com", "+923001234572"),
            ("Guard 3", "guard3@demo.com", "+923001234573"),
            ("Guard 4", "guard4@demo.com", "+923001234574"),
            ("Guard 5", "guard5@demo.com", "+923001234575"),
            ("Guard 6", "guard6@demo.com", "+923001234576"),
        ]
        guards = []
        for name, email, phone in guard_data:
            g = User.query.filter_by(email=email, site_id=site.id).first()
            if not g:
                g = User(
                    site_id=site.id,
                    name=name,
                    email=email,
                    phone=phone,
                    role=UserRole.guard,
                    status=UserStatus.approved,
                )
                g.set_password("Guard1234!")
                db.session.add(g)
                print(f"Created guard: {email} / Guard1234!")
            guards.append(g)

        # ── Checkpoints ──────────────────────────────────────────────────────────
        # Exact coordinates from floor-patrol-map.html
        checkpoint_data = [
            (1, "Gate #01 (left)", "Entry, bottom left", 345, 945, 0, 78),
            (2, "Rexene plant", "Left wall, by heating chambers", 100, 700, 17, 103),
            (3, "Stenter side", "Top left corner of the aisle", 310, 262, 23, 65),
            (4, "Dyeing area", "Top, above Hydro", 715, 238, 14, 89),
            (5, "Weaving and inspection", "Top right", 1275, 218, 19, 118),
            (6, "Right gate and security", "Bottom right", 1325, 905, 26, 100),
            (7, "Boiler & Cooling Tower", "Bottom center", 700, 905, 16, 63),
        ]
        for order, name, area, x, y, min_walk, to_next in checkpoint_data:
            cp = Checkpoint.query.filter_by(site_id=site.id, order=order).first()
            if not cp:
                cp = Checkpoint(
                    site_id=site.id,
                    order=order,
                    name=name,
                    area=area,
                    map_x=x,
                    map_y=y,
                    min_walk_seconds=min_walk,
                    to_next_ft=to_next,
                )
                db.session.add(cp)
                print(f"Created checkpoint: {order} {name}")

        # ── Shift ────────────────────────────────────────────────────────────────
        shift = Shift.query.filter_by(site_id=site.id, name="Day Shift").first()
        if not shift:
            shift = Shift(
                site_id=site.id,
                name="Day Shift",
                start_time="08:00",
                end_time="20:00",
            )
            db.session.add(shift)
            db.session.flush()
            print("Created shift: Day Shift 08:00-20:00")

        # ── Roster ───────────────────────────────────────────────────────────────
        for i, guard in enumerate(guards, 1):
            existing = Roster.query.filter_by(shift_id=shift.id, user_id=guard.id).first()
            if not existing:
                roster = Roster(
                    shift_id=shift.id,
                    user_id=guard.id,
                    rotation_position=i,
                )
                db.session.add(roster)
        print(f"Added {len(guards)} guards to roster")

        db.session.commit()

        # Already seeded? Don't create duplicate rounds / scans.
        if Round.query.filter_by(site_id=site.id).count() > 0:
            print("Rounds already exist - skipping round seeding.")
            print("  Admin: admin@demo.com / Admin1234!")
            print("  Guards: guard1@demo.com through guard6@demo.com / Guard1234!")
            return

        # ── Rounds for 2026-12-09 ─────────────────────────────────────────────
        # Create rounds manually for the demo day
        target_date = date(2026, 12, 9)

        # Create rounds for the shift (08:00 to 20:00, hourly)
        tz = pytz.timezone(site.timezone)
        window_minutes = 15
        due_minutes = 20

        # Create rounds for each hour of the shift
        roster = Roster.query.filter_by(shift_id=shift.id).order_by(Roster.rotation_position).all()
        guard_ids = [r.user_id for r in roster]

        round_number = 0
        for hour in range(8, 20):  # 08:00 to 19:00
            local_time = tz.localize(datetime(2026, 12, 9, hour, 0))
            utc_time = local_time.astimezone(pytz.utc).replace(tzinfo=None)

            guard_id = guard_ids[round_number % len(guard_ids)] if guard_ids else guards[0].id

            new_round = Round(
                site_id=site.id,
                shift_id=shift.id,
                scheduled_for=utc_time,
                window_opens=utc_time,
                must_start_by=utc_time + timedelta(minutes=window_minutes),
                due_by=utc_time + timedelta(minutes=window_minutes + due_minutes),
                assigned_guard_id=guard_id,
                status=RoundStatus.scheduled,
            )
            db.session.add(new_round)
            round_number += 1

        db.session.commit()

        # Modify a few rounds for demo:
        # 08:00 complete, 09:00 incomplete, 10:00 missed
        rounds = Round.query.filter_by(site_id=site.id).order_by(Round.scheduled_for).all()

        from app.models.scan import Scan
        cps = Checkpoint.query.filter_by(site_id=site.id).order_by(Checkpoint.order).all()

        # 08:00 - complete
        r08 = next((r for r in rounds if r.scheduled_for.hour == 8), None)
        if r08:
            r08.status = RoundStatus.complete
            r08.actual_guard_id = guards[0].id
            r08.started_at = r08.scheduled_for
            r08.closed_at = r08.scheduled_for + timedelta(minutes=8)
            for idx, cp in enumerate(cps):
                db.session.add(Scan(
                    round_id=r08.id,
                    checkpoint_id=cp.id,
                    guard_id=guards[0].id,
                    server_time=r08.started_at + timedelta(seconds=idx * 20),
                    valid=True,
                    idempotency_key=f"seed-{r08.id}-{cp.id}",
                ))

        # 09:00 - incomplete (missing CP4)
        r09 = next((r for r in rounds if r.scheduled_for.hour == 9), None)
        if r09:
            r09.status = RoundStatus.incomplete
            r09.actual_guard_id = guards[1].id
            r09.started_at = r09.scheduled_for
            r09.closed_at = r09.scheduled_for + timedelta(minutes=6)
            for idx, cp in enumerate(cps):
                if cp.order == 4:
                    continue  # skip CP4 → incomplete
                db.session.add(Scan(
                    round_id=r09.id,
                    checkpoint_id=cp.id,
                    guard_id=guards[1].id,
                    server_time=r09.started_at + timedelta(seconds=idx * 20),
                    valid=True,
                    idempotency_key=f"seed-{r09.id}-{cp.id}",
                ))

        # 10:00 - missed
        r10 = next((r for r in rounds if r.scheduled_for.hour == 10), None)
        if r10:
            r10.status = RoundStatus.missed

        db.session.commit()
        print(f"Created {len(rounds)} rounds for {target_date}")

        # ── Done ────────────────────────────────────────────────────────────────
        print("\n[OK] Seed complete!")
        print(f"  Admin: admin@demo.com / Admin1234!")
        print(f"  Guards: guard1@demo.com through guard6@demo.com / Guard1234!")
        print(f"  Date: {target_date}")
        print(f"  Rounds: 08:00 (complete), 09:00 (incomplete), 10:00 (missed), rest scheduled")


if __name__ == "__main__":
    seed()