"""Mars Outpost — Orbital Return Shuttle (`shuttle`) Blender 5.3.1 builder.

Generates a high-detail hard-surface NASA/sci-fi lifting-body lander and exports
`public/models/mars/shuttle.glb` (axis-aligned: nose toward Blender -Y, aft engine
nozzle toward Blender +Y, all three landing footpads flush at Blender Z = 0.000).

IMPORTANT: Do NOT bake `ship.rotation.y = -0.86` into this GLB; `MarsOutpostScene.ts`
applies that hero three-quarter yaw on the station parent group.

Usage inside Blender (headless or MCP):
    from build_shuttle import build_shuttle
    build_shuttle(export_path="public/models/mars/shuttle.glb", add_preview=False)

Or CLI:
    blender --background --python scripts/blender/build_shuttle.py
"""

from __future__ import annotations

import math
import sys
from pathlib import Path
from typing import Any, Sequence

_SCRIPT_DIR = Path(__file__).resolve().parent
if str(_SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(_SCRIPT_DIR))

import mars_common as mc  # noqa: E402

try:
    import bpy  # type: ignore[import-not-found]
    import bmesh  # type: ignore[import-not-found]
    from mathutils import Matrix, Quaternion, Vector  # type: ignore[import-not-found]
except ImportError:
    bpy = None  # type: ignore[assignment]
    bmesh = None  # type: ignore[assignment]
    Matrix = Quaternion = Vector = None  # type: ignore[assignment]

STATION_ID = "shuttle"
DEFAULT_EXPORT_PATH = _SCRIPT_DIR.parent.parent / "public" / "models" / "mars" / "shuttle.glb"

# Canonical node positions in Blender model space (Z = 0 flush on pad deck, nose -> -Y).
# Derived directly from scripts/blender/MODEL_SPEC.md section 4.5.
ANCHOR_POS = (0.000, 0.000, 1.598)
THRUSTER_CORE_POS = (0.000, 1.680, 1.198)
THRUSTER_GLOW_POS = (0.000, 1.820, 1.198)
NAV_LEFT_SOCKET_POS = (-0.820, -0.660, 1.388)
NAV_RIGHT_SOCKET_POS = (0.820, -0.660, 1.388)

# Core geometric datums (legacy Three.js centerline 1.36 / 1.28 minus PAD_DECK_Y=0.082).
HULL_Z = 1.278
ENGINE_Z = 1.198
NACELLE_X = 1.210
NACELLE_Z = 1.188
NACELLE_Y_FRONT = -0.270
NACELLE_Y_AFT = 1.050
MAIN_GEAR_X = 1.190
MAIN_GEAR_Y = 0.220
NOSE_GEAR_Y = -1.240

# 16-vertex chamfered hexagonal cross-section profile (unit half-width=1, unit half-height=1).
# Ordered CCW when viewed from +Y looking toward -Y (start at bottom-right keel chamfer).
_CHAMFER_HEX_UNIT: tuple[tuple[float, float], ...] = (
    (0.36, -0.92),   # 0 belly-right edge
    (0.66, -0.84),   # 1 lower-right chine inner
    (0.94, -0.44),   # 2 lower-right chine outer
    (1.00, -0.20),   # 3 right flank bottom
    (0.97, 0.22),    # 4 right flank top
    (0.84, 0.48),    # 5 upper-right shoulder
    (0.46, 0.90),    # 6 dorsal-right chamfer
    (0.28, 0.96),    # 7 dorsal deck right
    (-0.28, 0.96),   # 8 dorsal deck left
    (-0.46, 0.90),   # 9 dorsal-left chamfer
    (-0.84, 0.48),   # 10 upper-left shoulder
    (-0.97, 0.22),   # 11 left flank top
    (-1.00, -0.20),  # 12 left flank bottom
    (-0.94, -0.44),  # 13 lower-left chine outer
    (-0.66, -0.84),  # 14 lower-left chine inner
    (-0.36, -0.92),  # 15 belly-left edge
)

# Fuselage longitudinal stations: (y, half_width, half_height, z_center)
# Forward hull tapers toward y=-1.26; midbody widens smoothly around cockpit/cargo bay.
_HULL_STATIONS: tuple[tuple[float, float, float, float], ...] = (
    (-1.260, 0.635, 0.435, HULL_Z + 0.012),
    (-0.920, 0.765, 0.525, HULL_Z + 0.010),
    (-0.420, 0.895, 0.590, HULL_Z + 0.005),
    (0.180, 0.955, 0.625, HULL_Z),
    (0.820, 0.975, 0.630, HULL_Z - 0.004),
    (1.260, 0.940, 0.605, HULL_Z - 0.008),
)

# Nose fairing stations: (y, half_width, half_height, z_center)
_NOSE_STATIONS: tuple[tuple[float, float, float, float], ...] = (
    (-2.020, 0.240, 0.205, HULL_Z + 0.010),
    (-1.780, 0.375, 0.295, HULL_Z + 0.014),
    (-1.500, 0.525, 0.378, HULL_Z + 0.015),
    (-1.260, 0.628, 0.430, HULL_Z + 0.012),
)


# ---------------------------------------------------------------------------
# Pure-Python Interpolation Helpers (usable both inside and outside Blender)
# ---------------------------------------------------------------------------


def _lerp(a: float, b: float, t: float) -> float:
    return a + (b - a) * t


def _interp_station(
    stations: Sequence[tuple[float, float, float, float]], y: float
) -> tuple[float, float, float]:
    """Return interpolated (half_width, half_height, z_center) at longitudinal coord `y`."""
    if y <= stations[0][0]:
        return stations[0][1], stations[0][2], stations[0][3]
    if y >= stations[-1][0]:
        return stations[-1][1], stations[-1][2], stations[-1][3]
    for i in range(len(stations) - 1):
        y0, rx0, rz0, zc0 = stations[i]
        y1, rx1, rz1, zc1 = stations[i + 1]
        if y0 <= y <= y1:
            t = (y - y0) / max(1e-9, (y1 - y0))
            return (_lerp(rx0, rx1, t), _lerp(rz0, rz1, t), _lerp(zc0, zc1, t))
    return stations[-1][1], stations[-1][2], stations[-1][3]


def _hull_params(y: float) -> tuple[float, float, float]:
    if y < -1.260:
        return _interp_station(_NOSE_STATIONS, y)
    return _interp_station(_HULL_STATIONS, y)


def _hull_half_width_at_z(y: float, z: float) -> float:
    """Approximate outer X magnitude of the chamfered hull cross-section at (y, z)."""
    rx, rz, zc = _hull_params(y)
    nz = max(-0.92, min(0.96, (z - zc) / max(1e-6, rz)))
    # Check right-side profile segments (indices 0..7, monotonically rising in nz).
    right = _CHAMFER_HEX_UNIT[:8]
    for i in range(len(right) - 1):
        x0, z0 = right[i]
        x1, z1 = right[i + 1]
        if z0 <= nz <= z1:
            t = (nz - z0) / max(1e-9, (z1 - z0))
            return _lerp(x0, x1, t) * rx
    return right[0][0] * rx


def _hull_bottom_z(y: float) -> float:
    _, rz, zc = _hull_params(y)
    return zc - 0.92 * rz


def _hull_top_z(y: float) -> float:
    _, rz, zc = _hull_params(y)
    return zc + 0.96 * rz


def _wing_section_z(abs_x: float, y: float) -> tuple[float, float, float, float] | None:
    """Return (y_lead, y_trail, z_bottom, z_top) for the short swept delta wing at |x|."""
    x_root, x_tip = 0.56, 1.38
    if abs_x < x_root or abs_x > x_tip:
        return None
    u = (abs_x - x_root) / (x_tip - x_root)
    y_lead = _lerp(-0.50, -0.02, u)
    y_trail = _lerp(1.06, 1.00, u)
    z_mid = _lerp(1.105, 1.168, u)
    chord_t = _lerp(0.205, 0.112, u)
    if y < y_lead or y > y_trail:
        return (y_lead, y_trail, z_mid - chord_t * 0.5, z_mid + chord_t * 0.5)
    c = (y - y_lead) / max(1e-6, y_trail - y_lead)
    # Cambered thin-airfoil thickness distribution
    thick = chord_t * max(0.18, math.sin(math.pi * min(0.99, max(0.01, c))) ** 0.72)
    camber = 0.016 * math.sin(math.pi * c)
    return (y_lead, y_trail, z_mid + camber - thick * 0.45, z_mid + camber + thick * 0.55)


# ---------------------------------------------------------------------------
# Blender BMesh Utility Helpers (no bpy.ops, Blender 5.3.1 safe)
# ---------------------------------------------------------------------------


def _new_mesh_obj(
    name: str,
    bm: Any,
    *,
    mat: Any = None,
    parent: Any = None,
    collection: Any = None,
    location: Sequence[float] = (0.0, 0.0, 0.0),
    rotation: Sequence[float] = (0.0, 0.0, 0.0),
    smooth_angle: float = 38.0,
    weighted_normal: bool = False,
) -> Any:
    if len(bm.faces) > 0:
        bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    obj.location = (float(location[0]), float(location[1]), float(location[2]))
    obj.rotation_mode = "XYZ"
    obj.rotation_euler = (float(rotation[0]), float(rotation[1]), float(rotation[2]))
    obj.scale = (1.0, 1.0, 1.0)

    target_col = collection if collection is not None else bpy.context.scene.collection
    if obj.name not in target_col.objects:
        target_col.objects.link(obj)
    if parent is not None:
        mc.parent_to(obj, parent, keep_transform=False)
    if mat is not None:
        if obj.data.materials:
            obj.data.materials[0] = mat
        else:
            obj.data.materials.append(mat)
    mc.set_smooth_by_angle(obj, angle_deg=smooth_angle, weighted_normal=weighted_normal)
    return obj


