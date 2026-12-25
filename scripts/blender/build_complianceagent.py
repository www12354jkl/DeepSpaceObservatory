"""Build script for ComplianceAgent (CH-03 cyan evidence analysis lab) — Blender 5.3.1.

Target export: public/models/mars/complianceagent.glb
Spec reference: scripts/blender/MODEL_SPEC.md (Section 4.4)
Coordinate contract:
  - Blender Z-up; front faces Blender -Y (Three.js +Z).
  - Lowest footpads rest flush at Blender Z = 0.000 (Three.js mounts at y = PAD_DECK_Y = 0.082).
  - Required nodes: station_complianceagent, anchor_complianceagent,
    screen_complianceagent_tl/tr/br/bl, anim_lab_bar_0..2, anim_lab_beacon,
    socket_airlock_pip (plus optional glow_complianceagent_screen/beacon).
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

STATION_ID = "complianceagent"
PROJECT_ROOT = _SCRIPT_DIR.parent.parent
DEFAULT_EXPORT_PATH = PROJECT_ROOT / "public" / "models" / "mars" / "complianceagent.glb"


def _add_ring_bolts(
    name: str,
    center: tuple[float, float, float],
    ring_radius: float,
    count: int,
    *,
    normal_axis: str = "Z",
    normal_sign: float = 1.0,
    bolt_radius: float = 0.009,
    bolt_height: float = 0.008,
    sides: int = 6,
    mat: Any,
    parent: Any,
    collection: Any,
) -> Any:
    """Create a merged bolt ring around center, facing +Z/-Z or +Y/-Y."""
    import bpy  # type: ignore[import-not-found]
    import bmesh  # type: ignore[import-not-found]
    from mathutils import Matrix  # type: ignore[import-not-found]

    cx, cy, cz = center
    rot = Matrix.Identity(4)
    if normal_axis == "Y":
        rot = Matrix.Rotation(-math.pi * 0.5 * normal_sign, 4, "X")
    elif normal_axis == "X":
        rot = Matrix.Rotation(math.pi * 0.5 * normal_sign, 4, "Y")

    bm = bmesh.new()
    for i in range(max(3, count)):
        ang = (2.0 * math.pi * i) / float(count)
        ca, sa = math.cos(ang), math.sin(ang)
        if normal_axis == "Z":
            px = cx + ring_radius * ca
            py = cy + ring_radius * sa
            pz = cz + normal_sign * bolt_height * 0.5
        elif normal_axis == "Y":
            px = cx + ring_radius * ca
            py = cy + normal_sign * bolt_height * 0.5
            pz = cz + ring_radius * sa
        else:
            px = cx + normal_sign * bolt_height * 0.5
            py = cy + ring_radius * ca
            pz = cz + ring_radius * sa
        xform = Matrix.Translation((px, py, pz)) @ rot
        bmesh.ops.create_cone(
            bm,
            cap_ends=True,
            cap_tris=False,
            segments=max(4, sides),
            radius1=bolt_radius,
            radius2=bolt_radius * 0.9,
            depth=bolt_height,
            matrix=xform,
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


def _add_u_handle(
    name: str,
    center: tuple[float, float, float],
    span: float,
    projection: float,
    *,
    axis: str = "X",
    out_dir: tuple[float, float, float] = (0.0, -1.0, 0.0),
    radius: float = 0.011,
    mat: Any,
    parent: Any,
    collection: Any,
) -> Any:
    """Create a bent tubular grab/lifting handle."""
    cx, cy, cz = center
    dx, dy, dz = out_dir
    half = span * 0.5
    if axis == "X":
        pts = [
            (cx - half, cy, cz),
            (cx - half + dx * projection, cy + dy * projection, cz + dz * projection),
            (cx + half + dx * projection, cy + dy * projection, cz + dz * projection),
            (cx + half, cy, cz),
        ]
    elif axis == "Y":
        pts = [
            (cx, cy - half, cz),
            (cx + dx * projection, cy - half + dy * projection, cz + dz * projection),
            (cx + dx * projection, cy + half + dy * projection, cz + dz * projection),
            (cx, cy + half, cz),
        ]
    else:
        pts = [
            (cx, cy, cz - half),
            (cx + dx * projection, cy + dy * projection, cz - half + dz * projection),
            (cx + dx * projection, cy + dy * projection, cz + half + dz * projection),
            (cx, cy, cz + half),
        ]
    return mc.add_pipe_curve(
        name,
        pts,
        radius=radius,
        radial_segments=8,
        curve_steps=4,
        smooth_curve=False,
        mat=mat,
        parent=parent,
        collection=collection,
    )


def _build_pressurized_hull(root: Any, col: Any, mats: dict[str, Any]) -> None:
    """Rounded pressurized lab module, shock-mount feet (Z = 0.000), external rib rings, and roof crown."""
    # 6 anti-vibration rubber shock feet strictly flush at Z = 0.000 (height 0.038 -> center 0.019)
    for ix, fx in enumerate((-1.14, 0.0, 1.14)):
        for iy, fy in enumerate((-0.56, 0.56)):
            mc.add_beveled_box(
                f"lab_footpad_{ix}_{iy}",
                (0.28, 0.24, 0.038),
                location=(fx, fy, 0.019),
                bevel=0.008,
                segments=1,
                mat=mats["rubber"],
                parent=root,
                collection=col,
            )
            mc.add_beveled_box(
                f"lab_foot_damper_{ix}_{iy}",
                (0.22, 0.18, 0.034),
                location=(fx, fy, 0.055),
                bevel=0.006,
                segments=1,
                mat=mats["titanium_dark"],
                parent=root,
                collection=col,
            )

    # Heavy beveled chassis frame base (Z = 0.038 .. 0.188)
    mc.add_beveled_box(
        "lab_base_frame",
        (2.76, 1.44, 0.146),
        location=(0.0, 0.0, 0.115),
        bevel=0.022,
        segments=2,
        mat=mats["frame"],
        parent=root,
        collection=col,
    )
    mc.add_beveled_box(
        "lab_base_skirt",
        (2.70, 1.38, 0.036),
        location=(0.0, 0.0, 0.200),
        bevel=0.008,
        segments=1,
        mat=mats["titanium_dark"],
        parent=root,
        collection=col,
    )
    # Side anchor bolts along base frame front lip
    mc.add_bolt_row(
        "lab_base_front_bolts",
        (-1.26, -0.722, 0.115),
        (0.32, -0.722, 0.115),
        9,
        radius=0.009,
        height=0.008,
        normal=(0.0, -1.0, 0.0),
        mat=mats["titanium"],
        parent=root,
        collection=col,
    )

    # Rounded pressurized ivory ceramic hull (Z = 0.195 .. 1.695, center 0.945)
    mc.add_beveled_box(
        "lab_hull_core",
        (2.66, 1.32, 1.50),
        location=(0.0, 0.0, 0.945),
        bevel=0.068,
        segments=3,
        mat=mats["ivory"],
        parent=root,
        collection=col,
    )
    # Subtle side/front panel seam bands wrapping the left wall
    mc.add_plate_with_bevel(
        "lab_left_armor_panel",
        0.96,
        1.04,
        0.032,
        bevel=0.010,
        segments=2,
        inset_border=0.036,
        inset_depth=0.010,
        location=(-1.342, 0.0, 0.95),
        rotation=(0.0, 0.0, -math.pi * 0.5),
        mat=mats["ceramic_trim"],
        parent=root,
        collection=col,
    )
    mc.add_louver_panel(
        "lab_left_vent",
        0.52,
        0.30,
        depth=0.032,
        slats=6,
        location=(-1.356, 0.0, 0.72),
        rotation=(0.0, 0.0, -math.pi * 0.5),
        mat=mats["titanium_dark"],
        frame_mat=mats["frame"],
        parent=root,
        collection=col,
    )
    _add_u_handle(
        "lab_left_grab_handle",
        (-1.362, -0.22, 1.24),
        0.30,
        0.048,
        axis="Z",
        out_dir=(-1.0, 0.0, 0.0),
        radius=0.011,
        mat=mats["copper"],
        parent=root,
        collection=col,
    )
    # Sample intake port on left wall
    mc.add_cylinder(
        "lab_left_sample_port",
        0.072,
        0.064,
        0.056,
        vertices=14,
        location=(-1.358, 0.28, 1.18),
        rotation=(0.0, -math.pi * 0.5, 0.0),
        bevel=0.008,
        mat=mats["titanium_dark"],
        parent=root,
        collection=col,
    )
    mc.add_cylinder(
        "lab_left_sample_cap",
        0.042,
        0.042,
        0.022,
        vertices=12,
        location=(-1.388, 0.28, 1.18),
        rotation=(0.0, -math.pi * 0.5, 0.0),
        mat=mats["copper"],
        parent=root,
        collection=col,
    )

    # 3 External structural titanium rib rings (front + rear + top collar straps) at x = -1.29, +0.46, +1.28
    for idx, rx in enumerate((-1.29, 0.46, 1.28)):
        # Front vertical rib
        mc.add_beveled_box(
            f"lab_rib_front_{idx}",
            (0.088, 0.094, 1.52),
            location=(rx, -0.668, 0.945),
            bevel=0.016,
            segments=2,
            mat=mats["titanium"],
            parent=root,
            collection=col,
        )
        # Rear vertical rib
        mc.add_beveled_box(
            f"lab_rib_rear_{idx}",
            (0.088, 0.094, 1.52),
            location=(rx, 0.668, 0.945),
            bevel=0.016,
            segments=2,
            mat=mats["titanium"],
            parent=root,
            collection=col,
        )
        # Lower tie strap wrapping underside of rib
        mc.add_beveled_box(
            f"lab_rib_bot_gusset_{idx}",
            (0.112, 0.122, 0.12),
            location=(rx, -0.678, 0.24),
            bevel=0.012,
            segments=1,
            mat=mats["titanium_dark"],
            parent=root,
            collection=col,
        )
        mc.add_bolt_row(
            f"lab_rib_bolts_{idx}",
            (rx, -0.716, 0.36),
            (rx, -0.716, 1.52),
            7,
            radius=0.0085,
            height=0.007,
            normal=(0.0, -1.0, 0.0),
            mat=mats["titanium_dark"],
            parent=root,
            collection=col,
        )

    # Rear facade detail: twin panel bays, louvers, umbilical conduits & auxiliary junction box
    for side in (-1, 1):
        st = "l" if side < 0 else "r"
        mc.add_plate_with_bevel(
            f"lab_rear_panel_{st}",
            0.78,
            1.14,
            0.032,
            bevel=0.010,
            segments=1,
            inset_border=0.035,
            inset_depth=0.010,
            location=(side * 0.80, 0.668, 0.95),
            rotation=(0.0, 0.0, math.pi),
            mat=mats["ceramic_trim"],
            parent=root,
            collection=col,
        )
        mc.add_louver_panel(
            f"lab_rear_louver_{st}",
            0.54,
            0.36,
            depth=0.032,
            slats=7,
            location=(side * 0.80, 0.684, 1.18),
            rotation=(0.0, 0.0, math.pi),
            mat=mats["titanium_dark"],
            frame_mat=mats["frame"],
            parent=root,
            collection=col,
        )
    # Center rear service hatch & copper coolant loop
    mc.add_plate_with_bevel(
        "lab_rear_center_panel",
        0.64,
        0.86,
        0.036,
        bevel=0.010,
        segments=2,
        inset_border=0.03,
        inset_depth=0.010,
        location=(-0.02, 0.668, 0.96),
        rotation=(0.0, 0.0, math.pi),
        mat=mats["titanium_dark"],
        parent=root,
        collection=col,
    )
    mc.add_pipe_curve(
        "lab_rear_coolant_pipe",
        [
            (-0.22, 0.692, 0.42),
            (-0.22, 0.752, 0.56),
            (-0.22, 0.752, 1.24),
            (0.18, 0.752, 1.24),
            (0.18, 0.692, 1.16),
        ],
        radius=0.020,
        radial_segments=8,
        curve_steps=4,
        mat=mats["copper"],
        parent=root,
        collection=col,
    )
    # Rear ground-side equipment box
    mc.add_beveled_box(
        "lab_rear_jbox",
        (0.46, 0.11, 0.28),
        location=(0.18, 0.735, 0.36),
        bevel=0.014,
        segments=1,
        mat=mats["frame"],
        parent=root,
        collection=col,
    )

    # Heavy titanium roof eaves crown plate (Z = 1.638 .. 1.802, center 1.720)
    mc.add_beveled_box(
        "lab_roof_crown",
        (2.78, 1.46, 0.156),
        location=(0.0, 0.0, 1.720),
        bevel=0.034,
        segments=2,
        mat=mats["titanium"],
        parent=root,
        collection=col,
    )
    mc.add_beveled_box(
        "lab_roof_trim_cap",
        (2.62, 1.32, 0.036),
        location=(0.0, 0.0, 1.798),
        bevel=0.010,
        segments=1,
        mat=mats["titanium_dark"],
        parent=root,
        collection=col,
    )
    # Roof corner lifting eyes
    for sx in (-1, 1):
        sxt = "l" if sx < 0 else "r"
        for sy in (-1, 1):
            syt = "f" if sy < 0 else "b"
            _add_u_handle(
                f"lab_roof_lift_{sxt}_{syt}",
                (sx * 1.22, sy * 0.56, 1.798),
                0.095,
                0.052,
                axis="X",
                out_dir=(0.0, 0.0, 1.0),
                radius=0.011,
                mat=mats["frame"],
                parent=root,
                collection=col,
            )
    # Circular top maintenance hatch with ring bolts
    mc.add_cylinder(
        "lab_roof_hatch",
        0.165,
        0.155,
        0.044,
        vertices=18,
        location=(0.12, -0.34, 1.828),
        bevel=0.008,
        mat=mats["ivory"],
        parent=root,
        collection=col,
    )
    _add_ring_bolts(
        "lab_roof_hatch_bolts",
        (0.12, -0.34, 1.850),
        0.128,
        8,
        bolt_radius=0.008,
        bolt_height=0.007,
        mat=mats["titanium_dark"],
        parent=root,
        collection=col,
    )
    # Front roof rib cap markers linking vertical ribs
    for idx, rx in enumerate((-1.29, 0.46, 1.28)):
        mc.add_beveled_box(
            f"lab_rib_top_cap_{idx}",
            (0.112, 0.140, 0.072),
            location=(rx, -0.662, 1.720),
            bevel=0.012,
            segments=1,
            mat=mats["titanium_dark"],
            parent=root,
            collection=col,
        )


def _build_analysis_viewport(root: Any, col: Any, mats: dict[str, Any]) -> None:
    """Wide recessed cyan analysis viewport, glare hood, copper coolant manifold, and 3 anim bars."""
    cx = -0.340
    zc = 0.978
    y_front = -0.695
    glass_w = 1.480
    glass_h = 0.700

    # Obsidian glass panel flush at Y = -0.695 (thickness 0.032 -> center Y = -0.679)
    mc.add_box(
        "screen_glass_complianceagent",
        (glass_w, 0.032, glass_h),
        location=(cx, y_front + 0.016, zc),
        mat=mats["glass"],
        parent=root,
        collection=col,
    )

    # 4-piece recessed bezel framing [-1.08..0.40] x [0.628..1.328] cleanly
    bt = 0.074
    bd = 0.092
    by = -0.678
    mc.add_beveled_box(
        "viewport_bezel_top",
        (glass_w + 2.0 * bt, bd, bt),
        location=(cx, by, zc + glass_h * 0.5 + bt * 0.5),
        bevel=0.012,
        segments=2,
        mat=mats["frame"],
        parent=root,
        collection=col,
    )
    mc.add_beveled_box(
        "viewport_bezel_bot",
        (glass_w + 2.0 * bt, bd, bt),
        location=(cx, by, zc - glass_h * 0.5 - bt * 0.5),
        bevel=0.012,
        segments=2,
        mat=mats["frame"],
        parent=root,
        collection=col,
    )
    for side in (-1, 1):
        st = "l" if side < 0 else "r"
        mc.add_beveled_box(
            f"viewport_bezel_side_{st}",
            (bt, bd, glass_h + 0.012),
            location=(cx + side * (glass_w * 0.5 + bt * 0.5), by, zc),
            bevel=0.012,
            segments=2,
            mat=mats["frame"],
            parent=root,
            collection=col,
        )

    # Angled anti-glare hood visor & slender cheek wings
    mc.add_beveled_box(
        "viewport_hood_visor",
        (1.68, 0.21, 0.048),
        location=(cx, -0.735, 1.418),
        rotation=(math.radians(7.0), 0.0, 0.0),
        bevel=0.010,
        segments=2,
        mat=mats["titanium"],
        parent=root,
        collection=col,
    )
    for side in (-1, 1):
        st = "l" if side < 0 else "r"
        mc.add_beveled_box(
            f"viewport_hood_cheek_{st}",
            (0.036, 0.140, 0.36),
            location=(cx + side * 0.822, -0.715, 1.248),
            bevel=0.008,
            segments=1,
            mat=mats["titanium_dark"],
            parent=root,
            collection=col,
        )
    mc.add_bolt_row(
        "viewport_hood_bolts",
        (-1.02, -0.838, 1.404),
        (0.34, -0.838, 1.404),
        8,
        radius=0.008,
        height=0.007,
        normal=(0.0, -1.0, 0.0),
        mat=mats["titanium_dark"],
        parent=root,
        collection=col,
    )

    # Lower copper cooling manifold bus + dual pipe return elbows + mounting clamps (Z = 0.378)
    mc.add_beveled_box(
        "viewport_copper_manifold_plate",
        (1.52, 0.046, 0.088),
        location=(-0.37, -0.678, 0.378),
        bevel=0.008,
        segments=1,
        mat=mats["copper"],
        parent=root,
        collection=col,
    )
    mc.add_pipe_curve(
        "viewport_coolant_tube_main",
        [
            (-1.12, -0.668, 0.422),
            (-1.12, -0.718, 0.422),
            (0.36, -0.718, 0.422),
            (0.36, -0.668, 0.422),
        ],
        radius=0.017,
        radial_segments=8,
        curve_steps=4,
        mat=mats["copper"],
        parent=root,
        collection=col,
    )
    for ci, kx in enumerate((-0.90, -0.50, -0.10, 0.24)):
        mc.add_beveled_box(
            f"viewport_coolant_clamp_{ci}",
            (0.044, 0.056, 0.064),
            location=(kx, -0.708, 0.415),
            bevel=0.005,
            segments=1,
            mat=mats["titanium_dark"],
            parent=root,
            collection=col,
        )

    # 3 independently animated cyan analysis waveform bars (decreasing widths from top to bottom)
    bar_specs = [
        (0, 0.920, 1.158),
        (1, 0.750, 0.988),
        (2, 0.580, 0.818),
    ]
    for idx, width, bz in bar_specs:
        bar_mat = mc.clone_material(
            mats["cyan"],
            f"cyan_lab_bar_{idx}",
            emissive_hex="#7ee8f2",
            emission_strength=1.24,
        )
        mc.add_beveled_box(
            f"anim_lab_bar_{idx}",
            (width, 0.028, 0.034),
            location=(-0.410, -0.704, bz),
            bevel=0.005,
            segments=1,
            mat=bar_mat,
            parent=root,
            collection=col,
            smooth_angle=35.0,
            weighted_normal=False,
        )

    # Exact screen corner Empties (coplanar at Y = -0.695, clockwise from front -Y)
    for corner_name, px, pz in (
        ("screen_complianceagent_tl", -1.080, 1.328),
        ("screen_complianceagent_tr", 0.400, 1.328),
        ("screen_complianceagent_br", 0.400, 0.628),
        ("screen_complianceagent_bl", -1.080, 0.628),
    ):
        mc.add_empty(
            corner_name,
            location=(px, y_front, pz),
            display_size=0.07,
            parent=root,
            collection=col,
        )

    mc.add_empty(
        "glow_complianceagent_screen",
        location=(cx, -0.820, zc),
        display_size=0.14,
        parent=root,
        collection=col,
    )


def _build_airlock_and_steps(root: Any, col: Any, mats: dict[str, Any]) -> None:
    """Right pressurized airlock door, porthole, handwheel, status pip, and grated anti-slip steps."""
    ax = 0.840
    # Multi-layer beveled outer door frame (Z = 0.16 .. 1.24)
    mc.add_beveled_box(
        "airlock_frame_outer",
        (0.60, 0.070, 1.08),
        location=(ax, -0.665, 0.700),
        bevel=0.018,
        segments=2,
        mat=mats["frame"],
        parent=root,
        collection=col,
    )
    # Recessed thick pressurized hatch leaf
    mc.add_beveled_box(
        "airlock_door_leaf",
        (0.46, 0.056, 0.94),
        location=(ax, -0.692, 0.700),
        bevel=0.022,
        segments=2,
        mat=mats["titanium"],
        parent=root,
        collection=col,
    )
    # Inner chamfered rubber seal lip visible along the recessed door perimeter
    mc.add_beveled_box(
        "airlock_seal_band",
        (0.50, 0.022, 0.98),
        location=(ax, -0.702, 0.700),
        bevel=0.012,
        segments=1,
        mat=mats["rubber"],
        parent=root,
        collection=col,
    )

    # Upper rounded armored porthole window shifted slightly right to stay clear of status pip
    px_port = ax + 0.035
    mc.add_beveled_box(
        "airlock_porthole_frame",
        (0.24, 0.036, 0.23),
        location=(px_port, -0.718, 0.905),
        bevel=0.022,
        segments=2,
        mat=mats["titanium_dark"],
        parent=root,
        collection=col,
    )
    mc.add_beveled_box(
        "airlock_porthole_glass",
        (0.18, 0.024, 0.17),
        location=(px_port, -0.728, 0.905),
        bevel=0.016,
        segments=2,
        mat=mats["glass"],
        parent=root,
        collection=col,
    )

    # Mechanical dogging locking handwheel (torus rim + 3 spokes + hub)
    wx, wy, wz = ax - 0.055, -0.752, 0.565
    mc.add_cylinder(
        "airlock_wheel_shaft",
        0.028,
        0.024,
        0.048,
        vertices=12,
        location=(wx, -0.730, wz),
        rotation=(math.pi * 0.5, 0.0, 0.0),
        mat=mats["titanium_dark"],
        parent=root,
        collection=col,
    )
    mc.add_torus(
        "airlock_wheel_rim",
        major_radius=0.088,
        minor_radius=0.012,
        major_segments=18,
        minor_segments=8,
        location=(wx, wy, wz),
        rotation=(math.pi * 0.5, 0.0, 0.0),
        mat=mats["copper"],
        parent=root,
        collection=col,
    )
    for si in range(3):
        ang = math.radians(90.0 + si * 120.0)
        mc.add_strut(
            f"airlock_wheel_spoke_{si}",
            (wx, wy, wz),
            (wx + 0.086 * math.cos(ang), wy, wz + 0.086 * math.sin(ang)),
            0.0085,
            vertices=6,
            mat=mats["titanium_dark"],
            parent=root,
            collection=col,
        )
    mc.add_cylinder(
        "airlock_wheel_hub",
        0.024,
        0.020,
        0.024,
        vertices=12,
        location=(wx, wy - 0.008, wz),
        rotation=(math.pi * 0.5, 0.0, 0.0),
        mat=mats["titanium"],
        parent=root,
        collection=col,
    )

    # Door hinges on right edge
    for hz in (0.42, 0.70, 0.98):
        mc.add_cylinder(
            f"airlock_hinge_{int(hz * 100)}",
            0.017,
            0.017,
            0.088,
            vertices=10,
            location=(ax + 0.242, -0.712, hz),
            mat=mats["titanium_dark"],
            parent=root,
            collection=col,
        )

    # Compact keypad / pressure-equalization panel on lower right of door
    mc.add_beveled_box(
        "airlock_keypad",
        (0.086, 0.032, 0.145),
        location=(ax + 0.148, -0.722, 0.585),
        bevel=0.006,
        segments=1,
        mat=mats["frame"],
        parent=root,
        collection=col,
    )
    mc.add_box(
        "airlock_keypad_strip",
        (0.052, 0.010, 0.022),
        location=(ax + 0.148, -0.738, 0.625),
        mat=mats["silicon"],
        parent=root,
        collection=col,
    )

    # Warm amber airlock status warning light + exact socket_airlock_pip Empty
    pip_x, pip_z = 0.680, 1.018
    mc.add_beveled_box(
        "airlock_pip_housing",
        (0.086, 0.044, 0.086),
        location=(pip_x, -0.708, pip_z),
        bevel=0.008,
        segments=1,
        mat=mats["frame"],
        parent=root,
        collection=col,
    )
    pip_mat = mc.clone_material(
        mats["amber"],
        "amber_airlock_pip",
        emissive_hex="#ffaa58",
        emission_strength=1.34,
    )
    mc.add_beveled_box(
        "airlock_pip_lens",
        (0.056, 0.034, 0.056),
        location=(pip_x, -0.726, pip_z),
        bevel=0.008,
        segments=1,
        mat=pip_mat,
        parent=root,
        collection=col,
    )
    mc.add_empty(
        "socket_airlock_pip",
        location=(pip_x, -0.740, pip_z),
        display_size=0.07,
        parent=root,
        collection=col,
    )

    # Two-tier open grated anti-slip metal entry steps (lowest pads flush at Z = 0.000)
    # Upper platform: X=0.84, Y=[-1.04..-0.70], top Z=0.220
    up_y, up_z, up_w, up_d = -0.87, 0.195, 0.84, 0.34
    for sy_off in (-up_d * 0.5 + 0.018, up_d * 0.5 - 0.018):
        mc.add_beveled_box(
            f"step_upper_rail_{'f' if sy_off < 0 else 'b'}",
            (up_w, 0.036, 0.048),
            location=(ax, up_y + sy_off, up_z),
            bevel=0.005,
            segments=1,
            mat=mats["frame"],
            parent=root,
            collection=col,
        )
    for sx in (-1, 1):
        sxt = "l" if sx < 0 else "r"
        mc.add_beveled_box(
            f"step_upper_side_{sxt}",
            (0.040, up_d, 0.052),
            location=(ax + sx * (up_w * 0.5 - 0.020), up_y, up_z),
            bevel=0.005,
            segments=1,
            mat=mats["frame"],
            parent=root,
            collection=col,
        )
        # Front vertical support legs resting strictly at Z = 0.000
        mc.add_beveled_box(
            f"step_upper_leg_{sxt}",
            (0.042, 0.042, 0.190),
            location=(ax + sx * (up_w * 0.5 - 0.028), up_y - up_d * 0.5 + 0.026, 0.095),
            bevel=0.004,
            segments=1,
            mat=mats["titanium_dark"],
            parent=root,
            collection=col,
        )
    # Open anti-slip grating bars (true pass-through slots between slats)
    for gi in range(6):
        gy = (up_y - up_d * 0.5 + 0.052) + gi * ((up_d - 0.104) / 5.0)
        mc.add_box(
            f"step_upper_grate_{gi}",
            (up_w - 0.072, 0.022, 0.026),
            location=(ax, gy, up_z + 0.008),
            mat=mats["titanium"],
            parent=root,
            collection=col,
        )

    # Lower step: X=0.84, Y=[-1.255..-1.035], top Z=0.095, resting flush at Z = 0.000
    lo_y, lo_z, lo_w, lo_d = -1.145, 0.072, 0.88, 0.22
    for sy_off in (-lo_d * 0.5 + 0.016, lo_d * 0.5 - 0.016):
        mc.add_beveled_box(
            f"step_lower_rail_{'f' if sy_off < 0 else 'b'}",
            (lo_w, 0.032, 0.044),
            location=(ax, lo_y + sy_off, lo_z),
            bevel=0.005,
            segments=1,
            mat=mats["titanium_dark"],
            parent=root,
            collection=col,
        )
    for sx in (-1, 1):
        sxt = "l" if sx < 0 else "r"
        mc.add_beveled_box(
            f"step_lower_side_{sxt}",
            (0.038, lo_d, 0.094),
            location=(ax + sx * (lo_w * 0.5 - 0.019), lo_y, 0.047),
            bevel=0.005,
            segments=1,
            mat=mats["frame"],
            parent=root,
            collection=col,
        )
        mc.add_beveled_box(
            f"step_lower_footpad_{sxt}",
            (0.068, 0.068, 0.018),
            location=(ax + sx * (lo_w * 0.5 - 0.032), lo_y - lo_d * 0.5 + 0.034, 0.009),
            bevel=0.003,
            segments=1,
            mat=mats["rubber"],
            parent=root,
            collection=col,
        )
    for gi in range(4):
        gy = (lo_y - lo_d * 0.5 + 0.048) + gi * ((lo_d - 0.096) / 3.0)
        mc.add_box(
            f"step_lower_grate_{gi}",
            (lo_w - 0.072, 0.020, 0.024),
            location=(ax, gy, lo_z + 0.008),
            mat=mats["titanium"],
            parent=root,
            collection=col,
        )

    # Twin tubular handrails anchored from lower step cheek up to hull front ribs
    for sx in (-1, 1):
        sxt = "l" if sx < 0 else "r"
        rx = ax + sx * 0.415
        mc.add_pipe_curve(
            f"step_handrail_{sxt}",
            [
                (rx, -1.215, 0.088),
                (rx, -1.215, 0.58),
                (rx, -0.92, 0.80),
                (rx, -0.695, 0.82),
            ],
            radius=0.014,
            radial_segments=8,
            curve_steps=4,
            mat=mats["titanium"],
            parent=root,
            collection=col,
        )
        mc.add_strut(
            f"step_handrail_midpost_{sxt}",
            (rx, -0.94, 0.218),
            (rx, -0.94, 0.78),
            0.012,
            vertices=8,
            mat=mats["titanium_dark"],
            parent=root,
            collection=col,
        )


def _build_roof_sensors_and_beacon(root: Any, col: Any, mats: dict[str, Any]) -> None:
    """Motorized roof sensor dome with optical objective lens, HVAC box, and telemetry mast with cyan beacon."""
    roof_z = 1.800
    dx, dy = -0.540, 0.060

    # Motorized turntable base flange with ring bolts
    mc.add_cylinder(
        "dome_base_plinth",
        0.388,
        0.365,
        0.068,
        vertices=24,
        location=(dx, dy, roof_z + 0.034),
        bevel=0.008,
        mat=mats["frame"],
        parent=root,
        collection=col,
    )
    mc.add_cylinder(
        "dome_azimuth_ring",
        0.338,
        0.338,
        0.036,
        vertices=24,
        location=(dx, dy, roof_z + 0.084),
        bevel=0.005,
        mat=mats["titanium_dark"],
        parent=root,
        collection=col,
    )
    _add_ring_bolts(
        "dome_base_bolts",
        (dx, dy, roof_z + 0.068),
        0.356,
        12,
        bolt_radius=0.008,
        bolt_height=0.008,
        mat=mats["titanium"],
        parent=root,
        collection=col,
    )

    # Side micro-adjustment servo yoke brackets flanking dome
    for sx in (-1, 1):
        sxt = "l" if sx < 0 else "r"
        mc.add_beveled_box(
            f"dome_servo_bracket_{sxt}",
            (0.048, 0.14, 0.135),
            location=(dx + sx * 0.345, dy - 0.04, roof_z + 0.14),
            bevel=0.008,
            segments=1,
            mat=mats["titanium_dark"],
            parent=root,
            collection=col,
        )
        mc.add_cylinder(
            f"dome_servo_motor_{sxt}",
            0.036,
            0.032,
            0.056,
            vertices=12,
            location=(dx + sx * 0.382, dy - 0.04, roof_z + 0.165),
            rotation=(0.0, math.pi * 0.5, 0.0),
            mat=mats["copper"],
            parent=root,
            collection=col,
        )

    # Pressurized sensor hemisphere dome (Z = 1.898 .. 2.208)
    dome_z = roof_z + 0.098
    mc.add_dome(
        "sensor_dome_shell",
        radius=0.310,
        segments=20,
        rings=9,
        hemisphere=True,
        location=(dx, dy, dome_z),
        mat=mats["ivory"],
        parent=root,
        collection=col,
    )
    # Meridian shutter track ribs framing front-facing optical slot
    for sx in (-1, 1):
        sxt = "l" if sx < 0 else "r"
        mc.add_torus(
            f"sensor_dome_rib_{sxt}",
            major_radius=0.312,
            minor_radius=0.011,
            major_segments=18,
            minor_segments=6,
            location=(dx + sx * 0.088, dy, dome_z),
            rotation=(0.0, math.pi * 0.5, 0.0),
            mat=mats["titanium_dark"],
            parent=root,
            collection=col,
        )
    # Dark equatorial clamp band
    mc.add_torus(
        "sensor_dome_collar_band",
        major_radius=0.314,
        minor_radius=0.014,
        major_segments=20,
        minor_segments=6,
        location=(dx, dy, dome_z + 0.020),
        mat=mats["copper"],
        parent=root,
        collection=col,
    )

    # Forward-angled multi-stage optical objective lens barrel protruding from shutter slot
    lens_rot = (math.radians(68.0), 0.0, 0.0)
    mc.add_cylinder(
        "sensor_lens_barrel",
        0.092,
        0.084,
        0.165,
        vertices=18,
        location=(dx, dy - 0.255, dome_z + 0.145),
        rotation=lens_rot,
        bevel=0.008,
        mat=mats["titanium_dark"],
        parent=root,
        collection=col,
    )
    mc.add_cylinder(
        "sensor_lens_focus_ring",
        0.096,
        0.096,
        0.026,
        vertices=18,
        location=(dx, dy - 0.305, dome_z + 0.165),
        rotation=lens_rot,
        mat=mats["copper"],
        parent=root,
        collection=col,
    )
    mc.add_cylinder(
        "sensor_lens_hood",
        0.090,
        0.098,
        0.046,
        vertices=18,
        location=(dx, dy - 0.335, dome_z + 0.178),
        rotation=lens_rot,
        mat=mats["frame"],
        parent=root,
        collection=col,
    )
    mc.add_cylinder(
        "sensor_lens_glass",
        0.070,
        0.070,
        0.014,
        vertices=16,
        location=(dx, dy - 0.336, dome_z + 0.178),
        rotation=lens_rot,
        mat=mats["silicon"],
        parent=root,
        collection=col,
    )

    # Compact rooftop HVAC louver unit between dome and beacon mast
    hx, hy = 0.18, 0.22
    mc.add_beveled_box(
        "roof_hvac_body",
        (0.50, 0.42, 0.185),
        location=(hx, hy, roof_z + 0.092),
        bevel=0.016,
        segments=2,
        mat=mats["titanium_dark"],
        parent=root,
        collection=col,
    )
    mc.add_louver_panel(
        "roof_hvac_front_louver",
        0.38,
        0.125,
        depth=0.024,
        slats=4,
        location=(hx, hy - 0.214, roof_z + 0.092),
        mat=mats["titanium"],
        frame_mat=mats["frame"],
        parent=root,
        collection=col,
    )
    mc.add_cylinder(
        "roof_hvac_fan_ring",
        0.115,
        0.110,
        0.032,
        vertices=16,
        location=(hx, hy, roof_z + 0.194),
        bevel=0.005,
        mat=mats["frame"],
        parent=root,
        collection=col,
    )
    mc.add_pipe_curve(
        "roof_hvac_duct",
        [
            (hx - 0.24, hy, roof_z + 0.095),
            (hx - 0.34, hy, roof_z + 0.095),
            (hx - 0.38, hy, roof_z + 0.020),
        ],
        radius=0.020,
        radial_segments=8,
        curve_steps=5,
        mat=mats["copper"],
        parent=root,
        collection=col,
    )

    # Right rear telemetry antenna mast + independently animated cyan beacon mesh (anim_lab_beacon)
    bx, by, bz = 0.760, 0.260, 2.198
    mc.add_cylinder(
        "lab_mast_flange",
        0.105,
        0.088,
        0.036,
        vertices=8,
        location=(bx, by, roof_z + 0.018),
        bevel=0.005,
        mat=mats["frame"],
        parent=root,
        collection=col,
    )
    mc.add_cylinder(
        "lab_mast_lower",
        0.036,
        0.028,
        0.19,
        vertices=12,
        location=(bx, by, roof_z + 0.13),
        mat=mats["titanium"],
        parent=root,
        collection=col,
    )
    mc.add_cylinder(
        "lab_mast_upper",
        0.024,
        0.016,
        0.17,
        vertices=10,
        location=(bx, by, roof_z + 0.30),
        mat=mats["titanium_dark"],
        parent=root,
        collection=col,
    )
    # Cross dipole telemetry needles near upper mast
    mc.add_cylinder(
        "lab_mast_dipole_x",
        0.007,
        0.005,
        0.24,
        vertices=8,
        location=(bx, by, roof_z + 0.275),
        rotation=(0.0, math.pi * 0.5, 0.0),
        mat=mats["titanium"],
        parent=root,
        collection=col,
    )
    for si in range(3):
        ang = math.radians(30.0 + si * 120.0)
        mc.add_strut(
            f"lab_mast_stay_{si}",
            (bx + 0.085 * math.cos(ang), by + 0.085 * math.sin(ang), roof_z + 0.032),
            (bx + 0.024 * math.cos(ang), by + 0.024 * math.sin(ang), roof_z + 0.205),
            0.007,
            vertices=6,
            mat=mats["copper"],
            parent=root,
            collection=col,
        )

    beacon_mat = mc.clone_material(
        mats["cyan"],
        "cyan_lab_beacon",
        emissive_hex="#7ee8f2",
        emission_strength=1.28,
    )
    mc.add_dome(
        "anim_lab_beacon",
        radius=0.046,
        segments=14,
        rings=8,
        hemisphere=False,
        location=(bx, by, bz),
        mat=beacon_mat,
        parent=root,
        collection=col,
    )
    mc.add_empty(
        "glow_complianceagent_beacon",
        location=(bx, by, bz),
        display_size=0.09,
        parent=root,
        collection=col,
    )


def _build_side_cryo_tanks(root: Any, col: Any, mats: dict[str, Any]) -> None:
    """Right-side primary cryo tank + secondary sampling bottle with copper bands, gauge & valves."""
    tx, ty = 1.480, 0.100
    r_main = 0.255

    # 4-leg structural cradle resting strictly at Z = 0.000
    for li in range(4):
        ang = math.radians(45.0 + 90.0 * li)
        fx = tx + 0.245 * math.cos(ang)
        fy = ty + 0.245 * math.sin(ang)
        mc.add_beveled_box(
            f"cryo_footpad_{li}",
            (0.082, 0.082, 0.026),
            location=(fx, fy, 0.013),
            rotation=(0.0, 0.0, ang),
            bevel=0.005,
            segments=1,
            mat=mats["rubber"],
            parent=root,
            collection=col,
        )
        mc.add_strut(
            f"cryo_leg_{li}",
            (fx, fy, 0.024),
            (tx + 0.220 * math.cos(ang), ty + 0.220 * math.sin(ang), 0.340),
            0.020,
            0.018,
            vertices=8,
            mat=mats["titanium_dark"],
            parent=root,
            collection=col,
        )
    # Cradle collar ring
    mc.add_torus(
        "cryo_cradle_ring",
        major_radius=0.232,
        minor_radius=0.018,
        major_segments=18,
        minor_segments=6,
        location=(tx, ty, 0.265),
        mat=mats["frame"],
        parent=root,
        collection=col,
    )

    # Lower hemispherical bulkhead + vertical pressure vessel + upper titanium dome
    mc.add_dome(
        "cryo_bottom_dome",
        radius=r_main,
        segments=18,
        rings=7,
        hemisphere=True,
        height_scale=0.68,
        location=(tx, ty, 0.340),
        rotation=(math.pi, 0.0, 0.0),
        mat=mats["frame"],
        parent=root,
        collection=col,
    )
    mc.add_cylinder(
        "cryo_main_shell",
        r_main,
        r_main,
        0.960,
        vertices=20,
        location=(tx, ty, 0.820),
        mat=mats["frame"],
        parent=root,
        collection=col,
    )
    mc.add_dome(
        "cryo_top_dome",
        radius=r_main,
        segments=18,
        rings=7,
        hemisphere=True,
        height_scale=0.86,
        location=(tx, ty, 1.300),
        mat=mats["titanium"],
        parent=root,
        collection=col,
    )
    # Relief valve cap assembly on crown
    mc.add_cylinder(
        "cryo_top_collar",
        0.088,
        0.072,
        0.064,
        vertices=14,
        location=(tx, ty, 1.525),
        bevel=0.008,
        mat=mats["copper"],
        parent=root,
        collection=col,
    )
    mc.add_cylinder(
        "cryo_relief_valve",
        0.042,
        0.036,
        0.072,
        vertices=10,
        location=(tx, ty, 1.588),
        mat=mats["titanium_dark"],
        parent=root,
        collection=col,
    )

    # 3 machined copper tension clamp bands with outer tightening ears
    for idx, bz in enumerate((0.460, 0.830, 1.200)):
        mc.add_cylinder(
            f"cryo_copper_band_{idx}",
            r_main + 0.018,
            r_main + 0.018,
            0.068,
            vertices=22,
            location=(tx, ty, bz),
            bevel=0.006,
            mat=mats["copper"],
            parent=root,
            collection=col,
        )
        mc.add_beveled_box(
            f"cryo_band_lug_{idx}",
            (0.056, 0.058, 0.044),
            location=(tx + r_main + 0.024, ty - 0.02, bz),
            bevel=0.005,
            segments=1,
            mat=mats["titanium_dark"],
            parent=root,
            collection=col,
        )

    # Front-mounted pressure gauge + manual shutoff wheel manifold (clear of aux tank)
    gx, gy, gz = tx + 0.08, ty - r_main - 0.048, 1.030
    mc.add_cylinder(
        "cryo_gauge_stem",
        0.018,
        0.018,
        0.056,
        vertices=10,
        location=(gx, ty - r_main - 0.018, gz),
        rotation=(math.pi * 0.5, 0.0, 0.0),
        mat=mats["copper"],
        parent=root,
        collection=col,
    )
    mc.add_cylinder(
        "cryo_gauge_body",
        0.056,
        0.056,
        0.036,
        vertices=16,
        location=(gx, gy, gz),
        rotation=(math.pi * 0.5, 0.0, 0.0),
        bevel=0.005,
        mat=mats["titanium_dark"],
        parent=root,
        collection=col,
    )
    mc.add_cylinder(
        "cryo_gauge_dial",
        0.042,
        0.042,
        0.008,
        vertices=16,
        location=(gx, gy - 0.019, gz),
        rotation=(math.pi * 0.5, 0.0, 0.0),
        mat=mats["ceramic_trim"],
        parent=root,
        collection=col,
    )
    # Mini valve handwheel below gauge
    vx, vy, vz = tx + 0.08, ty - r_main - 0.058, 0.780
    mc.add_cylinder(
        "cryo_valve_stem",
        0.014,
        0.014,
        0.064,
        vertices=8,
        location=(vx, ty - r_main - 0.022, vz),
        rotation=(math.pi * 0.5, 0.0, 0.0),
        mat=mats["titanium"],
        parent=root,
        collection=col,
    )
    mc.add_torus(
        "cryo_valve_wheel",
        major_radius=0.046,
        minor_radius=0.008,
        major_segments=14,
        minor_segments=6,
        location=(vx, vy, vz),
        rotation=(math.pi * 0.5, 0.0, 0.0),
        mat=mats["copper"],
        parent=root,
        collection=col,
    )

    # Dual curved copper/titanium feed manifold pipes connecting primary tank into right hull wall
    mc.add_pipe_curve(
        "cryo_feed_pipe_high",
        [
            (tx, ty, 1.545),
            (tx - 0.04, ty, 1.625),
            (1.38, ty, 1.625),
            (1.32, ty, 1.480),
        ],
        radius=0.024,
        radial_segments=8,
        curve_steps=4,
        mat=mats["copper"],
        parent=root,
        collection=col,
    )
    mc.add_pipe_curve(
        "cryo_feed_pipe_mid",
        [
            (tx - r_main, ty + 0.06, 0.900),
            (1.26, ty + 0.06, 0.900),
            (1.26, ty + 0.06, 0.800),
            (1.33, ty + 0.06, 0.800),
        ],
        radius=0.022,
        radial_segments=8,
        curve_steps=4,
        mat=mats["titanium"],
        parent=root,
        collection=col,
    )
    mc.add_cylinder(
        "cryo_wall_flange_mid",
        0.056,
        0.056,
        0.030,
        vertices=12,
        location=(1.332, ty + 0.06, 0.800),
        rotation=(0.0, math.pi * 0.5, 0.0),
        mat=mats["titanium_dark"],
        parent=root,
        collection=col,
    )

    # Secondary compact high-pressure sample cylinder tucked right-front (r <= 1.72, clear of valve wheel)
    sx, sy = 1.540, -0.360
    sr = 0.105
    mc.add_cylinder(
        "aux_tank_base_ring",
        sr + 0.012,
        sr + 0.010,
        0.056,
        vertices=14,
        location=(sx, sy, 0.028),
        bevel=0.005,
        mat=mats["rubber"],
        parent=root,
        collection=col,
    )
    mc.add_cylinder(
        "aux_tank_body",
        sr,
        sr,
        0.740,
        vertices=16,
        location=(sx, sy, 0.426),
        mat=mats["ivory"],
        parent=root,
        collection=col,
    )
    mc.add_dome(
        "aux_tank_dome",
        radius=sr,
        segments=16,
        rings=6,
        hemisphere=True,
        location=(sx, sy, 0.796),
        mat=mats["titanium"],
        parent=root,
        collection=col,
    )
    for idx, bz in enumerate((0.26, 0.62)):
        mc.add_cylinder(
            f"aux_tank_band_{idx}",
            sr + 0.012,
            sr + 0.012,
            0.038,
            vertices=16,
            location=(sx, sy, bz),
            mat=mats["copper"],
            parent=root,
            collection=col,
        )
    mc.add_pipe_curve(
        "aux_tank_manifold_link",
        [
            (sx, sy, 0.900),
            (sx, sy, 0.960),
            (sx, -0.14, 0.960),
            (tx - 0.10, ty - 0.22, 0.900),
        ],
        radius=0.014,
        radial_segments=8,
        curve_steps=5,
        mat=mats["copper"],
        parent=root,
        collection=col,
    )


def build_complianceagent(
    export_path: str | Path | None = None,
    add_preview: bool = False,
) -> dict[str, Any]:
    """Build ComplianceAgent (CH-03) in a clean Blender scene, validate, and export GLB.

    Args:
        export_path: Destination .glb path. Defaults to ``public/models/mars/complianceagent.glb``.
            Pass ``""`` (empty string) to skip writing a file while still running validation.
        add_preview: If True, add isolated Martian twilight lights/camera in ``_Preview``.
    """
    mc.clear_scene()
    col = mc.ensure_collection("ComplianceAgent")
    mats = mc.get_materials()

    root = mc.add_empty(
        f"station_{STATION_ID}",
        location=(0.0, 0.0, 0.0),
        display_size=0.25,
        collection=col,
    )
    mc.add_empty(
        f"anchor_{STATION_ID}",
        location=(0.000, 0.000, 1.698),
        display_size=0.16,
        parent=root,
        collection=col,
    )

    _build_pressurized_hull(root, col, mats)
    _build_analysis_viewport(root, col, mats)
    _build_airlock_and_steps(root, col, mats)
    _build_roof_sensors_and_beacon(root, col, mats)
    _build_side_cryo_tanks(root, col, mats)

    if add_preview:
        mc.add_mars_preview_rig(
            target=(0.1, -0.1, 1.1),
            camera_loc=(3.4, -5.0, 2.2),
            pad_radius=mc.STATION_PAD_RADII[STATION_ID],
        )

    report = mc.validate_station(
        STATION_ID,
        expected_names=(
            "glow_complianceagent_screen",
            "glow_complianceagent_beacon",
        ),
        root_obj=root,
        min_triangles=6000,
        max_triangles=18000,
    )
    assert report["ok"], f"ComplianceAgent validation failed: {report['errors']}"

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
    build_complianceagent(export_path=out_arg, add_preview=preview_flag)
