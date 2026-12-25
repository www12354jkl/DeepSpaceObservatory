"""Build script for OneGate (CH-02 gold phosphor signal relay tower) — Blender 5.3.1.

Target export: public/models/mars/onegate.glb
Spec reference: scripts/blender/MODEL_SPEC.md (Section 4.3)
Coordinate contract:
  - Blender Z-up; front faces Blender -Y (Three.js +Z).
  - Lowest footpads rest flush at Blender Z = 0.000 (Three.js mounts at y = PAD_DECK_Y = 0.082).
  - Required nodes: station_onegate, anchor_onegate, screen_onegate_tl/tr/br/bl,
    anim_relay_bar_0..2, socket_relay_beacon (plus optional glow_onegate_screen).
"""

from __future__ import annotations

import math
import sys
from pathlib import Path
from typing import Any

if "__file__" in globals():
    _SCRIPT_DIR = Path(__file__).resolve().parent
else:
    _SCRIPT_DIR = Path.cwd() / "scripts" / "blender"

if str(_SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(_SCRIPT_DIR))

import mars_common as mc  # noqa: E402

STATION_ID = "onegate"
PROJECT_ROOT = _SCRIPT_DIR.parent.parent
DEFAULT_EXPORT_PATH = PROJECT_ROOT / "public" / "models" / "mars" / "onegate.glb"


def _add_ring_bolts(
    name: str,
    center: tuple[float, float, float],
    ring_radius: float,
    count: int,
    *,
    bolt_radius: float = 0.010,
    bolt_height: float = 0.008,
    sides: int = 6,
    mat: Any,
    parent: Any,
    collection: Any,
) -> Any:
    """Create a merged bolt ring lying flat on a horizontal flange (normal +Z)."""
    import bpy  # type: ignore[import-not-found]
    import bmesh  # type: ignore[import-not-found]
    from mathutils import Matrix  # type: ignore[import-not-found]

    cx, cy, cz = center
    bm = bmesh.new()
    for i in range(max(3, count)):
        ang = (2.0 * math.pi * i) / float(count)
        px = cx + ring_radius * math.cos(ang)
        py = cy + ring_radius * math.sin(ang)
        pz = cz + bolt_height * 0.5
        bmesh.ops.create_cone(
            bm,
            cap_ends=True,
            cap_tris=False,
            segments=max(4, sides),
            radius1=bolt_radius,
            radius2=bolt_radius * 0.9,
            depth=bolt_height,
            matrix=Matrix.Translation((px, py, pz)),
        )
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    obj.scale = (1.0, 1.0, 1.0)
    collection.objects.link(obj)
    mc.parent_to(obj, parent, keep_transform=False)
    obj.data.materials.append(mat)
    mc.set_smooth_by_angle(obj, angle_deg=32.0)
    return obj


def _add_truss_frame(
    name: str,
    corners: list[tuple[float, float, float]],
    radius: float,
    *,
    mat: Any,
    parent: Any,
    collection: Any,
) -> None:
    """Build a closed horizontal rectangular truss ring from 4 ordered corners."""
    n = len(corners)
    for i in range(n):
        mc.add_strut(
            f"{name}_{i}",
            corners[i],
            corners[(i + 1) % n],
            radius,
            vertices=8,
            mat=mat,
            parent=parent,
            collection=collection,
            smooth_angle=45.0,
        )


def _add_u_handle(
    name: str,
    center: tuple[float, float, float],
    span: float,
    projection: float,
    *,
    axis: str = "X",
    out_dir: tuple[float, float, float] = (0.0, -1.0, 0.0),
    radius: float = 0.012,
    mat: Any,
    parent: Any,
    collection: Any,
) -> Any:
    """Build a compact grab/tie-down handle using a swept conduit curve."""
    cx, cy, cz = center
    dx, dy, dz = out_dir
    half = span * 0.5
    if axis == "X":
        p0 = (cx - half, cy, cz)
        p1 = (cx - half + dx * projection, cy + dy * projection, cz + dz * projection)
        p2 = (cx + half + dx * projection, cy + dy * projection, cz + dz * projection)
        p3 = (cx + half, cy, cz)
    elif axis == "Y":
        p0 = (cx, cy - half, cz)
        p1 = (cx + dx * projection, cy - half + dy * projection, cz + dz * projection)
        p2 = (cx + dx * projection, cy + half + dy * projection, cz + dz * projection)
        p3 = (cx, cy + half, cz)
    else:
        p0 = (cx, cy, cz - half)
        p1 = (cx + dx * projection, cy + dy * projection, cz - half + dz * projection)
        p2 = (cx + dx * projection, cy + dy * projection, cz + half + dz * projection)
        p3 = (cx, cy, cz + half)
    return mc.add_pipe_curve(
        name,
        [p0, p1, p2, p3],
        radius=radius,
        radial_segments=8,
        curve_steps=4,
        smooth_curve=False,
        mat=mat,
        parent=parent,
        collection=collection,
    )


def _add_lug_plate(
    name: str,
    location: tuple[float, float, float],
    rotation_z: float,
    *,
    mat: Any,
    bolt_mat: Any,
    parent: Any,
    collection: Any,
) -> None:
    """Build a deck tie-down anchor lug sitting flush at Z = 0.000."""
    lx, ly, _ = location
    mc.add_beveled_box(
        f"{name}_pad",
        (0.16, 0.14, 0.026),
        location=(lx, ly, 0.013),
        rotation=(0.0, 0.0, rotation_z),
        bevel=0.005,
        segments=1,
        mat=mat,
        parent=parent,
        collection=collection,
    )
    mc.add_beveled_box(
        f"{name}_rib",
        (0.09, 0.044, 0.10),
        location=(lx, ly, 0.072),
        rotation=(0.0, 0.0, rotation_z),
        bevel=0.006,
        segments=1,
        mat=mat,
        parent=parent,
        collection=collection,
    )
    # Anchor bolt head on lug pad
    offset_r = 0.045
    bx = lx + math.cos(rotation_z) * offset_r
    by = ly + math.sin(rotation_z) * offset_r
    mc.add_cylinder(
        f"{name}_bolt",
        0.014,
        0.013,
        0.014,
        vertices=6,
        location=(bx, by, 0.033),
        mat=bolt_mat,
        parent=parent,
        collection=collection,
    )