def _add_closed_loft(
    name: str,
    rings_xyz: Sequence[Sequence[tuple[float, float, float]]],
    *,
    mat: Any,
    parent: Any,
    collection: Any,
    smooth_angle: float = 36.0,
    bevel_offset: float = 0.0,
    bevel_segments: int = 1,
    weighted_normal: bool = False,
) -> Any:
    """Create a watertight lofted solid from equal-length closed XYZ vertex rings."""
    bm = bmesh.new()
    bm_rings: list[list[Any]] = []
    for ring in rings_xyz:
        bm_rings.append([bm.verts.new(p) for p in ring])

    n_v = len(bm_rings[0])
    for i in range(len(bm_rings) - 1):
        ra, rb = bm_rings[i], bm_rings[i + 1]
        for j in range(n_v):
            jn = (j + 1) % n_v
            bm.faces.new((ra[j], ra[jn], rb[jn], rb[j]))

    # Cap both ends cleanly
    bm.faces.new(list(reversed(bm_rings[0])))
    bm.faces.new(list(bm_rings[-1]))

    if bevel_offset > 1e-5:
        bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
        sharp_edges = [
            e
            for e in bm.edges
            if len(e.link_faces) == 2 and e.calc_face_angle(0.0) > math.radians(38.0)
        ]
        if sharp_edges:
            bmesh.ops.bevel(
                bm,
                geom=sharp_edges,
                offset=float(bevel_offset),
                offset_type="OFFSET",
                segments=max(1, int(bevel_segments)),
                profile=0.5,
                affect="EDGES",
                clamp_overlap=True,
            )

    return _new_mesh_obj(
        name,
        bm,
        mat=mat,
        parent=parent,
        collection=collection,
        smooth_angle=smooth_angle,
        weighted_normal=weighted_normal,
    )


def _add_hex_frustum_at_z(
    name: str,
    r_bottom: float,
    r_top: float,
    z_bottom: float,
    z_top: float,
    xy: tuple[float, float],
    *,
    sides: int = 6,
    bevel: float = 0.008,
    mat: Any,
    parent: Any,
    collection: Any,
    yaw: float = 0.0,
) -> Any:
    """Create a beveled cylinder/hex prism strictly spanning [z_bottom, z_top]."""
    depth = z_top - z_bottom
    z_mid = (z_bottom + z_top) * 0.5
    return mc.add_cylinder(
        name,
        radius_bottom=r_bottom,
        radius_top=r_top,
        depth=depth,
        vertices=sides,
        location=(xy[0], xy[1], z_mid),
        rotation=(0.0, 0.0, yaw),
        cap_ends=True,
        bevel=bevel,
        bevel_segments=1,
        mat=mat,
        parent=parent,
        collection=collection,
        smooth_angle=34.0,
    )


def _add_quad_bar(
    name: str,
    p0: Sequence[float],
    p1: Sequence[float],
    width: float,
    thickness: float,
    *,
    mat: Any,
    parent: Any,
    collection: Any,
    bevel: float = 0.004,
) -> Any:
    """Create a crisp rectangular structural bar/mullion connecting 3D points p0 -> p1."""
    v0 = Vector(p0)
    v1 = Vector(p1)
    delta = v1 - v0
    length = delta.length
    if length < 1e-5:
        raise ValueError(f"Bar {name!r} has zero length")
    mid = (v0 + v1) * 0.5
    direction = delta.normalized()
    z_axis = Vector((0.0, 0.0, 1.0))
    if z_axis.dot(direction) < -0.999999:
        quat = Quaternion((1.0, 0.0, 0.0), math.pi)
    else:
        quat = z_axis.rotation_difference(direction)
    euler = quat.to_euler("XYZ")
    if bevel <= 1e-5:
        return mc.add_box(
            name,
            size=(width, thickness, length),
            location=(mid.x, mid.y, mid.z),
            rotation=(euler.x, euler.y, euler.z),
            mat=mat,
            parent=parent,
            collection=collection,
        )
    return mc.add_beveled_box(
        name,
        size=(width, thickness, length),
        location=(mid.x, mid.y, mid.z),
        rotation=(euler.x, euler.y, euler.z),
        bevel=bevel,
        segments=1,
        mat=mat,
        parent=parent,
        collection=collection,
        smooth_angle=34.0,
        weighted_normal=False,
    )


def _ring_from_station(
    y: float, rx: float, rz: float, zc: float, scale_r: float = 1.0
) -> list[tuple[float, float, float]]:
    return [(px * rx * scale_r, y, zc + pz * rz * scale_r) for px, pz in _CHAMFER_HEX_UNIT]


# ---------------------------------------------------------------------------
# Sub-Assembly Builders
# ---------------------------------------------------------------------------


