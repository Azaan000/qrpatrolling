import json
import secrets
import base64
from flask import Blueprint, request, jsonify, send_file, current_app
from flask_jwt_extended import verify_jwt_in_request
from io import BytesIO
from reportlab.pdfgen import canvas
from reportlab.lib.pagesizes import A4
from app.extensions import db
from app.models.checkpoint import Checkpoint
from app.auth.decorators import require_admin
from app.qr import generate_qr_image, get_or_create_stable_nonce, sign_checkpoint_token

checkpoints_bp = Blueprint("checkpoints", __name__)


@checkpoints_bp.route("/checkpoints", methods=["GET"])
def list_checkpoints():
    site_id = request.headers.get("X-Site-Id") or 1
    checkpoints = Checkpoint.query.filter_by(site_id=site_id, active=True).order_by(Checkpoint.order).all()
    return jsonify({"checkpoints": [cp.to_dict() for cp in checkpoints]})


@checkpoints_bp.route("/checkpoints/<int:cp_id>", methods=["GET"])
def get_checkpoint(cp_id):
    cp = Checkpoint.query.get_or_404(cp_id)
    return jsonify(cp.to_dict())


@checkpoints_bp.route("/checkpoints", methods=["POST"])
@require_admin
def create_checkpoint():
    site_id = request.headers.get("X-Site-Id") or 1
    data = request.get_json(silent=True) or {}

    # Check for required fields
    if not data.get("name") or not data.get("qr_code"):
        return jsonify({"error": "name and qr_code are required"}), 400

    # Check for duplicate QR code
    existing = Checkpoint.query.filter_by(site_id=site_id, qr_code=data["qr_code"]).first()
    if existing:
        return jsonify({"error": "QR code already exists"}), 400

    cp = Checkpoint(
        site_id=site_id,
        order=data.get("sequence", data.get("order", 1)),
        name=data["name"],
        qr_code=data["qr_code"],
        area=data.get("area", ""),
        location=data.get("location"),
        floor=data.get("floor"),
        instructions=data.get("instructions"),
        map_x=data.get("map_x", 0.0),
        map_y=data.get("map_y", 0.0),
        min_walk_seconds=data.get("min_walk_seconds", 0),
        to_next_ft=data.get("to_next_ft", 0),
        active=True
    )
    db.session.add(cp)
    db.session.commit()
    return jsonify(cp.to_dict()), 201


@checkpoints_bp.route("/checkpoints/<int:cp_id>", methods=["PATCH", "PUT"])
@require_admin
def update_checkpoint(cp_id):
    cp = Checkpoint.query.get_or_404(cp_id)
    data = request.get_json(silent=True) or {}

    # Check for duplicate QR code if changing
    if "qr_code" in data and data["qr_code"] != cp.qr_code:
        existing = Checkpoint.query.filter_by(site_id=cp.site_id, qr_code=data["qr_code"]).first()
        if existing:
            return jsonify({"error": "QR code already exists"}), 400

    # Update fields
    if "sequence" in data:
        cp.order = data["sequence"]
    if "order" in data:
        cp.order = data["order"]
    if "name" in data:
        cp.name = data["name"]
    if "qr_code" in data:
        cp.qr_code = data["qr_code"]
    if "area" in data:
        cp.area = data["area"]
    if "location" in data:
        cp.location = data["location"]
    if "floor" in data:
        cp.floor = data["floor"]
    if "instructions" in data:
        cp.instructions = data["instructions"]
    if "map_x" in data:
        cp.map_x = data["map_x"]
    if "map_y" in data:
        cp.map_y = data["map_y"]

    db.session.commit()
    return jsonify(cp.to_dict())


@checkpoints_bp.route("/checkpoints/<int:cp_id>", methods=["DELETE"])
@require_admin
def delete_checkpoint(cp_id):
    cp = Checkpoint.query.get_or_404(cp_id)
    # Soft delete
    cp.active = False
    db.session.commit()
    return jsonify({"message": "Checkpoint deleted"}), 200


@checkpoints_bp.route("/checkpoints/<int:cp_id>/qr", methods=["GET"])
def get_checkpoint_qr(cp_id):
    cp = Checkpoint.query.get_or_404(cp_id)
    host = request.args.get("host", "http://localhost:5173")
    png_data = generate_qr_image(cp, host)
    return send_file(BytesIO(png_data), mimetype="image/png")


@checkpoints_bp.route("/checkpoints/<int:cp_id>/regenerate-token", methods=["POST"])
@require_admin
def regenerate_token(cp_id):
    cp = Checkpoint.query.get_or_404(cp_id)
    cp.token_secret = secrets.token_hex(32)
    db.session.commit()
    return jsonify({"checkpoint": {"id": cp.id, "token_secret": "regenerated"}})


@checkpoints_bp.route("/checkpoints/qr-sheet", methods=["GET"])
def get_qr_sheet():
    site_id = request.headers.get("X-Site-Id") or 1
    host = request.args.get("host", "http://localhost:5173")
    checkpoints = Checkpoint.query.filter_by(site_id=site_id).order_by(Checkpoint.order).all()

    buffer = BytesIO()
    c = canvas.Canvas(buffer, pagesize=A4)
    width, height = A4

    for i, cp in enumerate(checkpoints):
        if i > 0:
            c.showPage()

        # QR image
        png = generate_qr_image(cp, host)
        img_io = BytesIO(png)

        # Use ImageReader to properly handle the image
        from reportlab.lib.utils import ImageReader
        img_reader = ImageReader(img_io)
        c.drawImage(img_reader, x=width/2 - 75, y=height/2 + 50, width=150, height=150)

        # Text
        c.setFont("Helvetica-Bold", 24)
        c.drawCentredString(width/2, height/2 + 20, f"Checkpoint {cp.order}")
        c.setFont("Helvetica", 16)
        c.drawCentredString(width/2, height/2 - 10, cp.name)
        if cp.area:
            c.setFont("Helvetica", 12)
            c.drawCentredString(width/2, height/2 - 30, cp.area)

    c.save()
    buffer.seek(0)
    return send_file(buffer, mimetype="application/pdf", as_attachment=True,
                     download_name="qr-checkpoints.pdf")


@checkpoints_bp.route("/checkpoints/qr-data", methods=["GET"])
def get_qr_data():
    """Get QR code data as base64 for all checkpoints"""
    try:
        verify_jwt_in_request()
    except Exception:
        return jsonify({"error": "Authentication required"}), 401

    site_id = request.headers.get("X-Site-Id") or 1
    host = request.args.get("host", "http://localhost:5173")
    checkpoints = Checkpoint.query.filter_by(site_id=site_id, active=True).order_by(Checkpoint.order).all()

    result = []
    for cp in checkpoints:
        # Generate QR code image
        png_data = generate_qr_image(cp, host)
        img_base64 = base64.b64encode(png_data).decode('utf-8')

        result.append({
            "checkpoint": cp.to_dict(),
            "qr_image": f"data:image/png;base64,{img_base64}"
        })

    return jsonify({"checkpoints": result})