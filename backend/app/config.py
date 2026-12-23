import os
from datetime import timedelta
import sys


def _database_url(default=None):
    """Read DATABASE_URL, upgrading the legacy 'postgres://' scheme that some
    providers emit (SQLAlchemy 1.4+/2.0 only accepts 'postgresql://')."""
    backend_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    url = os.environ.get("DATABASE_URL")
    if url:
        if url.startswith("postgres://"):
            url = "postgresql://" + url[len("postgres://"):]
        elif url.startswith("sqlite:///") and url != "sqlite:///:memory:":
            rel_path = url[len("sqlite:///"):]
            # Resolve relative SQLite paths against backend_dir and ensure parent dir exists
            if not os.path.isabs(rel_path):
                abs_path = os.path.join(backend_dir, rel_path)
            else:
                abs_path = rel_path
            parent_dir = os.path.dirname(abs_path)
            if parent_dir:
                os.makedirs(parent_dir, exist_ok=True)
            url = f"sqlite:///{abs_path.replace(os.sep, '/')}"
        return url

    # Default to instance/patrol.db (absolute path)
    if default is None:
        instance_path = os.path.join(backend_dir, 'instance')
        os.makedirs(instance_path, exist_ok=True)
        db_path = os.path.join(instance_path, 'patrol.db')
        # Use forward slashes for SQLite URI even on Windows
        db_path = db_path.replace('\\', '/')
        default = f"sqlite:///{db_path}"
    return default


class Config:
    SECRET_KEY = os.environ.get("SECRET_KEY", "dev-secret-change-in-production")
    JWT_SECRET_KEY = os.environ.get("JWT_SECRET_KEY", "jwt-secret-change-in-production")

    # Refuse to start with default secrets in production
    @classmethod
    def validate(cls):
        """Validate critical config values before app starts."""
        env = os.environ.get("FLASK_ENV", "development")
        if env == "production":
            if cls.SECRET_KEY == "dev-secret-change-in-production":
                print("FATAL: SECRET_KEY must be changed in production!", file=sys.stderr)
                sys.exit(1)
            if cls.JWT_SECRET_KEY == "jwt-secret-change-in-production":
                print("FATAL: JWT_SECRET_KEY must be changed in production!", file=sys.stderr)
                sys.exit(1)

    JWT_ACCESS_TOKEN_EXPIRES = timedelta(minutes=15)
    JWT_REFRESH_TOKEN_EXPIRES = timedelta(days=7)
    JWT_TOKEN_LOCATION = ["headers"]  # Header-only auth (no cookies) for API security
    JWT_COOKIE_SECURE = False
    JWT_COOKIE_SAMESITE = "Lax"
    JWT_COOKIE_CSRF_PROTECT = False  # N/A - using header-only auth

    SQLALCHEMY_TRACK_MODIFICATIONS = False

    # First-user admin signup (only when explicitly enabled)
    ALLOW_FIRST_ADMIN_SIGNUP = os.environ.get("ALLOW_FIRST_ADMIN_SIGNUP", "false").lower() == "true"
    ENABLE_DEMO_MODE = os.environ.get(
        "ENABLE_DEMO_MODE",
        "true" if os.environ.get("FLASK_ENV", "development") != "production" else "false",
    ).lower() == "true"

    WHATSAPP_PROVIDER = os.environ.get("WHATSAPP_PROVIDER", "mock")
    WHATSAPP_PHONE_NUMBER_ID = os.environ.get("WHATSAPP_PHONE_NUMBER_ID", "")
    WHATSAPP_ACCESS_TOKEN = os.environ.get("WHATSAPP_ACCESS_TOKEN", "")

    TZ = os.environ.get("TZ", "Asia/Karachi")

    ROUND_WINDOW_MINUTES = int(os.environ.get("ROUND_WINDOW_MINUTES", "15"))
    ROUND_DUE_MINUTES = int(os.environ.get("ROUND_DUE_MINUTES", "20"))

    RATELIMIT_DEFAULT = "5000 per hour;500 per minute"
    RATELIMIT_STORAGE_URI = "memory://"


class DevelopmentConfig(Config):
    DEBUG = True
    SQLALCHEMY_DATABASE_URI = _database_url()
    JWT_COOKIE_SECURE = False
    RATELIMIT_ENABLED = False


class ProductionConfig(Config):
    DEBUG = False
    SQLALCHEMY_DATABASE_URI = _database_url()
    JWT_COOKIE_SECURE = True


config_map = {
    "development": DevelopmentConfig,
    "production": ProductionConfig,
}


def get_config():
    env = os.environ.get("FLASK_ENV", "development")
    return config_map.get(env, DevelopmentConfig)