def _build_base_plinth(root: Any, col: Any, mats: dict[str, Any]) -> None:
    """Heavy explosion-proof power plinth with rubber pads (Z = 0.000), anchor lugs, and bumper posts."""
    # 6 anti-vibration rubber footpads flush at Z = 0.000 (height 0.040 -> center 0.020)
    for ix, fx in enumerate((-0.88, 0.0, 0.88)):
        for iy, fy in enumerate((-0.54, 0.54)):
            mc.add_beveled_box(
                f"plinth_footpad_{ix}_{iy}",
                (0.28, 0.24, 0.040),
                location=(fx, fy, 0.020),
                bevel=0.008,
                segments=1,
                mat=mats["rubber"],
                parent=root,
                collection=col,
            )
            # Load collar between rubber pad and steel plinth
            mc.add_beveled_box(
                f"plinth_foot_collar_{ix}_{iy}",
                (0.24, 0.20, 0.030),
                location=(fx, fy, 0.055),
                bevel=0.006,
                segments=1,
                mat=mats["titanium_dark"],
                parent=root,
                collection=col,
            )

    # Corner tie-down anchor lugs protruding at outer plinth corners (flush at Z = 0.000, r <= 1.41)
    for label, lx, ly, rz in (
        ("fl", -1.11, -0.66, math.radians(-145.0)),
        ("fr", 1.11, -0.66, math.radians(-35.0)),
        ("bl", -1.11, 0.66, math.radians(145.0)),
        ("br", 1.11, 0.66, math.radians(35.0)),
    ):
        _add_lug_plate(
            f"anchor_lug_{label}",
            (lx, ly, 0.0),
            rz,
            mat=mats["titanium_dark"],
            bolt_mat=mats["titanium"],
            parent=root,
            collection=col,
        )

    # Main heavy armored plinth (Z = 0.040 .. 0.378) + stepped collar (Z = 0.378 .. 0.428)
    mc.add_beveled_box(
        "plinth_body",
        (2.14, 1.44, 0.338),
        location=(0.0, 0.0, 0.209),
        bevel=0.026,
        segments=2,
        mat=mats["frame"],
        parent=root,
        collection=col,
    )
    mc.add_beveled_box(
        "plinth_skirt_trim",
        (2.20, 1.48, 0.046),
        location=(0.0, 0.0, 0.072),
        bevel=0.010,
        segments=1,
        mat=mats["titanium_dark"],
        parent=root,
        collection=col,
    )
    mc.add_beveled_box(
        "plinth_top_collar",
        (1.98, 1.32, 0.056),
        location=(0.0, 0.0, 0.402),
        bevel=0.014,
        segments=2,
        mat=mats["titanium_dark"],
        parent=root,
        collection=col,
    )

    # Recessed front cable-gland junction panel & copper PG connectors
    mc.add_plate_with_bevel(
        "plinth_front_hatch",
        1.26,
        0.22,
        0.032,
        bevel=0.008,
        segments=1,
        inset_border=0.024,
        inset_depth=0.010,
        location=(0.0, -0.718, 0.225),
        mat=mats["titanium_dark"],
        parent=root,
        collection=col,
    )
    mc.add_bolt_row(
        "plinth_front_bolts_top",
        (-0.56, -0.734, 0.305),
        (0.56, -0.734, 0.305),
        7,
        radius=0.009,
        height=0.008,
        normal=(0.0, -1.0, 0.0),
        mat=mats["titanium"],
        parent=root,
        collection=col,
    )
    mc.add_bolt_row(
        "plinth_front_bolts_bot",
        (-0.56, -0.734, 0.145),
        (0.56, -0.734, 0.145),
        7,
        radius=0.009,
        height=0.008,
        normal=(0.0, -1.0, 0.0),
        mat=mats["titanium"],
        parent=root,
        collection=col,
    )
    # Dual armored copper glands & front horizontal cable jumper
    for side in (-1, 1):
        st = "l" if side < 0 else "r"
        mc.add_cylinder(
            f"plinth_gland_nut_{st}",
            0.034,
            0.030,
            0.044,
            vertices=6,
            location=(side * 0.36, -0.742, 0.225),
            rotation=(math.pi * 0.5, 0.0, 0.0),
            mat=mats["copper"],
            parent=root,
            collection=col,
        )
        mc.add_cylinder(
            f"plinth_gland_cap_{st}",
            0.024,
            0.022,
            0.030,
            vertices=10,
            location=(side * 0.36, -0.768, 0.225),
            rotation=(math.pi * 0.5, 0.0, 0.0),
            mat=mats["rubber"],
            parent=root,
            collection=col,
        )
    # Subtle static gold grounding strip / plaque in center of front plinth hatch
    mc.add_beveled_box(
        "plinth_id_plate",
        (0.32, 0.016, 0.068),
        location=(0.0, -0.732, 0.225),
        bevel=0.004,
        segments=1,
        mat=mats["ceramic_trim"],
        parent=root,
        collection=col,
    )
    mc.add_box(
        "plinth_gold_accent",
        (0.24, 0.010, 0.016),
        location=(0.0, -0.739, 0.225),
        mat=mats["gold"],
        parent=root,
        collection=col,
    )

    # Rear plinth service cover & ventilation louver
    mc.add_louver_panel(
        "plinth_rear_louver",
        0.72,
        0.18,
        depth=0.036,
        slats=4,
        location=(0.0, 0.722, 0.225),
        rotation=(0.0, 0.0, math.pi),
        mat=mats["titanium_dark"],
        frame_mat=mats["frame"],
        parent=root,
        collection=col,
    )
    mc.add_beveled_box(
        "plinth_rear_jbox",
        (0.36, 0.075, 0.20),
        location=(-0.60, 0.742, 0.23),
        bevel=0.010,
        segments=1,
        mat=mats["titanium_dark"],
        parent=root,
        collection=col,
    )
    # Grounding copper busbar along rear right
    mc.add_box(
        "plinth_ground_bus",
        (0.42, 0.022, 0.042),
        location=(0.62, 0.726, 0.16),
        mat=mats["copper"],
        parent=root,
        collection=col,
    )

    # Side heavy tie-down handles on plinth flanks
    for side in (-1, 1):
        st = "l" if side < 0 else "r"
        _add_u_handle(
            f"plinth_side_handle_{st}",
            (side * 1.072, 0.0, 0.225),
            0.46,
            0.056,
            axis="Y",
            out_dir=(float(side), 0.0, 0.0),
            radius=0.014,
            mat=mats["titanium"],
            parent=root,
            collection=col,
        )

    # Front dual ivory impact bumper bollards (align with MODEL_SPEC & MarsOutpostScene)
    for side in (-1, 1):
        st = "l" if side < 0 else "r"
        bx = side * 0.86
        by = -0.735
        mc.add_beveled_box(
            f"bumper_foot_{st}",
            (0.18, 0.12, 0.046),
            location=(bx, by, 0.064),
            bevel=0.008,
            segments=1,
            mat=mats["titanium_dark"],
            parent=root,
            collection=col,
        )
        mc.add_beveled_box(
            f"bumper_post_{st}",
            (0.132, 0.088, 0.36),
            location=(bx, by, 0.266),
            bevel=0.018,
            segments=2,
            mat=mats["ivory"],
            parent=root,
            collection=col,
        )
        mc.add_beveled_box(
            f"bumper_cap_{st}",
            (0.146, 0.100, 0.044),
            location=(bx, by, 0.456),
            bevel=0.012,
            segments=1,
            mat=mats["ceramic_trim"],
            parent=root,
            collection=col,
        )
        mc.add_box(
            f"bumper_stripe_{st}",
            (0.136, 0.092, 0.022),
            location=(bx, by, 0.34),
            mat=mats["frame"],
            parent=root,
            collection=col,
        )


