from flask import Blueprint, request, jsonify
from flask_jwt_extended import jwt_required, get_jwt_identity
from app.extensions import db
from app.models import Incident, IncidentSeverity, IncidentStatus, IncidentType, User, Checkpoint, Round, Scan
from app.sse import broadcast_event
from datetime import datetime

incidents_bp = Blueprint("incidents", __name__)


@incidents_bp.route("/incidents", methods=["POST"])
@jwt_required()
def create_incident():
    """Create a new incident report"""
    user_id = int(get_jwt_identity())
    user = User.query.get(user_id)

    if not user:
        return jsonify({"error": "User not found"}), 404

    data = request.get_json(silent=True) or {}

    # Validate required fields
    if not data.get("checkpoint_id"):
        return jsonify({"error": "checkpoint_id is required"}), 400
    if not data.get("incident_type"):
        return jsonify({"error": "incident_type is required"}), 400
    if not data.get("title"):
        return jsonify({"error": "title is required"}), 400
    if not data.get("description"):
        return jsonify({"error": "description is required"}), 400

    # Verify checkpoint exists and belongs to user's site
    checkpoint = Checkpoint.query.get(data["checkpoint_id"])
    if not checkpoint:
        return jsonify({"error": "Checkpoint not found"}), 404
    if checkpoint.site_id != user.site_id:
        return jsonify({"error": "Access denied"}), 403

    # Validate incident type
    try:
        incident_type = IncidentType(data["incident_type"])
    except ValueError:
        return jsonify({"error": "Invalid incident_type"}), 400

    # Validate severity if provided
    severity = IncidentSeverity.MEDIUM  # Default
    if data.get("severity"):
        try:
            severity = IncidentSeverity(data["severity"])
        except ValueError:
            return jsonify({"error": "Invalid severity"}), 400

    # Create incident
    incident = Incident(
        checkpoint_id=data["checkpoint_id"],
        round_id=data.get("round_id"),
        scan_id=data.get("scan_id"),
        reported_by=user_id,
        incident_type=incident_type,
        severity=severity,
        title=data["title"],
        description=data["description"],
        photo_data=data.get("photo_data"),
    )

    db.session.add(incident)
    db.session.commit()

    # Broadcast incident event via SSE
    broadcast_event("incident_reported", {
        "incident_id": incident.id,
        "checkpoint_id": incident.checkpoint_id,
        "checkpoint_name": checkpoint.name,
        "severity": incident.severity.value,
        "title": incident.title,
        "reporter_name": user.name,
    }, site_id=user.site_id)

    # Enqueue WhatsApp alert for incident
    try:
        from app.notifications.queue import send_notification
        send_notification(
            site_id=user.site_id,
            event_type="incident_reported",
            message=(
                f"[{incident.severity.value.upper()}] Incident at Checkpoint #{checkpoint.order} "
                f"({checkpoint.name}): {incident.title} - reported by {user.name}"
            ),
            round_id=incident.round_id,
            checkpoint_id=checkpoint.id,
            guard_id=user.id,
        )
    except Exception as e:
        print(f"Incident notification error: {e}")

    return jsonify(incident.to_dict()), 201


