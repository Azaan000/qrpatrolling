from flask import Blueprint, request, jsonify
from flask_jwt_extended import verify_jwt_in_request

from app.extensions import db
from app.models.route import Route
from app.models.checkpoint import Checkpoint
from app.auth.decorators import require_admin, get_current_user

routes_bp = Blueprint("routes", __name__)


@routes_bp.route("/routes", methods=["GET"])
def list_routes():
    """Get all routes for the current site"""
    try:
        verify_jwt_in_request()
    except Exception:
        return jsonify({"error": "Authentication required"}), 401

    user = get_current_user()
    if not user:
        return jsonify({"error": "User not found"}), 404

    routes = Route.query.filter_by(
        site_id=user.site_id,
        is_active=True
    ).order_by(Route.is_default.desc(), Route.name).all()

    return jsonify({"routes": [route.to_dict() for route in routes]})


@routes_bp.route("/routes/<int:route_id>", methods=["GET"])
def get_route(route_id):
    """Get a single route with checkpoint details"""
    try:
        verify_jwt_in_request()
    except Exception:
        return jsonify({"error": "Authentication required"}), 401

    user = get_current_user()
    route = Route.query.get_or_404(route_id)

    if route.site_id != user.site_id:
        return jsonify({"error": "Access denied"}), 403

    # Get checkpoint details
    checkpoints = []
    if route.checkpoint_sequence:
        for cp_id in route.checkpoint_sequence:
            checkpoint = Checkpoint.query.get(cp_id)
            if checkpoint:
                checkpoints.append(checkpoint.to_dict())

    result = route.to_dict()
    result['checkpoints'] = checkpoints

    return jsonify(result)


@routes_bp.route("/routes", methods=["POST"])
@require_admin
def create_route():
    """Create a new route"""
    user = get_current_user()
    data = request.get_json() or {}

    required_fields = ['name', 'checkpoint_sequence']
    for field in required_fields:
        if not data.get(field):
            return jsonify({"error": f"{field} is required"}), 400

    # Validate checkpoint sequence
    checkpoint_ids = data['checkpoint_sequence']
    if not isinstance(checkpoint_ids, list) or len(checkpoint_ids) < 2:
        return jsonify({"error": "Route must have at least 2 checkpoints"}), 400

    # Verify all checkpoints exist and belong to the site
    for cp_id in checkpoint_ids:
        checkpoint = Checkpoint.query.get(cp_id)
        if not checkpoint or checkpoint.site_id != user.site_id:
            return jsonify({"error": f"Invalid checkpoint ID: {cp_id}"}), 400

    # If this is marked as default, unset other defaults
    if data.get('is_default', False):
        Route.query.filter_by(site_id=user.site_id, is_default=True).update({'is_default': False})

    route = Route(
        site_id=user.site_id,
        name=data['name'],
        description=data.get('description'),
        checkpoint_sequence=checkpoint_ids,
        is_active=data.get('is_active', True),
        is_default=data.get('is_default', False)
    )

    db.session.add(route)
    db.session.commit()

    return jsonify(route.to_dict()), 201


@routes_bp.route("/routes/<int:route_id>", methods=["PUT"])
@require_admin
def update_route(route_id):
    """Update a route"""
    user = get_current_user()
    route = Route.query.get_or_404(route_id)

    if route.site_id != user.site_id:
        return jsonify({"error": "Access denied"}), 403

    data = request.get_json() or {}

    # Validate checkpoint sequence if provided
    if 'checkpoint_sequence' in data:
        checkpoint_ids = data['checkpoint_sequence']
        if not isinstance(checkpoint_ids, list) or len(checkpoint_ids) < 2:
            return jsonify({"error": "Route must have at least 2 checkpoints"}), 400

        # Verify all checkpoints exist
        for cp_id in checkpoint_ids:
            checkpoint = Checkpoint.query.get(cp_id)
            if not checkpoint or checkpoint.site_id != user.site_id:
                return jsonify({"error": f"Invalid checkpoint ID: {cp_id}"}), 400

        route.checkpoint_sequence = checkpoint_ids

    # If setting as default, unset other defaults
    if data.get('is_default', False) and not route.is_default:
        Route.query.filter_by(site_id=user.site_id, is_default=True).update({'is_default': False})

    # Update fields
    if 'name' in data:
        route.name = data['name']
    if 'description' in data:
        route.description = data['description']
    if 'is_active' in data:
        route.is_active = data['is_active']
    if 'is_default' in data:
        route.is_default = data['is_default']

    db.session.commit()

    return jsonify(route.to_dict())


@routes_bp.route("/routes/<int:route_id>", methods=["DELETE"])
@require_admin
def delete_route(route_id):
    """Delete (deactivate) a route"""
    user = get_current_user()
    route = Route.query.get_or_404(route_id)

    if route.site_id != user.site_id:
        return jsonify({"error": "Access denied"}), 403

    # Cannot delete default route
    if route.is_default:
        return jsonify({"error": "Cannot delete the default route"}), 400

    # Soft delete
    route.is_active = False
    db.session.commit()

    return jsonify({"message": "Route deleted"}), 200


@routes_bp.route("/routes/<int:route_id>/set-default", methods=["POST"])
@require_admin
def set_default_route(route_id):
    """Set a route as the default"""
    user = get_current_user()
    route = Route.query.get_or_404(route_id)

    if route.site_id != user.site_id:
        return jsonify({"error": "Access denied"}), 403

    # Unset all other defaults
    Route.query.filter_by(site_id=user.site_id, is_default=True).update({'is_default': False})

    # Set this as default
    route.is_default = True
    db.session.commit()

    return jsonify(route.to_dict())