def _build_cabinet_and_roof_cap(root: Any, col: Any, mats: dict[str, Any]) -> None:
    """Explosion-proof relay cabinet body, chamfered corner pilasters, rear doors, and dust roof cap."""
    # Main cabinet hull: Z = 0.422 .. 1.602 (center 1.012), size 1.82 x 1.22 x 1.18
    mc.add_beveled_box(
        "cabinet_body",
        (1.82, 1.22, 1.18),
        location=(0.0, 0.0, 1.012),
        bevel=0.036,
        segments=2,
        mat=mats["titanium"],
        parent=root,
        collection=col,
    )

    # Recessed upper & lower armor band strips around front flanks
    for side in (-1, 1):
        st = "l" if side < 0 else "r"
        mc.add_beveled_box(
            f"cabinet_corner_front_{st}",
            (0.115, 0.115, 1.19),
            location=(side * 0.875, -0.575, 1.012),
            bevel=0.022,
            segments=2,
            mat=mats["titanium_dark"],
            parent=root,
            collection=col,
        )
        mc.add_beveled_box(
            f"cabinet_corner_rear_{st}",
            (0.115, 0.115, 1.19),
            location=(side * 0.875, 0.575, 1.012),
            bevel=0.022,
            segments=1,
            mat=mats["titanium_dark"],
            parent=root,
            collection=col,
        )
        # Side armor backing plates behind radiator banks
        mc.add_beveled_box(
            f"cabinet_side_recess_{st}",
            (0.030, 0.96, 1.02),
            location=(side * 0.916, 0.0, 1.012),
            bevel=0.006,
            segments=1,
            mat=mats["titanium_dark"],
            parent=root,
            collection=col,
        )

    # Upper & lower front horizontal trim ribs framing the screen zone
    mc.add_beveled_box(
        "cabinet_front_top_band",
        (1.66, 0.042, 0.072),
        location=(0.0, -0.612, 1.505),
        bevel=0.010,
        segments=1,
        mat=mats["ivory"],
        parent=root,
        collection=col,
    )
    mc.add_beveled_box(
        "cabinet_front_bot_band",
        (1.66, 0.042, 0.078),
        location=(0.0, -0.612, 0.505),
        bevel=0.010,
        segments=1,
        mat=mats["ivory"],
        parent=root,
        collection=col,
    )
    # Fastener bolt rows on corner pilasters
    for side in (-1, 1):
        st = "l" if side < 0 else "r"
        mc.add_bolt_row(
            f"cabinet_front_pilaster_bolts_{st}",
            (side * 0.875, -0.634, 0.54),
            (side * 0.875, -0.634, 1.48),
            6,
            radius=0.009,
            height=0.008,
            normal=(0.0, -1.0, 0.0),
            mat=mats["ceramic_trim"],
            parent=root,
            collection=col,
        )

    # Rear twin service doors with louvers, hinges, locking latches & copper armored conduits
    for side in (-1, 1):
        st = "l" if side < 0 else "r"
        dx = side * 0.415
        mc.add_plate_with_bevel(
            f"rear_door_{st}",
            0.76,
            0.98,
            0.036,
            bevel=0.010,
            segments=1,
            inset_border=0.038,
            inset_depth=0.012,
            location=(dx, 0.618, 1.012),
            rotation=(0.0, 0.0, math.pi),
            mat=mats["ivory"],
            parent=root,
            collection=col,
        )
        mc.add_louver_panel(
            f"rear_door_louver_{st}",
            0.54,
            0.34,
            depth=0.032,
            slats=7,
            location=(dx, 0.634, 1.19),
            rotation=(0.0, 0.0, math.pi),
            mat=mats["titanium_dark"],
            frame_mat=mats["frame"],
            parent=root,
            collection=col,
        )
        mc.add_louver_panel(
            f"rear_door_louver_low_{st}",
            0.54,
            0.22,
            depth=0.030,
            slats=5,
            location=(dx, 0.634, 0.72),
            rotation=(0.0, 0.0, math.pi),
            mat=mats["titanium_dark"],
            frame_mat=mats["frame"],
            parent=root,
            collection=col,
        )
        # Door hinge barrels on outer edges
        for hz in (0.68, 1.01, 1.34):
            mc.add_cylinder(
                f"rear_hinge_{st}_{int(hz * 100)}",
                0.016,
                0.016,
                0.09,
                vertices=8,
                location=(side * 0.798, 0.632, hz),
                mat=mats["titanium_dark"],
                parent=root,
                collection=col,
            )
        # Cam lock latch handles toward center seam
        mc.add_beveled_box(
            f"rear_latch_base_{st}",
            (0.056, 0.028, 0.14),
            location=(side * 0.105, 0.642, 0.96),
            bevel=0.005,
            segments=1,
            mat=mats["frame"],
            parent=root,
            collection=col,
        )
        mc.add_beveled_box(
            f"rear_latch_lever_{st}",
            (0.022, 0.026, 0.10),
            location=(side * 0.105, 0.660, 0.96),
            bevel=0.004,
            segments=1,
            mat=mats["copper"],
            parent=root,
            collection=col,
        )

    # Rear curved armored cable conduits routed cleanly below/outside door louvers
    mc.add_pipe_curve(
        "rear_power_conduit_copper",
        [
            (-0.62, 0.755, 0.31),
            (-0.76, 0.775, 0.43),
            (-0.82, 0.715, 0.52),
            (-0.80, 0.630, 0.56),
        ],
        radius=0.022,
        radial_segments=8,
        curve_steps=4,
        mat=mats["copper"],
        parent=root,
        collection=col,
    )
    mc.add_pipe_curve(
        "rear_signal_conduit_rubber",
        [
            (-0.50, 0.755, 0.31),
            (-0.64, 0.785, 0.41),
            (-0.74, 0.715, 0.48),
            (-0.74, 0.630, 0.52),
        ],
        radius=0.015,
        radial_segments=8,
        curve_steps=4,
        mat=mats["rubber"],
        parent=root,
        collection=col,
    )

    # Wide-eave ceramic ivory dust roof cap (Z = 1.592 .. 1.716)
    mc.add_beveled_box(
        "roof_cap_lower",
        (1.94, 1.32, 0.088),
        location=(0.0, 0.0, 1.636),
        bevel=0.020,
        segments=2,
        mat=mats["ivory"],
        parent=root,
        collection=col,
    )
    mc.add_beveled_box(
        "roof_cap_upper",
        (1.86, 1.24, 0.044),
        location=(0.0, 0.0, 1.694),
        bevel=0.012,
        segments=1,
        mat=mats["ceramic_trim"],
        parent=root,
        collection=col,
    )
    # Four roof corner crane lifting eyes + bolt trim
    for sx in (-1, 1):
        sxt = "l" if sx < 0 else "r"
        for sy in (-1, 1):
            syt = "f" if sy < 0 else "b"
            _add_u_handle(
                f"roof_lift_eye_{sxt}_{syt}",
                (sx * 0.86, sy * 0.56, 1.714),
                0.085,
                0.048,
                axis="X",
                out_dir=(0.0, 0.0, 1.0),
                radius=0.011,
                mat=mats["titanium_dark"],
                parent=root,
                collection=col,
            )


