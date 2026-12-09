import json
import secrets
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
    checkpoints = Checkpoint.query.filter_by(site_id=site_id).order_by(Checkpoint.order).all()
    return jsonify({"checkpoints": [
        {
            "id": cp.id,
            "order": cp.order,
            "name": cp.name,
            "area": cp.area,
            "map_x": cp.map_x,
            "map_y": cp.map_y,
            "min_walk_seconds": cp.min_walk_seconds,
            "to_next_ft": cp.to_next_ft,
        }
        for cp in checkpoints
    ]})


@checkpoints_bp.route("/checkpoints/<int:cp_id>", methods=["GET"])
def get_checkpoint(cp_id):
    cp = Checkpoint.query.get_or_404(cp_id)
    return jsonify({
        "id": cp.id,
        "order": cp.order,
        "name": cp.name,
        "area": cp.area,
        "map_x": cp.map_x,
        "map_y": cp.map_y,
        "min_walk_seconds": cp.min_walk_seconds,
        "to_next_ft": cp.to_next_ft,
    })


@checkpoints_bp.route("/checkpoints", methods=["POST"])
@require_admin
def create_checkpoint():
    site_id = request.headers.get("X-Site-Id") or 1
    data = request.get_json(silent=True) or {}
    cp = Checkpoint(
        site_id=site_id,
        order=data.get("order", 1),
        name=data.get("name", "New Checkpoint"),
        area=data.get("area", ""),
        map_x=data.get("map_x", 0.0),
        map_y=data.get("map_y", 0.0),
        min_walk_seconds=data.get("min_walk_seconds", 0),
        to_next_ft=data.get("to_next_ft", 0),
    )
    db.session.add(cp)
    db.session.commit()
    return jsonify({"checkpoint": {"id": cp.id}}), 201


@checkpoints_bp.route("/checkpoints/<int:cp_id>", methods=["PATCH"])
@require_admin
def update_checkpoint(cp_id):
    cp = Checkpoint.query.get_or_404(cp_id)
    data = request.get_json(silent=True) or {}

    for field in ["order", "name", "area", "map_x", "map_y", "min_walk_seconds", "to_next_ft"]:
        if field in data:
            setattr(cp, field, data[field])

    db.session.commit()
    return jsonify({"checkpoint": {"id": cp.id}})


@checkpoints_bp.route("/checkpoints/<int:cp_id>", methods=["DELETE"])
@require_admin
def delete_checkpoint(cp_id):
    cp = Checkpoint.query.get_or_404(cp_id)
    db.session.delete(cp)
    db.session.commit()
    return jsonify({"deleted": True})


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
        c.drawImage(img_io, x=width/2 - 75, y=height/2 + 50, width=150, height=150)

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