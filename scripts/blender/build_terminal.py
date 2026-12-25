"""Blender 5.3.1 hard-surface builder for Mars Outpost `terminal` (CH-00, P31 mint).

Usage:
    blender --background --python scripts/blender/build_terminal.py
    blender --background --python scripts/blender/build_terminal.py -- --output public/models/mars/terminal.glb

Contract (see `scripts/blender/MODEL_SPEC.md`):
- Front faces Blender -Y (Three.js +Z); Up is +Z; lowest rubber footpads sit flush at Z = 0.000.
- Does NOT include the station `pad()` base (Three.js mounts GLB at position.y = 0.082).
- Required nodes: `station_terminal`, `anchor_terminal`, `screen_terminal_{tl,tr,br,bl}`,
  `anim_terminal_scan`, `anim_terminal_line_0..2` (plus optional `glow_terminal_screen`).
- Animated emissive elements each receive an independent cloned material and keep their
  origin at geometric center so runtime X-sweep / pulse effects never leak or drift.
"""

from __future__ import annotations

import argparse
import math
import sys
from pathlib import Path
from typing import Any, Sequence

_SCRIPT_DIR = str(Path(__file__).resolve().parent)
if _SCRIPT_DIR not in sys.path:
    sys.path.insert(0, _SCRIPT_DIR)

import mars_common as mc

if mc.HAS_BPY:
    import bpy  # type: ignore[import-not-found]
    import bmesh  # type: ignore[import-not-found]
    from mathutils import Matrix  # type: ignore[import-not-found]
else:  # pragma: no cover - allows syntax/import checks outside Blender
    bpy = None  # type: ignore[assignment]
    bmesh = None  # type: ignore[assignment]
    Matrix = None  # type: ignore[assignment]


STATION_ID = "terminal"
CONSOLE_TILT_THREE_X = -0.38
CONSOLE_HEAD_LOC = mc.station_three_to_blender(0.0, 1.30, 0.08)  # (0.0, -0.080, 1.218)
ANCHOR_LOC = mc.station_three_to_blender(0.0, 1.32, 0.0)  # (0.0, 0.0, 1.238)
DEFAULT_OUTPUT = Path(__file__).resolve().parents[2] / "public" / "models" / "mars" / "terminal.glb"


def _add_keycap_matrix(
    name: str,
    keys: Sequence[tuple[float, float, float, float, float, float]],
    *,
    mat: Any,
    parent: Any,
    collection: Any,
) -> Any:
    """Create a merged single-mesh array of subtly tapered ruggedized keycaps.

    Each entry is (cx, cy, cz, width_x, depth_y, height_z) in parent-local space.
    """
    bm = bmesh.new()
    for cx, cy, cz, sx, sy, sz in keys:
        hx0, hy0 = sx * 0.5, sy * 0.5
        hx1, hy1 = sx * 0.41, sy * 0.39
        z0, z1 = cz - sz * 0.5, cz + sz * 0.5
        v_bot = [
            bm.verts.new((cx - hx0, cy - hy0, z0)),
            bm.verts.new((cx + hx0, cy - hy0, z0)),
            bm.verts.new((cx + hx0, cy + hy0, z0)),
            bm.verts.new((cx - hx0, cy + hy0, z0)),
        ]
        v_top = [
            bm.verts.new((cx - hx1, cy - hy1, z1)),
            bm.verts.new((cx + hx1, cy - hy1, z1)),
            bm.verts.new((cx + hx1, cy + hy1, z1)),
            bm.verts.new((cx - hx1, cy + hy1, z1)),
        ]
        bm.faces.new((v_bot[3], v_bot[2], v_bot[1], v_bot[0]))
        bm.faces.new((v_top[0], v_top[1], v_top[2], v_top[3]))
        for i in range(4):
            ni = (i + 1) % 4
            bm.faces.new((v_bot[i], v_bot[ni], v_top[ni], v_top[i]))
    return mc._create_mesh_object(
        name,
        bm,
        mat=mat,
        parent=parent,
        collection=collection,
        smooth_angle=32.0,
    )


def _add_knurled_knob(
    name: str,
    location: Sequence[float],
    *,
    radius: float = 0.025,
    height: float = 0.024,
    teeth: int = 12,
    mat_body: Any,
    mat_cap: Any,
    mat_tick: Any,
    parent: Any,
    collection: Any,
    pointer_angle: float = 0.4,
) -> None:
    """Create a tactile aerospace rotary knob with machined knurling and index mark."""
    cx, cy, cz = float(location[0]), float(location[1]), float(location[2])
    # Outer skirt collar flange
    mc.add_cylinder(
        f"{name}_flange",
        radius_bottom=radius * 1.18,
        radius_top=radius * 1.08,
        depth=height * 0.28,
        vertices=16,
        location=(cx, cy, cz + height * 0.14),
        mat=mat_cap,
        parent=parent,
        collection=collection,
        smooth_angle=42.0,
    )

    # Knurled body via alternating ridge/valley polygon
    n_pts = max(8, int(teeth)) * 2
    r_outer = radius
    r_inner = radius * 0.87
    z0 = cz + height * 0.26
    z1 = cz + height
    bm = bmesh.new()
    bot_ring = []
    top_ring = []
    for i in range(n_pts):
        ang = (2.0 * math.pi * i) / n_pts
        r = r_outer if (i % 2 == 0) else r_inner
        x = r * math.cos(ang)
        y = r * math.sin(ang)
        bot_ring.append(bm.verts.new((x, y, 0.0)))
        top_ring.append(bm.verts.new((x * 0.94, y * 0.94, z1 - z0)))
    for i in range(n_pts):
        ni = (i + 1) % n_pts
        bm.faces.new((bot_ring[i], bot_ring[ni], top_ring[ni], top_ring[i]))
    bm.faces.new(list(reversed(bot_ring)))
    bm.faces.new(top_ring)
    mc._create_mesh_object(
        f"{name}_body",
        bm,
        location=(cx, cy, z0),
        mat=mat_body,
        parent=parent,
        collection=collection,
        smooth_angle=28.0,
    )

    # Inset top dial cap + glowing index tick
    mc.add_cylinder(
        f"{name}_cap",
        radius_bottom=radius * 0.72,
        radius_top=radius * 0.68,
        depth=0.004,
        vertices=16,
        location=(cx, cy, z1 + 0.002),
        mat=mat_cap,
        parent=parent,
        collection=collection,
        smooth_angle=38.0,
    )
    tick_r = radius * 0.42
    tx = cx + math.sin(pointer_angle) * tick_r
    ty = cy + math.cos(pointer_angle) * tick_r
    mc.add_box(
        f"{name}_tick",
        size=(0.0035, radius * 0.46, 0.0035),
        location=(tx, ty, z1 + 0.0045),
        rotation=(0.0, 0.0, -pointer_angle),
        mat=mat_tick,
        parent=parent,
        collection=collection,
    )


def _add_toggle_switch(
    name: str,
    location: Sequence[float],
    *,
    tilt_rad: float = 0.34,
    mat_nut: Any,
    mat_lever: Any,
    parent: Any,
    collection: Any,
) -> None:
    """Create a miniature hex-collar toggle switch on the keyboard deck."""
    cx, cy, cz = float(location[0]), float(location[1]), float(location[2])
    mc.add_cylinder(
        f"{name}_nut",
        radius_bottom=0.011,
        radius_top=0.010,
        depth=0.009,
        vertices=6,
        location=(cx, cy, cz + 0.0045),
        mat=mat_nut,
        parent=parent,
        collection=collection,
        smooth_angle=25.0,
    )
    lever_len = 0.028
    half = lever_len * 0.5
    ly = cy + math.sin(tilt_rad) * half
    lz = cz + 0.008 + math.cos(tilt_rad) * half
    mc.add_cylinder(
        f"{name}_lever",
        radius_bottom=0.0032,
        radius_top=0.0052,
        depth=lever_len,
        vertices=8,
        location=(cx, ly, lz),
        rotation=(-tilt_rad, 0.0, 0.0),
        mat=mat_lever,
        parent=parent,
        collection=collection,
        smooth_angle=40.0,
    )