def _build_side_radiators(root: Any, col: Any, mats: dict[str, Any]) -> None:
    """Thick multi-fin lateral radiator banks with dual vertical copper heatpipes & protective cages."""
    for side in (-1, 1):
        st = "l" if side < 0 else "r"
        x_pipe = side * 0.968
        # Dual vertical copper heatpipe manifolds per side
        for iy, py in enumerate((-0.27, 0.27)):
            mc.add_cylinder(
                f"radiator_heatpipe_{st}_{iy}",
                0.036,
                0.036,
                0.96,
                vertices=12,
                location=(x_pipe, py, 1.012),
                mat=mats["copper"],
                parent=root,
                collection=col,
            )
            # Top & bottom 90-deg feed elbows returning into cabinet wall
            for ez_sign, ez in ((-1, 0.56), (1, 1.464)):
                et = "lo" if ez_sign < 0 else "hi"
                mc.add_pipe_curve(
                    f"radiator_elbow_{st}_{iy}_{et}",
                    [
                        (x_pipe, py, ez),
                        (x_pipe, py, ez + ez_sign * 0.055),
                        (side * 0.905, py, ez + ez_sign * 0.068),
                    ],
                    radius=0.026,
                    radial_segments=8,
                    curve_steps=3,
                    mat=mats["copper"],
                    parent=root,
                    collection=col,
                )
                mc.add_cylinder(
                    f"radiator_flange_{st}_{iy}_{et}",
                    0.046,
                    0.046,
                    0.022,
                    vertices=10,
                    location=(side * 0.916, py, ez + ez_sign * 0.068),
                    rotation=(0.0, math.pi * 0.5, 0.0),
                    mat=mats["titanium_dark"],
                    parent=root,
                    collection=col,
                )

        # Horizontal secondary copper spreader bars tying the two heatpipes
        for iz, sz in enumerate((0.68, 1.012, 1.34)):
            mc.add_cylinder(
                f"radiator_spreader_{st}_{iz}",
                0.018,
                0.018,
                0.56,
                vertices=8,
                location=(side * 0.968, 0.0, sz),
                rotation=(math.pi * 0.5, 0.0, 0.0),
                mat=mats["copper"],
                parent=root,
                collection=col,
            )

        # Merged multi-fin beveled radiator bank (8 fins spanning Z = 0.62..1.404)
        mc.add_radiator_bank(
            f"radiator_fins_{st}",
            fin_count=8,
            fin_size=(0.185, 0.86, 0.032),
            spacing=0.108,
            axis="Z",
            location=(side * 1.022, 0.0, 1.012),
            bevel=0.005,
            mat=mats["frame"],
            parent=root,
            collection=col,
        )

        # Upper/lower frame brackets & outer protective bumper rails (outermost X = ±1.138)
        for z_lbl, bz in (("top", 1.48), ("bot", 0.545)):
            mc.add_beveled_box(
                f"radiator_frame_{st}_{z_lbl}",
                (0.22, 0.92, 0.042),
                location=(side * 1.015, 0.0, bz),
                bevel=0.008,
                segments=1,
                mat=mats["titanium_dark"],
                parent=root,
                collection=col,
            )
        # Vertical outer guard bars preventing collision with fin edges
        for gy in (-0.42, 0.42):
            mc.add_strut(
                f"radiator_guard_{st}_{'f' if gy < 0 else 'b'}",
                (side * 1.125, gy, 0.545),
                (side * 1.125, gy, 1.48),
                0.015,
                vertices=8,
                mat=mats["titanium"],
                parent=root,
                collection=col,
            )