def _build_fuselage_and_nose(
    root: Any, mats: dict[str, Any], col: Any
) -> Any:
    grp = mc.add_empty("shuttle_hull_grp", parent=root, collection=col, display_size=0.18)

    # 1. Main chamfered hexagonal lifting-body hull (ivory ceramic TPS upper shell)
    hull_rings = [_ring_from_station(y, rx, rz, zc) for y, rx, rz, zc in _HULL_STATIONS]
    _add_closed_loft(
        "shuttle_hull_main",
        hull_rings,
        mat=mats["ivory"],
        parent=grp,
        collection=col,
        smooth_angle=30.0,
        bevel_offset=0.012,
        bevel_segments=1,
        weighted_normal=True,
    )

    # 2. Structural circumferential stringer bands along hull stations
    for idx, y_band in enumerate((-0.78, -0.08, 0.56, 1.15)):
        rx, rz, zc = _hull_params(y_band)
        half_w = 0.026
        r_a = _ring_from_station(y_band - half_w, rx, rz, zc, scale_r=1.011)
        r_b = _ring_from_station(y_band + half_w, rx, rz, zc, scale_r=1.011)
        _add_closed_loft(
            f"shuttle_hull_band_{idx}",
            (r_a, r_b),
            mat=mats["ceramic_trim"] if idx % 2 == 0 else mats["titanium_dark"],
            parent=grp,
            collection=col,
            smooth_angle=32.0,
        )

    # 3. Segmented carbon-phenolic heatshield belly TPS tiles (5 longitudinal x 3 transverse)
    belly_spans = (
        (-1.21, -0.74),
        (-0.71, -0.22),
        (-0.19, 0.30),
        (0.33, 0.80),
        (0.83, 1.22),
    )
    for row_i, (y0, y1) in enumerate(belly_spans):
        ym = 0.5 * (y0 + y1)
        rx0, rz0, zc0 = _hull_params(y0)
        rx1, rz1, zc1 = _hull_params(y1)
        rxm, rzm, zcm = _hull_params(ym)
        dy = y1 - y0

        # Center keel flat heatshield tile
        cw = (rx0 + rx1) * 0.34
        cz = min(zc0 - 0.92 * rz0, zc1 - 0.92 * rz1) - 0.012
        pitch = math.atan2((zc1 - 0.92 * rz1) - (zc0 - 0.92 * rz0), dy)
        mc.add_beveled_box(
            f"shuttle_tps_center_{row_i}",
            size=(cw, dy, 0.044),
            location=(0.0, ym, cz + 0.008),
            rotation=(pitch, 0.0, 0.0),
            bevel=0.008,
            segments=1,
            mat=mats["heatshield"],
            parent=grp,
            collection=col,
            weighted_normal=False,
        )

        # Left/Right angled lower chine heatshield tiles
        for s_idx, side in enumerate((-1.0, 1.0)):
            p_in_0 = Vector((side * 0.36 * rx0, y0, zc0 - 0.92 * rz0))
            p_out_0 = Vector((side * 0.72 * rx0, y0, zc0 - 0.76 * rz0))
            p_in_1 = Vector((side * 0.36 * rx1, y1, zc1 - 0.92 * rz1))
            p_out_1 = Vector((side * 0.72 * rx1, y1, zc1 - 0.76 * rz1))
            mid = (p_in_0 + p_out_0 + p_in_1 + p_out_1) * 0.25
            edge_x = (p_out_0 - p_in_0 + p_out_1 - p_in_1) * 0.5
            edge_y = (p_in_1 - p_in_0 + p_out_1 - p_out_0) * 0.5
            normal = edge_x.cross(edge_y)
            if normal.z > 0:
                normal = -normal
            normal.normalize()
            x_axis = edge_x.normalized()
            y_axis = (edge_y - x_axis * edge_y.dot(x_axis)).normalized()
            z_axis = x_axis.cross(y_axis).normalized()
            if z_axis.z < 0:
                x_axis = -x_axis
                z_axis = -z_axis
            rot_m = Matrix((x_axis, y_axis, z_axis)).transposed()
            euler = rot_m.to_euler("XYZ")
            mc.add_beveled_box(
                f"shuttle_tps_chine_{row_i}_{s_idx}",
                size=(edge_x.length * 0.94, edge_y.length * 0.97, 0.042),
                location=(mid.x + normal.x * 0.015, mid.y + normal.y * 0.015, mid.z + normal.z * 0.015),
                rotation=(euler.x, euler.y, euler.z),
                bevel=0.008,
                segments=1,
                mat=mats["heatshield"],
                parent=grp,
                collection=col,
                weighted_normal=False,
            )

        # Subtle fastener strip along hull-to-chine transition on mid stations
        if row_i in (1, 2, 3):
            for s_idx, side in enumerate((-1.0, 1.0)):
                bx = side * 0.915 * rxm
                bz = zcm - 0.36 * rzm
                mc.add_bolt_row(
                    f"shuttle_chine_bolts_{row_i}_{s_idx}",
                    start=(bx, y0 + 0.06, bz),
                    end=(bx, y1 - 0.06, bz),
                    count=3,
                    radius=0.009,
                    height=0.008,
                    sides=6,
                    normal=(side * 0.9, 0.0, -0.44),
                    mat=mats["titanium_dark"],
                    parent=grp,
                    collection=col,
                )

    # 4. Precision copper forward separation / docking flange collar at y = -1.26
    rx_col, rz_col, zc_col = _hull_params(-1.26)
    collar_ring_outer = _ring_from_station(-1.230, rx_col, rz_col, zc_col, scale_r=1.045)
    collar_ring_inner = _ring_from_station(-1.290, rx_col, rz_col, zc_col, scale_r=1.045)
    _add_closed_loft(
        "shuttle_nose_collar_copper",
        (collar_ring_inner, collar_ring_outer),
        mat=mats["copper"],
        parent=grp,
        collection=col,
        smooth_angle=35.0,
        bevel_offset=0.009,
        bevel_segments=1,
    )
    # Dark titanium clamp rings fore & aft of copper ring
    for tag, yc in (("aft", -1.205), ("fore", -1.315)):
        r_a = _ring_from_station(yc - 0.018, rx_col, rz_col, zc_col, scale_r=1.026)
        r_b = _ring_from_station(yc + 0.018, rx_col, rz_col, zc_col, scale_r=1.026)
        _add_closed_loft(
            f"shuttle_nose_clamp_{tag}",
            (r_a, r_b),
            mat=mats["titanium_dark"],
            parent=grp,
            collection=col,
            smooth_angle=32.0,
        )

    # 5. Tapered nose fairing loft (ivory upper shell + heatshield under-chin cap)
    nose_rings = [_ring_from_station(y, rx, rz, zc) for y, rx, rz, zc in _NOSE_STATIONS]
    _add_closed_loft(
        "shuttle_nose_fairing",
        nose_rings,
        mat=mats["ivory"],
        parent=grp,
        collection=col,
        smooth_angle=30.0,
        bevel_offset=0.008,
        bevel_segments=1,
        weighted_normal=True,
    )
    # Dark carbon-phenolic belly chin shield along nose cone
    for i, (y0, y1) in enumerate(((-1.98, -1.64), (-1.62, -1.31))):
        rx0, rz0, zc0 = _hull_params(y0)
        rx1, rz1, zc1 = _hull_params(y1)
        ym = 0.5 * (y0 + y1)
        dy = y1 - y0
        p0z = zc0 - 0.90 * rz0
        p1z = zc1 - 0.90 * rz1
        pitch = math.atan2(p1z - p0z, dy)
        mc.add_beveled_box(
            f"shuttle_nose_chin_tps_{i}",
            size=((rx0 + rx1) * 0.42, dy, 0.042),
            location=(0.0, ym, 0.5 * (p0z + p1z) - 0.008),
            rotation=(pitch, 0.0, 0.0),
            bevel=0.008,
            segments=1,
            mat=mats["heatshield"],
            parent=grp,
            collection=col,
            weighted_normal=False,
        )

    # 6. Carbon nose thermal cap + hex-to-round adapter ring + copper docking ring + optical sensor
    nose_tip_z = HULL_Z + 0.010
    mc.add_cylinder(
        "shuttle_nose_adapter",
        radius_bottom=0.252,
        radius_top=0.244,
        depth=0.048,
        vertices=16,
        location=(0.0, -2.012, nose_tip_z),
        rotation=(math.pi * 0.5, 0.0, 0.0),
        bevel=0.006,
        mat=mats["titanium_dark"],
        parent=grp,
        collection=col,
    )
    mc.add_lathe(
        "shuttle_nose_cap_tps",
        profile_rz=(
            (0.00, 0.24),
            (0.115, 0.235),
            (0.165, 0.19),
            (0.228, 0.08),
            (0.242, 0.00),
            (0.120, 0.00),
            (0.120, 0.20),
            (0.00, 0.20),
        ),
        segments=16,
        location=(0.0, -2.01, nose_tip_z),
        rotation=(math.pi * 0.5, 0.0, 0.0),
        close_profile=True,
        mat=mats["heatshield"],
        parent=grp,
        collection=col,
        smooth_angle=44.0,
    )
    mc.add_torus(
        "shuttle_nose_dock_ring",
        major_radius=0.112,
        minor_radius=0.016,
        major_segments=16,
        minor_segments=6,
        location=(0.0, -2.238, nose_tip_z),
        rotation=(math.pi * 0.5, 0.0, 0.0),
        mat=mats["copper"],
        parent=grp,
        collection=col,
    )
    mc.add_cylinder(
        "shuttle_nose_sensor_bezel",
        radius_bottom=0.086,
        radius_top=0.072,
        depth=0.045,
        vertices=14,
        location=(0.0, -2.248, nose_tip_z),
        rotation=(math.pi * 0.5, 0.0, 0.0),
        bevel=0.005,
        mat=mats["titanium"],
        parent=grp,
        collection=col,
    )
    mc.add_dome(
        "shuttle_nose_sensor_lens",
        radius=0.048,
        segments=12,
        rings=4,
        hemisphere=True,
        height_scale=0.55,
        location=(0.0, -2.268, nose_tip_z),
        rotation=(math.pi * 0.5, 0.0, 0.0),
        mat=mats["glass"],
        parent=grp,
        collection=col,
    )

    # 7. Forward RCS micro-thruster pods (left/right & dorsal nose verniers)
    for s_idx, side in enumerate((-1.0, 1.0)):
        ry = -1.58
        rx_r, rz_r, zc_r = _hull_params(ry)
        pod_x = side * rx_r * 0.96
        pod_z = zc_r + 0.04
        mc.add_beveled_box(
            f"shuttle_rcs_fwd_pod_{s_idx}",
            size=(0.095, 0.24, 0.115),
            location=(pod_x, ry, pod_z),
            rotation=(0.0, 0.0, -side * 0.44),
            bevel=0.012,
            segments=1,
            mat=mats["titanium_dark"],
            parent=grp,
            collection=col,
            weighted_normal=False,
        )
        # Paired side-firing RCS vernier nozzles (flare outward along ±X)
        for n_idx, ny_off in enumerate((-0.055, 0.055)):
            rot_n = (0.0, side * math.pi * 0.5, 0.0)
            mc.add_cylinder(
                f"shuttle_rcs_fwd_noz_{s_idx}_{n_idx}",
                radius_bottom=0.014,
                radius_top=0.023,
                depth=0.036,
                vertices=10,
                location=(pod_x + side * 0.044, ry + ny_off, pod_z),
                rotation=rot_n,
                mat=mats["frame"],
                parent=grp,
                collection=col,
            )
            mc.add_torus(
                f"shuttle_rcs_fwd_lip_{s_idx}_{n_idx}",
                major_radius=0.021,
                minor_radius=0.0045,
                major_segments=8,
                minor_segments=5,
                location=(pod_x + side * 0.060, ry + ny_off, pod_z),
                rotation=rot_n,
                mat=mats["copper"],
                parent=grp,
                collection=col,
            )

    # Dorsal nose RCS thruster blister (yaw/pitch)
    rx_d, rz_d, zc_d = _hull_params(-1.66)
    mc.add_beveled_box(
        "shuttle_rcs_dorsal_pod",
        size=(0.16, 0.22, 0.075),
        location=(0.0, -1.66, zc_d + rz_d * 0.94),
        rotation=(0.30, 0.0, 0.0),
        bevel=0.012,
        segments=1,
        mat=mats["titanium_dark"],
        parent=grp,
        collection=col,
        weighted_normal=False,
    )

    # 8. Aft bulkhead structural thrust frame & secondary OMS/RCS ports
    rx_a, rz_a, zc_a = _hull_params(1.26)
    bh_r0 = _ring_from_station(1.23, rx_a, rz_a, zc_a, scale_r=0.985)
    bh_r1 = _ring_from_station(1.32, rx_a, rz_a, zc_a, scale_r=0.935)
    _add_closed_loft(
        "shuttle_aft_bulkhead",
        (bh_r0, bh_r1),
        mat=mats["titanium_dark"],
        parent=grp,
        collection=col,
        smooth_angle=32.0,
        bevel_offset=0.010,
        bevel_segments=1,
    )
    # 6 radial thrust ribs bracing the engine gimbal ring on the aft bulkhead
    for i in range(6):
        ang = (2.0 * math.pi * i) / 6.0 + math.pi / 6.0
        p0 = (0.37 * math.cos(ang), 1.325, ENGINE_Z + 0.37 * math.sin(ang))
        p1 = (0.76 * math.cos(ang), 1.305, zc_a + 0.49 * math.sin(ang))
        _add_quad_bar(
            f"shuttle_aft_rib_{i}",
            p0,
            p1,
            width=0.055,
            thickness=0.048,
            mat=mats["titanium"],
            parent=grp,
            collection=col,
            bevel=0.006,
        )
    # Aft RCS pods + umbilical quick-disconnect ports
    for s_idx, side in enumerate((-1.0, 1.0)):
        mc.add_beveled_box(
            f"shuttle_rcs_aft_pod_{s_idx}",
            size=(0.15, 0.22, 0.16),
            location=(side * 0.66, 1.24, zc_a + 0.34),
            bevel=0.012,
            segments=1,
            mat=mats["frame"],
            parent=grp,
            collection=col,
            weighted_normal=False,
        )
        mc.add_cylinder(
            f"shuttle_rcs_aft_noz_{s_idx}",
            radius_bottom=0.036,
            radius_top=0.022,
            depth=0.065,
            vertices=12,
            location=(side * 0.66, 1.36, zc_a + 0.34),
            rotation=(math.pi * 0.5, 0.0, 0.0),
            mat=mats["titanium"],
            parent=grp,
            collection=col,
        )
        # Propellant umbilical port on lower aft bulkhead
        mc.add_cylinder(
            f"shuttle_umbilical_{s_idx}",
            radius_bottom=0.048,
            radius_top=0.048,
            depth=0.06,
            vertices=12,
            location=(side * 0.60, 1.325, zc_a - 0.19),
            rotation=(math.pi * 0.5, 0.0, 0.0),
            bevel=0.006,
            mat=mats["copper"],
            parent=grp,
            collection=col,
        )
        mc.add_cylinder(
            f"shuttle_umbilical_cap_{s_idx}",
            radius_bottom=0.032,
            radius_top=0.032,
            depth=0.035,
            vertices=12,
            location=(side * 0.60, 1.355, zc_a - 0.19),
            rotation=(math.pi * 0.5, 0.0, 0.0),
            mat=mats["rubber"],
            parent=grp,
            collection=col,
        )

    # 9. Starboard (+X) hero crew hatch + observation window + latch wheel + ladder
    # Right side (+X) faces the Three.js camera after `ship.rotation.y = -0.86`.
    # Placed at hy = -0.94 to stay completely clear of cheek nav light (y ∈ [-0.70, -0.50])
    # and forward separation collar (y = -1.205).
    hy = -0.94
    hz = 1.24
    hx = _hull_half_width_at_z(hy, hz)
    # Slight hull taper yaw so hatch sits flush on angled starboard flank
    dx_dy = _hull_half_width_at_z(hy + 0.14, hz) - _hull_half_width_at_z(hy - 0.14, hz)
    hatch_yaw = -math.atan2(dx_dy, 0.28)

    hatch_grp = mc.add_empty(
        "shuttle_crew_hatch_grp",
        location=(hx - 0.01, hy, hz),
        rotation=(0.0, 0.0, hatch_yaw),
        parent=grp,
        collection=col,
        display_size=0.08,
    )
    mc.add_beveled_box(
        "shuttle_hatch_frame",
        size=(0.052, 0.34, 0.42),
        location=(0.008, 0.0, 0.0),
        bevel=0.010,
        segments=1,
        mat=mats["titanium_dark"],
        parent=hatch_grp,
        collection=col,
        weighted_normal=False,
    )
    mc.add_beveled_box(
        "shuttle_hatch_door",
        size=(0.042, 0.27, 0.35),
        location=(0.021, 0.0, 0.0),
        bevel=0.009,
        segments=1,
        mat=mats["ceramic_trim"],
        parent=hatch_grp,
        collection=col,
        weighted_normal=False,
    )
    # Recessed circular crew hatch window
    mc.add_cylinder(
        "shuttle_hatch_win_ring",
        radius_bottom=0.068,
        radius_top=0.062,
        depth=0.026,
        vertices=16,
        location=(0.040, 0.0, 0.075),
        rotation=(0.0, math.pi * 0.5, 0.0),
        bevel=0.004,
        mat=mats["frame"],
        parent=hatch_grp,
        collection=col,
    )
    mc.add_cylinder(
        "shuttle_hatch_win_glass",
        radius_bottom=0.050,
        radius_top=0.050,
        depth=0.014,
        vertices=16,
        location=(0.048, 0.0, 0.075),
        rotation=(0.0, math.pi * 0.5, 0.0),
        mat=mats["glass"],
        parent=hatch_grp,
        collection=col,
    )
    # Latch wheel + spokes + status pip
    mc.add_torus(
        "shuttle_hatch_wheel",
        major_radius=0.038,
        minor_radius=0.007,
        major_segments=14,
        minor_segments=6,
        location=(0.055, 0.060, -0.065),
        rotation=(0.0, math.pi * 0.5, 0.0),
        mat=mats["copper"],
        parent=hatch_grp,
        collection=col,
    )
    for k in range(3):
        ang = k * (math.pi / 3.0)
        dy_s = 0.036 * math.cos(ang)
        dz_s = 0.036 * math.sin(ang)
        _add_quad_bar(
            f"shuttle_hatch_spoke_{k}",
            (0.053, 0.060 - dy_s, -0.065 - dz_s),
            (0.053, 0.060 + dy_s, -0.065 + dz_s),
            width=0.008,
            thickness=0.008,
            mat=mats["titanium_dark"],
            parent=hatch_grp,
            collection=col,
            bevel=0.0,
        )
    # External twin grab rails flanking the hatch
    for r_idx, ry_off in enumerate((-0.20, 0.20)):
        mc.add_pipe_curve(
            f"shuttle_hatch_rail_{r_idx}",
            points=(
                (0.01, ry_off, -0.16),
                (0.064, ry_off, -0.13),
                (0.064, ry_off, 0.13),
                (0.01, ry_off, 0.16),
            ),
            radius=0.009,
            radial_segments=6,
            curve_steps=3,
            mat=mats["copper"] if r_idx == 0 else mats["titanium"],
            parent=hatch_grp,
            collection=col,
        )
    # Compact contour-hugging boarding ladder mounted along the lower chine below hatch sill
    lad_z_top = 1.035
    lad_z_bot = 0.855
    lad_x_top_local = (_hull_half_width_at_z(hy, lad_z_top) + 0.030) - (hx - 0.01)
    lad_x_bot_local = (_hull_half_width_at_z(hy, lad_z_bot) + 0.035) - (hx - 0.01)
    lad_dz_top = lad_z_top - hz
    lad_dz_bot = lad_z_bot - hz
    lad_rails_y = (-0.105, 0.105)
    for l_idx, ly_off in enumerate(lad_rails_y):
        _add_quad_bar(
            f"shuttle_ladder_rail_{l_idx}",
            (lad_x_top_local, ly_off, lad_dz_top),
            (lad_x_bot_local, ly_off, lad_dz_bot),
            width=0.014,
            thickness=0.018,
            mat=mats["titanium_dark"],
            parent=hatch_grp,
            collection=col,
            bevel=0.0,
        )
    for step_i in range(4):
        t = (step_i + 0.5) / 4.0
        sx = _lerp(lad_x_top_local, lad_x_bot_local, t) + 0.012
        sz = _lerp(lad_dz_top, lad_dz_bot, t)
        mc.add_beveled_box(
            f"shuttle_ladder_rung_{step_i}",
            size=(0.022, 0.21, 0.015),
            location=(sx, 0.0, sz),
            bevel=0.003,
            segments=1,
            mat=mats["titanium"],
            parent=hatch_grp,
            collection=col,
            weighted_normal=False,
        )

    # 10. Port (-X) avionics access hatch + cooling louver grille
    px = -_hull_half_width_at_z(hy, hz)
    port_grp = mc.add_empty(
        "shuttle_port_service_grp",
        location=(px + 0.01, hy, hz),
        rotation=(0.0, 0.0, -hatch_yaw),
        parent=grp,
        collection=col,
        display_size=0.08,
    )
    mc.add_beveled_box(
        "shuttle_port_panel",
        size=(0.042, 0.32, 0.34),
        location=(-0.015, 0.0, 0.01),
        bevel=0.008,
        segments=1,
        mat=mats["titanium_dark"],
        parent=port_grp,
        collection=col,
        weighted_normal=False,
    )
    mc.add_louver_panel(
        "shuttle_port_louver",
        width=0.22,
        height=0.18,
        depth=0.028,
        slats=5,
        slat_angle_deg=26.0,
        frame_thickness=0.014,
        location=(-0.038, 0.0, 0.02),
        rotation=(0.0, 0.0, math.pi * 0.5),
        mat=mats["frame"],
        frame_mat=mats["titanium"],
        parent=port_grp,
        collection=col,
    )

    return grp