def _build_base(root: Any, mats: dict[str, Any], col: Any) -> None:
    """Build multi-layered shock-mounted plinth, tie-down anchor plates, and deck junction box."""
    # Four vibration-isolation rubber pads seated flush at Z = 0.000
    pad_coords = [
        ("fl", -0.59, -0.31),
        ("fr", +0.59, -0.31),
        ("rl", -0.59, +0.39),
        ("rr", +0.59, +0.39),
    ]
    for tag, px, py in pad_coords:
        mc.add_beveled_box(
            f"base_pad_{tag}",
            size=(0.21, 0.17, 0.028),
            location=(px, py, 0.014),
            bevel=0.007,
            segments=1,
            mat=mats["rubber"],
            parent=root,
            collection=col,
            weighted_normal=False,
        )
        mc.add_beveled_box(
            f"base_clamp_{tag}",
            size=(0.19, 0.15, 0.020),
            location=(px, py, 0.036),
            bevel=0.004,
            segments=1,
            mat=mats["titanium_dark"],
            parent=root,
            collection=col,
            weighted_normal=False,
        )
        side_x = -1.0 if px < 0 else 1.0
        mc.add_bolt_row(
            f"base_anchor_bolts_{tag}",
            start=(px + side_x * 0.072, py - 0.048, 0.046),
            end=(px + side_x * 0.072, py + 0.048, 0.046),
            count=2,
            radius=0.011,
            height=0.012,
            sides=6,
            normal=(0.0, 0.0, 1.0),
            mat=mats["titanium"],
            parent=root,
            collection=col,
        )

    # Lower steel plinth skirt (Z: 0.028 .. 0.148, Y: -0.39 .. +0.47)
    mc.add_beveled_box(
        "base_skirt",
        size=(1.38, 0.86, 0.120),
        location=(0.0, 0.04, 0.088),
        bevel=0.018,
        segments=2,
        mat=mats["frame"],
        parent=root,
        collection=col,
    )
    # Recessed lower bumper trim strips along front and rear
    mc.add_beveled_box(
        "base_trim_front",
        size=(1.18, 0.022, 0.042),
        location=(0.0, -0.388, 0.088),
        bevel=0.004,
        segments=1,
        mat=mats["titanium_dark"],
        parent=root,
        collection=col,
        weighted_normal=False,
    )
    mc.add_beveled_box(
        "base_trim_rear",
        size=(1.18, 0.022, 0.042),
        location=(0.0, 0.468, 0.088),
        bevel=0.004,
        segments=1,
        mat=mats["titanium_dark"],
        parent=root,
        collection=col,
        weighted_normal=False,
    )
    # Subtle warm ceramic caution kick-plates flanking front plinth
    for tag, sx in (("l", -0.43), ("r", 0.43)):
        mc.add_beveled_box(
            f"base_caution_{tag}",
            size=(0.24, 0.016, 0.030),
            location=(sx, -0.396, 0.088),
            bevel=0.003,
            segments=1,
            mat=mats["ceramic_trim"],
            parent=root,
            collection=col,
            weighted_normal=False,
        )
    # Copper grounding lugs on front plinth flanks
    for tag, side in (("l", -1.0), ("r", 1.0)):
        mc.add_cylinder(
            f"base_ground_lug_{tag}",
            radius_bottom=0.016,
            radius_top=0.014,
            depth=0.024,
            vertices=6,
            location=(side * 0.692, -0.18, 0.072),
            rotation=(0.0, math.pi * 0.5, 0.0),
            mat=mats["copper"],
            parent=root,
            collection=col,
        )

    # Upper stepped titanium plinth collar deck (Z: 0.138 .. 0.174)
    mc.add_beveled_box(
        "base_deck",
        size=(1.24, 0.78, 0.036),
        location=(0.0, 0.04, 0.156),
        bevel=0.010,
        segments=2,
        mat=mats["titanium"],
        parent=root,
        collection=col,
    )
    mc.add_bolt_row(
        "base_deck_bolts_front",
        start=(-0.54, -0.315, 0.174),
        end=(0.54, -0.315, 0.174),
        count=6,
        radius=0.010,
        height=0.009,
        sides=6,
        normal=(0.0, 0.0, 1.0),
        mat=mats["titanium_dark"],
        parent=root,
        collection=col,
    )
    mc.add_bolt_row(
        "base_deck_bolts_rear",
        start=(-0.54, 0.395, 0.174),
        end=(0.54, 0.395, 0.174),
        count=6,
        radius=0.010,
        height=0.009,
        sides=6,
        normal=(0.0, 0.0, 1.0),
        mat=mats["titanium_dark"],
        parent=root,
        collection=col,
    )

    # Cable bridge plate connecting plinth rear to deck junction box (flush on Z = 0.000)
    mc.add_beveled_box(
        "junction_bridge",
        size=(0.18, 0.16, 0.022),
        location=(0.44, 0.54, 0.011),
        bevel=0.004,
        segments=1,
        mat=mats["titanium_dark"],
        parent=root,
        collection=col,
        weighted_normal=False,
    )

    # Rear-right deck junction box at (0.46, +0.68), rubber gasket flush at Z = 0.000
    mc.add_beveled_box(
        "junction_gasket",
        size=(0.24, 0.20, 0.016),
        location=(0.46, 0.68, 0.008),
        bevel=0.004,
        segments=1,
        mat=mats["rubber"],
        parent=root,
        collection=col,
        weighted_normal=False,
    )
    mc.add_beveled_box(
        "junction_box",
        size=(0.22, 0.18, 0.104),
        location=(0.46, 0.68, 0.068),
        bevel=0.012,
        segments=2,
        mat=mats["frame"],
        parent=root,
        collection=col,
    )
    mc.add_beveled_box(
        "junction_lid",
        size=(0.19, 0.15, 0.014),
        location=(0.46, 0.68, 0.124),
        bevel=0.004,
        segments=1,
        mat=mats["titanium"],
        parent=root,
        collection=col,
        weighted_normal=False,
    )
    mc.add_bolt_row(
        "junction_lid_bolts_f",
        start=(0.39, 0.63, 0.131),
        end=(0.53, 0.63, 0.131),
        count=2,
        radius=0.008,
        height=0.007,
        sides=6,
        normal=(0.0, 0.0, 1.0),
        mat=mats["titanium_dark"],
        parent=root,
        collection=col,
    )
    mc.add_bolt_row(
        "junction_lid_bolts_r",
        start=(0.39, 0.73, 0.131),
        end=(0.53, 0.73, 0.131),
        count=2,
        radius=0.008,
        height=0.007,
        sides=6,
        normal=(0.0, 0.0, 1.0),
        mat=mats["titanium_dark"],
        parent=root,
        collection=col,
    )
    # Two angled brass/copper compression cable glands on top-front of junction lid
    mc.add_cylinder(
        "junction_gland_main",
        radius_bottom=0.036,
        radius_top=0.032,
        depth=0.036,
        vertices=10,
        location=(0.49, 0.655, 0.140),
        rotation=(math.radians(-18.0), math.radians(-10.0), 0.0),
        mat=mats["copper"],
        parent=root,
        collection=col,
    )
    mc.add_cylinder(
        "junction_gland_aux",
        radius_bottom=0.025,
        radius_top=0.022,
        depth=0.030,
        vertices=8,
        location=(0.415, 0.655, 0.138),
        rotation=(math.radians(-20.0), math.radians(-14.0), 0.0),
        mat=mats["copper"],
        parent=root,
        collection=col,
    )


