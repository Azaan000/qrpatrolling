from flask import Blueprint, request, jsonify
from flask_jwt_extended import jwt_required, get_jwt_identity
from app.extensions import db
from app.models import User, Checkpoint, CheckpointMetadata, Scan, Incident
from datetime import datetime, date

checkpoint_metadata_bp = Blueprint("checkpoint_metadata", __name__)


@checkpoint_metadata_bp.route("/admin/checkpoints/<int:checkpoint_id>/metadata", methods=["GET"])
@jwt_required()
def get_checkpoint_metadata(checkpoint_id):
    """Get metadata for a specific checkpoint"""
    user_id = get_jwt_identity()
    user = User.query.get(user_id)

    if not user or user.role.value != "admin":
        return jsonify({"error": "Admin access required"}), 403

    checkpoint = Checkpoint.query.get(checkpoint_id)
    if not checkpoint:
        return jsonify({"error": "Checkpoint not found"}), 404
    if checkpoint.site_id != user.site_id:
        return jsonify({"error": "Access denied"}), 403

    metadata = CheckpointMetadata.query.filter_by(checkpoint_id=checkpoint_id).first()

    if not metadata:
        # Create default metadata
        metadata = CheckpointMetadata(checkpoint_id=checkpoint_id)
        db.session.add(metadata)
        db.session.commit()

    return jsonify(metadata.to_dict())


@checkpoint_metadata_bp.route("/admin/checkpoints/<int:checkpoint_id>/metadata", methods=["PUT", "PATCH"])
@jwt_required()
def update_checkpoint_metadata(checkpoint_id):
    """Update checkpoint metadata"""
    user_id = get_jwt_identity()
    user = User.query.get(user_id)

    if not user or user.role.value != "admin":
        return jsonify({"error": "Admin access required"}), 403

    checkpoint = Checkpoint.query.get(checkpoint_id)
    if not checkpoint:
        return jsonify({"error": "Checkpoint not found"}), 404
    if checkpoint.site_id != user.site_id:
        return jsonify({"error": "Access denied"}), 403

    metadata = CheckpointMetadata.query.filter_by(checkpoint_id=checkpoint_id).first()

    if not metadata:
        metadata = CheckpointMetadata(checkpoint_id=checkpoint_id)
        db.session.add(metadata)

    data = request.get_json(silent=True) or {}

    # Update fields
    if "qr_code_condition" in data:
        if data["qr_code_condition"] not in ["good", "faded", "damaged"]:
            return jsonify({"error": "Invalid qr_code_condition"}), 400
        metadata.qr_code_condition = data["qr_code_condition"]

    if "last_maintenance_date" in data:
        try:
            metadata.last_maintenance_date = datetime.strptime(data["last_maintenance_date"], "%Y-%m-%d").date()
        except ValueError:
            return jsonify({"error": "Invalid last_maintenance_date format. Use YYYY-MM-DD"}), 400

    if "next_maintenance_date" in data:
        try:
            metadata.next_maintenance_date = datetime.strptime(data["next_maintenance_date"], "%Y-%m-%d").date()
        except ValueError:
            return jsonify({"error": "Invalid next_maintenance_date format. Use YYYY-MM-DD"}), 400

    if "maintenance_notes" in data:
        metadata.maintenance_notes = data["maintenance_notes"]

    if "is_required" in data:
        metadata.is_required = bool(data["is_required"])

    if "requires_incident_check" in data:
        metadata.requires_incident_check = bool(data["requires_incident_check"])

    metadata.updated_at = datetime.utcnow()
    db.session.commit()

    return jsonify(metadata.to_dict())


@checkpoint_metadata_bp.route("/admin/checkpoints/<int:checkpoint_id>/instructions", methods=["PUT"])
@jwt_required()
def update_checkpoint_instructions(checkpoint_id):
    """Update checkpoint instructions"""
    user_id = get_jwt_identity()
    user = User.query.get(user_id)

    if not user or user.role.value != "admin":
        return jsonify({"error": "Admin access required"}), 403

    checkpoint = Checkpoint.query.get(checkpoint_id)
    if not checkpoint:
        return jsonify({"error": "Checkpoint not found"}), 404
    if checkpoint.site_id != user.site_id:
        return jsonify({"error": "Access denied"}), 403

    data = request.get_json(silent=True) or {}

    if "instructions" in data:
        checkpoint.instructions = data["instructions"]

    db.session.commit()

    return jsonify(checkpoint.to_dict())