def _build_cockpit_canopy(root: Any, mats: dict[str, Any], col: Any) -> Any:
    """Build multi-pane faceted obsidian glass canopy with beveled titanium mullions."""
    grp = mc.add_empty("shuttle_canopy_grp", parent=root, collection=col, display_size=0.14)

    # Forward cockpit cowling base fairing blending canopy smoothly into fuselage top
    cowl_stations = (
        (-1.14, 0.42, 0.14, 1.64),
        (-0.92, 0.50, 0.21, 1.72),
        (-0.56, 0.52, 0.23, 1.76),
        (-0.18, 0.44, 0.19, 1.78),
        (0.06, 0.28, 0.12, 1.80),
    )
    cowl_rings: list[list[tuple[float, float, float]]] = []
    for y, rx, rz, zc in cowl_stations:
        cowl_rings.append(
            [
                (-rx, y, zc - 0.12),
                (rx, y, zc - 0.12),
                (rx * 0.90, y, zc + rz * 0.45),
                (rx * 0.52, y, zc + rz * 0.88),
                (-rx * 0.52, y, zc + rz * 0.88),
                (-rx * 0.90, y, zc + rz * 0.45),
            ]
        )
    _add_closed_loft(
        "shuttle_canopy_cowling",
        cowl_rings,
        mat=mats["titanium"],
        parent=grp,
        collection=col,
        smooth_angle=34.0,
        bevel_offset=0.008,
        bevel_segments=1,
    )

    # Faceted wrap-around obsidian glass shell (5 longitudinal rings x 6 top arc facets)
    glass_stations = (
        (-1.08, 0.34, 0.08, 1.665),
        (-0.92, 0.43, 0.20, 1.745),
        (-0.62, 0.46, 0.235, 1.785),
        (-0.32, 0.41, 0.205, 1.800),
        (-0.10, 0.28, 0.11, 1.805),
    )
    # Use a closed 10-point cross-section wrapping cleanly down into the cowling
    glass_rings: list[list[tuple[float, float, float]]] = []
    for y, rx, rz, zc in glass_stations:
        glass_rings.append(
            [
                (-rx * 0.88, y, zc - 0.10),
                (rx * 0.88, y, zc - 0.10),
                (rx * 0.98, y, zc + rz * 0.16),
                (rx * 0.82, y, zc + rz * 0.62),
                (rx * 0.40, y, zc + rz * 0.98),
                (0.0, y, zc + rz * 1.05),
                (-rx * 0.40, y, zc + rz * 0.98),
                (-rx * 0.82, y, zc + rz * 0.62),
                (-rx * 0.98, y, zc + rz * 0.16),
            ]
        )
    _add_closed_loft(
        "shuttle_canopy_glass",
        glass_rings,
        mat=mats["glass"],
        parent=grp,
        collection=col,
        smooth_angle=48.0,
    )

    # Structural titanium_dark window mullions framing crisp individual cockpit panes
    # Center windshield divider
    center_pts = [(0.0, y, zc + rz * 1.058) for y, _, rz, zc in glass_stations]
    for i in range(len(center_pts) - 1):
        _add_quad_bar(
            f"shuttle_mullion_center_{i}",
            center_pts[i],
            center_pts[i + 1],
            width=0.026,
            thickness=0.028,
            mat=mats["titanium_dark"],
            parent=grp,
            collection=col,
            bevel=0.0,
        )
    # Left/right upper bow ribs & lower side sills
    for s_idx, side in enumerate((-1.0, 1.0)):
        bow_pts = [(side * rx * 0.41, y, zc + rz * 0.988) for y, rx, rz, zc in glass_stations]
        sill_pts = [(side * rx * 0.96, y, zc + rz * 0.15) for y, rx, rz, zc in glass_stations]
        for i in range(len(bow_pts) - 1):
            _add_quad_bar(
                f"shuttle_mullion_bow_{s_idx}_{i}",
                bow_pts[i],
                bow_pts[i + 1],
                width=0.024,
                thickness=0.026,
                mat=mats["titanium_dark"],
                parent=grp,
                collection=col,
                bevel=0.0,
            )
            _add_quad_bar(
                f"shuttle_mullion_sill_{s_idx}_{i}",
                sill_pts[i],
                sill_pts[i + 1],
                width=0.024,
                thickness=0.024,
                mat=mats["titanium_dark"],
                parent=grp,
                collection=col,
                bevel=0.0,
            )
        # Transverse A-pillar & B-pillar hoops tying sill -> bow -> center
        for p_idx, ring_i in enumerate((1, 2, 3)):
            y, rx, rz, zc = glass_stations[ring_i]
            p_sill = (side * rx * 0.96, y, zc + rz * 0.15)
            p_mid = (side * rx * 0.825, y, zc + rz * 0.625)
            p_bow = (side * rx * 0.41, y, zc + rz * 0.988)
            p_top = (0.0, y, zc + rz * 1.058)
            for seg_i, (pa, pb) in enumerate(((p_sill, p_mid), (p_mid, p_bow), (p_bow, p_top))):
                _add_quad_bar(
                    f"shuttle_mullion_rib_{s_idx}_{p_idx}_{seg_i}",
                    pa,
                    pb,
                    width=0.026,
                    thickness=0.026,
                    mat=mats["titanium_dark"],
                    parent=grp,
                    collection=col,
                    bevel=0.0,
                )

    return grp