def _build_pedestal(root: Any, mats: dict[str, Any], col: Any) -> None:
    """Build armored pedestal column, louvered maintenance door, grab rails, and tilt yoke."""
    # Main chamfered titanium chassis (Z: 0.174 .. 1.042, Y: -0.29 .. +0.37)
    mc.add_beveled_box(
        "pedestal_core",
        size=(1.06, 0.66, 0.868),
        location=(0.0, 0.04, 0.608),
        bevel=0.020,
        segments=2,
        mat=mats["titanium"],
        parent=root,
        collection=col,
    )
    mc.add_beveled_box(
        "pedestal_neck_base",
        size=(1.10, 0.70, 0.034),
        location=(0.0, 0.04, 0.191),
        bevel=0.008,
        segments=1,
        mat=mats["frame"],
        parent=root,
        collection=col,
        weighted_normal=False,
    )
    mc.add_beveled_box(
        "pedestal_shoulder",
        size=(1.10, 0.70, 0.042),
        location=(0.0, 0.04, 1.022),
        bevel=0.010,
        segments=1,
        mat=mats["titanium_dark"],
        parent=root,
        collection=col,
        weighted_normal=False,
    )

    # Corner vertical structural pilasters and recessed side armor panels
    for tag, side in (("l", -1.0), ("r", 1.0)):
        mc.add_beveled_box(
            f"pedestal_pilaster_f_{tag}",
            size=(0.056, 0.082, 0.78),
            location=(side * 0.542, -0.22, 0.60),
            bevel=0.008,
            segments=1,
            mat=mats["frame"],
            parent=root,
            collection=col,
            weighted_normal=False,
        )
        mc.add_beveled_box(
            f"pedestal_pilaster_r_{tag}",
            size=(0.056, 0.082, 0.78),
            location=(side * 0.542, 0.30, 0.60),
            bevel=0.008,
            segments=1,
            mat=mats["frame"],
            parent=root,
            collection=col,
            weighted_normal=False,
        )
        mc.add_beveled_box(
            f"pedestal_side_panel_{tag}",
            size=(0.030, 0.42, 0.70),
            location=(side * 0.538, 0.04, 0.60),
            bevel=0.007,
            segments=1,
            mat=mats["ivory"],
            parent=root,
            collection=col,
            weighted_normal=False,
        )
        mc.add_radiator_bank(
            f"pedestal_side_fins_{tag}",
            fin_count=4,
            fin_size=(0.028, 0.014, 0.25),
            spacing=0.068,
            axis="Y",
            location=(side * 0.562, 0.04, 0.39),
            bevel=0.002,
            mat=mats["frame"],
            parent=root,
            collection=col,
        )
        # Rigging / tie-down lug near upper flank
        mc.add_beveled_box(
            f"pedestal_lug_{tag}",
            size=(0.036, 0.072, 0.042),
            location=(side * 0.556, -0.08, 0.87),
            bevel=0.006,
            segments=1,
            mat=mats["copper"],
            parent=root,
            collection=col,
            weighted_normal=False,
        )

    # Front recessed maintenance door housing & beveled ivory door
    mc.add_beveled_box(
        "door_frame",
        size=(0.84, 0.054, 0.62),
        location=(0.0, -0.296, 0.525),
        bevel=0.010,
        segments=2,
        mat=mats["frame"],
        parent=root,
        collection=col,
    )
    mc.add_plate_with_bevel(
        "door_panel",
        width=0.76,
        height=0.54,
        thickness=0.038,
        bevel=0.007,
        segments=1,
        inset_border=0.042,
        inset_depth=0.007,
        location=(0.0, -0.326, 0.525),
        mat=mats["ivory"],
        parent=root,
        collection=col,
    )
    mc.add_louver_panel(
        "door_louvers",
        width=0.48,
        height=0.28,
        depth=0.030,
        slats=6,
        slat_angle_deg=30.0,
        frame_thickness=0.016,
        location=(-0.04, -0.342, 0.485),
        mat=mats["frame"],
        frame_mat=mats["titanium_dark"],
        parent=root,
        collection=col,
    )
    # Copper thermal busbar header above louvers + end manifold nuts
    mc.add_beveled_box(
        "door_copper_busbar",
        size=(0.64, 0.028, 0.050),
        location=(0.0, -0.347, 0.705),
        bevel=0.006,
        segments=1,
        mat=mats["copper"],
        parent=root,
        collection=col,
        weighted_normal=False,
    )
    for tag, bx in (("l", -0.29), ("r", 0.29)):
        mc.add_cylinder(
            f"door_busbar_nut_{tag}",
            radius_bottom=0.013,
            radius_top=0.012,
            depth=0.016,
            vertices=6,
            location=(bx, -0.362, 0.705),
            rotation=(math.pi * 0.5, 0.0, 0.0),
            mat=mats["titanium_dark"],
            parent=root,
            collection=col,
        )
    # Ceramic badge & subtle static mint power indicator LED on upper-right door
    mc.add_box(
        "door_badge",
        size=(0.18, 0.008, 0.024),
        location=(-0.18, -0.341, 0.652),
        mat=mats["ceramic_trim"],
        parent=root,
        collection=col,
    )
    mc.add_box(
        "door_status_led",
        size=(0.058, 0.012, 0.015),
        location=(0.255, -0.343, 0.625),
        mat=mats["mint"],
        parent=root,
        collection=col,
    )
    # Door perimeter fasteners
    mc.add_bolt_row(
        "door_bolts_top",
        start=(-0.33, -0.345, 0.768),
        end=(0.33, -0.345, 0.768),
        count=5,
        radius=0.008,
        height=0.007,
        sides=6,
        normal=(0.0, -1.0, 0.0),
        mat=mats["titanium_dark"],
        parent=root,
        collection=col,
    )
    mc.add_bolt_row(
        "door_bolts_bot",
        start=(-0.33, -0.345, 0.282),
        end=(0.33, -0.345, 0.282),
        count=5,
        radius=0.008,
        height=0.007,
        sides=6,
        normal=(0.0, -1.0, 0.0),
        mat=mats["titanium_dark"],
        parent=root,
        collection=col,
    )
    # Left-side machined hinges
    for idx, hz in enumerate((0.365, 0.675)):
        mc.add_cylinder(
            f"door_hinge_{idx}",
            radius_bottom=0.018,
            radius_top=0.018,
            depth=0.072,
            vertices=10,
            location=(-0.382, -0.344, hz),
            mat=mats["titanium_dark"],
            parent=root,
            collection=col,
        )
    # Right-side recessed cam-latch handle
    mc.add_beveled_box(
        "door_latch_plate",
        size=(0.056, 0.016, 0.132),
        location=(0.285, -0.346, 0.505),
        bevel=0.004,
        segments=1,
        mat=mats["titanium_dark"],
        parent=root,
        collection=col,
        weighted_normal=False,
    )
    mc.add_pipe_curve(
        "door_latch_handle",
        points=[
            (0.285, -0.352, 0.456),
            (0.285, -0.376, 0.464),
            (0.285, -0.378, 0.546),
            (0.285, -0.352, 0.554),
        ],
        radius=0.008,
        radial_segments=6,
        curve_steps=3,
        mat=mats["titanium"],
        parent=root,
        collection=col,
    )

    # Paired tubular front protective grab rails with rubber grip sleeves (Y max depth <= 0.41)
    for tag, side in (("l", -1.0), ("r", 1.0)):
        rx = side * 0.485
        for st_tag, sz in (("bot", 0.252), ("top", 0.788)):
            mc.add_beveled_box(
                f"rail_mount_{tag}_{st_tag}",
                size=(0.056, 0.048, 0.054),
                location=(rx, -0.308, sz),
                bevel=0.006,
                segments=1,
                mat=mats["titanium_dark"],
                parent=root,
                collection=col,
                weighted_normal=False,
            )
        mc.add_pipe_curve(
            f"rail_bar_{tag}",
            points=[
                (rx, -0.296, 0.252),
                (rx, -0.372, 0.262),
                (rx, -0.388, 0.320),
                (rx, -0.388, 0.720),
                (rx, -0.372, 0.778),
                (rx, -0.296, 0.788),
            ],
            radius=0.020,
            radial_segments=8,
            curve_steps=3,
            mat=mats["ivory"],
            parent=root,
            collection=col,
        )
        mc.add_cylinder(
            f"rail_grip_{tag}",
            radius_bottom=0.025,
            radius_top=0.025,
            depth=0.22,
            vertices=12,
            location=(rx, -0.388, 0.520),
            mat=mats["rubber"],
            parent=root,
            collection=col,
            smooth_angle=50.0,
        )

    # Heavy-duty central rear tilt yoke cradle linking pedestal top shoulder to console_head
    mc.add_beveled_box(
        "yoke_turntable",
        size=(0.76, 0.34, 0.058),
        location=(0.0, 0.06, 1.066),
        bevel=0.012,
        segments=1,
        mat=mats["frame"],
        parent=root,
        collection=col,
        weighted_normal=False,
    )
    for tag, side in (("l", -1.0), ("r", 1.0)):
        mc.add_beveled_box(
            f"yoke_riser_{tag}",
            size=(0.088, 0.16, 0.22),
            location=(side * 0.30, 0.065, 1.155),
            rotation=(-0.18, 0.0, 0.0),
            bevel=0.012,
            segments=1,
            mat=mats["titanium_dark"],
            parent=root,
            collection=col,
            weighted_normal=False,
        )
        mc.add_strut(
            f"yoke_tilt_strut_{tag}",
            start=(side * 0.42, -0.10, 1.045),
            end=(side * 0.40, -0.02, 1.165),
            radius_start=0.020,
            radius_end=0.016,
            vertices=8,
            mat=mats["copper"],
            parent=root,
            collection=col,
        )
    # Cross pivot axle inside cradle
    mc.add_cylinder(
        "yoke_axle",
        radius_bottom=0.032,
        radius_top=0.032,
        depth=0.72,
        vertices=12,
        location=(0.0, 0.035, 1.215),
        rotation=(0.0, math.pi * 0.5, 0.0),
        mat=mats["titanium"],
        parent=root,
        collection=col,
    )