def _build_gateway_screen(root: Any, col: Any, mats: dict[str, Any]) -> None:
    """Front recessed gateway display with glare hood, corner screen empties, and 3 gold anim bars."""
    # Exact MODEL_SPEC screen plane at Y = -0.655, size 1.48 x 0.64, center (0, -0.655, 0.998)
    zc = 0.998
    glass_w = 1.48
    glass_h = 0.64
    y_front = -0.655

    # Obsidian glass flush with Y = -0.655 front surface (thickness 0.032 -> center Y = -0.639)
    mc.add_box(
        "screen_glass_onegate",
        (glass_w, 0.032, glass_h),
        location=(0.0, y_front + 0.016, zc),
        mat=mats["glass"],
        parent=root,
        collection=col,
    )

    # 4-piece recessed bezel framing [-0.74..0.74] x [0.678..1.318] cleanly without occluding glass
    bezel_t = 0.075
    bezel_d = 0.088
    bezel_y = -0.642
    # Top & bottom bezel rails
    mc.add_beveled_box(
        "screen_bezel_top",
        (glass_w + 2.0 * bezel_t, bezel_d, bezel_t),
        location=(0.0, bezel_y, zc + glass_h * 0.5 + bezel_t * 0.5),
        bevel=0.012,
        segments=2,
        mat=mats["frame"],
        parent=root,
        collection=col,
    )
    mc.add_beveled_box(
        "screen_bezel_bot",
        (glass_w + 2.0 * bezel_t, bezel_d, bezel_t),
        location=(0.0, bezel_y, zc - glass_h * 0.5 - bezel_t * 0.5),
        bevel=0.012,
        segments=2,
        mat=mats["frame"],
        parent=root,
        collection=col,
    )
    # Left & right bezel stiles
    for side in (-1, 1):
        st = "l" if side < 0 else "r"
        mc.add_beveled_box(
            f"screen_bezel_side_{st}",
            (bezel_t, bezel_d, glass_h + 0.01),
            location=(side * (glass_w * 0.5 + bezel_t * 0.5), bezel_y, zc),
            bevel=0.012,
            segments=2,
            mat=mats["frame"],
            parent=root,
            collection=col,
        )

    # Inner dark-titanium trim surround
    for side in (-1, 1):
        st = "l" if side < 0 else "r"
        mc.add_box(
            f"screen_bezel_inner_side_{st}",
            (0.016, 0.056, glass_h),
            location=(side * (glass_w * 0.5 + 0.008), -0.656, zc),
            mat=mats["titanium_dark"],
            parent=root,
            collection=col,
        )

    # Tilted glare hood visor + side cheek wings (do not block straight-on glass quad)
    mc.add_beveled_box(
        "screen_hood_visor",
        (1.68, 0.21, 0.044),
        location=(0.0, -0.705, 1.402),
        rotation=(math.radians(8.0), 0.0, 0.0),
        bevel=0.009,
        segments=2,
        mat=mats["titanium"],
        parent=root,
        collection=col,
    )
    for side in (-1, 1):
        st = "l" if side < 0 else "r"
        mc.add_beveled_box(
            f"screen_hood_cheek_{st}",
            (0.036, 0.145, 0.34),
            location=(side * 0.822, -0.688, 1.245),
            bevel=0.008,
            segments=1,
            mat=mats["titanium_dark"],
            parent=root,
            collection=col,
        )
        # Micro gusset bolt trim on bezel corners
        for sz in (0.64, 1.355):
            mc.add_cylinder(
                f"bezel_corner_bolt_{st}_{int(sz * 100)}",
                0.011,
                0.010,
                0.012,
                vertices=6,
                location=(side * 0.778, -0.690, sz),
                rotation=(math.pi * 0.5, 0.0, 0.0),
                mat=mats["titanium"],
                parent=root,
                collection=col,
            )

    # Sub-screen instrumentation strip (small rotary knobs + micro vent grille)
    mc.add_beveled_box(
        "screen_ctrl_strip",
        (1.42, 0.038, 0.068),
        location=(0.0, -0.628, 0.592),
        bevel=0.006,
        segments=1,
        mat=mats["titanium_dark"],
        parent=root,
        collection=col,
    )
    for i, kx in enumerate((-0.56, -0.44, 0.44, 0.56)):
        mc.add_cylinder(
            f"screen_ctrl_knob_{i}",
            0.018,
            0.016,
            0.024,
            vertices=12,
            location=(kx, -0.654, 0.592),
            rotation=(math.pi * 0.5, 0.0, 0.0),
            mat=mats["copper"] if i in (0, 3) else mats["titanium"],
            parent=root,
            collection=col,
        )
    mc.add_bolt_row(
        "screen_ctrl_rivets",
        (-0.30, -0.648, 0.592),
        (0.30, -0.648, 0.592),
        7,
        radius=0.007,
        height=0.006,
        normal=(0.0, -1.0, 0.0),
        mat=mats["ceramic_trim"],
        parent=root,
        collection=col,
    )

    # 3 independently animated gold relay status bars: x = +0.44, 0.0, -0.44
    bar_positions_x = (0.440, 0.000, -0.440)
    for idx, bx in enumerate(bar_positions_x):
        # Dark recessed housing collar directly behind each emissive pulse bar
        mc.add_beveled_box(
            f"relay_bar_housing_{idx}",
            (0.296, 0.016, 0.094),
            location=(bx, -0.652, zc),
            bevel=0.004,
            segments=1,
            mat=mats["frame"],
            parent=root,
            collection=col,
        )
        bar_mat = mc.clone_material(
            mats["gold"],
            f"gold_relay_bar_{idx}",
            emissive_hex="#f4d068",
            emission_strength=1.24,
        )
        mc.add_beveled_box(
            f"anim_relay_bar_{idx}",
            (0.260, 0.036, 0.064),
            location=(bx, -0.665, zc),
            bevel=0.006,
            segments=1,
            mat=bar_mat,
            parent=root,
            collection=col,
            smooth_angle=35.0,
            weighted_normal=False,
        )

    # Exact screen corner Empties (coplanar at Y = -0.655, clockwise from front -Y)
    for corner_name, cx, cz in (
        ("screen_onegate_tl", -0.740, 1.318),
        ("screen_onegate_tr", 0.740, 1.318),
        ("screen_onegate_br", 0.740, 0.678),
        ("screen_onegate_bl", -0.740, 0.678),
    ):
        mc.add_empty(
            corner_name,
            location=(cx, y_front, cz),
            display_size=0.07,
            parent=root,
            collection=col,
        )

    mc.add_empty(
        "glow_onegate_screen",
        location=(0.000, -0.780, zc),
        display_size=0.14,
        parent=root,
        collection=col,
    )


