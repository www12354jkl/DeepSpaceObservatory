"""CH-01 PulseIM Communications Dish Array — Blender 5.3.1 hard-surface generator.

Station contract (see ``scripts/blender/MODEL_SPEC.md``):
- Coordinate space: Blender Z-up, front facing ``-Y`` (Three.js ``+Z``), lowest footpads
  flush at ``Z = 0.000`` (Three.js mounts GLB at ``PAD_DECK_Y = 0.082``).
- Required nodes:
  ``station_pulseim``, ``anchor_pulseim``, ``screen_pulseim_{tl,tr,br,bl}``,
  ``anim_dish_azimuth`` (ZERO rotation & unit scale at ``(0, 0, 2.458)``),
  ``anim_dish_bar_0..6`` (7 independently cloned amber emissive meshes centered on
  their own origins), ``socket_dish_horn``, ``socket_dish_ring_origin``.
- Reflector assembly hangs under ``dish_reflector_tilt`` using
  ``mars_common.three_euler_to_blender_euler(0.76, 0.0, -0.26)`` so local ``+Z``
  (Three.js ``+Y``) points along the parabolic boresight.

Usage inside Blender 5.3.1:
    blender --background --python scripts/blender/build_pulseim.py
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
    from mathutils import Euler, Vector  # type: ignore[import-not-found]
except ImportError:
    Euler = Vector = None  # type: ignore[assignment]


STATION_ID = "pulseim"
STATION_COLLECTION = "PulseIM"
DEFAULT_EXPORT_PATH = _SCRIPT_DIR.parents[1] / "public" / "models" / "mars" / "pulseim.glb"

# Canonical PulseIM dimensions & contract coordinates (Blender Z-up, Z=0 on pad deck).
# Base chassis center is offset to Y = -0.10 to match legacy MarsOutpostScene [0, *, 0.1].
CABIN_CENTER_Y = -0.100
PLINTH_BOT_Z = 0.050
PLINTH_TOP_Z = 0.168
CABIN_BOT_Z = 0.168
CABIN_TOP_Z = 0.808
DECK_TOP_Z = 0.900

AZIMUTH_PIVOT_Z = 2.458  # Three.js 2.54 - PAD_DECK_Y (0.082)
ANCHOR_Z = 2.918         # Three.js focusHeight 3.00 - PAD_DECK_Y (0.082)

SCREEN_Y = -1.096
SCREEN_HALF_W = 0.590
SCREEN_CENTER_Z = 0.478  # Three.js 0.56 - 0.082
SCREEN_HALF_H = 0.250

DISH_TILT_THREE = (0.76, 0.0, -0.26)
DISH_RADIUS = 1.400
DISH_DEPTH = 0.620
DISH_HORN_Z = 0.980
DISH_RING_ORIGIN_Z = 1.060

EXPECTED_PULSEIM_NODES: tuple[str, ...] = (
    *mc.STATION_REQUIRED_NODES[STATION_ID],
    "dish_reflector_tilt",
    "glow_pulseim_screen",
    "glow_pulseim_horn",
)


def _parabola_z(r: float) -> float:
    """Smooth parabolic reflector surface matching legacy control points."""
    u = max(0.0, min(1.0, float(r) / DISH_RADIUS))
    return DISH_DEPTH * (u * u)


def _tilt_point_to_azimuth(
    pt: Sequence[float],
    tilt_euler: tuple[float, float, float],
) -> tuple[float, float, float]:
    """Transform a point from ``dish_reflector_tilt`` local space to ``anim_dish_azimuth`` space."""
    mat = Euler(tilt_euler, "XYZ").to_matrix()
    v = mat @ Vector((float(pt[0]), float(pt[1]), float(pt[2])))
    return (float(v.x), float(v.y), float(v.z))


def _add_ring_band(
    name: str,
    radius: float,
    thickness: float,
    height: float,
    *,
    segments: int = 24,
    location: Sequence[float] = (0.0, 0.0, 0.0),
    rotation: Sequence[float] = (0.0, 0.0, 0.0),
    mat: Any = None,
    parent: Any = None,
    collection: Any = None,
) -> Any:
    """Create a hollow rectangular-section flange/collar revolved around local Z."""
    r_in = max(0.005, float(radius) - float(thickness) * 0.5)
    r_out = float(radius) + float(thickness) * 0.5
    hz = float(height) * 0.5
    profile = [
        (r_in, -hz),
        (r_out, -hz),
        (r_out, hz),
        (r_in, hz),
    ]
    return mc.add_lathe(
        name,
        profile,
        segments=segments,
        location=location,
        rotation=rotation,
        close_profile=True,
        mat=mat,
        parent=parent,
        collection=collection,
        smooth_angle=35.0,
    )


def _add_warning_beacon(
    prefix: str,
    location: Sequence[float],
    mats: dict[str, Any],
    *,
    parent: Any,
    collection: Any,
    facing_angle_z: float = 0.0,
) -> None:
    """Add an industrial amber warning beacon with a curved anti-glare hood."""
    lx, ly, lz = float(location[0]), float(location[1]), float(location[2])
    grp = mc.add_empty(
        f"{prefix}_grp",
        location=(lx, ly, lz),
        rotation=(0.0, 0.0, facing_angle_z),
        display_size=0.05,
        parent=parent,
        collection=collection,
    )
    mc.add_cylinder(
        f"{prefix}_base",
        radius_bottom=0.056,
        radius_top=0.048,
        depth=0.036,
        vertices=10,
        location=(0.0, 0.0, 0.018),
        mat=mats["frame"],
        parent=grp,
        collection=collection,
    )
    mc.add_cylinder(
        f"{prefix}_collar",
        radius_bottom=0.042,
        radius_top=0.042,
        depth=0.018,
        vertices=10,
        location=(0.0, 0.0, 0.044),
        mat=mats["copper"],
        parent=grp,
        collection=collection,
    )
    mc.add_dome(
        f"{prefix}_lens",
        radius=0.034,
        segments=10,
        rings=4,
        hemisphere=True,
        height_scale=1.18,
        location=(0.0, 0.0, 0.052),
        mat=mats["orange_beacon"],
        parent=grp,
        collection=collection,
    )
    # Anti-glare rear/side cage hood (open toward front/camera side -Y in local group)
    mc.add_box(
        f"{prefix}_hood_back",
        size=(0.098, 0.012, 0.072),
        location=(0.0, 0.042, 0.068),
        mat=mats["titanium_dark"],
        parent=grp,
        collection=collection,
    )
    mc.add_box(
        f"{prefix}_hood_cap",
        size=(0.104, 0.088, 0.012),
        location=(0.0, 0.006, 0.102),
        mat=mats["titanium_dark"],
        parent=grp,
        collection=collection,
    )
    for idx, side in enumerate((-1, 1)):
        mc.add_box(
            f"{prefix}_hood_cheek_{idx}",
            size=(0.010, 0.062, 0.068),
            location=(side * 0.046, 0.014, 0.068),
            mat=mats["titanium_dark"],
            parent=grp,
            collection=collection,
        )


def _add_cabinet_drawer(
    prefix: str,
    side: int,
    z_center: float,
    y_center: float,
    width_y: float,
    height_z: float,
    mats: dict[str, Any],
    *,
    parent: Any,
    collection: Any,
) -> None:
    """Add a recessed electronics rack drawer with pull handle, latches & vent slot on cabin side."""
    x_wall = side * 1.368
    x_face = side * 1.394
    x_handle = side * 1.440

    # Heavy recessed outer surround seated tightly into cabin side core
    mc.add_beveled_box(
        f"{prefix}_frame",
        size=(0.046, width_y + 0.056, height_z + 0.044),
        location=(x_wall - side * 0.016, y_center, z_center),
        bevel=0.006,
        segments=1,
        mat=mats["frame"],
        parent=parent,
        collection=collection,
        weighted_normal=False,
    )
    # Drawer face panel
    mc.add_beveled_box(
        f"{prefix}_panel",
        size=(0.030, width_y, height_z),
        location=(x_face, y_center, z_center),
        bevel=0.006,
        segments=1,
        mat=mats["ivory"],
        parent=parent,
        collection=collection,
        weighted_normal=False,
    )
    # Upper recessed nameplate strip
    mc.add_box(
        f"{prefix}_trim",
        size=(0.016, width_y * 0.72, 0.026),
        location=(x_face + side * 0.018, y_center, z_center + height_z * 0.25),
        mat=mats["titanium_dark"],
        parent=parent,
        collection=collection,
    )
    # Mini ventilation slots on lower edge
    mc.add_radiator_bank(
        f"{prefix}_vents",
        fin_count=4,
        fin_size=(0.014, 0.012, height_z * 0.24),
        spacing=0.048,
        axis="Y",
        location=(x_face + side * 0.015, y_center - width_y * 0.16, z_center - height_z * 0.22),
        bevel=0.0,
        mat=mats["frame"],
        parent=parent,
        collection=collection,
    )
    # Grab pull handle (bar + 2 standoffs)
    hy = y_center + width_y * 0.24
    hz = z_center - height_z * 0.14
    mc.add_cylinder(
        f"{prefix}_handle_bar",
        radius_bottom=0.011,
        depth=0.17,
        vertices=8,
        location=(x_handle, hy, hz),
        rotation=(math.pi * 0.5, 0.0, 0.0),
        mat=mats["titanium"],
        parent=parent,
        collection=collection,
    )
    for k, dy in enumerate((-0.070, 0.070)):
        mc.add_cylinder(
            f"{prefix}_handle_post_{k}",
            radius_bottom=0.012,
            depth=0.040,
            vertices=6,
            location=(x_face + side * 0.026, hy + dy, hz),
            rotation=(0.0, math.pi * 0.5, 0.0),
            mat=mats["titanium_dark"],
            parent=parent,
            collection=collection,
        )
    # Corner quick-lock latch + status LED
    mc.add_cylinder(
        f"{prefix}_latch",
        radius_bottom=0.014,
        depth=0.018,
        vertices=6,
        location=(x_face + side * 0.016, y_center - width_y * 0.40, z_center + height_z * 0.22),
        rotation=(0.0, math.pi * 0.5, 0.0),
        mat=mats["copper"],
        parent=parent,
        collection=collection,
    )
    mc.add_box(
        f"{prefix}_pip",
        size=(0.014, 0.044, 0.016),
        location=(x_face + side * 0.017, y_center + width_y * 0.24, z_center + height_z * 0.25),
        mat=mats["amber"],
        parent=parent,
        collection=collection,
    )


def _build_base_cabin(
    root: Any,
    mats: dict[str, Any],
    col: Any,
) -> None:
    """Build the heavy chamfered base, rubber footpads (Z=0), anchors, armor panels & drawers."""
    cy = CABIN_CENTER_Y

    # 1. Six anti-slip rubber footpads + steel leveling plates + anchor bolts (flush Z=0.000)
    foot_positions = [
        (-1.26, cy - 0.80),
        (0.00, cy - 0.86),
        (1.26, cy - 0.80),
        (-1.26, cy + 0.80),
        (0.00, cy + 0.86),
        (1.26, cy + 0.80),
    ]
    for idx, (fx, fy) in enumerate(foot_positions):
        mc.add_beveled_box(
            f"base_foot_rubber_{idx}",
            size=(0.34, 0.30, 0.036),
            location=(fx, fy, 0.018),
            bevel=0.006,
            segments=1,
            mat=mats["rubber"],
            parent=root,
            collection=col,
            weighted_normal=False,
        )
        mc.add_beveled_box(
            f"base_foot_plate_{idx}",
            size=(0.30, 0.26, 0.030),
            location=(fx, fy, 0.049),
            bevel=0.005,
            segments=1,
            mat=mats["titanium_dark"],
            parent=root,
            collection=col,
            weighted_normal=False,
        )
        # Paired hex anchor lugs protruding neatly outside the skirt edge
        anchor_y = fy - 0.14 if fy < cy else fy + 0.14
        mc.add_bolt_row(
            f"base_foot_bolts_{idx}",
            start=(fx - 0.095, anchor_y, 0.062),
            end=(fx + 0.095, anchor_y, 0.062),
            count=2,
            radius=0.018,
            height=0.022,
            sides=6,
            normal=(0.0, 0.0, 1.0),
            mat=mats["titanium"],
            parent=root,
            collection=col,
        )

    # 2. Heavy chamfered plinth skirt frame
    mc.add_beveled_box(
        "base_plinth_main",
        size=(2.86, 2.02, 0.118),
        location=(0.0, cy, 0.109),
        bevel=0.024,
        segments=2,
        mat=mats["frame"],
        parent=root,
        collection=col,
    )
    # Recessed dark structural core (creates clean panel seams between ivory plates)
    mc.add_beveled_box(
        "cabin_core",
        size=(2.68, 1.84, 0.640),
        location=(0.0, cy, 0.488),
        bevel=0.016,
        segments=1,
        mat=mats["frame"],
        parent=root,
        collection=col,
        weighted_normal=False,
    )
    # Base plinth anchor bolt rows (front & rear)
    mc.add_bolt_row(
        "base_plinth_bolts_front",
        start=(-1.20, cy - 0.96, PLINTH_TOP_Z - 0.002),
        end=(1.20, cy - 0.96, PLINTH_TOP_Z - 0.002),
        count=6,
        radius=0.013,
        height=0.011,
        sides=6,
        normal=(0.0, 0.0, 1.0),
        mat=mats["titanium"],
        parent=root,
        collection=col,
    )
    mc.add_bolt_row(
        "base_plinth_bolts_rear",
        start=(-1.20, cy + 0.96, PLINTH_TOP_Z - 0.002),
        end=(1.20, cy + 0.96, PLINTH_TOP_Z - 0.002),
        count=6,
        radius=0.013,
        height=0.011,
        sides=6,
        normal=(0.0, 0.0, 1.0),
        mat=mats["titanium"],
        parent=root,
        collection=col,
    )

    # 3. Segmented ivory thermal armor panels around cabin walls
    # Front wall split neatly around the central CRT monitor aperture
    mc.add_plate_with_bevel(
        "cabin_front_armor_left",
        width=0.68,
        height=0.60,
        thickness=0.052,
        bevel=0.010,
        segments=1,
        inset_border=0.045,
        inset_depth=0.010,
        location=(-0.99, -1.032, 0.488),
        mat=mats["ivory"],
        parent=root,
        collection=col,
    )
    mc.add_plate_with_bevel(
        "cabin_front_armor_right",
        width=0.68,
        height=0.60,
        thickness=0.052,
        bevel=0.010,
        segments=1,
        inset_border=0.045,
        inset_depth=0.010,
        location=(0.99, -1.032, 0.488),
        mat=mats["ivory"],
        parent=root,
        collection=col,
    )
    # Rear wall split into three ceramic armor plates with vertical seams
    for idx, (rx, rw) in enumerate(((-0.88, 0.84), (0.0, 0.82), (0.88, 0.84))):
        mc.add_plate_with_bevel(
            f"cabin_rear_armor_{idx}",
            width=rw,
            height=0.60,
            thickness=0.054,
            bevel=0.010,
            segments=1,
            inset_border=0.045,
            inset_depth=0.012,
            location=(rx, cy + 0.934, 0.488),
            rotation=(0.0, 0.0, math.pi),
            mat=mats["ivory"],
            parent=root,
            collection=col,
        )

    # Heavy corner crash bumper ribs & vertical frame pillars
    for idx, (sx, sy) in enumerate(((-1, -1), (1, -1), (-1, 1), (1, 1))):
        mc.add_beveled_box(
            f"cabin_corner_bumper_{idx}",
            size=(0.11, 0.11, 0.72),
            location=(sx * 1.35, cy + sy * 0.95, 0.49),
            bevel=0.014,
            segments=1,
            mat=mats["titanium_dark"],
            parent=root,
            collection=col,
            weighted_normal=False,
        )
        mc.add_beveled_box(
            f"cabin_corner_guard_{idx}",
            size=(0.088, 0.088, 0.080),
            location=(sx * 1.36, cy + sy * 0.96, 0.145),
            bevel=0.010,
            segments=1,
            mat=mats["copper"],
            parent=root,
            collection=col,
            weighted_normal=False,
        )

    # Horizontal titanium guard rail ribs along the left & right flanks
    for s_idx, side in enumerate((-1, 1)):
        mc.add_beveled_box(
            f"cabin_side_rail_bot_{s_idx}",
            size=(0.072, 1.84, 0.058),
            location=(side * 1.375, cy, 0.195),
            bevel=0.008,
            segments=1,
            mat=mats["frame"],
            parent=root,
            collection=col,
            weighted_normal=False,
        )
        mc.add_beveled_box(
            f"cabin_side_rail_top_{s_idx}",
            size=(0.072, 1.84, 0.058),
            location=(side * 1.375, cy, 0.782),
            bevel=0.008,
            segments=1,
            mat=mats["frame"],
            parent=root,
            collection=col,
            weighted_normal=False,
        )
        # Dual recessed electronics cabinet drawers with pull handles per flank
        _add_cabinet_drawer(
            f"cabin_drawer_{s_idx}_front",
            side=side,
            z_center=0.492,
            y_center=cy - 0.42,
            width_y=0.68,
            height_z=0.44,
            mats=mats,
            parent=root,
            collection=col,
        )
        _add_cabinet_drawer(
            f"cabin_drawer_{s_idx}_rear",
            side=side,
            z_center=0.492,
            y_center=cy + 0.42,
            width_y=0.68,
            height_z=0.44,
            mats=mats,
            parent=root,
            collection=col,
        )

    # 4. Top chamfered titanium equipment deck + access hatches + lifting eyes
    mc.add_beveled_box(
        "cabin_top_deck",
        size=(2.82, 1.98, 0.092),
        location=(0.0, cy, 0.854),
        bevel=0.020,
        segments=2,
        mat=mats["titanium"],
        parent=root,
        collection=col,
    )
    # Ceramic accent trim collar inset around top deck edge
    mc.add_beveled_box(
        "cabin_top_trim_front",
        size=(2.62, 0.068, 0.022),
        location=(0.0, cy - 0.90, DECK_TOP_Z + 0.008),
        bevel=0.004,
        segments=1,
        mat=mats["ceramic_trim"],
        parent=root,
        collection=col,
        weighted_normal=False,
    )
    mc.add_beveled_box(
        "cabin_top_trim_rear",
        size=(2.62, 0.068, 0.022),
        location=(0.0, cy + 0.90, DECK_TOP_Z + 0.008),
        bevel=0.004,
        segments=1,
        mat=mats["ceramic_trim"],
        parent=root,
        collection=col,
        weighted_normal=False,
    )
    # Deck service hatches (flanking the central tower pedestal)
    for idx, side in enumerate((-1, 1)):
        mc.add_beveled_box(
            f"deck_hatch_{idx}",
            size=(0.56, 0.78, 0.024),
            location=(side * 1.00, cy - 0.16, DECK_TOP_Z + 0.010),
            bevel=0.005,
            segments=1,
            mat=mats["ivory"],
            parent=root,
            collection=col,
            weighted_normal=False,
        )
        mc.add_bolt_row(
            f"deck_hatch_bolts_{idx}",
            start=(side * 0.79, cy - 0.49, DECK_TOP_Z + 0.021),
            end=(side * 1.21, cy - 0.49, DECK_TOP_Z + 0.021),
            count=4,
            radius=0.009,
            height=0.008,
            sides=6,
            normal=(0.0, 0.0, 1.0),
            mat=mats["titanium_dark"],
            parent=root,
            collection=col,
        )
        # Heavy lifting pad-eyes on the deck corners
        for k, dy in enumerate((-0.72, 0.72)):
            lx = side * 1.24
            ly = cy + dy
            mc.add_beveled_box(
                f"deck_lug_base_{idx}_{k}",
                size=(0.10, 0.10, 0.024),
                location=(lx, ly, DECK_TOP_Z + 0.012),
                bevel=0.004,
                segments=1,
                mat=mats["frame"],
                parent=root,
                collection=col,
                weighted_normal=False,
            )
            mc.add_torus(
                f"deck_lug_ring_{idx}_{k}",
                major_radius=0.036,
                minor_radius=0.010,
                major_segments=10,
                minor_segments=6,
                location=(lx, ly, DECK_TOP_Z + 0.044),
                rotation=(math.pi * 0.5, 0.0, math.pi * 0.25 * side),
                mat=mats["titanium_dark"],
                parent=root,
                collection=col,
            )

    # Front-corner warning beacons with anti-glare hoods
    _add_warning_beacon(
        "deck_beacon_left",
        location=(-1.16, cy - 0.80, DECK_TOP_Z),
        mats=mats,
        parent=root,
        collection=col,
        facing_angle_z=0.20,
    )
    _add_warning_beacon(
        "deck_beacon_right",
        location=(1.16, cy - 0.80, DECK_TOP_Z),
        mats=mats,
        parent=root,
        collection=col,
        facing_angle_z=-0.20,
    )


def _build_front_crt_and_telemetry(
    root: Any,
    mats: dict[str, Any],
    col: Any,
) -> None:
    """Build centered armored CRT bay, coplanar screen empties, 7 animated amber bars & side modules."""
    # Deep recessed 4-bar armored CRT frame surrounding 1.18 x 0.50 opening
    frame_y = -1.078
    frame_d = 0.088
    mc.add_beveled_box(
        "crt_bezel_top",
        size=(1.38, frame_d, 0.090),
        location=(0.0, frame_y, SCREEN_CENTER_Z + SCREEN_HALF_H + 0.044),
        bevel=0.010,
        segments=1,
        mat=mats["frame"],
        parent=root,
        collection=col,
        weighted_normal=False,
    )
    mc.add_beveled_box(
        "crt_bezel_bot",
        size=(1.38, frame_d, 0.090),
        location=(0.0, frame_y, SCREEN_CENTER_Z - SCREEN_HALF_H - 0.044),
        bevel=0.010,
        segments=1,
        mat=mats["frame"],
        parent=root,
        collection=col,
        weighted_normal=False,
    )
    for idx, side in enumerate((-1, 1)):
        mc.add_beveled_box(
            f"crt_bezel_side_{idx}",
            size=(0.100, frame_d, 0.520),
            location=(side * (SCREEN_HALF_W + 0.051), frame_y, SCREEN_CENTER_Z),
            bevel=0.010,
            segments=1,
            mat=mats["frame"],
            parent=root,
            collection=col,
            weighted_normal=False,
        )
        # Copper chamfer accent pin along side bezel
        mc.add_bolt_row(
            f"crt_bezel_bolts_{idx}",
            start=(side * 0.642, -1.121, SCREEN_CENTER_Z - 0.21),
            end=(side * 0.642, -1.121, SCREEN_CENTER_Z + 0.21),
            count=3,
            radius=0.008,
            height=0.008,
            sides=6,
            normal=(0.0, -1.0, 0.0),
            mat=mats["copper"],
            parent=root,
            collection=col,
        )

    # Anti-glare stepped visor hood (kept clear above Z=0.728 so screen quad never clips)
    mc.add_beveled_box(
        "crt_visor_top",
        size=(1.44, 0.24, 0.046),
        location=(0.0, -1.158, 0.808),
        rotation=(-0.06, 0.0, 0.0),
        bevel=0.008,
        segments=2,
        mat=mats["titanium"],
        parent=root,
        collection=col,
    )
    mc.add_beveled_box(
        "crt_visor_lip",
        size=(1.40, 0.042, 0.022),
        location=(0.0, -1.268, 0.790),
        bevel=0.004,
        segments=1,
        mat=mats["titanium_dark"],
        parent=root,
        collection=col,
        weighted_normal=False,
    )
    for idx, side in enumerate((-1, 1)):
        mc.add_beveled_box(
            f"crt_visor_wing_{idx}",
            size=(0.044, 0.16, 0.56),
            location=(side * 0.694, -1.126, 0.514),
            bevel=0.007,
            segments=1,
            mat=mats["titanium"],
            parent=root,
            collection=col,
            weighted_normal=False,
        )
        mc.add_beveled_box(
            f"crt_visor_cheek_{idx}",
            size=(0.032, 0.09, 0.44),
            location=(side * 0.706, -1.168, 0.560),
            bevel=0.005,
            segments=1,
            mat=mats["titanium_dark"],
            parent=root,
            collection=col,
            weighted_normal=False,
        )

    # Tactile mini control strip below screen bezel
    mc.add_beveled_box(
        "crt_control_ledge",
        size=(1.36, 0.072, 0.042),
        location=(0.0, -1.116, 0.168),
        bevel=0.006,
        segments=1,
        mat=mats["titanium_dark"],
        parent=root,
        collection=col,
        weighted_normal=False,
    )
    for idx in range(3):
        kx = -0.44 + idx * 0.11
        mc.add_cylinder(
            f"crt_knob_{idx}",
            radius_bottom=0.017,
            radius_top=0.014,
            depth=0.024,
            vertices=12,
            location=(kx, -1.158, 0.168),
            rotation=(math.pi * 0.5, 0.0, 0.0),
            mat=mats["copper"] if idx == 0 else mats["titanium"],
            parent=root,
            collection=col,
        )
    mc.add_box(
        "crt_power_indicator",
        size=(0.14, 0.014, 0.016),
        location=(0.42, -1.153, 0.168),
        mat=mats["amber"],
        parent=root,
        collection=col,
    )

    # Flush obsidian CRT glass (front face strictly at Y = -1.096)
    glass_depth = 0.028
    mc.add_box(
        "crt_screen_glass",
        size=(SCREEN_HALF_W * 2.0, glass_depth, SCREEN_HALF_H * 2.0),
        location=(0.0, SCREEN_Y + glass_depth * 0.5, SCREEN_CENTER_Z),
        mat=mats["glass"],
        parent=root,
        collection=col,
    )

    # Exact coplanar screen corners (clockwise from -Y front view: tl -> tr -> br -> bl)
    mc.add_empty(
        "screen_pulseim_tl",
        location=(-SCREEN_HALF_W, SCREEN_Y, SCREEN_CENTER_Z + SCREEN_HALF_H),
        display_size=0.06,
        parent=root,
        collection=col,
    )
    mc.add_empty(
        "screen_pulseim_tr",
        location=(SCREEN_HALF_W, SCREEN_Y, SCREEN_CENTER_Z + SCREEN_HALF_H),
        display_size=0.06,
        parent=root,
        collection=col,
    )
    mc.add_empty(
        "screen_pulseim_br",
        location=(SCREEN_HALF_W, SCREEN_Y, SCREEN_CENTER_Z - SCREEN_HALF_H),
        display_size=0.06,
        parent=root,
        collection=col,
    )
    mc.add_empty(
        "screen_pulseim_bl",
        location=(-SCREEN_HALF_W, SCREEN_Y, SCREEN_CENTER_Z - SCREEN_HALF_H),
        display_size=0.06,
        parent=root,
        collection=col,
    )
    mc.add_empty(
        "glow_pulseim_screen",
        location=(0.0, -1.240, SCREEN_CENTER_Z),
        display_size=0.08,
        parent=root,
        collection=col,
    )

    # 7 independently animated warm-amber equalizer bars (origin centered on each bar!)
    for i in range(7):
        bx = -0.36 + i * 0.12
        bar_mat = mc.clone_material(
            mats["amber"],
            f"mat_pulseim_bar_{i}",
            base_hex="#b36c33",
            emissive_hex="#ffb266",
            emission_strength=1.48,
            roughness=0.22,
            metallic=0.10,
        )
        mc.add_box(
            f"anim_dish_bar_{i}",
            size=(0.068, 0.018, 0.240),
            location=(bx, -1.104, SCREEN_CENTER_Z),
            mat=bar_mat,
            parent=root,
            collection=col,
        )

    # Side recessed telemetry & louver modules flanking the central monitor (x = ±0.99)
    for idx, side in enumerate((-1, 1)):
        sx = side * 0.99
        mc.add_beveled_box(
            f"front_mod_frame_{idx}",
            size=(0.44, 0.048, 0.44),
            location=(sx, -1.062, 0.482),
            bevel=0.008,
            segments=1,
            mat=mats["frame"],
            parent=root,
            collection=col,
            weighted_normal=False,
        )
        mc.add_louver_panel(
            f"front_mod_louver_{idx}",
            width=0.34,
            height=0.16,
            depth=0.032,
            slats=5,
            slat_angle_deg=26.0,
            frame_thickness=0.014,
            location=(sx, -1.084, 0.578),
            mat=mats["titanium"],
            frame_mat=mats["titanium_dark"],
            parent=root,
            collection=col,
        )
        mc.add_box(
            f"front_mod_amber_{idx}",
            size=(0.15, 0.022, 0.030),
            location=(sx - side * 0.055, -1.088, 0.442),
            mat=mats["amber"],
            parent=root,
            collection=col,
        )
        # Copper busbar strip + circular aviation connector socket
        mc.add_beveled_box(
            f"front_mod_copper_{idx}",
            size=(0.30, 0.024, 0.032),
            location=(sx, -1.086, 0.346),
            bevel=0.004,
            segments=1,
            mat=mats["copper"],
            parent=root,
            collection=col,
            weighted_normal=False,
        )
        mc.add_cylinder(
            f"front_mod_plug_{idx}",
            radius_bottom=0.034,
            radius_top=0.028,
            depth=0.032,
            vertices=12,
            location=(sx + side * 0.095, -1.092, 0.440),
            rotation=(math.pi * 0.5, 0.0, 0.0),
            mat=mats["titanium_dark"],
            parent=root,
            collection=col,
        )
        mc.add_cylinder(
            f"front_mod_pin_{idx}",
            radius_bottom=0.016,
            radius_top=0.016,
            depth=0.018,
            vertices=8,
            location=(sx + side * 0.095, -1.106, 0.440),
            rotation=(math.pi * 0.5, 0.0, 0.0),
            mat=mats["copper"],
            parent=root,
            collection=col,
        )


def _build_rear_cooling_and_waveguides(
    root: Any,
    mats: dict[str, Any],
    col: Any,
) -> None:
    """Build rear dual louver coolers, copper waveguide cable reel & armored conduit runs."""
    rear_y = CABIN_CENTER_Y + 0.962  # ~0.862

    # Dual high-density rear radiator louvers
    for idx, side in enumerate((-1, 1)):
        mc.add_louver_panel(
            f"rear_cooler_louver_{idx}",
            width=0.58,
            height=0.38,
            depth=0.044,
            slats=7,
            slat_angle_deg=26.0,
            frame_thickness=0.020,
            location=(side * 0.88, rear_y + 0.012, 0.495),
            rotation=(0.0, 0.0, math.pi),
            mat=mats["titanium"],
            frame_mat=mats["frame"],
            parent=root,
            collection=col,
        )

    # Copper waveguide cable reel mounted on rear deck-to-wall bracket (left-center rear)
    reel_center = (-0.36, 0.995, 0.520)
    mc.add_beveled_box(
        "waveguide_reel_bracket",
        size=(0.30, 0.16, 0.12),
        location=(reel_center[0], 0.895, reel_center[2]),
        bevel=0.008,
        segments=1,
        mat=mats["frame"],
        parent=root,
        collection=col,
        weighted_normal=False,
    )
    reel_grp = mc.add_empty(
        "waveguide_reel_grp",
        location=reel_center,
        rotation=(0.0, 0.0, 0.0),
        display_size=0.05,
        parent=root,
        collection=col,
    )
    # Axle & dual flanged drum cheeks oriented facing +Y
    mc.add_cylinder(
        "waveguide_reel_core",
        radius_bottom=0.140,
        radius_top=0.140,
        depth=0.145,
        vertices=14,
        location=(0.0, 0.02, 0.0),
        rotation=(math.pi * 0.5, 0.0, 0.0),
        mat=mats["titanium_dark"],
        parent=reel_grp,
        collection=col,
    )
    for k, dy in enumerate((-0.064, 0.088)):
        mc.add_cylinder(
            f"waveguide_reel_flange_{k}",
            radius_bottom=0.235,
            radius_top=0.235,
            depth=0.018,
            vertices=18,
            location=(0.0, dy, 0.0),
            rotation=(math.pi * 0.5, 0.0, 0.0),
            mat=mats["copper"],
            parent=reel_grp,
            collection=col,
        )
    # Coiled copper waveguide turns wrapped around drum core
    for k in range(3):
        dy = -0.030 + k * 0.044
        mc.add_torus(
            f"waveguide_reel_coil_{k}",
            major_radius=0.174,
            minor_radius=0.021,
            major_segments=16,
            minor_segments=6,
            location=(0.0, dy, 0.0),
            rotation=(math.pi * 0.5, 0.0, 0.0),
            mat=mats["copper"] if k != 1 else mats["rubber"],
            parent=reel_grp,
            collection=col,
        )
    mc.add_cylinder(
        "waveguide_reel_hubcap",
        radius_bottom=0.062,
        radius_top=0.052,
        depth=0.036,
        vertices=10,
        location=(0.0, 0.112, 0.0),
        rotation=(math.pi * 0.5, 0.0, 0.0),
        mat=mats["frame"],
        parent=reel_grp,
        collection=col,
    )

    # Rear junction box feeding armored conduits into the central turntable column
    mc.add_beveled_box(
        "rear_junction_box",
        size=(0.44, 0.18, 0.34),
        location=(0.24, 0.915, 0.485),
        bevel=0.012,
        segments=1,
        mat=mats["titanium_dark"],
        parent=root,
        collection=col,
        weighted_normal=False,
    )
    mc.add_bolt_row(
        "rear_junction_bolts",
        start=(0.08, 1.005, 0.615),
        end=(0.40, 1.005, 0.615),
        count=3,
        radius=0.009,
        height=0.008,
        sides=6,
        normal=(0.0, 1.0, 0.0),
        mat=mats["copper"],
        parent=root,
        collection=col,
    )

    # Smooth swept copper waveguide pipes & armored rubber conduit curving up onto deck -> tower base
    wg_paths = [
        (
            "waveguide_copper_left",
            [
                (-0.36, 0.99, 0.72),
                (-0.34, 0.99, 0.94),
                (-0.28, 0.76, 1.02),
                (-0.24, 0.48, 1.06),
                (-0.18, 0.34, 1.36),
                (-0.15, 0.26, 1.76),
            ],
            0.030,
            mats["copper"],
        ),
        (
            "waveguide_copper_right",
            [
                (0.24, 0.95, 0.64),
                (0.26, 0.96, 0.92),
                (0.25, 0.72, 1.01),
                (0.21, 0.46, 1.05),
                (0.18, 0.33, 1.38),
                (0.15, 0.26, 1.78),
            ],
            0.028,
            mats["copper"],
        ),
        (
            "conduit_armored_center",
            [
                (0.10, 0.95, 0.56),
                (0.06, 0.92, 0.91),
                (0.04, 0.62, 0.98),
                (0.02, 0.42, 1.12),
                (0.00, 0.30, 1.54),
            ],
            0.024,
            mats["rubber"],
        ),
    ]
    for pipe_name, pts, radius, pipe_mat in wg_paths:
        mc.add_pipe_curve(
            pipe_name,
            pts,
            radius=radius,
            radial_segments=6,
            curve_steps=3,
            smooth_curve=True,
            mat=pipe_mat,
            parent=root,
            collection=col,
        )

    # Flanged clamping collars securing the waveguides to the deck & pedestal
    for idx, (cx, cy_p, cz) in enumerate(
        (
            (-0.28, 0.74, 0.912),
            (0.25, 0.72, 0.912),
            (-0.17, 0.32, 1.48),
            (0.17, 0.32, 1.48),
        )
    ):
        mc.add_beveled_box(
            f"waveguide_clamp_{idx}",
            size=(0.095, 0.088, 0.046),
            location=(cx, cy_p, cz),
            bevel=0.006,
            segments=1,
            mat=mats["frame"],
            parent=root,
            collection=col,
            weighted_normal=False,
        )


def _build_pedestal_and_braces(
    root: Any,
    mats: dict[str, Any],
    col: Any,
) -> None:
    """Build central tapered octagonal tower, A-frame hydraulic struts & copper azimuth slip-ring."""
    # Heavy octagonal mounting plinth on top deck (Z = 0.900 .. 1.000)
    mc.add_cylinder(
        "pedestal_flange_base",
        radius_bottom=0.66,
        radius_top=0.58,
        depth=0.100,
        vertices=12,
        location=(0.0, 0.0, DECK_TOP_Z + 0.050),
        bevel=0.014,
        bevel_segments=1,
        mat=mats["titanium_dark"],
        parent=root,
        collection=col,
    )
    # 8 radial bolts around pedestal flange
    for i in range(8):
        ang = (2.0 * math.pi * i) / 8.0
        mc.add_cylinder(
            f"pedestal_base_bolt_{i}",
            radius_bottom=0.018,
            radius_top=0.016,
            depth=0.022,
            vertices=6,
            location=(math.cos(ang) * 0.59, math.sin(ang) * 0.59, DECK_TOP_Z + 0.096),
            mat=mats["titanium"],
            parent=root,
            collection=col,
        )

    # Central tapered octagonal pylon (Z = 0.990 .. 1.990, clears dish rear hub & tilted shell)
    mc.add_cylinder(
        "pedestal_pylon",
        radius_bottom=0.46,
        radius_top=0.26,
        depth=1.02,
        vertices=8,
        location=(0.0, 0.0, 1.49),
        mat=mats["frame"],
        parent=root,
        collection=col,
    )
    # Stiffening collar bands along the pylon shaft
    for idx, (cz, r_ring) in enumerate(((1.22, 0.425), (1.58, 0.355), (1.88, 0.298))):
        _add_ring_band(
            f"pedestal_collar_{idx}",
            radius=r_ring,
            thickness=0.068,
            height=0.056,
            segments=12,
            location=(0.0, 0.0, cz),
            mat=mats["titanium_dark"] if idx != 1 else mats["copper"],
            parent=root,
            collection=col,
        )

    # Symmetric front hydraulic A-frame diagonal struts (landing at ±0.85, -0.23)
    for idx, side in enumerate((-1, 1)):
        base_pt = (side * 0.85, -0.23, DECK_TOP_Z + 0.02)
        mid_pt = (side * 0.56, -0.178, 1.36)
        top_pt = (side * 0.26, -0.118, 1.82)

        # Copper flanged deck socket
        mc.add_cylinder(
            f"brace_front_socket_{idx}",
            radius_bottom=0.145,
            radius_top=0.120,
            depth=0.110,
            vertices=12,
            location=(side * 0.85, -0.23, DECK_TOP_Z + 0.055),
            bevel=0.008,
            mat=mats["copper"],
            parent=root,
            collection=col,
        )
        # Outer ivory armored hydraulic barrel + inner gleaming titanium piston rod
        mc.add_strut(
            f"brace_front_barrel_{idx}",
            start=base_pt,
            end=mid_pt,
            radius_start=0.076,
            radius_end=0.066,
            vertices=12,
            mat=mats["ivory"],
            parent=root,
            collection=col,
        )
        mc.add_strut(
            f"brace_front_seal_{idx}",
            start=(side * 0.58, -0.182, 1.32),
            end=(side * 0.54, -0.174, 1.40),
            radius_start=0.078,
            radius_end=0.078,
            vertices=12,
            mat=mats["titanium_dark"],
            parent=root,
            collection=col,
        )
        mc.add_strut(
            f"brace_front_piston_{idx}",
            start=mid_pt,
            end=top_pt,
            radius_start=0.046,
            radius_end=0.042,
            vertices=12,
            mat=mats["titanium"],
            parent=root,
            collection=col,
        )
        # Upper pylon mounting clevis ear
        mc.add_beveled_box(
            f"brace_front_ear_{idx}",
            size=(0.088, 0.110, 0.120),
            location=(side * 0.27, -0.118, 1.82),
            bevel=0.008,
            segments=1,
            mat=mats["titanium_dark"],
            parent=root,
            collection=col,
            weighted_normal=False,
        )

    # Secondary rear diagonal stabilizers (kept lower at Z=1.60 for full dish & counterweight clearance)
    for idx, side in enumerate((-1, 1)):
        r_base = (side * 0.64, 0.56, DECK_TOP_Z + 0.02)
        r_top = (side * 0.26, 0.22, 1.60)
        mc.add_cylinder(
            f"brace_rear_socket_{idx}",
            radius_bottom=0.105,
            radius_top=0.088,
            depth=0.086,
            vertices=10,
            location=(side * 0.64, 0.56, DECK_TOP_Z + 0.043),
            bevel=0.006,
            mat=mats["titanium_dark"],
            parent=root,
            collection=col,
        )
        mc.add_strut(
            f"brace_rear_strut_{idx}",
            start=r_base,
            end=r_top,
            radius_start=0.050,
            radius_end=0.040,
            vertices=10,
            mat=mats["titanium"],
            parent=root,
            collection=col,
        )

    # Static lower housing + turned copper azimuth slip-ring bearing (Z = 1.97..2.13, clear below dish hub!)
    bearing_profile = [
        (0.0, 1.970),
        (0.285, 1.970),
        (0.326, 1.994),
        (0.326, 2.042),
        (0.296, 2.058),
        (0.312, 2.080),
        (0.312, 2.126),
        (0.284, 2.142),
        (0.0, 2.142),
    ]
    mc.add_lathe(
        "pedestal_slipring_copper",
        bearing_profile,
        segments=20,
        mat=mats["copper"],
        parent=root,
        collection=col,
        smooth_angle=36.0,
    )
    _add_ring_band(
        "pedestal_bearing_seal",
        radius=0.312,
        thickness=0.032,
        height=0.024,
        segments=18,
        location=(0.0, 0.0, 2.058),
        mat=mats["rubber"],
        parent=root,
        collection=col,
    )
    # Azimuth encoder sensor box on side of bearing housing
    mc.add_beveled_box(
        "pedestal_encoder_box",
        size=(0.092, 0.135, 0.102),
        location=(-0.352, 0.0, 2.040),
        bevel=0.008,
        segments=1,
        mat=mats["titanium_dark"],
        parent=root,
        collection=col,
        weighted_normal=False,
    )


def _build_dish_azimuth_assembly(
    root: Any,
    mats: dict[str, Any],
    col: Any,
) -> Any:
    """Build the rotating azimuth turntable, yoke cradle, tilted parabolic dish & feed horn.

    CRITICAL: ``anim_dish_azimuth`` MUST keep zero rotation (0,0,0) and unit scale (1,1,1)
    so Three.js can safely spin it around Blender +Z (Three.js +Y).
    """
    azimuth_pivot = mc.add_empty(
        "anim_dish_azimuth",
        location=(0.0, 0.0, AZIMUTH_PIVOT_Z),
        rotation=(0.0, 0.0, 0.0),
        display_type="ARROWS",
        display_size=0.28,
        parent=root,
        collection=col,
    )

    # Rotating turntable upper platter & collar (sits flush atop copper slip-ring at world Z=2.142 -> local z=-0.316)
    mc.add_cylinder(
        "turntable_platter",
        radius_bottom=0.304,
        radius_top=0.284,
        depth=0.068,
        vertices=24,
        location=(0.0, 0.0, -0.284),
        bevel=0.008,
        mat=mats["titanium_dark"],
        parent=azimuth_pivot,
        collection=col,
    )
    # Ring of 8 bolts on turntable deck
    for i in range(8):
        ang = (2.0 * math.pi * i) / 8.0
        mc.add_cylinder(
            f"turntable_bolt_{i}",
            radius_bottom=0.013,
            radius_top=0.011,
            depth=0.016,
            vertices=6,
            location=(math.cos(ang) * 0.242, math.sin(ang) * 0.242, -0.246),
            mat=mats["copper"],
            parent=azimuth_pivot,
            collection=col,
        )

    # Compute exact dish tilt Euler matching Three.js (0.76, 0.0, -0.26)
    tilt_euler = mc.three_euler_to_blender_euler(*DISH_TILT_THREE)

    # Exact rear attachment points on the tilted reflector transformed into azimuth space
    hub_left_az = _tilt_point_to_azimuth((-0.265, 0.0, -0.155), tilt_euler)
    hub_right_az = _tilt_point_to_azimuth((0.265, 0.0, -0.155), tilt_euler)
    # Elevation actuator lugs sit squarely on the inner rear ring beam (radius 0.66, z = -0.115)
    act_top_l = _tilt_point_to_azimuth((-0.24, math.sqrt(0.66**2 - 0.24**2), -0.115), tilt_euler)
    act_top_r = _tilt_point_to_azimuth((0.24, math.sqrt(0.66**2 - 0.24**2), -0.115), tilt_euler)

    # Rear U-shaped trunnion cradle rising from turntable platter to exact rear hub bearings
    mc.add_beveled_box(
        "yoke_base_bridge",
        size=(0.54, 0.24, 0.072),
        location=(0.0, 0.08, -0.228),
        bevel=0.012,
        segments=2,
        mat=mats["frame"],
        parent=azimuth_pivot,
        collection=col,
    )
    for idx, (side, arm_end) in enumerate(((-1, hub_left_az), (1, hub_right_az))):
        arm_start = (side * 0.215, 0.08, -0.212)
        mc.add_strut(
            f"yoke_arm_{idx}",
            start=arm_start,
            end=arm_end,
            radius_start=0.056,
            radius_end=0.048,
            vertices=10,
            mat=mats["titanium"],
            parent=azimuth_pivot,
            collection=col,
        )
        # Trunnion bearing cap aligned with tilted reflector's local X axis
        cap_in = _tilt_point_to_azimuth((side * 0.235, 0.0, -0.155), tilt_euler)
        cap_out = _tilt_point_to_azimuth((side * 0.295, 0.0, -0.155), tilt_euler)
        mc.add_strut(
            f"yoke_trunnion_cap_{idx}",
            start=cap_in,
            end=cap_out,
            radius_start=0.068,
            radius_end=0.062,
            vertices=14,
            mat=mats["copper"],
            parent=azimuth_pivot,
            collection=col,
        )

    # Dual precision hydraulic elevation actuators bridging turntable rear ears -> inner ring beam
    for idx, (side, top_pt) in enumerate(((-1, act_top_l), (1, act_top_r))):
        bot_pt = (side * 0.205, 0.16, -0.235)
        p0 = Vector(bot_pt)
        p1 = Vector(top_pt)
        mid_pt = tuple(p0.lerp(p1, 0.56))
        mc.add_beveled_box(
            f"elev_actuator_lug_{idx}",
            size=(0.072, 0.078, 0.072),
            location=bot_pt,
            bevel=0.006,
            segments=1,
            mat=mats["titanium_dark"],
            parent=azimuth_pivot,
            collection=col,
            weighted_normal=False,
        )
        mc.add_strut(
            f"elev_actuator_cyl_{idx}",
            start=bot_pt,
            end=mid_pt,
            radius_start=0.036,
            radius_end=0.034,
            vertices=10,
            mat=mats["titanium_dark"],
            parent=azimuth_pivot,
            collection=col,
        )
        mc.add_strut(
            f"elev_actuator_rod_{idx}",
            start=mid_pt,
            end=top_pt,
            radius_start=0.020,
            radius_end=0.020,
            vertices=10,
            mat=mats["copper"],
            parent=azimuth_pivot,
            collection=col,
        )

    # Central support riser strut linking turntable hub to rear yoke spine
    mc.add_strut(
        "yoke_center_spine",
        start=(0.0, 0.0, -0.258),
        end=_tilt_point_to_azimuth((0.0, 0.0, -0.155), tilt_euler),
        radius_start=0.068,
        radius_end=0.056,
        vertices=12,
        mat=mats["frame"],
        parent=azimuth_pivot,
        collection=col,
    )

    # ------------------------------------------------------------------
    # Tilted Reflector Sub-Assembly (local +Z = boresight / Three.js +Y)
    # ------------------------------------------------------------------
    reflector = mc.add_empty(
        "dish_reflector_tilt",
        location=(0.0, 0.0, 0.0),
        rotation=tilt_euler,
        display_type="ARROWS",
        display_size=0.22,
        parent=azimuth_pivot,
        collection=col,
    )

    # 1. Smooth turned parabolic reflector shell (36 radial segments x 9 profile samples)
    dish_samples = 9
    dish_profile = [
        (DISH_RADIUS * (i / dish_samples), _parabola_z(DISH_RADIUS * (i / dish_samples)))
        for i in range(dish_samples + 1)
    ]
    mc.add_lathe(
        "dish_parabola_shell",
        dish_profile,
        segments=36,
        close_profile=False,
        mat=mats["dish_metal"],
        parent=reflector,
        collection=col,
        smooth_angle=60.0,
    )

    # 2. Flanged rolled outer titanium rim + 12 perimeter rivets
    rim_profile = [
        (1.368, 0.588),
        (1.404, 0.618),
        (1.456, 0.620),
        (1.466, 0.592),
        (1.458, 0.558),
        (1.392, 0.556),
    ]
    mc.add_lathe(
        "dish_outer_flange",
        rim_profile,
        segments=36,
        close_profile=True,
        mat=mats["titanium"],
        parent=reflector,
        collection=col,
        smooth_angle=40.0,
    )
    # Perimeter fastener studs around front outer flange lip
    for i in range(12):
        ang = (2.0 * math.pi * i) / 12.0
        mc.add_cylinder(
            f"dish_rim_stud_{i}",
            radius_bottom=0.015,
            radius_top=0.013,
            depth=0.014,
            vertices=6,
            location=(math.cos(ang) * 1.430, math.sin(ang) * 1.430, 0.622),
            mat=mats["titanium_dark"],
            parent=reflector,
            collection=col,
        )

    # 3. Inner parabolic surface concentric copper ribs & 8 radial panel-seam ribs
    for idx, r_rib in enumerate((0.54, 1.00)):
        mc.add_torus(
            f"dish_inner_ring_{idx}",
            major_radius=r_rib,
            minor_radius=0.018,
            major_segments=28,
            minor_segments=6,
            location=(0.0, 0.0, _parabola_z(r_rib) + 0.008),
            mat=mats["copper"],
            parent=reflector,
            collection=col,
        )
    # Center vertex waveguide collar cup
    mc.add_lathe(
        "dish_center_cone_hub",
        [
            (0.0, 0.140),
            (0.095, 0.105),
            (0.145, 0.042),
            (0.215, 0.016),
            (0.215, -0.004),
            (0.0, -0.004),
        ],
        segments=16,
        close_profile=False,
        mat=mats["frame"],
        parent=reflector,
        collection=col,
        smooth_angle=40.0,
    )
    _add_ring_band(
        "dish_center_copper_collar",
        radius=0.175,
        thickness=0.036,
        height=0.032,
        segments=16,
        location=(0.0, 0.0, 0.026),
        mat=mats["copper"],
        parent=reflector,
        collection=col,
    )
    # 8 radial front seam ribs hugging the parabola (2 spans for clean chord fit)
    seam_radii = (0.20, 0.78, 1.375)
    for i in range(8):
        ang = (2.0 * math.pi * i) / 8.0 + math.pi / 8.0
        ca, sa = math.cos(ang), math.sin(ang)
        is_primary = (i % 2 == 0)
        rad = 0.015 if is_primary else 0.010
        rib_mat = mats["titanium"] if is_primary else mats["titanium_dark"]
        for s in range(len(seam_radii) - 1):
            r0, r1 = seam_radii[s], seam_radii[s + 1]
            mc.add_strut(
                f"dish_front_seam_{i}_{s}",
                start=(ca * r0, sa * r0, _parabola_z(r0) + 0.008),
                end=(ca * r1, sa * r1, _parabola_z(r1) + 0.008),
                radius_start=rad,
                radius_end=rad,
                vertices=6,
                mat=rib_mat,
                parent=reflector,
                collection=col,
            )

    # 4. Rear aerospace structural hub, counterweight drum, concentric ring beams & 8-spoke space truss
    rear_hub_profile = [
        (0.0, -0.255),
        (0.240, -0.255),
        (0.320, -0.215),
        (0.320, -0.075),
        (0.395, -0.028),
        (0.395, 0.005),
        (0.0, 0.005),
    ]
    mc.add_lathe(
        "dish_rear_hub",
        rear_hub_profile,
        segments=18,
        close_profile=False,
        mat=mats["titanium_dark"],
        parent=reflector,
        collection=col,
        smooth_angle=38.0,
    )
    # Rear counterweight balance drum mounted behind upper rear ring (elevated cleanly clear of slip-ring)
    mc.add_strut(
        "dish_cw_arm",
        start=(0.0, 0.14, -0.205),
        end=(0.0, 0.34, -0.255),
        radius_start=0.042,
        radius_end=0.038,
        vertices=8,
        mat=mats["frame"],
        parent=reflector,
        collection=col,
    )
    mc.add_cylinder(
        "dish_counterweight_drum",
        radius_bottom=0.165,
        radius_top=0.155,
        depth=0.125,
        vertices=16,
        location=(0.0, 0.35, -0.275),
        mat=mats["ivory"],
        parent=reflector,
        collection=col,
    )
    _add_ring_band(
        "dish_counterweight_band",
        radius=0.165,
        thickness=0.024,
        height=0.032,
        segments=16,
        location=(0.0, 0.35, -0.275),
        mat=mats["copper"],
        parent=reflector,
        collection=col,
    )

    # Dual concentric rear ring trusses (inner r=0.66, outer r=1.14)
    inner_r, inner_z = 0.66, -0.115
    outer_r, outer_z = 1.14, 0.255
    rim_attach_r = 1.375
    rim_attach_z = _parabola_z(rim_attach_r) - 0.048

    mc.add_torus(
        "dish_back_ring_inner",
        major_radius=inner_r,
        minor_radius=0.028,
        major_segments=26,
        minor_segments=6,
        location=(0.0, 0.0, inner_z),
        mat=mats["frame"],
        parent=reflector,
        collection=col,
    )
    mc.add_torus(
        "dish_back_ring_outer",
        major_radius=outer_r,
        minor_radius=0.024,
        major_segments=28,
        minor_segments=6,
        location=(0.0, 0.0, outer_z),
        mat=mats["titanium_dark"],
        parent=reflector,
        collection=col,
    )

    # 8 radial truss ribs + cross-bracing diagonal web members
    num_spokes = 8
    for i in range(num_spokes):
        ang = (2.0 * math.pi * i) / num_spokes
        ang_next = (2.0 * math.pi * (i + 1)) / num_spokes
        ca, sa = math.cos(ang), math.sin(ang)
        cn, sn = math.cos(ang_next), math.sin(ang_next)

        p_hub = (ca * 0.30, sa * 0.30, -0.205)
        p_hub_top = (ca * 0.34, sa * 0.34, -0.022)
        p_in = (ca * inner_r, sa * inner_r, inner_z)
        p_in_surf = (ca * inner_r, sa * inner_r, _parabola_z(inner_r) - 0.015)
        p_out = (ca * outer_r, sa * outer_r, outer_z)
        p_out_surf = (ca * outer_r, sa * outer_r, _parabola_z(outer_r) - 0.015)
        p_rim = (ca * rim_attach_r, sa * rim_attach_r, rim_attach_z)

        # Lower chord truss spine
        mc.add_strut(f"dish_truss_hub_in_{i}", p_hub, p_in, 0.026, 0.022, vertices=6, mat=mats["frame"], parent=reflector, collection=col)
        mc.add_strut(f"dish_truss_in_out_{i}", p_in, p_out, 0.022, 0.018, vertices=6, mat=mats["titanium_dark"], parent=reflector, collection=col)
        mc.add_strut(f"dish_truss_out_rim_{i}", p_out, p_rim, 0.018, 0.015, vertices=6, mat=mats["titanium_dark"], parent=reflector, collection=col)

        # Vertical standoffs tying ring beams flush to back of parabolic shell
        mc.add_strut(f"dish_truss_post_in_{i}", p_in, p_in_surf, 0.018, 0.016, vertices=6, mat=mats["titanium"], parent=reflector, collection=col)
        mc.add_strut(f"dish_truss_post_out_{i}", p_out, p_out_surf, 0.016, 0.014, vertices=6, mat=mats["titanium"], parent=reflector, collection=col)

        # Diagonal web brace inside radial bay
        mc.add_strut(f"dish_truss_web_a_{i}", p_hub_top, p_in, 0.014, 0.014, vertices=6, mat=mats["titanium"], parent=reflector, collection=col)
        mc.add_strut(f"dish_truss_web_b_{i}", p_in_surf, p_out, 0.013, 0.013, vertices=6, mat=mats["titanium"], parent=reflector, collection=col)

        # Circumferential diagonal sway bracing between inner and outer rings
        p_out_next = (cn * outer_r, sn * outer_r, outer_z)
        mc.add_strut(f"dish_truss_sway_{i}", p_in, p_out_next, 0.011, 0.011, vertices=6, mat=mats["copper"], parent=reflector, collection=col)

    # Rear curved copper feed waveguide routed from hub around rim back to center
    mc.add_pipe_curve(
        "dish_rear_waveguide",
        [
            (0.0, 0.24, -0.02),
            (0.0, 0.36, -0.09),
            (0.0, 0.30, -0.22),
            (0.0, 0.14, -0.25),
        ],
        radius=0.024,
        radial_segments=6,
        curve_steps=3,
        mat=mats["copper"],
        parent=reflector,
        collection=col,
    )

    # 5. Precision tripod feed-horn struts (120 deg spaced, twin-member truss feel)
    focal_ring_r = 0.125
    focal_ring_z = 0.855
    base_r = 0.96
    base_z = _parabola_z(base_r) + 0.004
    for i in range(3):
        ang = (i * 2.0 * math.pi) / 3.0 + 0.35
        ca, sa = math.cos(ang), math.sin(ang)
        tx, ty = -sa, ca  # tangent vector for twin-strut spread

        foot_center = (ca * base_r, sa * base_r, base_z)
        mc.add_cylinder(
            f"feed_foot_flange_{i}",
            radius_bottom=0.056,
            radius_top=0.044,
            depth=0.032,
            vertices=10,
            location=(foot_center[0], foot_center[1], foot_center[2] + 0.012),
            mat=mats["copper"],
            parent=reflector,
            collection=col,
        )
        # Main heavy tapered leg + slender parallel tension tie
        mc.add_strut(
            f"feed_strut_main_{i}",
            start=(ca * base_r, sa * base_r, base_z + 0.018),
            end=(ca * focal_ring_r, sa * focal_ring_r, focal_ring_z),
            radius_start=0.024,
            radius_end=0.028,
            vertices=8,
            mat=mats["frame"],
            parent=reflector,
            collection=col,
        )
        for s_idx, t_off in enumerate((-0.034, 0.034)):
            leg_s = (
                ca * (base_r + 0.02) + tx * t_off,
                sa * (base_r + 0.02) + ty * t_off,
                base_z + 0.014,
            )
            leg_e = (
                ca * (focal_ring_r + 0.005) + tx * (t_off * 0.45),
                sa * (focal_ring_r + 0.005) + ty * (t_off * 0.45),
                focal_ring_z - 0.06,
            )
            mc.add_strut(
                f"feed_strut_tie_{i}_{s_idx}",
                start=leg_s,
                end=leg_e,
                radius_start=0.010,
                radius_end=0.009,
                vertices=6,
                mat=mats["titanium"],
                parent=reflector,
                collection=col,
            )
        # Mid-span spreader clamp bar
        mid_r = (base_r + focal_ring_r) * 0.52
        mid_z = (base_z + focal_ring_z) * 0.50
        mc.add_strut(
            f"feed_strut_clamp_{i}",
            start=(ca * mid_r - tx * 0.026, sa * mid_r - ty * 0.026, mid_z),
            end=(ca * mid_r + tx * 0.026, sa * mid_r + ty * 0.026, mid_z),
            radius_start=0.010,
            radius_end=0.010,
            vertices=6,
            mat=mats["copper"],
            parent=reflector,
            collection=col,
        )

    # 6. Multi-stage corrugated feed-horn shroud + copper cooling ring + focal amber emitter sphere
    horn_profile = [
        (0.0, 0.700),
        (0.072, 0.700),
        (0.118, 0.735),
        (0.132, 0.775),
        (0.116, 0.800),
        (0.138, 0.822),
        (0.136, 0.865),
        (0.118, 0.885),
        (0.104, 0.922),
        (0.088, 0.934),
        (0.0, 0.934),
    ]
    mc.add_lathe(
        "feed_horn_shroud",
        horn_profile,
        segments=18,
        close_profile=False,
        mat=mats["frame"],
        parent=reflector,
        collection=col,
        smooth_angle=38.0,
    )
    _add_ring_band(
        "feed_horn_collar_copper",
        radius=0.136,
        thickness=0.026,
        height=0.036,
        segments=18,
        location=(0.0, 0.0, 0.848),
        mat=mats["copper"],
        parent=reflector,
        collection=col,
    )
    # Protective trim ring around focal bulb
    mc.add_torus(
        "feed_horn_focus_ring",
        major_radius=0.138,
        minor_radius=0.010,
        major_segments=18,
        minor_segments=6,
        location=(0.0, 0.0, 0.960),
        mat=mats["titanium"],
        parent=reflector,
        collection=col,
    )

    horn_mat = mc.clone_material(
        mats["amber"],
        "mat_pulseim_horn",
        base_hex="#aa6333",
        emissive_hex="#ffaa63",
        emission_strength=1.42,
        roughness=0.22,
        metallic=0.10,
    )
    mc.add_dome(
        "feed_horn_emitter",
        radius=0.115,
        segments=14,
        rings=8,
        hemisphere=False,
        location=(0.0, 0.0, DISH_HORN_Z),
        mat=horn_mat,
        parent=reflector,
        collection=col,
    )

    # Required sockets & optional glow accent empties under dish_reflector_tilt
    mc.add_empty(
        "socket_dish_horn",
        location=(0.0, 0.0, DISH_HORN_Z),
        rotation=(0.0, 0.0, 0.0),
        display_type="SPHERE",
        display_size=0.08,
        parent=reflector,
        collection=col,
    )
    mc.add_empty(
        "socket_dish_ring_origin",
        location=(0.0, 0.0, DISH_RING_ORIGIN_Z),
        rotation=(0.0, 0.0, 0.0),
        display_type="SINGLE_ARROW",
        display_size=0.22,
        parent=reflector,
        collection=col,
    )
    mc.add_empty(
        "glow_pulseim_horn",
        location=(0.0, 0.0, 1.000),
        rotation=(0.0, 0.0, 0.0),
        display_size=0.08,
        parent=reflector,
        collection=col,
    )

    return azimuth_pivot


def build_pulseim(
    export_path: str | Path | None = None,
    add_preview: bool = False,
) -> dict[str, Any]:
    """Build the CH-01 PulseIM Communications Dish Array in Blender 5.3.1.

    Args:
        export_path: If provided, validates the station and exports a GLB file (Y-up, Draco OFF).
        add_preview: If True, adds isolated Martian twilight lighting & camera inside ``_Preview``.

    Returns:
        Dict with ``root``, ``validation`` (from ``mars_common.validate_station``), and
        ``export`` (export metadata dict or ``None``).
    """
    mc.clear_scene()
    col = mc.ensure_collection(STATION_COLLECTION)
    mats = mc.get_materials()

    root = mc.add_empty(
        "station_pulseim",
        location=(0.0, 0.0, 0.0),
        rotation=(0.0, 0.0, 0.0),
        display_type="PLAIN_AXES",
        display_size=0.35,
        collection=col,
    )
    mc.add_empty(
        "anchor_pulseim",
        location=(0.0, 0.0, ANCHOR_Z),
        rotation=(0.0, 0.0, 0.0),
        display_type="SPHERE",
        display_size=0.10,
        parent=root,
        collection=col,
    )

    _build_base_cabin(root, mats, col)
    _build_front_crt_and_telemetry(root, mats, col)
    _build_rear_cooling_and_waveguides(root, mats, col)
    _build_pedestal_and_braces(root, mats, col)
    _build_dish_azimuth_assembly(root, mats, col)

    if add_preview:
        mc.add_mars_preview_rig(
            target=(0.0, 0.0, 1.85),
            camera_loc=(3.4, -5.6, 2.7),
            pad_radius=mc.STATION_PAD_RADII[STATION_ID],
        )

    validation = mc.validate_station(
        STATION_ID,
        expected_names=EXPECTED_PULSEIM_NODES,
        root_obj=root,
        min_triangles=6000,
        max_triangles=18000,
    )

    export_info: dict[str, Any] | None = None
    if export_path is not None:
        assert validation["ok"], f"PulseIM validation failed: {validation['errors']}"
        export_info = mc.export_glb(export_path, root_obj=root)

    return {
        "root": root,
        "validation": validation,
        "export": export_info,
    }


if __name__ == "__main__":
    build_pulseim(export_path=DEFAULT_EXPORT_PATH, add_preview=False)