def _build_rear_pack(root: Any, mats: dict[str, Any], col: Any) -> None:
    """Build rear modular battery pack, latches, top handle, and dual copper/rubber conduits."""
    mc.add_beveled_box(
        "rear_pack_body",
        size=(0.68, 0.17, 0.46),
        location=(0.0, 0.455, 0.515),
        bevel=0.018,
        segments=2,
        mat=mats["frame"],
        parent=root,
        collection=col,
    )
    mc.add_beveled_box(
        "rear_pack_plate",
        size=(0.58, 0.022, 0.36),
        location=(0.0, 0.542, 0.515),
        bevel=0.005,
        segments=1,
        mat=mats["titanium"],
        parent=root,
        collection=col,
        weighted_normal=False,
    )
    for idx, rz in enumerate((0.405, 0.625)):
        mc.add_beveled_box(
            f"rear_pack_rib_{idx}",
            size=(0.60, 0.018, 0.028),
            location=(0.0, 0.556, rz),
            bevel=0.004,
            segments=1,
            mat=mats["copper"],
            parent=root,
            collection=col,
            weighted_normal=False,
        )
    # Rear vent louver facing +Y
    mc.add_louver_panel(
        "rear_pack_louvers",
        width=0.28,
        height=0.14,
        depth=0.024,
        slats=4,
        slat_angle_deg=26.0,
        frame_thickness=0.014,
        location=(-0.10, 0.552, 0.515),
        rotation=(0.0, 0.0, math.pi),
        mat=mats["frame"],
        frame_mat=mats["titanium_dark"],
        parent=root,
        collection=col,
    )
    # Side snap latches
    for tag, side in (("l", -1.0), ("r", 1.0)):
        mc.add_beveled_box(
            f"rear_pack_latch_{tag}",
            size=(0.036, 0.068, 0.11),
            location=(side * 0.352, 0.46, 0.515),
            bevel=0.005,
            segments=1,
            mat=mats["titanium_dark"],
            parent=root,
            collection=col,
            weighted_normal=False,
        )
    # Top extruded carry handle
    mc.add_pipe_curve(
        "rear_pack_handle",
        points=[
            (-0.18, 0.46, 0.742),
            (-0.16, 0.46, 0.798),
            (0.16, 0.46, 0.798),
            (0.18, 0.46, 0.742),
        ],
        radius=0.012,
        radial_segments=6,
        curve_steps=3,
        mat=mats["titanium_dark"],
        parent=root,
        collection=col,
    )
    # Fastener row along top edge of rear plate
    mc.add_bolt_row(
        "rear_pack_bolts",
        start=(-0.24, 0.554, 0.672),
        end=(0.24, 0.554, 0.672),
        count=4,
        radius=0.008,
        height=0.007,
        sides=6,
        normal=(0.0, 1.0, 0.0),
        mat=mats["titanium_dark"],
        parent=root,
        collection=col,
    )

    # Copper outlet bulkhead flanges feeding conduits
    mc.add_cylinder(
        "conduit_outlet_main",
        radius_bottom=0.042,
        radius_top=0.038,
        depth=0.034,
        vertices=10,
        location=(0.24, 0.550, 0.498),
        rotation=(math.pi * 0.5, 0.0, 0.0),
        mat=mats["copper"],
        parent=root,
        collection=col,
    )
    mc.add_cylinder(
        "conduit_outlet_aux",
        radius_bottom=0.028,
        radius_top=0.025,
        depth=0.028,
        vertices=8,
        location=(0.145, 0.550, 0.398),
        rotation=(math.pi * 0.5, 0.0, 0.0),
        mat=mats["copper"],
        parent=root,
        collection=col,
    )

    # Primary copper-jacketed armored data conduit -> junction_gland_main
    mc.add_pipe_curve(
        "conduit_copper_main",
        points=[
            (0.24, 0.545, 0.498),
            (0.32, 0.592, 0.440),
            (0.40, 0.625, 0.300),
            (0.46, 0.648, 0.195),
            (0.488, 0.655, 0.135),
        ],
        radius=0.028,
        radial_segments=8,
        curve_steps=5,
        mat=mats["copper"],
        parent=root,
        collection=col,
    )
    # Clamping armor collars along main copper conduit
    for idx, (cx, cy, cz, rx, ry) in enumerate(
        (
            (0.365, 0.612, 0.370, 0.32, -0.45),
            (0.442, 0.641, 0.228, 0.20, -0.28),
        )
    ):
        mc.add_cylinder(
            f"conduit_clamp_{idx}",
            radius_bottom=0.035,
            radius_top=0.035,
            depth=0.024,
            vertices=10,
            location=(cx, cy, cz),
            rotation=(rx, ry, 0.0),
            mat=mats["titanium_dark"],
            parent=root,
            collection=col,
        )

    # Secondary rubber-sheathed power cable -> junction_gland_aux
    mc.add_pipe_curve(
        "conduit_rubber_aux",
        points=[
            (0.145, 0.545, 0.398),
            (0.225, 0.602, 0.345),
            (0.320, 0.635, 0.225),
            (0.388, 0.650, 0.168),
            (0.415, 0.655, 0.132),
        ],
        radius=0.018,
        radial_segments=8,
        curve_steps=5,
        mat=mats["rubber"],
        parent=root,
        collection=col,
    )