def _build_roof_rf_rack(root: Any, col: Any, mats: dict[str, Any]) -> None:
    """Open RF power-amp service rack, fin stack, copper busbars, and roof cable tray."""
    roof_z = 1.716
    rack_x = -0.36
    rack_y = 0.08

    # Open structural frame chassis (Z = 1.716 .. 1.98)
    mc.add_beveled_box(
        "rf_rack_base",
        (0.86, 0.70, 0.040),
        location=(rack_x, rack_y, roof_z + 0.020),
        bevel=0.008,
        segments=1,
        mat=mats["frame"],
        parent=root,
        collection=col,
    )
    # Recessed dark power amp core module
    mc.add_beveled_box(
        "rf_rack_core",
        (0.74, 0.56, 0.175),
        location=(rack_x, rack_y, roof_z + 0.125),
        bevel=0.012,
        segments=1,
        mat=mats["titanium_dark"],
        parent=root,
        collection=col,
    )
    # Open tubular corner posts + top perimeter rail
    for sx in (-1, 1):
        sxt = "l" if sx < 0 else "r"
        for sy in (-1, 1):
            syt = "f" if sy < 0 else "b"
            px = rack_x + sx * 0.405
            py = rack_y + sy * 0.325
            mc.add_strut(
                f"rf_rack_post_{sxt}_{syt}",
                (px, py, roof_z + 0.036),
                (px, py, roof_z + 0.285),
                0.016,
                vertices=8,
                mat=mats["titanium"],
                parent=root,
                collection=col,
            )
    top_z = roof_z + 0.285
    _add_truss_frame(
        "rf_rack_top_rail",
        [
            (rack_x - 0.405, rack_y - 0.325, top_z),
            (rack_x + 0.405, rack_y - 0.325, top_z),
            (rack_x + 0.405, rack_y + 0.325, top_z),
            (rack_x - 0.405, rack_y + 0.325, top_z),
        ],
        0.014,
        mat=mats["titanium"],
        parent=root,
        collection=col,
    )

    # 6 longitudinal RF amplifier cooling fins inside the open rack
    mc.add_radiator_bank(
        "rf_rack_fins",
        fin_count=6,
        fin_size=(0.048, 0.62, 0.225),
        spacing=0.128,
        axis="X",
        location=(rack_x, rack_y, roof_z + 0.145),
        bevel=0.005,
        mat=mats["titanium"],
        parent=root,
        collection=col,
    )
    # Twin copper busbars running across front/back of fin tops
    for sy in (-1, 1):
        syt = "f" if sy < 0 else "b"
        mc.add_cylinder(
            f"rf_rack_busbar_{syt}",
            0.014,
            0.014,
            0.76,
            vertices=8,
            location=(rack_x, rack_y + sy * 0.22, roof_z + 0.268),
            rotation=(0.0, math.pi * 0.5, 0.0),
            mat=mats["copper"],
            parent=root,
            collection=col,
        )

    # Small auxiliary RF telemetry box on front-left roof corner + whip stub antenna
    mc.add_beveled_box(
        "roof_aux_tlm_box",
        (0.28, 0.22, 0.115),
        location=(-0.72, -0.38, roof_z + 0.058),
        bevel=0.010,
        segments=1,
        mat=mats["ivory"],
        parent=root,
        collection=col,
    )
    mc.add_cylinder(
        "roof_aux_whip_base",
        0.022,
        0.016,
        0.048,
        vertices=10,
        location=(-0.72, -0.38, roof_z + 0.135),
        mat=mats["titanium_dark"],
        parent=root,
        collection=col,
    )
    mc.add_cylinder(
        "roof_aux_whip_rod",
        0.009,
        0.005,
        0.28,
        vertices=8,
        location=(-0.72, -0.38, roof_z + 0.295),
        mat=mats["titanium"],
        parent=root,
        collection=col,
    )

    # Open overhead cable tray linking RF rack (+0.07, +0.20) to tower base (+0.62, +0.28)
    mc.add_beveled_box(
        "roof_cable_tray_bed",
        (0.56, 0.15, 0.024),
        location=(0.30, 0.23, roof_z + 0.026),
        rotation=(0.0, 0.0, math.radians(8.0)),
        bevel=0.004,
        segments=1,
        mat=mats["frame"],
        parent=root,
        collection=col,
    )
    for sy in (-1, 1):
        syt = "f" if sy < 0 else "b"
        mc.add_beveled_box(
            f"roof_cable_tray_lip_{syt}",
            (0.56, 0.018, 0.052),
            location=(0.30, 0.23 + sy * 0.068, roof_z + 0.046),
            rotation=(0.0, 0.0, math.radians(8.0)),
            bevel=0.003,
            segments=1,
            mat=mats["titanium_dark"],
            parent=root,
            collection=col,
        )
    # Dual curved RF coaxial feeder jumpers in copper + rubber jacket
    mc.add_pipe_curve(
        "rf_feed_coax_copper",
        [
            (0.02, 0.20, roof_z + 0.235),
            (0.16, 0.22, roof_z + 0.155),
            (0.28, 0.23, roof_z + 0.062),
            (0.46, 0.26, roof_z + 0.068),
            (0.58, 0.28, roof_z + 0.145),
        ],
        radius=0.018,
        radial_segments=8,
        curve_steps=4,
        mat=mats["copper"],
        parent=root,
        collection=col,
    )
    mc.add_pipe_curve(
        "rf_feed_coax_rubber",
        [
            (0.02, 0.14, roof_z + 0.205),
            (0.18, 0.19, roof_z + 0.115),
            (0.32, 0.24, roof_z + 0.056),
            (0.52, 0.29, roof_z + 0.066),
            (0.60, 0.30, roof_z + 0.140),
        ],
        radius=0.013,
        radial_segments=8,
        curve_steps=4,
        mat=mats["rubber"],
        parent=root,
        collection=col,
    )


