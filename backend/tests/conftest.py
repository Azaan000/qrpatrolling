"""Shared pytest fixtures."""
import pytest
from datetime import datetime, timedelta
from app import create_app
from app.extensions import db as _db
from app.config import Config


class TestConfig(Config):
    TESTING = True
    SQLALCHEMY_DATABASE_URI = "sqlite:///:memory:"
    JWT_SECRET_KEY = "test-jwt-secret-long-enough-for-hs256-32b"
    SECRET_KEY = "test-secret-key-long-enough-to-use"
    WTF_CSRF_ENABLED = False
    RATELIMIT_ENABLED = False
    RATELIMIT_STORAGE_URI = "memory://"


@pytest.fixture(scope="session")
def app():
    app = create_app(TestConfig)
    with app.app_context():
        _db.create_all()
        yield app
        _db.drop_all()


@pytest.fixture(scope="function", autouse=True)
def clean_db(app):
    """
    Wipe all rows before each test so fixtures start from a clean slate.
    Uses DELETE (not DROP) so the schema persists across the session.
    """
    with app.app_context():
        # Reverse FK order
        from app.models.scan import Scan
        from app.models.round import Round
        from app.models.roster import Roster
        from app.models.tokens import RefreshToken, QrNonce
        from app.models.notification import Notification
        from app.models.audit_log import AuditLog
        from app.models.checkpoint import Checkpoint
        from app.models.shift import Shift
        from app.models.user import User
        from app.models.site import Site
        for model in [Scan, Round, Roster, RefreshToken, QrNonce,
                      Notification, AuditLog, Checkpoint, Shift, User, Site]:
            _db.session.query(model).delete()
        _db.session.commit()
        yield


@pytest.fixture(scope="function")
def db(app):
    with app.app_context():
        yield _db


@pytest.fixture(scope="function")
def client(app):
    return app.test_client()


@pytest.fixture(scope="function")
def seed_site(db):
    from app.models.site import Site
    site = Site(name="Test Site", timezone="Asia/Karachi")
    db.session.add(site)
    db.session.commit()
    return site


@pytest.fixture(scope="function")
def seed_admin(db, seed_site):
    from app.models.user import User, UserRole, UserStatus
    u = User(
        site_id=seed_site.id,
        name="Admin",
        email="admin@test.com",
        phone="+1234567890",
        role=UserRole.admin,
        status=UserStatus.approved,
    )
    u.set_password("Admin1234!")
    db.session.add(u)
    db.session.commit()
    return u


@pytest.fixture(scope="function")
def seed_guard(db, seed_site):
    from app.models.user import User, UserRole, UserStatus
    u = User(
        site_id=seed_site.id,
        name="Guard 1",
        email="guard1@test.com",
        phone="+1234567891",
        role=UserRole.guard,
        status=UserStatus.approved,
    )
    u.set_password("Guard1234!")
    db.session.add(u)
    db.session.commit()
    return u


@pytest.fixture(scope="function")
def seed_shift(db, seed_site):
    from app.models.shift import Shift
    s = Shift(site_id=seed_site.id, name="Day Shift",
              start_time="08:00", end_time="20:00")
    db.session.add(s)
    db.session.commit()
    return s


@pytest.fixture(scope="function")
def seed_roster(db, seed_guard, seed_shift):
    from app.models.roster import Roster
    r = Roster(shift_id=seed_shift.id, user_id=seed_guard.id, rotation_position=1)
    db.session.add(r)
    db.session.commit()
    return r


@pytest.fixture(scope="function")
def seed_checkpoints(db, seed_site):
    from app.models.checkpoint import Checkpoint
    data = [
        (1, "Gate #01 (left)",         345,  945,  0, 78),
        (2, "Rexene plant",             100,  700, 17, 103),
        (3, "Stenter side",             310,  262, 23, 65),
        (4, "Dyeing area",              715,  238, 14, 89),
        (5, "Weaving and inspection",  1275,  218, 19, 118),
        (6, "Right gate and security", 1325,  905, 26, 163),
    ]
    cps = []
    for order, name, x, y, min_walk, to_next in data:
        cp = Checkpoint(
            site_id=seed_site.id,
            order=order, name=name,
            map_x=x, map_y=y,
            min_walk_seconds=min_walk,
            to_next_ft=to_next,
        )
        db.session.add(cp)
        cps.append(cp)
    db.session.commit()
    return cps


@pytest.fixture(scope="function")
def open_round(db, seed_site, seed_shift, seed_guard, seed_checkpoints):
    """An open round ready to be started by seed_guard."""
    from app.models.round import Round, RoundStatus
    now = datetime.utcnow()
    r = Round(
        site_id=seed_site.id,
        shift_id=seed_shift.id,
        scheduled_for=now,
        window_opens=now - timedelta(minutes=1),
        must_start_by=now + timedelta(minutes=14),
        due_by=now + timedelta(minutes=20),
        assigned_guard_id=seed_guard.id,
        status=RoundStatus.open,
    )
    db.session.add(r)
    db.session.commit()
    return r