def _build_keyboard_deck(root: Any, mats: dict[str, Any], col: Any) -> None:
    """Build sloped ergonomic keyboard apron with keycap matrix, knurled knobs, and toggles."""
    # Support gusset connecting deck underside cleanly into pedestal front face (Y = -0.29)
    for tag, sx in (("l", -0.34), ("r", 0.34)):
        mc.add_beveled_box(
            f"kbd_gusset_{tag}",
            size=(0.048, 0.12, 0.072),
            location=(sx, -0.285, 0.872),
            rotation=(0.35, 0.0, 0.0),
            bevel=0.005,
            segments=1,
            mat=mats["titanium_dark"],
            parent=root,
            collection=col,
            weighted_normal=False,
        )

    # Local +Z points upward-and-forward toward operator via positive Rx rotation (+0.52 rad)
    deck = mc.add_empty(
        "keyboard_deck",
        location=(0.0, -0.336, 0.896),
        rotation=(0.52, 0.0, 0.0),
        display_size=0.08,
        parent=root,
        collection=col,
    )
    mc.add_beveled_box(
        "kbd_tray",
        size=(0.94, 0.136, 0.036),
        location=(0.0, 0.0, 0.0),
        bevel=0.008,
        segments=1,
        mat=mats["frame"],
        parent=deck,
        collection=col,
        weighted_normal=False,
    )
    mc.add_beveled_box(
        "kbd_wrist_rail",
        size=(0.90, 0.020, 0.014),
        location=(0.0, -0.058, 0.018),
        bevel=0.003,
        segments=1,
        mat=mats["titanium"],
        parent=deck,
        collection=col,
        weighted_normal=False,
    )
    mc.add_beveled_box(
        "kbd_key_well",
        size=(0.54, 0.098, 0.008),
        location=(-0.15, 0.008, 0.018),
        bevel=0.002,
        segments=1,
        mat=mats["titanium_dark"],
        parent=deck,
        collection=col,
        weighted_normal=False,
    )

    # 3x10 ruggedized field key matrix + wide spacebar + colored function keys
    main_keys: list[tuple[float, float, float, float, float, float]] = []
    for row_idx, ky in enumerate((-0.012, 0.015, 0.042)):
        for col_idx in range(10):
            if row_idx == 0 and 2 <= col_idx <= 6:
                continue  # spacebar spans these slots
            kx = -0.375 + col_idx * 0.044
            main_keys.append((kx, ky, 0.026, 0.032, 0.020, 0.012))
    # Spacebar
    main_keys.append((-0.199, -0.012, 0.026, 0.198, 0.020, 0.012))
    _add_keycap_matrix(
        "kbd_keycaps_main",
        main_keys,
        mat=mats["ceramic_trim"],
        parent=deck,
        collection=col,
    )
    accent_keys = [
        (0.066, 0.042, 0.027, 0.038, 0.020, 0.013),
        (0.066, 0.015, 0.027, 0.038, 0.020, 0.013),
        (0.066, -0.012, 0.027, 0.038, 0.020, 0.013),
    ]
    _add_keycap_matrix(
        "kbd_keycaps_accent",
        accent_keys,
        mat=mats["silicon"],
        parent=deck,
        collection=col,
    )
    mc.add_box(
        "kbd_exec_key",
        size=(0.046, 0.022, 0.013),
        location=(0.118, -0.012, 0.027),
        mat=mats["amber"],
        parent=deck,
        collection=col,
    )

    # Right control bank: recessed bezel, 2 knurled rotary knobs, 4 guarded toggles
    mc.add_beveled_box(
        "kbd_ctrl_plate",
        size=(0.28, 0.104, 0.008),
        location=(0.295, 0.008, 0.018),
        bevel=0.002,
        segments=1,
        mat=mats["titanium_dark"],
        parent=deck,
        collection=col,
        weighted_normal=False,
    )
    _add_knurled_knob(
        "kbd_knob_gain",
        location=(0.225, -0.016, 0.021),
        radius=0.022,
        height=0.021,
        teeth=10,
        mat_body=mats["titanium"],
        mat_cap=mats["frame"],
        mat_tick=mats["mint"],
        parent=deck,
        collection=col,
        pointer_angle=-0.45,
    )
    _add_knurled_knob(
        "kbd_knob_freq",
        location=(0.335, -0.016, 0.021),
        radius=0.022,
        height=0.021,
        teeth=10,
        mat_body=mats["titanium"],
        mat_cap=mats["frame"],
        mat_tick=mats["amber"],
        parent=deck,
        collection=col,
        pointer_angle=0.72,
    )
    for idx, (tx, tilt) in enumerate(
        (
            (0.195, 0.34),
            (0.255, -0.32),
            (0.315, 0.30),
            (0.375, -0.35),
        )
    ):
        _add_toggle_switch(
            f"kbd_toggle_{idx}",
            location=(tx, 0.036, 0.021),
            tilt_rad=tilt,
            mat_nut=mats["copper"] if idx == 3 else mats["titanium"],
            mat_lever=mats["ceramic_trim"],
            parent=deck,
            collection=col,
        )
    # Protective U-guard ears flanking the critical rightmost power toggle
    for tag, gx in (("l", 0.355), ("r", 0.395)):
        mc.add_box(
            f"kbd_toggle_guard_{tag}",
            size=(0.004, 0.030, 0.022),
            location=(gx, 0.036, 0.032),
            mat=mats["copper"],
            parent=deck,
            collection=col,
        )