@incidents_bp.route("/incidents/sos", methods=["POST"])
@jwt_required()
def trigger_sos():
    """One-tap emergency SOS alert from a guard."""
    user_id = int(get_jwt_identity())
    user = User.query.get(user_id)
    if not user:
        return jsonify({"error": "User not found"}), 404

    data = request.get_json(silent=True) or {}
    checkpoint = None
    if data.get("checkpoint_id"):
        checkpoint = Checkpoint.query.filter_by(id=data["checkpoint_id"], site_id=user.site_id).first()
    if not checkpoint:
        checkpoint = Checkpoint.query.filter_by(site_id=user.site_id, active=True).order_by(Checkpoint.order).first()
    if not checkpoint:
        checkpoint = Checkpoint.query.filter_by(site_id=user.site_id).first()
    if not checkpoint:
        return jsonify({"error": "No checkpoint configured for site"}), 400

    note = (data.get("note") or "").strip()
    description = f"EMERGENCY SOS triggered by {user.name}" + (f": {note}" if note else " — immediate assistance required!")

    incident = Incident(
        checkpoint_id=checkpoint.id,
        round_id=data.get("round_id"),
        reported_by=user_id,
        incident_type=IncidentType.SECURITY_BREACH,
        severity=IncidentSeverity.CRITICAL,
        title="SOS EMERGENCY ALERT",
        description=description,
    )
    db.session.add(incident)
    db.session.commit()

    broadcast_event("incident_reported", {
        "incident_id": incident.id,
        "checkpoint_id": checkpoint.id,
        "checkpoint_name": checkpoint.name,
        "severity": incident.severity.value,
        "title": incident.title,
        "reporter_name": user.name,
    }, site_id=user.site_id)

    try:
        from app.notifications.queue import send_notification
        send_notification(
            site_id=user.site_id,
            event_type="incident_reported",
            message=f"[SOS CRITICAL] Emergency alert triggered by {user.name} (Checkpoint #{checkpoint.order}: {checkpoint.name})",
            round_id=incident.round_id,
            checkpoint_id=checkpoint.id,
            guard_id=user.id,
            force=True,
        )
    except Exception as e:
        print(f"SOS notification error: {e}")

    return jsonify(incident.to_dict()), 201


@incidents_bp.route("/incidents", methods=["GET"])
@jwt_required()
def get_incidents():
    """Get incidents with optional filters"""
    user_id = int(get_jwt_identity())
    user = User.query.get(user_id)

    if not user:
        return jsonify({"error": "User not found"}), 404

    # Build query scoped to user's site
    query = Incident.query.join(Checkpoint, Incident.checkpoint_id == Checkpoint.id).filter(
        Checkpoint.site_id == user.site_id
    )

    # Filter by checkpoint
    checkpoint_id = request.args.get("checkpoint_id", type=int)
    if checkpoint_id:
        query = query.filter(Incident.checkpoint_id == checkpoint_id)

    # Filter by status
    status = request.args.get("status")
    if status:
        try:
            query = query.filter(Incident.status == IncidentStatus(status))
        except ValueError:
            return jsonify({"error": "Invalid status"}), 400

    # Filter by severity
    severity = request.args.get("severity")
    if severity:
        try:
            query = query.filter(Incident.severity == IncidentSeverity(severity))
        except ValueError:
            return jsonify({"error": "Invalid severity"}), 400

    # Filter by round
    round_id = request.args.get("round_id", type=int)
    if round_id:
        query = query.filter(Incident.round_id == round_id)

    # Filter by reporter (guards can see only their own, admins see all)
    if user.role.value != "admin":
        query = query.filter(Incident.reported_by == user_id)

    # Order by most recent first
    query = query.order_by(Incident.created_at.desc())

    # Pagination
    page = request.args.get("page", 1, type=int)
    per_page = request.args.get("per_page", 50, type=int)

    paginated = query.paginate(page=page, per_page=per_page, error_out=False)

    return jsonify({
        "incidents": [inc.to_dict() for inc in paginated.items],
        "total": paginated.total,
        "pages": paginated.pages,
        "current_page": page
    })


@incidents_bp.route("/incidents/<int:incident_id>", methods=["GET"])
@jwt_required()
def get_incident(incident_id):
    """Get a specific incident"""
    user_id = int(get_jwt_identity())
    user = User.query.get(user_id)

    if not user:
        return jsonify({"error": "User not found"}), 404

    incident = Incident.query.get(incident_id)
    if not incident:
        return jsonify({"error": "Incident not found"}), 404

    if incident.checkpoint and incident.checkpoint.site_id != user.site_id:
        return jsonify({"error": "Access denied"}), 403

    # Guards can only see their own incidents
    if user.role.value != "admin" and incident.reported_by != user_id:
        return jsonify({"error": "Access denied"}), 403

    return jsonify(incident.to_dict())


