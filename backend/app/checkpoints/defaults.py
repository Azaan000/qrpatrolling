from app.extensions import db
from app.models.checkpoint import Checkpoint
from app.models.route import Route

# Default floor-patrol checkpoints (from floor-patrol-map.html)
DEFAULT_CHECKPOINTS = [
    (1, "Gate #01 (left)", "Entry, bottom left", 345, 945, 0, 78),
    (2, "Rexene plant", "Left wall, by heating chambers", 100, 700, 17, 103),
    (3, "Stenter side", "Top left corner of the aisle", 310, 262, 23, 65),
    (4, "Dyeing area", "Top, above Hydro", 715, 238, 14, 89),
    (5, "Weaving and inspection", "Top right", 1275, 218, 19, 118),
    (6, "Right gate and security", "Bottom right", 1325, 905, 26, 100),
    (7, "Boiler & Cooling Tower", "Bottom center", 700, 905, 16, 63),
]


def ensure_default_checkpoints(site_id: int, commit: bool = True) -> bool:
    """Seed the 7 default checkpoints for a fresh site that has no checkpoints or routes."""
    has_checkpoints = Checkpoint.query.filter_by(site_id=site_id).count() > 0
    has_routes = Route.query.filter_by(site_id=site_id).count() > 0
    if has_checkpoints or has_routes:
        return False

    for order, name, area, x, y, min_walk, to_next in DEFAULT_CHECKPOINTS:
        db.session.add(
            Checkpoint(
                site_id=site_id,
                order=order,
                name=name,
                area=area,
                map_x=x,
                map_y=y,
                min_walk_seconds=min_walk,
                to_next_ft=to_next,
            )
        )

    if commit:
        db.session.commit()
    else:
        db.session.flush()
    return True