def _build_console_head(root: Any, mats: dict[str, Any], col: Any) -> Any:
    """Build tilted CRT console head, visor hood, screen corners, and animated P31 elements."""
    console_rot = mc.three_euler_to_blender_euler(CONSOLE_TILT_THREE_X, 0.0, 0.0)
    head = mc.add_empty(
        "console_head",
        location=CONSOLE_HEAD_LOC,
        rotation=console_rot,
        display_size=0.14,
        parent=root,
        collection=col,
    )

    # Ceramic ivory main CRT chassis shell (front at local Y = -0.100, rear at +0.110)
    mc.add_beveled_box(
        "console_shell",
        size=(1.56, 0.210, 0.70),
        location=(0.0, 0.005, 0.0),
        bevel=0.024,
        segments=2,
        mat=mats["ivory"],
        parent=head,
        collection=col,
    )
    # Rear stepped CRT avionics bustle housing
    mc.add_beveled_box(
        "console_rear_bustle",
        size=(1.18, 0.140, 0.50),
        location=(0.0, 0.160, 0.015),
        bevel=0.028,
        segments=2,
        mat=mats["titanium"],
        parent=head,
        collection=col,
    )
    mc.add_louver_panel(
        "console_rear_louvers",
        width=0.46,
        height=0.22,
        depth=0.026,
        slats=5,
        slat_angle_deg=28.0,
        frame_thickness=0.016,
        location=(0.0, 0.228, 0.015),
        rotation=(0.0, 0.0, math.pi),
        mat=mats["frame"],
        frame_mat=mats["titanium_dark"],
        parent=head,
        collection=col,
    )
    mc.add_beveled_box(
        "console_rear_plate",
        size=(0.24, 0.016, 0.12),
        location=(-0.39, 0.226, 0.015),
        bevel=0.004,
        segments=1,
        mat=mats["copper"],
        parent=head,
        collection=col,
        weighted_normal=False,
    )
    # Top-rear machined carry handles on console bustle
    for tag, side in (("l", -1.0), ("r", 1.0)):
        hx = side * 0.44
        mc.add_pipe_curve(
            f"console_handle_{tag}",
            points=[
                (hx, 0.115, 0.260),
                (hx, 0.145, 0.315),
                (hx, 0.215, 0.315),
                (hx, 0.215, 0.225),
            ],
            radius=0.012,
            radial_segments=6,
            curve_steps=3,
            mat=mats["titanium_dark"],
            parent=head,
            collection=col,
        )

    # Deep recessed perimeter CRT bezel framing the exact 1.26 x 0.46 opening
    # Opening spans X: [-0.634, +0.634], Z: [-0.214, +0.254]; bezel projects to Y = -0.145
    bezel_bars = [
        ("top", (1.46, 0.050, 0.070), (0.0, -0.120, 0.289)),
        ("bot", (1.46, 0.050, 0.070), (0.0, -0.120, -0.249)),
        ("left", (0.096, 0.050, 0.468), (-0.682, -0.120, 0.020)),
        ("right", (0.096, 0.050, 0.468), (0.682, -0.120, 0.020)),
    ]
    for tag, bsize, bloc in bezel_bars:
        mc.add_beveled_box(
            f"console_bezel_{tag}",
            size=bsize,
            location=bloc,
            bevel=0.008,
            segments=1,
            mat=mats["frame"],
            parent=head,
            collection=col,
            weighted_normal=False,
        )

    # Upper recessed grille vents on forehead (legacy frame details at ±0.39)
    for tag, side in (("l", -1.0), ("r", 1.0)):
        mc.add_beveled_box(
            f"console_brow_vent_{tag}",
            size=(0.30, 0.022, 0.044),
            location=(side * 0.39, -0.106, 0.292),
            bevel=0.004,
            segments=1,
            mat=mats["titanium_dark"],
            parent=head,
            collection=col,
            weighted_normal=False,
        )
        mc.add_beveled_box(
            f"console_chin_bumper_{tag}",
            size=(0.082, 0.078, 0.092),
            location=(side * 0.68, -0.102, -0.290),
            bevel=0.008,
            segments=1,
            mat=mats["titanium"],
            parent=head,
            collection=col,
            weighted_normal=False,
        )

    # Armored 3-sided anti-glare visor hood (brow + side cheek shields)
    mc.add_beveled_box(
        "console_visor_brow",
        size=(1.60, 0.34, 0.052),
        location=(0.0, -0.125, 0.355),
        bevel=0.012,
        segments=2,
        mat=mats["titanium"],
        parent=head,
        collection=col,
    )
    mc.add_bolt_row(
        "console_brow_bolts",
        start=(-0.68, -0.245, 0.381),
        end=(0.68, -0.245, 0.381),
        count=8,
        radius=0.008,
        height=0.007,
        sides=6,
        normal=(0.0, 0.0, 1.0),
        mat=mats["titanium_dark"],
        parent=head,
        collection=col,
    )
    for tag, side in (("l", -1.0), ("r", 1.0)):
        mc.add_beveled_box(
            f"console_visor_cheek_{tag}",
            size=(0.054, 0.26, 0.56),
            location=(side * 0.775, -0.095, 0.085),
            bevel=0.010,
            segments=1,
            mat=mats["titanium"],
            parent=head,
            collection=col,
            weighted_normal=False,
        )
        mc.add_bolt_row(
            f"console_cheek_bolts_{tag}",
            start=(side * 0.802, -0.145, -0.10),
            end=(side * 0.802, -0.145, 0.28),
            count=4,
            radius=0.007,
            height=0.006,
            sides=6,
            normal=(side, 0.0, 0.0),
            mat=mats["titanium_dark"],
            parent=head,
            collection=col,
        )
        # External machined trunnion ear hub cap (stays strictly inside X = ±0.85)
        mc.add_cylinder(
            f"console_trunnion_hub_{tag}",
            radius_bottom=0.072,
            radius_top=0.068,
            depth=0.026,
            vertices=14,
            location=(side * 0.812, 0.015, 0.0),
            rotation=(0.0, math.pi * 0.5, 0.0),
            mat=mats["titanium_dark"],
            parent=head,
            collection=col,
        )
        mc.add_cylinder(
            f"console_trunnion_cap_{tag}",
            radius_bottom=0.036,
            radius_top=0.032,
            depth=0.018,
            vertices=10,
            location=(side * 0.826, 0.015, 0.0),
            rotation=(0.0, math.pi * 0.5, 0.0),
            mat=mats["copper"],
            parent=head,
            collection=col,
        )

    # Flush obsidian CRT glass pane — front surface at exact local Y = -0.116
    mc.add_box(
        "terminal_crt_glass",
        size=(1.264, 0.022, 0.464),
        location=(0.0, -0.105, 0.020),
        mat=mats["glass"],
        parent=head,
        collection=col,
    )

    # Screen quad Empties (world coords match MODEL_SPEC.md to < 0.0001m)
    screen_corners = {
        "screen_terminal_tl": (-0.63, -0.116, 0.25),
        "screen_terminal_tr": (0.63, -0.116, 0.25),
        "screen_terminal_br": (0.63, -0.116, -0.21),
        "screen_terminal_bl": (-0.63, -0.116, -0.21),
    }
    for name, loc in screen_corners.items():
        mc.add_empty(name, location=loc, display_size=0.06, parent=head, collection=col)

    mc.add_empty(
        "glow_terminal_screen",
        location=(0.0, -0.220, 0.040),
        display_size=0.08,
        parent=head,
        collection=col,
    )

    # Independent-material animated P31 mint phosphor readout lines (center origin preserved)
    line_specs = [
        (0, (-0.18, -0.120, 0.130), (0.64, 0.014, 0.024)),
        (1, (-0.27, -0.120, 0.055), (0.46, 0.014, 0.018)),
        (2, (-0.23, -0.120, -0.020), (0.54, 0.014, 0.018)),
    ]
    for idx, loc, size in line_specs:
        line_mat = mc.clone_material(
            mats["mint"],
            f"mat_terminal_line_{idx}",
            emission_strength=1.26,
        )
        mc.add_beveled_box(
            f"anim_terminal_line_{idx}",
            size=size,
            location=loc,
            bevel=0.002,
            segments=1,
            mat=line_mat,
            parent=head,
            collection=col,
            weighted_normal=False,
        )

    # Sweeping P31 scanline bar — origin centered at (-0.24, -0.122, -0.095)
    scan_mat = mc.clone_material(
        mats["mint"],
        "mat_terminal_scan",
        base_hex="#42a68d",
        emissive_hex="#8cf2d5",
        emission_strength=1.50,
        roughness=0.20,
        metallic=0.10,
    )
    mc.add_beveled_box(
        "anim_terminal_scan",
        size=(0.36, 0.016, 0.020),
        location=(-0.24, -0.122, -0.095),
        bevel=0.002,
        segments=1,
        mat=scan_mat,
        parent=head,
        collection=col,
        weighted_normal=False,
    )

    # Chin static amber standby indicator strip + miniature dark sensor lenses
    mc.add_beveled_box(
        "console_standby_bar",
        size=(0.24, 0.018, 0.022),
        location=(0.38, -0.145, -0.252),
        bevel=0.002,
        segments=1,
        mat=mats["amber"],
        parent=head,
        collection=col,
        weighted_normal=False,
    )
    for idx, lx in enumerate((-0.44, -0.37, -0.30)):
        mc.add_box(
            f"console_chin_pip_{idx}",
            size=(0.036, 0.010, 0.014),
            location=(lx, -0.145, -0.252),
            mat=mats["ceramic_trim"] if idx == 0 else mats["silicon"],
            parent=head,
            collection=col,
        )

    return head


