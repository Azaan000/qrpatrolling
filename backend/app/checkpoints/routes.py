import io
import base64
from flask import Blueprint, request, jsonify, send_file
from flask_jwt_extended import verify_jwt_in_request
import qrcode
from reportlab.lib.pagesizes import letter, A4
from reportlab.lib.units import inch
from reportlab.pdfgen import canvas as pdf_canvas

from app.extensions import db
from app.models.checkpoint import Checkpoint
from app.auth.decorators import require_admin, get_current_user

checkpoints_bp = Blueprint("checkpoints", __name__)


@checkpoints_bp.route("/checkpoints", methods=["GET"])
def list_checkpoints():
    """Get all checkpoints"""
    try:
        verify_jwt_in_request()
    except Exception:
        return jsonify({"error": "Authentication required"}), 401

    user = get_current_user()
    if not user:
        return jsonify({"error": "User not found"}), 404

    checkpoints = Checkpoint.query.filter_by(
        site_id=user.site_id,
        active=True
    ).order_by(Checkpoint.sequence).all()

    return jsonify({"checkpoints": [cp.to_dict() for cp in checkpoints]})


@checkpoints_bp.route("/checkpoints/<int:checkpoint_id>", methods=["GET"])
def get_checkpoint(checkpoint_id):
    """Get a single checkpoint"""
    try:
        verify_jwt_in_request()
    except Exception:
        return jsonify({"error": "Authentication required"}), 401

    user = get_current_user()
    checkpoint = Checkpoint.query.get_or_404(checkpoint_id)

    if checkpoint.site_id != user.site_id:
        return jsonify({"error": "Access denied"}), 403

    return jsonify(checkpoint.to_dict())


@checkpoints_bp.route("/checkpoints", methods=["POST"])
@require_admin
def create_checkpoint():
    """Create a new checkpoint"""
    user = get_current_user()
    data = request.get_json() or {}

    required_fields = ['name', 'qr_code', 'sequence']
    for field in required_fields:
        if not data.get(field):
            return jsonify({"error": f"{field} is required"}), 400

    # Check for duplicate QR code
    existing = Checkpoint.query.filter_by(
        site_id=user.site_id,
        qr_code=data['qr_code']
    ).first()

    if existing:
        return jsonify({"error": "QR code already exists"}), 400

    checkpoint = Checkpoint(
        site_id=user.site_id,
        name=data['name'],
        qr_code=data['qr_code'],
        location=data.get('location'),
        floor=data.get('floor'),
        instructions=data.get('instructions'),
        sequence=data['sequence'],
        active=True
    )

    db.session.add(checkpoint)
    db.session.commit()

    return jsonify(checkpoint.to_dict()), 201


@checkpoints_bp.route("/checkpoints/<int:checkpoint_id>", methods=["PUT"])
@require_admin
def update_checkpoint(checkpoint_id):
    """Update a checkpoint"""
    user = get_current_user()
    checkpoint = Checkpoint.query.get_or_404(checkpoint_id)

    if checkpoint.site_id != user.site_id:
        return jsonify({"error": "Access denied"}), 403

    data = request.get_json() or {}

    # Check for duplicate QR code if changing
    if 'qr_code' in data and data['qr_code'] != checkpoint.qr_code:
        existing = Checkpoint.query.filter_by(
            site_id=user.site_id,
            qr_code=data['qr_code']
        ).first()
        if existing:
            return jsonify({"error": "QR code already exists"}), 400

    # Update fields
    if 'name' in data:
        checkpoint.name = data['name']
    if 'qr_code' in data:
        checkpoint.qr_code = data['qr_code']
    if 'location' in data:
        checkpoint.location = data['location']
    if 'floor' in data:
        checkpoint.floor = data['floor']
    if 'instructions' in data:
        checkpoint.instructions = data['instructions']
    if 'sequence' in data:
        checkpoint.sequence = data['sequence']

    db.session.commit()

    return jsonify(checkpoint.to_dict())


@checkpoints_bp.route("/checkpoints/<int:checkpoint_id>", methods=["DELETE"])
@require_admin
def delete_checkpoint(checkpoint_id):
    """Delete (deactivate) a checkpoint"""
    user = get_current_user()
    checkpoint = Checkpoint.query.get_or_404(checkpoint_id)

    if checkpoint.site_id != user.site_id:
        return jsonify({"error": "Access denied"}), 403

    # Soft delete
    checkpoint.active = False
    db.session.commit()

    return jsonify({"message": "Checkpoint deleted"}), 200