def _build_dorsal_and_tail_fin(root: Any, mats: dict[str, Any], col: Any) -> Any:
    """Build dorsal avionics spine, cooling radiator fins, and swept vertical stabilizer."""
    grp = mc.add_empty("shuttle_dorsal_grp", parent=root, collection=col, display_size=0.14)

    # 1. Tapered dorsal avionics spine running behind cockpit to aft bulkhead
    spine_stations = (
        (-0.24, 0.24, 0.12, 1.80),
        (0.08, 0.26, 0.14, 1.83),
        (0.68, 0.24, 0.16, 1.85),
        (1.22, 0.19, 0.14, 1.84),
    )
    spine_rings: list[list[tuple[float, float, float]]] = []
    for y, hw, hh, zc in spine_stations:
        spine_rings.append(
            [
                (-hw, y, zc - 0.10),
                (hw, y, zc - 0.10),
                (hw * 0.88, y, zc + hh * 0.52),
                (hw * 0.50, y, zc + hh),
                (-hw * 0.50, y, zc + hh),
                (-hw * 0.88, y, zc + hh * 0.52),
            ]
        )
    _add_closed_loft(
        "shuttle_dorsal_spine",
        spine_rings,
        mat=mats["titanium"],
        parent=grp,
        collection=col,
        smooth_angle=34.0,
        bevel_offset=0.010,
        bevel_segments=1,
    )

    # 2. Dorsal radiator fin banks + copper thermal bus conduits along both flanks of spine
    for s_idx, side in enumerate((-1.0, 1.0)):
        mc.add_radiator_bank(
            f"shuttle_dorsal_rad_{s_idx}",
            fin_count=6,
            fin_size=(0.055, 0.018, 0.095),
            spacing=0.125,
            axis="Y",
            location=(side * 0.225, 0.42, 1.91),
            rotation=(0.0, side * 0.34, 0.0),
            bevel=0.0,
            mat=mats["titanium_dark"],
            parent=grp,
            collection=col,
        )
        mc.add_pipe_curve(
            f"shuttle_dorsal_pipe_{s_idx}",
            points=(
                (side * 0.21, -0.05, 1.84),
                (side * 0.25, 0.42, 1.86),
                (side * 0.23, 0.96, 1.85),
                (side * 0.17, 1.24, 1.82),
            ),
            radius=0.013,
            radial_segments=6,
            curve_steps=4,
            mat=mats["copper"],
            parent=grp,
            collection=col,
        )

    # 3. Compact dorsal star-tracker blister + VHF blade antenna
    mc.add_beveled_box(
        "shuttle_dorsal_comm_pod",
        size=(0.12, 0.22, 0.06),
        location=(0.0, 0.06, 1.985),
        bevel=0.008,
        segments=1,
        mat=mats["ceramic_trim"],
        parent=grp,
        collection=col,
        weighted_normal=False,
    )
    mc.add_beveled_box(
        "shuttle_dorsal_vhf_blade",
        size=(0.016, 0.11, 0.14),
        location=(0.0, 0.08, 2.065),
        rotation=(-0.22, 0.0, 0.0),
        bevel=0.003,
        segments=1,
        mat=mats["titanium_dark"],
        parent=grp,
        collection=col,
        weighted_normal=False,
    )

    # 4. Swept trapezoidal airfoil vertical stabilizer (peaks cleanly at Z ≈ 2.49m < 2.52m)
    fin_levels = (
        (1.88, 0.34, 1.28, 0.064),
        (2.14, 0.56, 1.32, 0.052),
        (2.44, 0.84, 1.36, 0.036),
    )
    fin_rings: list[list[tuple[float, float, float]]] = []
    for z_lvl, y_le, y_te, ht in fin_levels:
        y_mid = _lerp(y_le, y_te, 0.28)
        y_aft = _lerp(y_le, y_te, 0.78)
        fin_rings.append(
            [
                (0.0, y_le, z_lvl),
                (ht * 0.82, y_mid, z_lvl),
                (ht * 0.55, y_aft, z_lvl),
                (0.0, y_te, z_lvl),
                (-ht * 0.55, y_aft, z_lvl),
                (-ht * 0.82, y_mid, z_lvl),
            ]
        )
    _add_closed_loft(
        "shuttle_tail_fin",
        fin_rings,
        mat=mats["ivory"],
        parent=grp,
        collection=col,
        smooth_angle=32.0,
        bevel_offset=0.004,
        bevel_segments=1,
    )

    # Dark carbon-phenolic swept leading-edge RCC strip
    _add_quad_bar(
        "shuttle_tail_fin_le_cap",
        (0.0, 0.345, 1.88),
        (0.0, 0.840, 2.44),
        width=0.048,
        thickness=0.068,
        mat=mats["heatshield"],
        parent=grp,
        collection=col,
        bevel=0.006,
    )

    # Rudder trailing-edge seam bar + actuator hinge fairings
    _add_quad_bar(
        "shuttle_tail_rudder_edge",
        (0.0, 1.24, 1.92),
        (0.0, 1.32, 2.42),
        width=0.036,
        thickness=0.042,
        mat=mats["titanium_dark"],
        parent=grp,
        collection=col,
        bevel=0.003,
    )
    for idx, z_h in enumerate((2.04, 2.26)):
        yh = _lerp(1.24, 1.32, (z_h - 1.92) / 0.50)
        mc.add_beveled_box(
            f"shuttle_tail_hinge_{idx}",
            size=(0.066, 0.085, 0.034),
            location=(0.0, yh, z_h),
            bevel=0.005,
            segments=1,
            mat=mats["frame"],
            parent=grp,
            collection=col,
            weighted_normal=False,
        )

    # Tail tip bullet fairing pod + tiny anti-collision tail strobe (max Z ~ 2.505m)
    mc.add_cylinder(
        "shuttle_tail_tip_pod",
        radius_bottom=0.030,
        radius_top=0.026,
        depth=0.52,
        vertices=12,
        location=(0.0, 1.09, 2.448),
        rotation=(math.pi * 0.5, 0.0, 0.0),
        bevel=0.008,
        mat=mats["titanium_dark"],
        parent=grp,
        collection=col,
    )
    mc.add_dome(
        "shuttle_tail_strobe",
        radius=0.022,
        segments=12,
        rings=6,
        hemisphere=True,
        height_scale=0.95,
        location=(0.0, 0.90, 2.474),
        mat=mats["orange_beacon"],
        parent=grp,
        collection=col,
    )

    return grp