def _build_lattice_comm_tower(root: Any, col: Any, mats: dict[str, Any]) -> None:
    """Tall open 4-leg lattice truss tower at (+0.62, +0.28) with guy wires, dipole arrays & gold beacon."""
    tx, ty = 0.620, 0.280
    roof_z = 1.716
    beacon_z = 2.598

    # Octagonal heavy base flange with ring bolts
    mc.add_cylinder(
        "tower_base_plate",
        0.225,
        0.205,
        0.044,
        vertices=8,
        location=(tx, ty, roof_z + 0.022),
        bevel=0.006,
        mat=mats["frame"],
        parent=root,
        collection=col,
    )
    mc.add_cylinder(
        "tower_base_collar",
        0.135,
        0.115,
        0.072,
        vertices=8,
        location=(tx, ty, roof_z + 0.078),
        bevel=0.006,
        mat=mats["titanium_dark"],
        parent=root,
        collection=col,
    )
    _add_ring_bolts(
        "tower_base_bolts",
        (tx, ty, roof_z + 0.044),
        0.175,
        8,
        bolt_radius=0.010,
        bolt_height=0.010,
        mat=mats["titanium"],
        parent=root,
        collection=col,
    )

    # Central tapered ivory waveguide core mast
    mc.add_cylinder(
        "tower_core_mast",
        0.048,
        0.026,
        0.78,
        vertices=12,
        location=(tx, ty, roof_z + 0.44),
        mat=mats["ivory"],
        parent=root,
        collection=col,
    )
    mc.add_cylinder(
        "tower_mid_collar",
        0.056,
        0.056,
        0.036,
        vertices=12,
        location=(tx, ty, 2.16),
        mat=mats["copper"],
        parent=root,
        collection=col,
    )

    # 4-leg tapered open lattice truss tower from Z = 1.756 to Z = 2.496
    levels = [
        (1.756, 0.148),
        (1.946, 0.126),
        (2.136, 0.104),
        (2.326, 0.082),
        (2.496, 0.064),
    ]

    def _level_corners(z_val: float, half_w: float) -> list[tuple[float, float, float]]:
        return [
            (tx - half_w, ty - half_w, z_val),
            (tx + half_w, ty - half_w, z_val),
            (tx + half_w, ty + half_w, z_val),
            (tx - half_w, ty + half_w, z_val),
        ]

    # 4 continuous tapered corner legs
    c_bot = _level_corners(*levels[0])
    c_top = _level_corners(*levels[-1])
    for i in range(4):
        mc.add_strut(
            f"tower_leg_{i}",
            c_bot[i],
            c_top[i],
            0.015,
            0.011,
            vertices=8,
            mat=mats["titanium"],
            parent=root,
            collection=col,
        )

    # Horizontal truss rings & alternating diagonal cross-bracing per bay
    for b_idx in range(len(levels) - 1):
        za, ha = levels[b_idx]
        zb, hb = levels[b_idx + 1]
        ca = _level_corners(za, ha)
        cb = _level_corners(zb, hb)
        if b_idx > 0:
            _add_truss_frame(
                f"tower_ring_{b_idx}",
                ca,
                0.009,
                mat=mats["titanium_dark"],
                parent=root,
                collection=col,
            )
        for face_i in range(4):
            fn = (face_i + 1) % 4
            # X-bracing on lower two bays, single alternating chevron on upper two for crisp readability
            mc.add_strut(
                f"tower_diag_a_{b_idx}_{face_i}",
                ca[face_i],
                cb[fn],
                0.0065,
                vertices=6,
                mat=mats["titanium_dark"],
                parent=root,
                collection=col,
            )
            if b_idx < 2:
                mc.add_strut(
                    f"tower_diag_b_{b_idx}_{face_i}",
                    ca[fn],
                    cb[face_i],
                    0.0065,
                    vertices=6,
                    mat=mats["titanium_dark"],
                    parent=root,
                    collection=col,
                )

    _add_truss_frame(
        "tower_ring_top",
        c_top,
        0.010,
        mat=mats["titanium"],
        parent=root,
        collection=col,
    )

    # 4 anchored copper guy wires with turnbuckle tensioners seated clear of roof lifting eyes
    guy_anchors = [
        ("fl", (0.24, -0.18, roof_z + 0.018), (tx - 0.088, ty - 0.088, 2.24)),
        ("fr", (0.86, -0.18, roof_z + 0.018), (tx + 0.088, ty - 0.088, 2.24)),
        ("bl", (0.22, 0.54, roof_z + 0.018), (tx - 0.082, ty + 0.082, 2.30)),
        ("br", (0.80, 0.48, roof_z + 0.018), (tx + 0.082, ty + 0.082, 2.30)),
    ]
    for g_label, p_roof, p_mast in guy_anchors:
        # Roof anchor padeye tab
        mc.add_beveled_box(
            f"tower_guy_eye_{g_label}",
            (0.056, 0.044, 0.036),
            location=(p_roof[0], p_roof[1], roof_z + 0.018),
            bevel=0.005,
            segments=1,
            mat=mats["titanium_dark"],
            parent=root,
            collection=col,
        )
        mc.add_strut(
            f"tower_guy_wire_{g_label}",
            p_roof,
            p_mast,
            0.0085,
            vertices=8,
            mat=mats["copper"],
            parent=root,
            collection=col,
        )
        # Turnbuckle sleeve near lower third
        t = 0.28
        tb_a = tuple(p_roof[k] + (p_mast[k] - p_roof[k]) * (t - 0.06) for k in range(3))
        tb_b = tuple(p_roof[k] + (p_mast[k] - p_roof[k]) * (t + 0.06) for k in range(3))
        mc.add_strut(
            f"tower_turnbuckle_{g_label}",
            tb_a,
            tb_b,
            0.016,
            vertices=8,
            mat=mats["titanium_dark"],
            parent=root,
            collection=col,
        )

    # Dual-tier dipole / phased-array crossarms with ceramic insulators & vertical elements
    tiers = [
        ("low", 2.240, 0.440, 0.220),
        ("high", 2.400, 0.300, 0.160),
    ]
    for t_name, tz, span_x, span_y in tiers:
        # Central clamping hub
        mc.add_cylinder(
            f"dipole_hub_{t_name}",
            0.056,
            0.056,
            0.040,
            vertices=8,
            location=(tx, ty, tz),
            mat=mats["frame"],
            parent=root,
            collection=col,
        )
        # Primary X-axis dipole boom + end reflector rods
        mc.add_cylinder(
            f"dipole_boom_x_{t_name}",
            0.012,
            0.012,
            span_x,
            vertices=8,
            location=(tx, ty, tz),
            rotation=(0.0, math.pi * 0.5, 0.0),
            mat=mats["titanium"],
            parent=root,
            collection=col,
        )
        for sx in (-1, 1):
            sxt = "l" if sx < 0 else "r"
            ex = tx + sx * (span_x * 0.5)
            mc.add_cylinder(
                f"dipole_insulator_x_{t_name}_{sxt}",
                0.018,
                0.018,
                0.024,
                vertices=8,
                location=(tx + sx * (span_x * 0.34), ty, tz),
                rotation=(0.0, math.pi * 0.5, 0.0),
                mat=mats["ceramic_trim"],
                parent=root,
                collection=col,
            )
            mc.add_cylinder(
                f"dipole_element_x_{t_name}_{sxt}",
                0.008,
                0.006,
                0.155 if t_name == "low" else 0.115,
                vertices=6,
                location=(ex, ty, tz),
                mat=mats["copper"],
                parent=root,
                collection=col,
            )
        # Secondary Y-axis cross-arm
        mc.add_cylinder(
            f"dipole_boom_y_{t_name}",
            0.010,
            0.010,
            span_y,
            vertices=6,
            location=(tx, ty, tz),
            rotation=(math.pi * 0.5, 0.0, 0.0),
            mat=mats["titanium"],
            parent=root,
            collection=col,
        )
        for sy in (-1, 1):
            syt = "f" if sy < 0 else "b"
            mc.add_cylinder(
                f"dipole_element_y_{t_name}_{syt}",
                0.0065,
                0.0055,
                0.105 if t_name == "low" else 0.082,
                vertices=6,
                location=(tx, ty + sy * (span_y * 0.5), tz),
                mat=mats["titanium_dark"],
                parent=root,
                collection=col,
            )

    # Top beacon platform, protective cage, gold beacon sphere, and lightning rod (max Z <= 2.74)
    mc.add_cylinder(
        "tower_beacon_platform",
        0.108,
        0.098,
        0.032,
        vertices=12,
        location=(tx, ty, 2.512),
        bevel=0.004,
        mat=mats["titanium_dark"],
        parent=root,
        collection=col,
    )
    mc.add_cylinder(
        "tower_beacon_neck",
        0.044,
        0.038,
        0.042,
        vertices=12,
        location=(tx, ty, 2.546),
        mat=mats["frame"],
        parent=root,
        collection=col,
    )
    beacon_mat = mc.clone_material(
        mats["gold"],
        "gold_relay_beacon",
        emissive_hex="#f4d068",
        emission_strength=1.28,
    )
    mc.add_dome(
        "relay_beacon_dome",
        radius=0.068,
        segments=18,
        rings=10,
        hemisphere=False,
        location=(tx, ty, beacon_z),
        mat=beacon_mat,
        parent=root,
        collection=col,
    )
    # Protective beacon cage ring + 4 vertical guard bars
    mc.add_torus(
        "beacon_cage_ring_mid",
        major_radius=0.102,
        minor_radius=0.007,
        major_segments=18,
        minor_segments=6,
        location=(tx, ty, beacon_z + 0.004),
        mat=mats["titanium"],
        parent=root,
        collection=col,
    )
    mc.add_torus(
        "beacon_cage_ring_top",
        major_radius=0.068,
        minor_radius=0.006,
        major_segments=16,
        minor_segments=6,
        location=(tx, ty, beacon_z + 0.068),
        mat=mats["titanium_dark"],
        parent=root,
        collection=col,
    )
    for ci in range(4):
        ang = math.radians(45.0 + 90.0 * ci)
        rx, ry = math.cos(ang), math.sin(ang)
        mc.add_strut(
            f"beacon_cage_bar_low_{ci}",
            (tx + rx * 0.092, ty + ry * 0.092, 2.526),
            (tx + rx * 0.102, ty + ry * 0.102, beacon_z + 0.004),
            0.006,
            vertices=6,
            mat=mats["titanium_dark"],
            parent=root,
            collection=col,
        )
        mc.add_strut(
            f"beacon_cage_bar_high_{ci}",
            (tx + rx * 0.102, ty + ry * 0.102, beacon_z + 0.004),
            (tx + rx * 0.068, ty + ry * 0.068, beacon_z + 0.068),
            0.0055,
            vertices=6,
            mat=mats["titanium_dark"],
            parent=root,
            collection=col,
        )

    # Short lightning arrester tip (top = 2.725 <= 2.74 envelope limit)
    mc.add_cylinder(
        "tower_lightning_rod",
        0.008,
        0.003,
        0.068,
        vertices=8,
        location=(tx, ty, 2.691),
        mat=mats["copper"],
        parent=root,
        collection=col,
    )

    # Canonical beacon socket Empty centered on beacon sphere
    mc.add_empty(
        "socket_relay_beacon",
        location=(tx, ty, beacon_z),
        display_size=0.10,
        parent=root,
        collection=col,
    )