@checkpoints_bp.route("/checkpoints/<int:checkpoint_id>/qr", methods=["GET"])
def get_checkpoint_qr(checkpoint_id):
    """Generate QR code image for a checkpoint"""
    try:
        verify_jwt_in_request()
    except Exception:
        return jsonify({"error": "Authentication required"}), 401

    user = get_current_user()
    checkpoint = Checkpoint.query.get_or_404(checkpoint_id)

    if checkpoint.site_id != user.site_id:
        return jsonify({"error": "Access denied"}), 403

    # Generate QR code
    qr = qrcode.QRCode(
        version=1,
        error_correction=qrcode.constants.ERROR_CORRECT_H,
        box_size=10,
        border=4,
    )
    qr.add_data(checkpoint.qr_code)
    qr.make(fit=True)

    img = qr.make_image(fill_color="black", back_color="white")

    # Convert to bytes
    img_io = io.BytesIO()
    img.save(img_io, 'PNG')
    img_io.seek(0)

    return send_file(
        img_io,
        mimetype='image/png',
        as_attachment=True,
        download_name=f'checkpoint_{checkpoint.sequence}_{checkpoint.name.replace(" ", "_")}.png'
    )


@checkpoints_bp.route("/checkpoints/qr-sheet", methods=["GET"])
def generate_qr_sheet():
    """Generate PDF sheet with all checkpoint QR codes"""
    try:
        verify_jwt_in_request()
    except Exception:
        return jsonify({"error": "Authentication required"}), 401

    user = get_current_user()

    checkpoints = Checkpoint.query.filter_by(
        site_id=user.site_id,
        active=True
    ).order_by(Checkpoint.sequence).all()

    if not checkpoints:
        return jsonify({"error": "No checkpoints found"}), 404

    # Create PDF in memory
    buffer = io.BytesIO()
    c = pdf_canvas.Canvas(buffer, pagesize=letter)
    width, height = letter

    # Title
    c.setFont("Helvetica-Bold", 20)
    c.drawString(1 * inch, height - 1 * inch, "Checkpoint QR Codes")

    c.setFont("Helvetica", 10)
    c.drawString(1 * inch, height - 1.3 * inch, f"Total Checkpoints: {len(checkpoints)}")

    # Grid layout: 2 columns, 3 rows per page
    cols = 2
    rows = 3
    qr_size = 2 * inch
    x_start = 1 * inch
    y_start = height - 2.5 * inch
    x_spacing = 3.5 * inch
    y_spacing = 2.8 * inch

    for idx, checkpoint in enumerate(checkpoints):
        # Calculate position
        page_idx = idx // (cols * rows)
        item_on_page = idx % (cols * rows)
        col = item_on_page % cols
        row = item_on_page // cols

        # New page if needed
        if item_on_page == 0 and idx > 0:
            c.showPage()
            c.setFont("Helvetica-Bold", 20)
            c.drawString(1 * inch, height - 1 * inch, "Checkpoint QR Codes (continued)")

        x = x_start + (col * x_spacing)
        y = y_start - (row * y_spacing)

        # Generate QR code
        qr = qrcode.QRCode(
            version=1,
            error_correction=qrcode.constants.ERROR_CORRECT_H,
            box_size=10,
            border=2,
        )
        qr.add_data(checkpoint.qr_code)
        qr.make(fit=True)
        img = qr.make_image(fill_color="black", back_color="white")

        # Save QR to temporary bytes
        img_io = io.BytesIO()
        img.save(img_io, 'PNG')
        img_io.seek(0)

        # Draw QR code
        c.drawImage(img_io, x, y, width=qr_size, height=qr_size)

        # Draw checkpoint info below QR
        c.setFont("Helvetica-Bold", 12)
        c.drawString(x, y - 0.3 * inch, f"#{checkpoint.sequence}: {checkpoint.name}")

        c.setFont("Helvetica", 9)
        if checkpoint.location:
            c.drawString(x, y - 0.5 * inch, checkpoint.location)

        c.setFont("Courier", 8)
        c.drawString(x, y - 0.7 * inch, checkpoint.qr_code)

    c.save()
    buffer.seek(0)

    return send_file(
        buffer,
        mimetype='application/pdf',
        as_attachment=True,
        download_name='checkpoint_qr_codes.pdf'
    )


@checkpoints_bp.route("/checkpoints/qr-data", methods=["GET"])
def get_qr_data():
    """Get QR code data as base64 for all checkpoints"""
    try:
        verify_jwt_in_request()
    except Exception:
        return jsonify({"error": "Authentication required"}), 401

    user = get_current_user()

    checkpoints = Checkpoint.query.filter_by(
        site_id=user.site_id,
        active=True
    ).order_by(Checkpoint.sequence).all()

    result = []
    for checkpoint in checkpoints:
        # Generate QR code
        qr = qrcode.QRCode(
            version=1,
            error_correction=qrcode.constants.ERROR_CORRECT_H,
            box_size=10,
            border=4,
        )
        qr.add_data(checkpoint.qr_code)
        qr.make(fit=True)
        img = qr.make_image(fill_color="black", back_color="white")

        # Convert to base64
        img_io = io.BytesIO()
        img.save(img_io, 'PNG')
        img_io.seek(0)
        img_base64 = base64.b64encode(img_io.read()).decode('utf-8')

        result.append({
            "checkpoint": checkpoint.to_dict(),
            "qr_image": f"data:image/png;base64,{img_base64}"
        })

    return jsonify({"checkpoints": result})