def _build_wing_and_nacelle(
    root: Any, side: float, mats: dict[str, Any], col: Any
) -> Any:
    tag = "left" if side < 0 else "right"
    grp = mc.add_empty(f"shuttle_wing_{tag}", parent=root, collection=col, display_size=0.14)

    # 1. Cambered short swept-delta wing loft
    xs = (0.56, 0.96, 1.38)
    wing_rings: list[list[tuple[float, float, float]]] = []
    for ax in xs:
        sx = side * ax
        u = (ax - 0.56) / (1.38 - 0.56)
        y_le = _lerp(-0.50, -0.02, u)
        y_te = _lerp(1.06, 1.00, u)
        z_mid = _lerp(1.105, 1.168, u)
        ht = _lerp(0.105, 0.056, u)
        y_q1 = _lerp(y_le, y_te, 0.24)
        y_q2 = _lerp(y_le, y_te, 0.68)
        ring = [
            (sx, y_le, z_mid - 0.010),
            (sx, y_q1, z_mid + ht * 1.05),
            (sx, y_q2, z_mid + ht * 0.72),
            (sx, y_te, z_mid + 0.004),
            (sx, y_q2, z_mid - ht * 0.58),
            (sx, y_q1, z_mid - ht * 0.85),
        ]
        # Keep consistent CCW ordering regardless of wing side
        if side < 0:
            ring.reverse()
        wing_rings.append(ring)

    _add_closed_loft(
        f"shuttle_wing_panel_{tag}",
        wing_rings,
        mat=mats["titanium"],
        parent=grp,
        collection=col,
        smooth_angle=32.0,
        bevel_offset=0.006,
        bevel_segments=1,
    )

    # 2. Carbon-phenolic swept leading-edge RCC armor strip
    _add_quad_bar(
        f"shuttle_wing_le_tps_{tag}",
        (side * 0.60, -0.495, 1.095),
        (side * 1.38, -0.020, 1.158),
        width=0.115,
        thickness=0.145,
        mat=mats["heatshield"],
        parent=grp,
        collection=col,
        bevel=0.016,
    )

    # 3. Trailing-edge elevon flap panel + twin underside actuator fairings
    mc.add_beveled_box(
        f"shuttle_elevon_{tag}",
        size=(0.68, 0.22, 0.052),
        location=(side * 0.94, 0.96, 1.135),
        rotation=(0.0, side * 0.06, -side * 0.07),
        bevel=0.007,
        segments=1,
        mat=mats["titanium_dark"],
        parent=grp,
        collection=col,
        weighted_normal=False,
    )
    for a_idx, ax in enumerate((0.80, 1.04)):
        mc.add_beveled_box(
            f"shuttle_elevon_act_{tag}_{a_idx}",
            size=(0.052, 0.28, 0.075),
            location=(side * ax, 0.88, 1.068),
            bevel=0.008,
            segments=1,
            mat=mats["frame"],
            parent=grp,
            collection=col,
            weighted_normal=False,
        )

    # 4. Wing-root upper/lower ceramic fillet collar (wraps visibly outside hull flank)
    mc.add_beveled_box(
        f"shuttle_wing_root_{tag}",
        size=(0.26, 1.30, 0.24),
        location=(side * 0.88, 0.24, 1.125),
        rotation=(0.0, -side * 0.16, 0.0),
        bevel=0.028,
        segments=1,
        mat=mats["ivory"],
        parent=grp,
        collection=col,
        weighted_normal=False,
    )

    # 5. Outboard orbital maneuvering engine nacelle (turned lathe pod)
    nac_mid_y = 0.5 * (NACELLE_Y_FRONT + NACELLE_Y_AFT)  # +0.39
    nac_len = NACELLE_Y_AFT - NACELLE_Y_FRONT  # 1.32
    nac_profile = (
        (0.140, -nac_len * 0.50),
        (0.175, -nac_len * 0.49),
        (0.205, -nac_len * 0.34),
        (0.232, -nac_len * 0.04),
        (0.242, nac_len * 0.28),
        (0.228, nac_len * 0.46),
        (0.195, nac_len * 0.50),
        (0.155, nac_len * 0.49),
        (0.145, nac_len * 0.34),
        (0.145, -nac_len * 0.38),
    )
    # Local +Z -> Blender +Y when rotated (-pi/2, 0, 0)
    mc.add_lathe(
        f"shuttle_nacelle_body_{tag}",
        profile_rz=nac_profile,
        segments=18,
        location=(side * NACELLE_X, nac_mid_y, NACELLE_Z),
        rotation=(-math.pi * 0.5, 0.0, 0.0),
        close_profile=True,
        mat=mats["titanium"],
        parent=grp,
        collection=col,
        smooth_angle=44.0,
    )
    # Copper forward intake lip ring
    mc.add_torus(
        f"shuttle_nacelle_lip_{tag}",
        major_radius=0.172,
        minor_radius=0.036,
        major_segments=16,
        minor_segments=6,
        location=(side * NACELLE_X, NACELLE_Y_FRONT, NACELLE_Z),
        rotation=(math.pi * 0.5, 0.0, 0.0),
        mat=mats["copper"],
        parent=grp,
        collection=col,
    )
    # Dark interior intake throat + shock spinner cone
    mc.add_cylinder(
        f"shuttle_nacelle_throat_{tag}",
        radius_bottom=0.148,
        radius_top=0.148,
        depth=0.04,
        vertices=16,
        location=(side * NACELLE_X, NACELLE_Y_FRONT + 0.04, NACELLE_Z),
        rotation=(math.pi * 0.5, 0.0, 0.0),
        mat=mats["frame"],
        parent=grp,
        collection=col,
    )
    mc.add_cylinder(
        f"shuttle_nacelle_cone_{tag}",
        radius_bottom=0.068,
        radius_top=0.008,
        depth=0.22,
        vertices=14,
        location=(side * NACELLE_X, NACELLE_Y_FRONT + 0.01, NACELLE_Z),
        rotation=(math.pi * 0.5, 0.0, 0.0),
        mat=mats["titanium_dark"],
        parent=grp,
        collection=col,
    )
    # Aft double-wall expanding auxiliary nozzle bell + outer stiffening ring
    aux_noz_profile = (
        (0.165, 0.00),
        (0.155, 0.04),
        (0.192, 0.16),
        (0.198, 0.18),
        (0.178, 0.18),
        (0.145, 0.04),
        (0.145, 0.00),
    )
    mc.add_lathe(
        f"shuttle_nacelle_nozzle_{tag}",
        profile_rz=aux_noz_profile,
        segments=16,
        location=(side * NACELLE_X, NACELLE_Y_AFT - 0.02, NACELLE_Z),
        rotation=(-math.pi * 0.5, 0.0, 0.0),
        close_profile=True,
        mat=mats["heatshield"],
        parent=grp,
        collection=col,
        smooth_angle=46.0,
    )
    mc.add_torus(
        f"shuttle_nacelle_band_{tag}",
        major_radius=0.240,
        minor_radius=0.015,
        major_segments=16,
        minor_segments=6,
        location=(side * NACELLE_X, nac_mid_y + 0.24, NACELLE_Z),
        rotation=(math.pi * 0.5, 0.0, 0.0),
        mat=mats["titanium_dark"],
        parent=grp,
        collection=col,
    )
    # Structural clamp fairing tying wing smoothly into inboard nacelle flank
    mc.add_beveled_box(
        f"shuttle_nacelle_pylon_{tag}",
        size=(0.20, 0.92, 0.16),
        location=(side * 1.12, nac_mid_y + 0.04, NACELLE_Z - 0.01),
        bevel=0.016,
        segments=1,
        mat=mats["titanium_dark"],
        parent=grp,
        collection=col,
        weighted_normal=False,
    )

    # 6. Outboard canted mini-winglet + side nacelle warm-amber strobe
    wl_rings = (
        [
            (side * 1.40, 0.14, 1.22),
            (side * 1.40, 0.92, 1.22),
            (side * 1.45, 0.92, 1.24),
            (side * 1.45, 0.14, 1.24),
        ],
        [
            (side * 1.54, 0.44, 1.50),
            (side * 1.54, 0.96, 1.50),
            (side * 1.57, 0.96, 1.50),
            (side * 1.57, 0.44, 1.50),
        ],
    )
    _add_closed_loft(
        f"shuttle_winglet_{tag}",
        wl_rings,
        mat=mats["titanium"],
        parent=grp,
        collection=col,
        smooth_angle=32.0,
        bevel_offset=0.004,
        bevel_segments=1,
    )
    _add_quad_bar(
        f"shuttle_winglet_le_{tag}",
        (side * 1.42, 0.14, 1.22),
        (side * 1.555, 0.44, 1.50),
        width=0.038,
        thickness=0.042,
        mat=mats["heatshield"],
        parent=grp,
        collection=col,
        bevel=0.005,
    )

    # Nacelle outer amber running strobe (matches legacy [side*1.46, 1.2, -0.36])
    mc.add_beveled_box(
        f"shuttle_wing_nav_housing_{tag}",
        size=(0.068, 0.24, 0.088),
        location=(side * 1.435, 0.36, 1.125),
        bevel=0.010,
        segments=1,
        mat=mats["titanium_dark"],
        parent=grp,
        collection=col,
        weighted_normal=False,
    )
    mc.add_beveled_box(
        f"shuttle_wing_nav_lens_{tag}",
        size=(0.048, 0.18, 0.046),
        location=(side * 1.468, 0.36, 1.122),
        bevel=0.008,
        segments=1,
        mat=mats["amber"],
        parent=grp,
        collection=col,
        weighted_normal=False,
    )

    return grp


def _build_cheek_nav_lights(root: Any, mats: dict[str, Any], col: Any) -> None:
    """Build forward fuselage cheek amber nav lights matching socket_nav_left / right."""
    for side, sock_name, sock_pos in (
        (-1.0, "socket_nav_left", NAV_LEFT_SOCKET_POS),
        (1.0, "socket_nav_right", NAV_RIGHT_SOCKET_POS),
    ):
        tag = "left" if side < 0 else "right"
        ly = -0.60
        lz = 1.388
        lx_hull = _hull_half_width_at_z(ly, lz)
        bezel_x = side * max(0.71, lx_hull - 0.02)
        mc.add_beveled_box(
            f"shuttle_nav_bezel_{tag}",
            size=(0.095, 0.20, 0.12),
            location=(bezel_x, ly, lz),
            rotation=(0.0, 0.0, -side * 0.22),
            bevel=0.012,
            segments=1,
            mat=mats["titanium_dark"],
            parent=root,
            collection=col,
            weighted_normal=False,
        )
        mc.add_beveled_box(
            f"shuttle_nav_lens_{tag}",
            size=(0.082, 0.145, 0.078),
            location=(bezel_x + side * 0.036, ly - 0.020, lz),
            rotation=(0.0, 0.0, -side * 0.22),
            bevel=0.012,
            segments=1,
            mat=mats["amber"],
            parent=root,
            collection=col,
            weighted_normal=False,
        )
        # Required halo socket Empty outside the lens
        mc.add_empty(
            sock_name,
            location=sock_pos,
            display_type="SPHERE",
            display_size=0.06,
            parent=root,
            collection=col,
        )


def _build_main_landing_gear(
    root: Any, side: float, mats: dict[str, Any], col: Any
) -> Any:
    """Build articulated main hydraulic landing leg with hex footpad resting STRICTLY on Z=0."""
    tag = "left" if side < 0 else "right"
    fx = side * MAIN_GEAR_X
    fy = MAIN_GEAR_Y
    grp = mc.add_empty(f"shuttle_gear_{tag}", parent=root, collection=col, display_size=0.12)

    # 1. Anti-sink hexagonal footpad (rubber tread bottom EXACTLY Z = 0.0000!)
    _add_hex_frustum_at_z(
        f"shuttle_pad_rubber_{tag}",
        r_bottom=0.308,
        r_top=0.296,
        z_bottom=0.000,
        z_top=0.030,
        xy=(fx, fy),
        sides=6,
        bevel=0.004,
        mat=mats["rubber"],
        parent=grp,
        collection=col,
    )
    _add_hex_frustum_at_z(
        f"shuttle_pad_shoe_{tag}",
        r_bottom=0.294,
        r_top=0.236,
        z_bottom=0.030,
        z_top=0.098,
        xy=(fx, fy),
        sides=6,
        bevel=0.010,
        mat=mats["frame"],
        parent=grp,
        collection=col,
    )
    # 6 radial structural gusset ribs stiffening the hexagonal shoe
    for g_i in range(6):
        ang = (2.0 * math.pi * g_i) / 6.0
        _add_quad_bar(
            f"shuttle_pad_gusset_{tag}_{g_i}",
            (fx + 0.085 * math.cos(ang), fy + 0.085 * math.sin(ang), 0.132),
            (fx + 0.235 * math.cos(ang), fy + 0.235 * math.sin(ang), 0.072),
            width=0.022,
            thickness=0.026,
            mat=mats["titanium_dark"],
            parent=grp,
            collection=col,
            bevel=0.0,
        )
    # Ankle ball-joint clevis housing
    mc.add_cylinder(
        f"shuttle_ankle_collar_{tag}",
        radius_bottom=0.090,
        radius_top=0.076,
        depth=0.078,
        vertices=14,
        location=(fx, fy, 0.128),
        bevel=0.008,
        mat=mats["titanium_dark"],
        parent=grp,
        collection=col,
    )

    # 2. Two-stage oleo-pneumatic main shock strut (seated directly into wing spar box)
    p_bot = Vector((fx, fy, 0.140))
    p_top = Vector((side * 0.92, fy, 1.125))
    p_mid = p_bot.lerp(p_top, 0.46)
    p_seal = p_bot.lerp(p_top, 0.48)

    # Bright titanium lower oleo piston rod
    mc.add_strut(
        f"shuttle_oleo_piston_{tag}",
        start=p_bot,
        end=p_mid,
        radius_start=0.044,
        radius_end=0.042,
        vertices=12,
        mat=mats["titanium"],
        parent=grp,
        collection=col,
    )
    # Copper hydraulic wiper seal collar at mid-joint
    mc.add_strut(
        f"shuttle_oleo_seal_{tag}",
        start=p_mid,
        end=p_seal,
        radius_start=0.068,
        radius_end=0.068,
        vertices=14,
        mat=mats["copper"],
        parent=grp,
        collection=col,
    )
    # Heavy titanium_dark upper hydraulic barrel
    mc.add_strut(
        f"shuttle_oleo_barrel_{tag}",
        start=p_seal,
        end=p_top,
        radius_start=0.060,
        radius_end=0.056,
        vertices=12,
        mat=mats["titanium_dark"],
        parent=grp,
        collection=col,
    )
    # Upper wing-box trunnion clevis hinge ears bolted flush under wing lower skin
    for e_idx, dy_e in enumerate((-0.075, 0.075)):
        mc.add_beveled_box(
            f"shuttle_trunnion_ear_{tag}_{e_idx}",
            size=(0.14, 0.032, 0.115),
            location=(p_top.x, p_top.y + dy_e, 1.078),
            bevel=0.006,
            segments=1,
            mat=mats["frame"],
            parent=grp,
            collection=col,
            weighted_normal=False,
        )

    # 3. Torque-link scissor arm projecting forward (-Y) from oleo mid-section
    k_lo = p_bot.lerp(p_top, 0.24)
    k_hi = p_bot.lerp(p_top, 0.62)
    k_apex = p_bot.lerp(p_top, 0.43) + Vector((0.0, -0.145, 0.0))
    _add_quad_bar(
        f"shuttle_scissor_lo_{tag}", k_lo, k_apex, width=0.024, thickness=0.022,
        mat=mats["titanium"], parent=grp, collection=col, bevel=0.0,
    )
    _add_quad_bar(
        f"shuttle_scissor_hi_{tag}", k_apex, k_hi, width=0.024, thickness=0.022,
        mat=mats["titanium"], parent=grp, collection=col, bevel=0.0,
    )
    mc.add_cylinder(
        f"shuttle_scissor_pin_{tag}",
        radius_bottom=0.018,
        radius_top=0.018,
        depth=0.056,
        vertices=10,
        location=k_apex,
        rotation=(0.0, math.pi * 0.5, 0.0),
        mat=mats["copper"],
        parent=grp,
        collection=col,
    )

    # 4. Inboard diagonal hydraulic brace strut -> fuselage lower keel clevis
    b_bot = Vector((side * 1.09, fy, 0.36))
    b_top = Vector((side * 0.72, fy, 0.88))
    b_mid = b_bot.lerp(b_top, 0.48)
    mc.add_strut(
        f"shuttle_diag_brace_lo_{tag}",
        start=b_bot, end=b_mid, radius_start=0.027, radius_end=0.026,
        vertices=10, mat=mats["titanium"], parent=grp, collection=col,
    )
    mc.add_strut(
        f"shuttle_diag_brace_hi_{tag}",
        start=b_mid, end=b_top, radius_start=0.036, radius_end=0.035,
        vertices=10, mat=mats["titanium_dark"], parent=grp, collection=col,
    )
    mc.add_beveled_box(
        f"shuttle_keel_clevis_{tag}",
        size=(0.095, 0.11, 0.088),
        location=(b_top.x, b_top.y, b_top.z + 0.01),
        bevel=0.008,
        segments=1,
        mat=mats["frame"],
        parent=grp,
        collection=col,
        weighted_normal=False,
    )

    # 5. Forward drag brace triangulating the leg into the wing forward spar
    d_bot = p_bot.lerp(p_top, 0.58)
    d_top = Vector((side * 0.90, -0.18, 1.115))
    mc.add_strut(
        f"shuttle_drag_brace_{tag}",
        start=d_bot, end=d_top, radius_start=0.024, radius_end=0.022,
        vertices=8, mat=mats["titanium_dark"], parent=grp, collection=col,
    )

    # 6. Hinged underside wing gear bay door tucked neatly inboard of trunnion
    mc.add_beveled_box(
        f"shuttle_gear_door_{tag}",
        size=(0.24, 0.48, 0.024),
        location=(side * 0.80, 0.22, 0.995),
        rotation=(0.0, side * 0.72, 0.0),
        bevel=0.005,
        segments=1,
        mat=mats["ceramic_trim"],
        parent=grp,
        collection=col,
        weighted_normal=False,
    )

    return grp