@checkpoint_metadata_bp.route("/admin/checkpoints/<int:checkpoint_id>/statistics", methods=["GET"])
@jwt_required()
def get_checkpoint_statistics(checkpoint_id):
    """Get detailed statistics for a checkpoint"""
    user_id = get_jwt_identity()
    user = User.query.get(user_id)

    if not user or user.role.value != "admin":
        return jsonify({"error": "Admin access required"}), 403

    checkpoint = Checkpoint.query.get(checkpoint_id)
    if not checkpoint:
        return jsonify({"error": "Checkpoint not found"}), 404
    if checkpoint.site_id != user.site_id:
        return jsonify({"error": "Access denied"}), 403

    # Get scan statistics
    total_scans = Scan.query.filter_by(checkpoint_id=checkpoint_id, valid=True).count()

    # Get recent scans
    recent_scans = Scan.query.filter_by(
        checkpoint_id=checkpoint_id
    ).order_by(Scan.server_time.desc()).limit(10).all()

    # Get incidents
    total_incidents = Incident.query.filter_by(checkpoint_id=checkpoint_id).count()
    open_incidents = Incident.query.filter_by(checkpoint_id=checkpoint_id).filter(
        Incident.status.in_(["reported", "in_progress"])
    ).count()

    # Get metadata
    metadata = CheckpointMetadata.query.filter_by(checkpoint_id=checkpoint_id).first()

    return jsonify({
        "checkpoint": checkpoint.to_dict(),
        "statistics": {
            "total_scans": total_scans,
            "total_incidents": total_incidents,
            "open_incidents": open_incidents,
        },
        "recent_scans": [s.to_dict() for s in recent_scans],
        "metadata": metadata.to_dict() if metadata else None
    })


@checkpoint_metadata_bp.route("/admin/checkpoints/<int:checkpoint_id>/notes", methods=["GET"])
@jwt_required()
def get_checkpoint_notes_history(checkpoint_id):
    """Get all scan notes for a checkpoint"""
    user_id = get_jwt_identity()
    user = User.query.get(user_id)

    if not user or user.role.value != "admin":
        return jsonify({"error": "Admin access required"}), 403

    checkpoint = Checkpoint.query.get(checkpoint_id)
    if not checkpoint:
        return jsonify({"error": "Checkpoint not found"}), 404
    if checkpoint.site_id != user.site_id:
        return jsonify({"error": "Access denied"}), 403

    # Get scans with details that have notes
    from app.models import ScanDetail
    scans_with_notes = db.session.query(Scan, ScanDetail).join(
        ScanDetail, Scan.id == ScanDetail.scan_id
    ).filter(
        Scan.checkpoint_id == checkpoint_id,
        ScanDetail.notes.isnot(None),
        ScanDetail.notes != ""
    ).order_by(Scan.server_time.desc()).all()

    notes_history = []
    for scan, detail in scans_with_notes:
        notes_history.append({
            "scan_id": scan.id,
            "guard_name": scan.guard.name if scan.guard else None,
            "timestamp": scan.server_time.isoformat() if scan.server_time else None,
            "notes": detail.notes,
            "round_id": scan.round_id
        })

    return jsonify({
        "checkpoint_id": checkpoint_id,
        "checkpoint_name": checkpoint.name,
        "notes_history": notes_history,
        "total": len(notes_history)
    })


@checkpoint_metadata_bp.route("/admin/checkpoints/maintenance-due", methods=["GET"])
@jwt_required()
def get_maintenance_due():
    """Get checkpoints that need maintenance"""
    user_id = get_jwt_identity()
    user = User.query.get(user_id)

    if not user or user.role.value != "admin":
        return jsonify({"error": "Admin access required"}), 403

    today = date.today()

    # Get checkpoints with maintenance due
    due_checkpoints = db.session.query(Checkpoint, CheckpointMetadata).join(
        CheckpointMetadata, Checkpoint.id == CheckpointMetadata.checkpoint_id
    ).filter(
        Checkpoint.site_id == user.site_id,
        CheckpointMetadata.next_maintenance_date <= today
    ).all()

    result = []
    for checkpoint, metadata in due_checkpoints:
        result.append({
            "checkpoint": checkpoint.to_dict(),
            "metadata": metadata.to_dict(),
            "days_overdue": (today - metadata.next_maintenance_date).days if metadata.next_maintenance_date else 0
        })

    return jsonify({
        "checkpoints": result,
        "total": len(result)
    })


@checkpoint_metadata_bp.route("/admin/checkpoints/damaged-qr", methods=["GET"])
@jwt_required()
def get_damaged_qr_codes():
    """Get checkpoints with damaged or faded QR codes"""
    user_id = get_jwt_identity()
    user = User.query.get(user_id)

    if not user or user.role.value != "admin":
        return jsonify({"error": "Admin access required"}), 403

    # Get checkpoints with damaged QR codes
    damaged_checkpoints = db.session.query(Checkpoint, CheckpointMetadata).join(
        CheckpointMetadata, Checkpoint.id == CheckpointMetadata.checkpoint_id
    ).filter(
        Checkpoint.site_id == user.site_id,
        CheckpointMetadata.qr_code_condition.in_(["damaged", "faded"])
    ).all()

    result = []
    for checkpoint, metadata in damaged_checkpoints:
        result.append({
            "checkpoint": checkpoint.to_dict(),
            "condition": metadata.qr_code_condition,
            "last_maintenance": metadata.last_maintenance_date.isoformat() if metadata.last_maintenance_date else None
        })

    return jsonify({
        "checkpoints": result,
        "total": len(result)
    })