def build_onegate(
    export_path: str | Path | None = None,
    add_preview: bool = False,
) -> dict[str, Any]:
    """Build OneGate (CH-02) in a clean Blender scene, validate, and export GLB.

    Args:
        export_path: Destination .glb path. Defaults to ``public/models/mars/onegate.glb``.
            Pass ``""`` (empty string) to skip writing a file while still running validation.
        add_preview: If True, add isolated Martian twilight lights/camera in ``_Preview``.
    """
    mc.clear_scene()
    col = mc.ensure_collection("OneGate")
    mats = mc.get_materials()

    root = mc.add_empty(
        f"station_{STATION_ID}",
        location=(0.0, 0.0, 0.0),
        display_size=0.25,
        collection=col,
    )
    mc.add_empty(
        f"anchor_{STATION_ID}",
        location=(0.000, 0.000, 1.968),
        display_size=0.16,
        parent=root,
        collection=col,
    )

    _build_base_plinth(root, col, mats)
    _build_cabinet_and_roof_cap(root, col, mats)
    _build_side_radiators(root, col, mats)
    _build_gateway_screen(root, col, mats)
    _build_roof_rf_rack(root, col, mats)
    _build_lattice_comm_tower(root, col, mats)

    if add_preview:
        mc.add_mars_preview_rig(
            target=(0.0, 0.0, 1.25),
            camera_loc=(2.8, -4.6, 2.35),
            pad_radius=mc.STATION_PAD_RADII[STATION_ID],
        )

    report = mc.validate_station(
        STATION_ID,
        expected_names=("glow_onegate_screen",),
        root_obj=root,
        min_triangles=5000,
        max_triangles=16000,
    )
    assert report["ok"], f"OneGate validation failed: {report['errors']}"

    export_info: dict[str, Any] | None = None
    target_path = DEFAULT_EXPORT_PATH if export_path is None else export_path
    if target_path:
        export_info = mc.export_glb(target_path, root_obj=root)

    return {"root": root, "report": report, "export": export_info}


if __name__ == "__main__":
    raw_args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else sys.argv[1:]
    preview_flag = "--preview" in raw_args
    out_arg: str | Path | None = None
    for idx, tok in enumerate(raw_args):
        if tok == "--output" and idx + 1 < len(raw_args):
            out_arg = raw_args[idx + 1]
        elif tok == "--no-export":
            out_arg = ""
    build_onegate(export_path=out_arg, add_preview=preview_flag)