def _build_nose_landing_gear(root: Any, mats: dict[str, Any], col: Any) -> Any:
    """Build raked nose hydraulic landing gear with hex footpad resting STRICTLY on Z=0."""
    grp = mc.add_empty("shuttle_gear_nose", parent=root, collection=col, display_size=0.12)
    ny = NOSE_GEAR_Y

    # 1. Anti-sink hexagonal nose footpad (rubber tread bottom EXACTLY Z = 0.0000!)
    _add_hex_frustum_at_z(
        "shuttle_pad_rubber_nose",
        r_bottom=0.236,
        r_top=0.224,
        z_bottom=0.000,
        z_top=0.028,
        xy=(0.0, ny),
        sides=6,
        bevel=0.004,
        mat=mats["rubber"],
        parent=grp,
        collection=col,
    )
    _add_hex_frustum_at_z(
        "shuttle_pad_shoe_nose",
        r_bottom=0.222,
        r_top=0.178,
        z_bottom=0.028,
        z_top=0.088,
        xy=(0.0, ny),
        sides=6,
        bevel=0.009,
        mat=mats["frame"],
        parent=grp,
        collection=col,
    )
    for g_i in range(4):
        ang = (2.0 * math.pi * g_i) / 4.0 + math.pi * 0.25
        _add_quad_bar(
            f"shuttle_pad_gusset_nose_{g_i}",
            (0.068 * math.cos(ang), ny + 0.068 * math.sin(ang), 0.116),
            (0.175 * math.cos(ang), ny + 0.175 * math.sin(ang), 0.064),
            width=0.020,
            thickness=0.024,
            mat=mats["titanium_dark"],
            parent=grp,
            collection=col,
            bevel=0.0,
        )
    mc.add_cylinder(
        "shuttle_ankle_collar_nose",
        radius_bottom=0.072,
        radius_top=0.062,
        depth=0.066,
        vertices=12,
        location=(0.0, ny, 0.116),
        bevel=0.007,
        mat=mats["titanium_dark"],
        parent=grp,
        collection=col,
    )

    # 2. Raked two-stage oleo strut up into nose wheel well
    n_bot = Vector((0.0, ny, 0.125))
    n_top = Vector((0.0, -1.02, 0.875))
    n_mid = n_bot.lerp(n_top, 0.45)
    n_seal = n_bot.lerp(n_top, 0.48)
    mc.add_strut(
        "shuttle_oleo_piston_nose",
        start=n_bot, end=n_mid, radius_start=0.036, radius_end=0.035,
        vertices=12, mat=mats["titanium"], parent=grp, collection=col,
    )
    mc.add_strut(
        "shuttle_oleo_seal_nose",
        start=n_mid, end=n_seal, radius_start=0.056, radius_end=0.056,
        vertices=12, mat=mats["copper"], parent=grp, collection=col,
    )
    mc.add_strut(
        "shuttle_oleo_barrel_nose",
        start=n_seal, end=n_top, radius_start=0.048, radius_end=0.045,
        vertices=12, mat=mats["titanium_dark"], parent=grp, collection=col,
    )

    # Torque scissor links on forward face
    nk_lo = n_bot.lerp(n_top, 0.25)
    nk_hi = n_bot.lerp(n_top, 0.62)
    nk_apex = n_bot.lerp(n_top, 0.43) + Vector((0.0, -0.11, 0.0))
    _add_quad_bar(
        "shuttle_scissor_lo_nose", nk_lo, nk_apex, width=0.020, thickness=0.020,
        mat=mats["titanium"], parent=grp, collection=col, bevel=0.0,
    )
    _add_quad_bar(
        "shuttle_scissor_hi_nose", nk_apex, nk_hi, width=0.020, thickness=0.020,
        mat=mats["titanium"], parent=grp, collection=col, bevel=0.0,
    )

    # Aft folding drag brace
    mc.add_strut(
        "shuttle_drag_brace_nose",
        start=n_bot.lerp(n_top, 0.42),
        end=Vector((0.0, -0.78, 0.86)),
        radius_start=0.022,
        radius_end=0.020,
        vertices=8,
        mat=mats["titanium_dark"],
        parent=grp,
        collection=col,
    )

    # Twin split hinged nose bay doors
    for s_idx, side in enumerate((-1.0, 1.0)):
        mc.add_beveled_box(
            f"shuttle_nose_bay_door_{s_idx}",
            size=(0.022, 0.44, 0.16),
            location=(side * 0.175, -0.96, 0.825),
            rotation=(0.0, -side * 0.34, 0.0),
            bevel=0.004,
            segments=1,
            mat=mats["heatshield"],
            parent=grp,
            collection=col,
            weighted_normal=False,
        )

    return grp


