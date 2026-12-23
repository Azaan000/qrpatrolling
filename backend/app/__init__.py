import os
from flask import Flask, request
from dotenv import load_dotenv

load_dotenv()


def create_app(config=None):
    from app.config import get_config
    from app.extensions import db, migrate, jwt, limiter, scheduler

    app = Flask(__name__, instance_relative_config=True)

    # Ensure instance folder exists
    os.makedirs(app.instance_path, exist_ok=True)

    # Load config
    cfg = config or get_config()
    app.config.from_object(cfg)

    # Validate critical config values (refuses to start with default secrets in production)
    cfg.validate()

    # Init extensions
    db.init_app(app)
    migrate.init_app(app, db)
    jwt.init_app(app)
    limiter.init_app(app)

    # Register blueprints
    from app.auth.routes import auth_bp
    from app.rounds.routes import rounds_bp
    from app.admin.guards import guards_bp
    from app.admin.checkpoints import checkpoints_bp
    from app.admin.checkpoint_metadata import checkpoint_metadata_bp
    from app.admin.roster import roster_bp
    from app.admin.reports import reports_bp
    from app.admin.audit import audit_bp
    from app.notifications.routes import notifications_bp
    from app.incidents.routes import incidents_bp
    from app.sse import sse_bp
    from app.demo import demo_bp
    from app.schedules import shift_templates_bp, schedules_bp, leave_requests_bp, availability_bp
    from app.routes.routes import routes_bp

    app.register_blueprint(auth_bp, url_prefix="/api/auth")
    app.register_blueprint(rounds_bp, url_prefix="/api")
    app.register_blueprint(guards_bp, url_prefix="/api/admin")
    app.register_blueprint(checkpoints_bp, url_prefix="/api")
    app.register_blueprint(checkpoint_metadata_bp, url_prefix="/api")
    app.register_blueprint(routes_bp, url_prefix="/api")
    app.register_blueprint(roster_bp, url_prefix="/api")
    app.register_blueprint(reports_bp, url_prefix="/api")
    app.register_blueprint(audit_bp, url_prefix="/api/admin")
    app.register_blueprint(notifications_bp, url_prefix="/api")
    app.register_blueprint(incidents_bp, url_prefix="/api")
    app.register_blueprint(sse_bp, url_prefix="/api")
    app.register_blueprint(demo_bp, url_prefix="/api/demo")
    app.register_blueprint(shift_templates_bp, url_prefix="/api")
    app.register_blueprint(schedules_bp, url_prefix="/api")
    app.register_blueprint(leave_requests_bp, url_prefix="/api")
    app.register_blueprint(availability_bp, url_prefix="/api")

    # CORS configuration
    from flask_cors import CORS
    allowed_origins = [
        "http://localhost:5173",
        "http://localhost:5174",
        "http://127.0.0.1:5173",
        "http://127.0.0.1:5174",
        "https://localhost",          # Capacitor Android
        "http://localhost",           # Capacitor / local preview
        "capacitor://localhost",      # Capacitor iOS / Android
        "http://tauri.localhost",     # Tauri v2 Windows
        "https://tauri.localhost",    # Tauri v2
        "tauri://localhost",          # Tauri macOS/Linux
        "https://qrpatrolling.vercel.app",  # Production frontend
    ]
    frontend_origin = os.environ.get("FRONTEND_ORIGIN", "")
    if frontend_origin:
        for origin in frontend_origin.split(","):
            origin = origin.strip()
            if origin and origin not in allowed_origins:
                allowed_origins.append(origin)

    CORS(app,
         origins=allowed_origins,
         supports_credentials=True,
         allow_headers=["Content-Type", "Authorization"],
         expose_headers=["Content-Type", "Authorization"],
         methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"])

    @app.route("/api/health")
    def health():
        return {"status": "ok"}

    # Start APScheduler (not in testing)
    if not app.config.get("TESTING"):
        _ensure_schema_columns(app, db)
        _start_scheduler(app, scheduler)

    return app


def _ensure_schema_columns(app, db):
    """Ensure additive columns exist on pre-existing databases."""
    try:
        with app.app_context():
            inspector = db.inspect(db.engine)
            if "schedules" in inspector.get_table_names():
                cols = {c["name"] for c in inspector.get_columns("schedules")}
                if "route_id" not in cols:
                    db.session.execute(db.text("ALTER TABLE schedules ADD COLUMN route_id INTEGER"))
                    db.session.commit()
    except Exception:
        db.session.rollback()


def _start_scheduler(app, scheduler):
    """
    Use MemoryJobStore so APScheduler never tries to pickle closures.
    Jobs are module-level functions that accept no args; we store the
    app reference in a module global so they can push an app context.
    """
    import app.scheduler_jobs as sj

    # Give the jobs a reference to the Flask app
    sj._flask_app = app

    scheduler.configure(
        jobstores={"default": {"type": "memory"}},
        job_defaults={"coalesce": True, "max_instances": 1},
    )

    scheduler.add_job(
        sj.job_open_windows,
        "interval", minutes=1, id="open_windows", replace_existing=True,
    )
    scheduler.add_job(
        sj.job_miss_rounds,
        "interval", minutes=1, id="miss_rounds", replace_existing=True,
    )
    scheduler.add_job(
        sj.job_overdue_rounds,
        "interval", minutes=1, id="overdue_rounds", replace_existing=True,
    )
    scheduler.add_job(
        sj.job_notify_queue,
        "interval", seconds=30, id="notify_queue", replace_existing=True,
    )
    scheduler.add_job(
        sj.job_create_scheduled_rounds,
        "interval", hours=1, id="create_scheduled_rounds", replace_existing=True,
    )
    scheduler.add_job(
        sj.job_shift_no_show,
        "interval", minutes=5, id="shift_no_show", replace_existing=True,
    )
    scheduler.add_job(
        sj.job_shift_summaries,
        "interval", minutes=5, id="shift_summaries", replace_existing=True,
    )

    if not scheduler.running:
        scheduler.start()