@incidents_bp.route("/incidents/<int:incident_id>", methods=["PATCH"])
@jwt_required()
def update_incident(incident_id):
    """Update incident status or add resolution (admin only)"""
    user_id = int(get_jwt_identity())
    user = User.query.get(user_id)

    if not user or user.role.value != "admin":
        return jsonify({"error": "Admin access required"}), 403

    incident = Incident.query.get(incident_id)
    if not incident:
        return jsonify({"error": "Incident not found"}), 404

    if incident.checkpoint and incident.checkpoint.site_id != user.site_id:
        return jsonify({"error": "Access denied"}), 403

    data = request.get_json(silent=True) or {}

    # Update status
    if "status" in data:
        try:
            incident.status = IncidentStatus(data["status"])
        except ValueError:
            return jsonify({"error": "Invalid status"}), 400

    # Update severity
    if "severity" in data:
        try:
            incident.severity = IncidentSeverity(data["severity"])
        except ValueError:
            return jsonify({"error": "Invalid severity"}), 400

    # Mark as resolved
    if data.get("status") == "resolved" or data.get("resolved"):
        incident.resolved_by = user_id
        incident.resolved_at = datetime.utcnow()
        if "resolution_notes" in data:
            incident.resolution_notes = data["resolution_notes"]

    incident.updated_at = datetime.utcnow()
    db.session.commit()

    # Broadcast update
    broadcast_event("incident_updated", {
        "incident_id": incident.id,
        "status": incident.status.value,
        "severity": incident.severity.value,
    })

    return jsonify(incident.to_dict())


@incidents_bp.route("/incidents/<int:incident_id>", methods=["DELETE"])
@jwt_required()
def delete_incident(incident_id):
    """Delete an incident (admin only)"""
    user_id = int(get_jwt_identity())
    user = User.query.get(user_id)

    if not user or user.role.value != "admin":
        return jsonify({"error": "Admin access required"}), 403

    incident = Incident.query.get(incident_id)
    if not incident:
        return jsonify({"error": "Incident not found"}), 404

    if incident.checkpoint and incident.checkpoint.site_id != user.site_id:
        return jsonify({"error": "Access denied"}), 403

    db.session.delete(incident)
    db.session.commit()

    return jsonify({"message": "Incident deleted"}), 200


@incidents_bp.route("/checkpoints/<int:checkpoint_id>/incidents", methods=["GET"])
@jwt_required()
def get_checkpoint_incidents(checkpoint_id):
    """Get all incidents for a specific checkpoint"""
    user_id = int(get_jwt_identity())
    user = User.query.get(user_id)
    if not user:
        return jsonify({"error": "User not found"}), 404

    checkpoint = Checkpoint.query.get(checkpoint_id)
    if not checkpoint:
        return jsonify({"error": "Checkpoint not found"}), 404
    if checkpoint.site_id != user.site_id:
        return jsonify({"error": "Access denied"}), 403

    query = Incident.query.filter_by(checkpoint_id=checkpoint_id)
    if user.role.value != "admin":
        query = query.filter_by(reported_by=user_id)
    incidents = query.order_by(Incident.created_at.desc()).all()

    return jsonify([inc.to_dict() for inc in incidents])


@incidents_bp.route("/incidents/stats", methods=["GET"])
@jwt_required()
def get_incident_stats():
    """Get incident statistics (admin only)"""
    user_id = int(get_jwt_identity())
    user = User.query.get(user_id)

    if not user or user.role.value != "admin":
        return jsonify({"error": "Admin access required"}), 403

    base_query = Incident.query.join(
        Checkpoint, Incident.checkpoint_id == Checkpoint.id
    ).filter(Checkpoint.site_id == user.site_id)

    # Total incidents for this site
    total = base_query.count()

    # By status
    by_status = {
        status.value: base_query.filter(Incident.status == status).count()
        for status in IncidentStatus
    }

    # By severity
    by_severity = {
        severity.value: base_query.filter(Incident.severity == severity).count()
        for severity in IncidentSeverity
    }

    # By type
    by_type = {
        itype.value: base_query.filter(Incident.incident_type == itype).count()
        for itype in IncidentType
    }

    # Open incidents (not resolved or closed)
    open_incidents = base_query.filter(
        Incident.status.in_([IncidentStatus.REPORTED, IncidentStatus.IN_PROGRESS])
    ).count()

    return jsonify({
        "total": total,
        "open": open_incidents,
        "by_status": by_status,
        "by_severity": by_severity,
        "by_type": by_type
    })
