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
from app.checkpoints.defaults import ensure_default_checkpoints
from app.auth.decorators import require_admin, get_current_user
from app.qr import generate_qr_image, get_or_create_stable_nonce, sign_checkpoint_token

checkpoints_bp = Blueprint("checkpoints", __name__)


@checkpoints_bp.route("/checkpoints", methods=["GET"])
def list_checkpoints():
    try:
        verify_jwt_in_request()
    except Exception:
        return jsonify({"error": "Authentication required"}), 401
    user = get_current_user()
    if not user:
        return jsonify({"error": "User not found"}), 404
    ensure_default_checkpoints(user.site_id)
    checkpoints = Checkpoint.query.filter_by(site_id=user.site_id, active=True).order_by(Checkpoint.order).all()
    return jsonify({"checkpoints": [cp.to_dict() for cp in checkpoints]})


@checkpoints_bp.route("/checkpoints/<int:cp_id>", methods=["GET"])
def get_checkpoint(cp_id):
    try:
        verify_jwt_in_request()
    except Exception:
        return jsonify({"error": "Authentication required"}), 401
    user = get_current_user()
    if not user:
        return jsonify({"error": "User not found"}), 404
    cp = Checkpoint.query.get_or_404(cp_id)
    if cp.site_id != user.site_id:
        return jsonify({"error": "Access denied"}), 403
    return jsonify(cp.to_dict())


@checkpoints_bp.route("/checkpoints", methods=["POST"])
@require_admin
def create_checkpoint():
    user = get_current_user()
    if not user:
        return jsonify({"error": "User not found"}), 404
    site_id = user.site_id
    data = request.get_json(silent=True) or {}

    # Check for required fields
    if not data.get("name") or not data.get("qr_code"):
        return jsonify({"error": "name and qr_code are required"}), 400

    # Check for duplicate QR code (active only)
    existing = Checkpoint.query.filter_by(site_id=site_id, qr_code=data["qr_code"], active=True).first()
    if existing:
        return jsonify({"error": "QR code already exists"}), 409

    order = data.get("sequence", data.get("order"))
    if order is None:
        max_order = db.session.query(db.func.max(Checkpoint.order)).filter_by(site_id=site_id, active=True).scalar() or 0
        order = max_order + 1
    else:
        existing_order = Checkpoint.query.filter_by(site_id=site_id, order=order, active=True).first()
        if existing_order:
            return jsonify({"error": f"Checkpoint sequence {order} already exists"}), 409
        # Free up order/qr_code on any soft-deleted checkpoint holding this slot
        inactive_order = Checkpoint.query.filter_by(site_id=site_id, order=order, active=False).first()
        if inactive_order:
            inactive_order.order = -inactive_order.id
            inactive_order.qr_code = None
            db.session.flush()

    map_x = float(data.get("x", data.get("map_x", 0.0)) or 0.0)
    map_y = float(data.get("y", data.get("map_y", 0.0)) or 0.0)

    cp = Checkpoint(
        site_id=site_id,
        order=order,
        name=data["name"],
        qr_code=data["qr_code"],
        area=data.get("area", ""),
        location=data.get("location"),
        floor=data.get("floor"),
        instructions=data.get("instructions"),
        map_x=map_x,
        map_y=map_y,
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
    user = get_current_user()
    if not user:
        return jsonify({"error": "User not found"}), 404
    cp = Checkpoint.query.get_or_404(cp_id)
    if cp.site_id != user.site_id:
        return jsonify({"error": "Access denied"}), 403
    data = request.get_json(silent=True) or {}

    # Check for duplicate QR code if changing
    if "qr_code" in data and data["qr_code"] != cp.qr_code:
        existing = Checkpoint.query.filter_by(site_id=cp.site_id, qr_code=data["qr_code"]).first()
        if existing:
            return jsonify({"error": "QR code already exists"}), 409

    new_order = data.get("sequence", data.get("order"))
    if new_order is not None and new_order != cp.order:
        existing_order = Checkpoint.query.filter_by(site_id=cp.site_id, order=new_order).first()
        if existing_order:
            return jsonify({"error": f"Checkpoint sequence {new_order} already exists"}), 409
        cp.order = new_order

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
    if "x" in data or "map_x" in data:
        cp.map_x = float(data.get("x", data.get("map_x", 0.0)) or 0.0)
    if "y" in data or "map_y" in data:
        cp.map_y = float(data.get("y", data.get("map_y", 0.0)) or 0.0)

    db.session.commit()
    return jsonify(cp.to_dict())


@checkpoints_bp.route("/checkpoints/<int:cp_id>", methods=["DELETE"])
@require_admin
def delete_checkpoint(cp_id):
    user = get_current_user()
    if not user:
        return jsonify({"error": "User not found"}), 404
    cp = Checkpoint.query.get_or_404(cp_id)
    if cp.site_id != user.site_id:
        return jsonify({"error": "Access denied"}), 403
    # Soft delete and free sequence/qr_code so the number can be reused immediately
    cp.active = False
    if cp.order > 0:
        cp.order = -cp.id
    cp.qr_code = None
    db.session.commit()
    return jsonify({"message": "Checkpoint deleted"}), 200


@checkpoints_bp.route("/checkpoints/<int:cp_id>/qr", methods=["GET"])
@require_admin
def get_checkpoint_qr(cp_id):
    user = get_current_user()
    if not user:
        return jsonify({"error": "User not found"}), 404
    cp = Checkpoint.query.get_or_404(cp_id)
    if cp.site_id != user.site_id:
        return jsonify({"error": "Access denied"}), 403
    host = request.args.get("host", "http://localhost:5173")
    png_data = generate_qr_image(cp, host)
    return send_file(BytesIO(png_data), mimetype="image/png")


@checkpoints_bp.route("/checkpoints/<int:cp_id>/regenerate-token", methods=["POST"])
@require_admin
def regenerate_token(cp_id):
    user = get_current_user()
    if not user:
        return jsonify({"error": "User not found"}), 404
    cp = Checkpoint.query.get_or_404(cp_id)
    if cp.site_id != user.site_id:
        return jsonify({"error": "Access denied"}), 403
    cp.token_secret = secrets.token_hex(32)
    db.session.commit()
    return jsonify({"checkpoint": {"id": cp.id, "token_secret": "regenerated"}})


@checkpoints_bp.route("/checkpoints/qr-sheet", methods=["GET"])
@require_admin
def get_qr_sheet():
    user = get_current_user()
    if not user:
        return jsonify({"error": "User not found"}), 404
    host = request.args.get("host", "http://localhost:5173")
    checkpoints = Checkpoint.query.filter_by(site_id=user.site_id, active=True).order_by(Checkpoint.order).all()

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
@require_admin
def get_qr_data():
    """Get QR code data as base64 for all checkpoints"""
    user = get_current_user()
    if not user:
        return jsonify({"error": "User not found"}), 404

    host = request.args.get("host", "http://localhost:5173")
    checkpoints = Checkpoint.query.filter_by(site_id=user.site_id, active=True).order_by(Checkpoint.order).all()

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