def _build_weather_mast(root: Any, mats: dict[str, Any], col: Any) -> None:
    """Build left precision meteorological telemetry mast (X >= -0.960, bottom Z = 0.000)."""
    mx, my = -0.88, 0.34

    # Grounded rubber pad + octagonal titanium anchor flange
    mc.add_cylinder(
        "mast_rubber_pad",
        radius_bottom=0.072,
        radius_top=0.070,
        depth=0.018,
        vertices=14,
        location=(mx, my, 0.009),
        mat=mats["rubber"],
        parent=root,
        collection=col,
        smooth_angle=45.0,
    )
    mc.add_cylinder(
        "mast_flange",
        radius_bottom=0.062,
        radius_top=0.056,
        depth=0.028,
        vertices=8,
        location=(mx, my, 0.032),
        bevel=0.004,
        mat=mats["titanium_dark"],
        parent=root,
        collection=col,
    )
    for idx in range(4):
        ang = idx * math.pi * 0.5 + math.pi * 0.25
        bx = mx + math.cos(ang) * 0.046
        by = my + math.sin(ang) * 0.046
        mc.add_cylinder(
            f"mast_bolt_{idx}",
            radius_bottom=0.007,
            radius_top=0.006,
            depth=0.009,
            vertices=6,
            location=(bx, by, 0.050),
            mat=mats["titanium"],
            parent=root,
            collection=col,
        )

    # Deck data cable tying mast base cleanly into pedestal plinth
    mc.add_pipe_curve(
        "mast_deck_cable",
        points=[
            (mx + 0.045, my, 0.036),
            (mx + 0.11, my, 0.020),
            (-0.68, my, 0.055),
        ],
        radius=0.011,
        radial_segments=6,
        curve_steps=3,
        mat=mats["rubber"],
        parent=root,
        collection=col,
    )

    # Two-stage tapered telemetry mast column
    mc.add_cylinder(
        "mast_lower_tube",
        radius_bottom=0.026,
        radius_top=0.022,
        depth=0.51,
        vertices=12,
        location=(mx, my, 0.301),
        mat=mats["titanium"],
        parent=root,
        collection=col,
    )
    mc.add_cylinder(
        "mast_mid_collar",
        radius_bottom=0.030,
        radius_top=0.028,
        depth=0.044,
        vertices=12,
        location=(mx, my, 0.556),
        mat=mats["copper"],
        parent=root,
        collection=col,
    )
    mc.add_cylinder(
        "mast_upper_tube",
        radius_bottom=0.020,
        radius_top=0.016,
        depth=0.54,
        vertices=12,
        location=(mx, my, 0.840),
        mat=mats["titanium"],
        parent=root,
        collection=col,
    )
    # Compact side logger module + structural tie brace to pedestal flank
    mc.add_beveled_box(
        "mast_logger_box",
        size=(0.052, 0.068, 0.094),
        location=(mx + 0.040, my, 0.36),
        bevel=0.005,
        segments=1,
        mat=mats["frame"],
        parent=root,
        collection=col,
        weighted_normal=False,
    )
    mc.add_strut(
        "mast_pedestal_brace",
        start=(mx + 0.022, my, 0.556),
        end=(-0.55, 0.30, 0.556),
        radius_start=0.010,
        radius_end=0.010,
        vertices=8,
        mat=mats["titanium_dark"],
        parent=root,
        collection=col,
    )

    # Cross-arm 4-cup anemometer at Z = 0.995 (total outer extent X >= -0.958)
    anem_z = 0.995
    arm_span = 0.120
    mc.add_cylinder(
        "mast_anem_hub",
        radius_bottom=0.024,
        radius_top=0.024,
        depth=0.032,
        vertices=10,
        location=(mx, my, anem_z),
        mat=mats["titanium_dark"],
        parent=root,
        collection=col,
    )
    mc.add_cylinder(
        "mast_anem_arm_x",
        radius_bottom=0.005,
        radius_top=0.005,
        depth=arm_span,
        vertices=6,
        location=(mx, my, anem_z),
        rotation=(0.0, math.pi * 0.5, 0.0),
        mat=mats["titanium_dark"],
        parent=root,
        collection=col,
    )
    mc.add_cylinder(
        "mast_anem_arm_y",
        radius_bottom=0.005,
        radius_top=0.005,
        depth=arm_span,
        vertices=6,
        location=(mx, my, anem_z),
        rotation=(math.pi * 0.5, 0.0, 0.0),
        mat=mats["titanium_dark"],
        parent=root,
        collection=col,
    )
    cup_r = 0.060
    cup_angles = (0.0, math.pi * 0.5, math.pi, math.pi * 1.5)
    for idx, ang in enumerate(cup_angles):
        cx = mx + math.cos(ang) * cup_r
        cy = my + math.sin(ang) * cup_r
        # Orient hemisphere radially tangential so all 4 cups face CCW around mast
        mc.add_dome(
            f"mast_anem_cup_{idx}",
            radius=0.0155,
            segments=10,
            rings=5,
            hemisphere=True,
            location=(cx, cy, anem_z),
            rotation=(math.pi * 0.5, 0.0, ang),
            cap_bottom=True,
            mat=mats["ceramic_trim"],
            parent=root,
            collection=col,
        )

    # Upper wind vane at Z = 1.066 (yawed gently 28° for crisp 3/4 silhouette)
    vane_z = 1.066
    vane_yaw = math.radians(28.0)
    vane = mc.add_empty(
        "mast_wind_vane",
        location=(mx, my, vane_z),
        rotation=(0.0, 0.0, vane_yaw),
        display_size=0.04,
        parent=root,
        collection=col,
    )
    mc.add_cylinder(
        "mast_vane_hub",
        radius_bottom=0.019,
        radius_top=0.018,
        depth=0.024,
        vertices=10,
        location=(0.0, 0.0, 0.0),
        mat=mats["copper"],
        parent=vane,
        collection=col,
    )
    mc.add_cylinder(
        "mast_vane_boom",
        radius_bottom=0.004,
        radius_top=0.004,
        depth=0.128,
        vertices=6,
        location=(0.0, 0.0, 0.0),
        rotation=(math.pi * 0.5, 0.0, 0.0),
        mat=mats["titanium"],
        parent=vane,
        collection=col,
    )
    mc.add_beveled_box(
        "mast_vane_fin",
        size=(0.006, 0.044, 0.036),
        location=(0.0, 0.052, 0.008),
        bevel=0.001,
        segments=1,
        mat=mats["ivory"],
        parent=vane,
        collection=col,
        weighted_normal=False,
    )
    mc.add_cylinder(
        "mast_vane_nose",
        radius_bottom=0.009,
        radius_top=0.001,
        depth=0.024,
        vertices=8,
        location=(0.0, -0.064, 0.0),
        rotation=(math.pi * 0.5, 0.0, 0.0),
        mat=mats["titanium_dark"],
        parent=vane,
        collection=col,
    )

    # Top mint phosphor telemetry beacon (center Z = 1.138 matching legacy y = 1.22)
    mc.add_cylinder(
        "mast_beacon_collar",
        radius_bottom=0.023,
        radius_top=0.021,
        depth=0.022,
        vertices=10,
        location=(mx, my, 1.106),
        mat=mats["copper"],
        parent=root,
        collection=col,
    )
    mc.add_dome(
        "mast_beacon_orb",
        radius=0.032,
        segments=14,
        rings=8,
        hemisphere=False,
        location=(mx, my, 1.138),
        mat=mats["mint"],
        parent=root,
        collection=col,
    )


