from functools import wraps
from flask import jsonify
from flask_jwt_extended import verify_jwt_in_request, get_jwt, get_jwt_identity
from app.models.user import User, UserRole, UserStatus


def require_role(*roles):
    """Decorator: require JWT and that the user's role is one of the given roles."""
    def decorator(fn):
        @wraps(fn)
        def wrapper(*args, **kwargs):
            verify_jwt_in_request()
            claims = get_jwt()
            if claims.get("role") not in roles:
                return jsonify({"error": "Insufficient permissions"}), 403
            return fn(*args, **kwargs)
        return wrapper
    return decorator


def require_admin(fn):
    return require_role(UserRole.admin.value)(fn)


def require_active_guard(fn):
    """Decorator: require approved guard (or admin can also scan)."""
    @wraps(fn)
    def wrapper(*args, **kwargs):
        verify_jwt_in_request()
        user_id = int(get_jwt_identity())
        user = User.query.get(user_id)
        if not user:
            return jsonify({"error": "User not found"}), 404
        if user.status != UserStatus.approved:
            return jsonify({"error": "Account not approved"}), 403
        return fn(*args, **kwargs)
    return wrapper


def get_current_user() -> User | None:
    """Return the current user from JWT, or None."""
    try:
        verify_jwt_in_request()
        user_id = int(get_jwt_identity())
        return User.query.get(user_id)
    except Exception:
        return None