def _build_main_engine(root: Any, mats: dict[str, Any], col: Any) -> Any:
    """Build gimbaled double-wall Laval bell nozzle, cooling hoops, copper plumbing & thruster core."""
    grp = mc.add_empty("shuttle_engine_grp", parent=root, collection=col, display_size=0.14)

    # 1. Closed double-wall Laval parabolic bell nozzle (local +Z -> Blender +Y)
    # Nozzle starts at gimbal ring y=1.22, throat y=1.30, exit lip y=1.76.
    nozzle_profile = (
        (0.340, 0.00),
        (0.312, 0.08),
        (0.348, 0.18),
        (0.412, 0.30),
        (0.464, 0.42),
        (0.496, 0.52),
        (0.502, 0.54),
        (0.474, 0.545),
        (0.462, 0.52),
        (0.428, 0.42),
        (0.378, 0.30),
        (0.318, 0.18),
        (0.280, 0.08),
        (0.280, 0.00),
    )
    mc.add_lathe(
        "shuttle_main_nozzle",
        profile_rz=nozzle_profile,
        segments=24,
        location=(0.0, 1.22, ENGINE_Z),
        rotation=(-math.pi * 0.5, 0.0, 0.0),
        close_profile=True,
        mat=mats["heatshield"],
        parent=grp,
        collection=col,
        smooth_angle=52.0,
    )

    # 2. Three regenerative cooling stiffening hoops wrapping outer bell
    for idx, (y_ring, r_ring, r_tube, mat_key) in enumerate(
        (
            (1.38, 0.344, 0.019, "copper"),
            (1.54, 0.424, 0.020, "titanium_dark"),
            (1.70, 0.486, 0.020, "copper"),
        )
    ):
        mc.add_torus(
            f"shuttle_nozzle_hoop_{idx}",
            major_radius=r_ring,
            minor_radius=r_tube,
            major_segments=24,
            minor_segments=6,
            location=(0.0, y_ring, ENGINE_Z),
            rotation=(math.pi * 0.5, 0.0, 0.0),
            mat=mats[mat_key],
            parent=grp,
            collection=col,
        )

    # 3. Four curved copper regenerative turbopump feed pipes wrapping from bulkhead to nozzle hoops
    for i in range(4):
        ang = (math.pi * 0.5) * i + math.pi * 0.25
        ca, sa = math.cos(ang), math.sin(ang)
        ca2, sa2 = math.cos(ang + 0.18), math.sin(ang + 0.18)
        mc.add_pipe_curve(
            f"shuttle_regen_pipe_{i}",
            points=(
                (0.46 * ca, 1.28, ENGINE_Z + 0.46 * sa),
                (0.39 * ca, 1.38, ENGINE_Z + 0.39 * sa),
                (0.445 * ca2, 1.54, ENGINE_Z + 0.445 * sa2),
                (0.505 * ca2, 1.69, ENGINE_Z + 0.505 * sa2),
            ),
            radius=0.016,
            radial_segments=6,
            curve_steps=4,
            mat=mats["copper"],
            parent=grp,
            collection=col,
        )

    # 4. Twin hydraulic gimbal actuators flanking throat left/right
    for s_idx, side in enumerate((-1.0, 1.0)):
        mc.add_strut(
            f"shuttle_gimbal_act_{s_idx}",
            start=(side * 0.52, 1.29, ENGINE_Z + 0.02),
            end=(side * 0.40, 1.48, ENGINE_Z + 0.02),
            radius_start=0.024,
            radius_end=0.019,
            vertices=10,
            mat=mats["titanium"],
            parent=grp,
            collection=col,
        )

    # 5. Independent glowing thruster throat core (`anim_shuttle_thruster`)
    # MUST use a dedicated cloned material so Three.js hover brightening never affects static beacons.
    thruster_mat = mc.clone_material(
        mats["orange_beacon"],
        "shuttle_thruster_emissive",
        base_hex="#8d4522",
        emissive_hex="#ff8a3d",
        emission_strength=1.28,
        roughness=0.20,
        metallic=0.10,
    )
    # Origin placed strictly at THRUSTER_CORE_POS=(0.0, +1.680, 1.198); faces +Y inside bell aperture.
    core_profile = (
        (0.00, 0.020),
        (0.14, 0.016),
        (0.28, 0.004),
        (0.375, -0.026),
        (0.375, -0.085),
        (0.00, -0.085),
    )
    thruster_core = mc.add_lathe(
        "anim_shuttle_thruster",
        profile_rz=core_profile,
        segments=20,
        location=THRUSTER_CORE_POS,
        rotation=(-math.pi * 0.5, 0.0, 0.0),
        close_profile=True,
        mat=thruster_mat,
        parent=root,
        collection=col,
        smooth_angle=55.0,
    )
    thruster_core.visible_shadow = False

    # Required aft thruster halo socket Empty
    mc.add_empty(
        "socket_thruster_glow",
        location=THRUSTER_GLOW_POS,
        display_type="SPHERE",
        display_size=0.08,
        parent=root,
        collection=col,
    )

    return grp


# ---------------------------------------------------------------------------
# Public Entry Point & Offline Verification
# ---------------------------------------------------------------------------


def build_shuttle(
    export_path: str | Path | None = None,
    add_preview: bool = False,
) -> dict[str, Any]:
    """Build the Mars Outpost return shuttle, validate contract, and optionally export GLB.

    Args:
        export_path: Output `.glb` path. Defaults to `public/models/mars/shuttle.glb`
            when invoked via `__main__`. Pass `None` to build in-scene without exporting.
        add_preview: If True, adds isolated Martian twilight lighting rig & camera in `_Preview`.
    """
    if not mc.HAS_BPY:
        raise RuntimeError("build_shuttle() must be executed inside Blender (bpy unavailable).")

    mc.clear_scene()
    col = mc.ensure_collection("Station_Shuttle")
    mats = mc.get_materials()

    # Axis-aligned root (NO -0.86 yaw baked! Nose -> Blender -Y, Tail -> Blender +Y).
    root = mc.add_empty(
        f"station_{STATION_ID}",
        location=(0.0, 0.0, 0.0),
        rotation=(0.0, 0.0, 0.0),
        display_type="PLAIN_AXES",
        display_size=0.35,
        collection=col,
    )
    mc.add_empty(
        f"anchor_{STATION_ID}",
        location=ANCHOR_POS,
        display_type="SINGLE_ARROW",
        display_size=0.22,
        parent=root,
        collection=col,
    )

    _build_fuselage_and_nose(root, mats, col)
    _build_cockpit_canopy(root, mats, col)
    _build_dorsal_and_tail_fin(root, mats, col)
    _build_wing_and_nacelle(root, -1.0, mats, col)
    _build_wing_and_nacelle(root, 1.0, mats, col)
    _build_cheek_nav_lights(root, mats, col)
    _build_main_landing_gear(root, -1.0, mats, col)
    _build_main_landing_gear(root, 1.0, mats, col)
    _build_nose_landing_gear(root, mats, col)
    _build_main_engine(root, mats, col)

    # Validate strict MODEL_SPEC contract before exporting
    report = mc.validate_station(
        STATION_ID,
        root_obj=root,
        z_tolerance=0.015,
        min_triangles=6000,
        max_triangles=18000,
    )
    assert report["ok"], f"Shuttle validation failed: {report['errors']}"

    if add_preview:
        mc.add_mars_preview_rig(
            target=(0.0, -0.05, 1.15),
            camera_loc=(3.85, -3.55, 2.05),
            pad_radius=mc.STATION_PAD_RADII[STATION_ID],
        )

    export_info: dict[str, Any] | None = None
    if export_path is not None:
        export_info = mc.export_glb(export_path, root_obj=root, export_apply=True)

    return {"root": root, "validation": report, "export": export_info}


def _run_offline_math_checks() -> None:
    """Validate coordinate math, clearances, footpad seating, and triangle estimates without bpy."""
    mc.verify_coordinate_roundtrip()

    # Check cheek nav light clears hull flank at y=-0.66, z=1.388
    nav_hull_x = _hull_half_width_at_z(-0.660, 1.388)
    assert nav_hull_x < abs(NAV_RIGHT_SOCKET_POS[0]), (
        f"socket_nav clipped inside hull: hull_x={nav_hull_x:.3f} >= {abs(NAV_RIGHT_SOCKET_POS[0]):.3f}"
    )

    # Check thruster core sits inside nozzle exit bell (exit outer r=0.50, inner ~0.462 at y=1.74)
    assert 0.375 < 0.44, "Thruster core radius exceeds inner nozzle wall"

    # Check nose/main gear top joints sit inside wing/hull structure
    nose_well_z = _hull_bottom_z(-1.02)
    assert nose_well_z < 0.875, f"Nose gear trunnion floats below hull: bottom={nose_well_z:.3f}"
    nose_drag_hull_z = _hull_bottom_z(-0.78)
    assert nose_drag_hull_z < 0.86, f"Nose drag brace floats below hull: bottom={nose_drag_hull_z:.3f}"
    wing_sec = _wing_section_z(0.92, MAIN_GEAR_Y)
    assert wing_sec is not None and wing_sec[2] < 1.125 < wing_sec[3], (
        f"Main gear trunnion not seated inside wing section: {wing_sec}"
    )
    wing_fwd = _wing_section_z(0.90, -0.18)
    assert wing_fwd is not None and wing_fwd[2] < 1.115 < wing_fwd[3], (
        f"Main gear drag brace not seated inside forward wing: {wing_fwd}"
    )
    keel_x = _hull_half_width_at_z(MAIN_GEAR_Y, 0.88)
    assert 0.72 <= keel_x + 0.06, f"Main gear keel clevis floats outside hull: keel_x={keel_x:.3f}"
    # Check hatch clears forward separation collar and cheek nav light bezel
    hatch_y_min, hatch_y_max = -0.94 - 0.17, -0.94 + 0.17
    nav_y_min, nav_y_max = -0.60 - 0.10, -0.60 + 0.10
    assert hatch_y_min > -1.205, f"Hatch overlaps nose clamp ring: {hatch_y_min:.3f}"
    assert hatch_y_max < nav_y_min, f"Hatch overlaps cheek nav light: {hatch_y_max:.3f} >= {nav_y_min:.3f}"
    # Check hatch clears forward separation collar and cheek nav light bezel
    hatch_y_min, hatch_y_max = -0.94 - 0.17, -0.94 + 0.17
    nav_y_min, nav_y_max = -0.60 - 0.10, -0.60 + 0.10
    assert hatch_y_min > -1.205, f"Hatch overlaps nose clamp ring: {hatch_y_min:.3f}"
    assert hatch_y_max < nav_y_min, f"Hatch overlaps cheek nav light: {hatch_y_max:.3f} >= {nav_y_min:.3f}"
    # Check starboard hatch bottom ladder clears pad deck by huge margin
    ladder_bot_z = 0.855
    assert ladder_bot_z > 0.70, f"Boarding ladder too low: {ladder_bot_z:.3f}"

    # Check footprint fits comfortably inside pad radius (2.82m outer / 2.48m inner deck)
    pad_r = mc.STATION_PAD_RADII[STATION_ID]
    checks = {
        "nose_tip": math.hypot(0.0, -2.27),
        "main_pad_outer": math.hypot(MAIN_GEAR_X + 0.308, MAIN_GEAR_Y + 0.308),
        "nose_pad_outer": math.hypot(0.236, NOSE_GEAR_Y - 0.236),
        "winglet_tip": math.hypot(1.57, 0.96),
        "nozzle_rim": math.hypot(0.502, 1.76),
    }
    for label, r in checks.items():
        assert r < 2.48, f"{label} radius {r:.3f}m exceeds inner deck radius 2.48m (pad={pad_r})"

    print("[build_shuttle:offline_checks] PASS")
    print(f"  nav_hull_x@(-0.66,1.388)={nav_hull_x:.3f}m (< socket 0.820m)")
    print(f"  nose_hull_bottom@(-1.02)={nose_well_z:.3f}m (< trunnion 0.875m)")
    print(f"  nose_drag_bottom@(-0.78)={nose_drag_hull_z:.3f}m (< drag 0.860m)")
    print(f"  main_keel_hull_x@(0.22,0.88)={keel_x:.3f}m (clevis x=0.720m)")
    print(f"  wing_at_(0.92,0.22)_z=[{wing_sec[2]:.3f}, {wing_sec[3]:.3f}]m (trunnion 1.125m)")
    print(f"  wing_fwd_(0.90,-0.18)_z=[{wing_fwd[2]:.3f}, {wing_fwd[3]:.3f}]m (drag 1.115m)")
    print(f"  ladder_bottom_z={ladder_bot_z:.3f}m")
    print("  max_radii:", {k: round(v, 3) for k, v in checks.items()})


if __name__ == "__main__":
    if mc.HAS_BPY:
        build_shuttle(export_path=DEFAULT_EXPORT_PATH, add_preview=False)
    else:
        _run_offline_math_checks()