def _build_solar_wing(root: Any, mats: dict[str, Any], col: Any) -> None:
    """Build compact articulated auxiliary solar charging wing on right flank (X <= 0.84)."""
    # Side wall mounting flange & pivot struts
    mc.add_beveled_box(
        "solar_wall_flange",
        size=(0.030, 0.14, 0.12),
        location=(0.562, 0.175, 0.695),
        bevel=0.005,
        segments=1,
        mat=mats["titanium_dark"],
        parent=root,
        collection=col,
        weighted_normal=False,
    )
    mc.add_bolt_row(
        "solar_flange_bolts",
        start=(0.577, 0.130, 0.725),
        end=(0.577, 0.220, 0.725),
        count=2,
        radius=0.007,
        height=0.006,
        sides=6,
        normal=(1.0, 0.0, 0.0),
        mat=mats["titanium"],
        parent=root,
        collection=col,
    )
    mc.add_strut(
        "solar_arm_upper",
        start=(0.566, 0.175, 0.715),
        end=(0.682, 0.175, 0.692),
        radius_start=0.012,
        radius_end=0.011,
        vertices=8,
        mat=mats["titanium_dark"],
        parent=root,
        collection=col,
    )
    mc.add_strut(
        "solar_arm_lower",
        start=(0.566, 0.175, 0.565),
        end=(0.710, 0.175, 0.665),
        radius_start=0.010,
        radius_end=0.009,
        vertices=8,
        mat=mats["titanium"],
        parent=root,
        collection=col,
    )

    # Articulated wing panel tilted outward (+X), slightly forward (-Y), and upward (+Z)
    wing = mc.add_empty(
        "terminal_solar_wing",
        location=(0.712, 0.175, 0.678),
        rotation=(-0.18, 0.62, 0.0),
        display_size=0.06,
        parent=root,
        collection=col,
    )
    mc.add_beveled_box(
        "solar_frame",
        size=(0.26, 0.42, 0.020),
        location=(0.0, 0.0, 0.0),
        bevel=0.005,
        segments=1,
        mat=mats["titanium"],
        parent=wing,
        collection=col,
        weighted_normal=False,
    )
    mc.add_beveled_box(
        "solar_backplate",
        size=(0.23, 0.39, 0.008),
        location=(0.0, 0.0, -0.012),
        bevel=0.002,
        segments=1,
        mat=mats["frame"],
        parent=wing,
        collection=col,
        weighted_normal=False,
    )
    # 2x3 photovoltaic silicon cell grid with crisp titanium seam dividers
    for ix, cx in enumerate((-0.056, 0.056)):
        for iy, cy in enumerate((-0.125, 0.0, 0.125)):
            mc.add_beveled_box(
                f"solar_cell_{ix}_{iy}",
                size=(0.104, 0.116, 0.007),
                location=(cx, cy, 0.011),
                bevel=0.001,
                segments=1,
                mat=mats["silicon"],
                parent=wing,
                collection=col,
                weighted_normal=False,
            )
    mc.add_box(
        "solar_busbar",
        size=(0.009, 0.38, 0.006),
        location=(0.0, 0.0, 0.012),
        mat=mats["copper"],
        parent=wing,
        collection=col,
    )
    mc.add_beveled_box(
        "solar_end_cap",
        size=(0.068, 0.026, 0.016),
        location=(-0.08, 0.18, -0.016),
        bevel=0.003,
        segments=1,
        mat=mats["copper"],
        parent=wing,
        collection=col,
        weighted_normal=False,
    )
    mc.add_bolt_row(
        "solar_bolts_l",
        start=(-0.115, -0.185, 0.010),
        end=(-0.115, 0.185, 0.010),
        count=2,
        radius=0.005,
        height=0.005,
        sides=6,
        normal=(0.0, 0.0, 1.0),
        mat=mats["titanium_dark"],
        parent=wing,
        collection=col,
    )
    mc.add_bolt_row(
        "solar_bolts_r",
        start=(0.115, -0.185, 0.010),
        end=(0.115, 0.185, 0.010),
        count=2,
        radius=0.005,
        height=0.005,
        sides=6,
        normal=(0.0, 0.0, 1.0),
        mat=mats["titanium_dark"],
        parent=wing,
        collection=col,
    )

    # Flex power whip routing directly from solar_end_cap world pos into pedestal right side wall
    mc.add_pipe_curve(
        "solar_power_whip",
        points=[
            (0.619, 0.349, 0.685),
            (0.586, 0.344, 0.662),
            (0.552, 0.316, 0.646),
        ],
        radius=0.009,
        radial_segments=6,
        curve_steps=3,
        mat=mats["rubber"],
        parent=root,
        collection=col,
    )


def build_terminal(
    export_path: str | Path | None = None,
    add_preview: bool = False,
) -> Any:
    """Build the CH-00 Mars Outpost field terminal, validate it, and optionally export GLB."""
    mc._require_bpy()
    mc.clear_scene()

    col = mc.ensure_collection(STATION_ID)
    mats = mc.get_materials()

    root = mc.add_empty(
        f"station_{STATION_ID}",
        location=(0.0, 0.0, 0.0),
        rotation=(0.0, 0.0, 0.0),
        display_size=0.22,
        collection=col,
    )
    mc.add_empty(
        f"anchor_{STATION_ID}",
        location=ANCHOR_LOC,
        display_size=0.10,
        parent=root,
        collection=col,
    )

    _build_base(root, mats, col)
    _build_pedestal(root, mats, col)
    _build_rear_pack(root, mats, col)
    _build_keyboard_deck(root, mats, col)
    _build_console_head(root, mats, col)
    _build_weather_mast(root, mats, col)
    _build_solar_wing(root, mats, col)

    if add_preview:
        mc.add_mars_preview_rig(
            target=(0.0, 0.0, 0.88),
            camera_loc=(2.35, -3.55, 1.85),
            pad_radius=mc.STATION_PAD_RADII[STATION_ID],
        )

    bpy.context.view_layer.update()
    report = mc.validate_station(
        STATION_ID,
        root_obj=root,
        min_triangles=4000,
        max_triangles=14000,
    )
    if export_path is not None:
        assert report["ok"], report["errors"]
        mc.export_glb(export_path, root_obj=root)

    return root


def _parse_cli_args(argv: Sequence[str]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Build Mars Outpost terminal.glb")
    parser.add_argument(
        "--output",
        type=Path,
        default=DEFAULT_OUTPUT,
        help="Destination GLB filepath (default: public/models/mars/terminal.glb)",
    )
    parser.add_argument(
        "--preview",
        action="store_true",
        help="Include Martian twilight preview lights, camera, and reference deck",
    )
    return parser.parse_args(argv)


if __name__ == "__main__":
    raw_argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    args = _parse_cli_args(raw_argv)
    build_terminal(export_path=args.output, add_preview=args.preview)
