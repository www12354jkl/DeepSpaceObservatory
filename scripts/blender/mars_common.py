"""Mars Outpost shared Blender 5.3.1 hard-surface modeling & GLB export library.

Coordinate convention:
- Blender is right-handed Z-up; glTF / Three.js (`export_yup=True`) is right-handed Y-up.
- Pure axis mapping:
    three_to_blender(x, y, z) = (x, -z, y)
    blender_to_three(x, y, z) = (x, z, -y)
- Front faces pointing toward the Three.js camera (+Z) MUST face Blender -Y.
- In `src/scene/MarsOutpostScene.ts`, each station sits atop the existing `pad()` deck
  whose top surface is at station-local y = PAD_DECK_Y (0.082). Therefore every Blender
  station model MUST rest its lowest footpad / plinth flush at Blender Z = 0.0, and
  Three.js mounts the loaded GLB at `position.y = 0.082`.
"""

from __future__ import annotations

import math
from pathlib import Path
from typing import Any, Iterable, Sequence

try:
    import bpy  # type: ignore[import-not-found]
    import bmesh  # type: ignore[import-not-found]
    from mathutils import Euler, Matrix, Quaternion, Vector  # type: ignore[import-not-found]

    HAS_BPY = True
except ImportError:
    bpy = None  # type: ignore[assignment]
    bmesh = None  # type: ignore[assignment]
    Euler = Matrix = Quaternion = Vector = None  # type: ignore[assignment]
    HAS_BPY = False


PAD_DECK_Y: float = 0.082
PREVIEW_COLLECTION_NAME: str = "_Preview"

# Canonical node naming contract per station (see scripts/blender/MODEL_SPEC.md).
STATION_REQUIRED_NODES: dict[str, tuple[str, ...]] = {
    "terminal": (
        "station_terminal",
        "anchor_terminal",
        "screen_terminal_tl",
        "screen_terminal_tr",
        "screen_terminal_br",
        "screen_terminal_bl",
        "anim_terminal_scan",
        "anim_terminal_line_0",
        "anim_terminal_line_1",
        "anim_terminal_line_2",
    ),
    "pulseim": (
        "station_pulseim",
        "anchor_pulseim",
        "screen_pulseim_tl",
        "screen_pulseim_tr",
        "screen_pulseim_br",
        "screen_pulseim_bl",
        "anim_dish_azimuth",
        "anim_dish_bar_0",
        "anim_dish_bar_1",
        "anim_dish_bar_2",
        "anim_dish_bar_3",
        "anim_dish_bar_4",
        "anim_dish_bar_5",
        "anim_dish_bar_6",
        "socket_dish_horn",
        "socket_dish_ring_origin",
    ),
    "onegate": (
        "station_onegate",
        "anchor_onegate",
        "screen_onegate_tl",
        "screen_onegate_tr",
        "screen_onegate_br",
        "screen_onegate_bl",
        "anim_relay_bar_0",
        "anim_relay_bar_1",
        "anim_relay_bar_2",
        "socket_relay_beacon",
    ),
    "complianceagent": (
        "station_complianceagent",
        "anchor_complianceagent",
        "screen_complianceagent_tl",
        "screen_complianceagent_tr",
        "screen_complianceagent_br",
        "screen_complianceagent_bl",
        "anim_lab_bar_0",
        "anim_lab_bar_1",
        "anim_lab_bar_2",
        "anim_lab_beacon",
        "socket_airlock_pip",
    ),
    "shuttle": (
        "station_shuttle",
        "anchor_shuttle",
        "anim_shuttle_thruster",
        "socket_nav_left",
        "socket_nav_right",
        "socket_thruster_glow",
    ),
}

STATION_PAD_RADII: dict[str, float] = {
    "terminal": 1.44,
    "pulseim": 2.28,
    "onegate": 1.96,
    "complianceagent": 2.18,
    "shuttle": 2.82,
}

SCREEN_STATIONS: frozenset[str] = frozenset(
    {"terminal", "pulseim", "onegate", "complianceagent"}
)


def _require_bpy() -> None:
    if not HAS_BPY:
        raise RuntimeError("This function must be executed inside Blender (bpy unavailable).")


# ---------------------------------------------------------------------------
# Coordinate & Color Conversions (Pure Python, testable outside Blender)
# ---------------------------------------------------------------------------


def three_to_blender(x: float, y: float, z: float) -> tuple[float, float, float]:
    """Pure axis conversion from Three.js Y-up (x, y, z) to Blender Z-up (x, -z, y)."""
    return (float(x), float(-z), float(y))


def blender_to_three(x: float, y: float, z: float) -> tuple[float, float, float]:
    """Pure axis conversion from Blender Z-up (x, y, z) to Three.js Y-up (x, z, -y)."""
    return (float(x), float(z), float(-y))


def station_three_to_blender(
    x: float, y: float, z: float, deck_y: float = PAD_DECK_Y
) -> tuple[float, float, float]:
    """Convert a legacy MarsOutpostScene station-local Three.js position to Blender model space.

    Subtracts `deck_y` (0.082) so items resting on the Three.js pad deck map to Blender Z = 0.
    """
    return (float(x), float(-z), float(y - deck_y))


def blender_to_station_three(
    x: float, y: float, z: float, deck_y: float = PAD_DECK_Y
) -> tuple[float, float, float]:
    """Convert a Blender model-local coordinate to Three.js station-local space (adding pad deck height)."""
    return (float(x), float(z + deck_y), float(-y))


def _mat3_mul(a: Sequence[Sequence[float]], b: Sequence[Sequence[float]]) -> list[list[float]]:
    return [
        [
            a[r][0] * b[0][c] + a[r][1] * b[1][c] + a[r][2] * b[2][c]
            for c in range(3)
        ]
        for r in range(3)
    ]


def three_euler_to_blender_matrix3(
    rx: float, ry: float, rz: float
) -> list[list[float]]:
    """Convert Three.js default 'XYZ' Euler (R = Rx * Ry * Rz) to Blender 3x3 rotation matrix."""
    cx, sx = math.cos(rx), math.sin(rx)
    cy, sy = math.cos(ry), math.sin(ry)
    cz, sz = math.cos(rz), math.sin(rz)

    rx_m = [[1.0, 0.0, 0.0], [0.0, cx, -sx], [0.0, sx, cx]]
    ry_m = [[cy, 0.0, sy], [0.0, 1.0, 0.0], [-sy, 0.0, cy]]
    rz_m = [[cz, -sz, 0.0], [sz, cz, 0.0], [0.0, 0.0, 1.0]]

    r_three = _mat3_mul(_mat3_mul(rx_m, ry_m), rz_m)
    # M maps Blender -> Three: (x, y, z) -> (x, z, -y)
    m = [[1.0, 0.0, 0.0], [0.0, 0.0, 1.0], [0.0, -1.0, 0.0]]
    mt = [[1.0, 0.0, 0.0], [0.0, 0.0, -1.0], [0.0, 1.0, 0.0]]
    return _mat3_mul(_mat3_mul(mt, r_three), m)


def three_euler_to_blender_euler(
    rx: float, ry: float, rz: float
) -> tuple[float, float, float]:
    """Convert Three.js default 'XYZ' Euler (rx, ry, rz) to Blender default 'XYZ' Euler (ex, ey, ez).

    In Blender, 'XYZ' Euler builds R = Rz(ez) @ Ry(ey) @ Rx(ex).
    """
    r_b = three_euler_to_blender_matrix3(rx, ry, rz)
    if HAS_BPY:
        e = Matrix(r_b).to_euler("XYZ")
        return (float(e.x), float(e.y), float(e.z))

    # Pure-Python fallback matching Blender R = Rz(ez) @ Ry(ey) @ Rx(ex)
    sy = max(-1.0, min(1.0, -r_b[2][0]))
    ey = math.asin(sy)
    if abs(math.cos(ey)) > 1e-6:
        ex = math.atan2(r_b[2][1], r_b[2][2])
        ez = math.atan2(r_b[1][0], r_b[0][0])
    else:
        ex = math.atan2(-r_b[1][2], r_b[1][1])
        ez = 0.0
    return (ex, ey, ez)


def srgb_channel_to_linear(c: float) -> float:
    """Convert a single normalized sRGB channel [0, 1] to linear RGB."""
    c = max(0.0, min(1.0, float(c)))
    if c <= 0.04045:
        return c / 12.92
    return ((c + 0.055) / 1.055) ** 2.4


def hex_to_linear_rgba(hex_color: str, alpha: float = 1.0) -> tuple[float, float, float, float]:
    """Convert '#rrggbb' sRGB hex string to Blender linear RGBA tuple."""
    clean = hex_color.strip().lstrip("#")
    if len(clean) != 6:
        raise ValueError(f"Expected 6-digit hex color, got {hex_color!r}")
    r = srgb_channel_to_linear(int(clean[0:2], 16) / 255.0)
    g = srgb_channel_to_linear(int(clean[2:4], 16) / 255.0)
    b = srgb_channel_to_linear(int(clean[4:6], 16) / 255.0)
    return (r, g, b, float(alpha))


def verify_coordinate_roundtrip() -> bool:
    """Self-test coordinate & Euler conversion math."""
    samples = [
        (0.0, 0.0, 0.0),
        (-0.63, 1.5752, 0.095),
        (1.48, 0.78, -0.1),
        (0.62, 2.68, -0.28),
    ]
    for tx, ty, tz in samples:
        bx, by, bz = three_to_blender(tx, ty, tz)
        rtx, rty, rtz = blender_to_three(bx, by, bz)
        if max(abs(tx - rtx), abs(ty - rty), abs(tz - rtz)) > 1e-9:
            raise AssertionError(f"Axis roundtrip failed for {(tx, ty, tz)}")
        sbx, sby, sbz = station_three_to_blender(tx, ty, tz)
        stx, sty, stz = blender_to_station_three(sbx, sby, sbz)
        if max(abs(tx - stx), abs(ty - sty), abs(tz - stz)) > 1e-9:
            raise AssertionError(f"Station roundtrip failed for {(tx, ty, tz)}")
    return True


# ---------------------------------------------------------------------------
# Scene & Collection Management
# ---------------------------------------------------------------------------


def clear_scene() -> None:
    """Reset the current Blender scene cleanly without relying on fragile bpy.ops selection state."""
    _require_bpy()
    if bpy.context.mode != "OBJECT":
        try:
            bpy.ops.object.mode_set(mode="OBJECT")
        except Exception:
            pass

    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj, do_unlink=True)

    scene_col = bpy.context.scene.collection
    for col in list(scene_col.children):
        scene_col.children.unlink(col)
    for col in list(bpy.data.collections):
        bpy.data.collections.remove(col)

    for datablock_group in (
        bpy.data.meshes,
        bpy.data.curves,
        bpy.data.materials,
        bpy.data.lights,
        bpy.data.cameras,
    ):
        for item in list(datablock_group):
            if item.users == 0:
                datablock_group.remove(item)


def ensure_collection(name: str, parent: Any = None) -> Any:
    """Get or create a Blender collection linked under `parent` (defaults to scene root)."""
    _require_bpy()
    col = bpy.data.collections.get(name)
    if col is None:
        col = bpy.data.collections.new(name)
    target_parent = parent if parent is not None else bpy.context.scene.collection
    if col.name not in target_parent.children:
        target_parent.children.link(col)
    return col


def _link_object(obj: Any, collection: Any = None) -> None:
    target = collection if collection is not None else bpy.context.scene.collection
    if obj.name not in target.objects:
        target.objects.link(obj)


def parent_to(child: Any, parent: Any, keep_transform: bool = False) -> None:
    """Parent `child` to `parent` with predictable local or world-preserved transform."""
    _require_bpy()
    if parent is None:
        return
    if keep_transform:
        bpy.context.view_layer.update()
        world_mat = child.matrix_world.copy()
        child.parent = parent
        child.matrix_parent_inverse = parent.matrix_world.inverted()
        child.matrix_world = world_mat
    else:
        child.parent = parent
        child.matrix_parent_inverse = Matrix.Identity(4)


# ---------------------------------------------------------------------------
# PBR Aerospace Material Library (Blender 5.3.1 Safe Node Lookup)
# ---------------------------------------------------------------------------


def _find_principled_bsdf(mat: Any) -> Any:
    """Locate Principled BSDF by node.type (never localized name) and create if missing."""
    if hasattr(mat, "use_nodes") and not mat.use_nodes:
        try:
            mat.use_nodes = True
        except Exception:
            pass
    nt = mat.node_tree
    nodes = nt.nodes
    links = nt.links

    bsdf = next((n for n in nodes if n.type == "BSDF_PRINCIPLED"), None)
    out = next((n for n in nodes if n.type == "OUTPUT_MATERIAL"), None)
    if out is None:
        out = nodes.new("ShaderNodeOutputMaterial")
        out.location = (300, 0)
    if bsdf is None:
        bsdf = nodes.new("ShaderNodeBsdfPrincipled")
        bsdf.location = (0, 0)

    surface_in = out.inputs.get("Surface")
    bsdf_out = bsdf.outputs.get("BSDF")
    if surface_in is not None and bsdf_out is not None and not surface_in.is_linked:
        links.new(bsdf_out, surface_in)
    return bsdf


def _set_socket(node: Any, candidate_names: Sequence[str], value: Any) -> bool:
    for socket_name in candidate_names:
        sock = node.inputs.get(socket_name)
        if sock is not None:
            sock.default_value = value
            return True
    return False


def _create_pbr_material(
    name: str,
    base_hex: str,
    *,
    metallic: float = 0.0,
    roughness: float = 0.5,
    emissive_hex: str | None = None,
    emission_strength: float = 0.0,
    coat_weight: float = 0.0,
    coat_roughness: float = 0.15,
    double_sided: bool = False,
) -> Any:
    _require_bpy()
    mat = bpy.data.materials.get(name)
    if mat is None:
        mat = bpy.data.materials.new(name=name)

    bsdf = _find_principled_bsdf(mat)
    _set_socket(bsdf, ("Base Color",), hex_to_linear_rgba(base_hex))
    _set_socket(bsdf, ("Metallic",), float(metallic))
    _set_socket(bsdf, ("Roughness",), float(roughness))

    if emissive_hex is not None and emission_strength > 0.0:
        _set_socket(
            bsdf,
            ("Emission Color", "Emission"),
            hex_to_linear_rgba(emissive_hex),
        )
        _set_socket(bsdf, ("Emission Strength",), float(emission_strength))
    else:
        _set_socket(bsdf, ("Emission Color", "Emission"), (0.0, 0.0, 0.0, 1.0))
        _set_socket(bsdf, ("Emission Strength",), 0.0)

    if coat_weight > 0.0:
        _set_socket(bsdf, ("Coat Weight", "Clearcoat"), float(coat_weight))
        _set_socket(bsdf, ("Coat Roughness", "Clearcoat Roughness"), float(coat_roughness))

    # In Blender glTF export, use_backface_culling=False exports doubleSided=true.
    if hasattr(mat, "use_backface_culling"):
        mat.use_backface_culling = not double_sided

    return mat


MATERIAL_SPECS: dict[str, dict[str, Any]] = {
    "titanium": {"base_hex": "#747b87", "metallic": 0.68, "roughness": 0.36},
    "titanium_dark": {"base_hex": "#464b56", "metallic": 0.72, "roughness": 0.42},
    "ivory": {"base_hex": "#b3a494", "metallic": 0.08, "roughness": 0.64},
    "frame": {"base_hex": "#34323c", "metallic": 0.52, "roughness": 0.48},
    "copper": {"base_hex": "#9f6d52", "metallic": 0.76, "roughness": 0.34},
    "glass": {
        "base_hex": "#14232a",
        "metallic": 0.22,
        "roughness": 0.13,
        "emissive_hex": "#0c262d",
        "emission_strength": 0.45,
        "coat_weight": 0.35,
        "coat_roughness": 0.08,
    },
    "silicon": {"base_hex": "#263c5b", "metallic": 0.46, "roughness": 0.32},
    "heatshield": {"base_hex": "#27242a", "metallic": 0.18, "roughness": 0.78},
    "ceramic_trim": {"base_hex": "#c7b8a6", "metallic": 0.05, "roughness": 0.58},
    "dish_metal": {
        "base_hex": "#d2b69f",
        "metallic": 0.76,
        "roughness": 0.30,
        "double_sided": True,
    },
    "rubber": {"base_hex": "#242226", "metallic": 0.02, "roughness": 0.86},
    "mint": {
        "base_hex": "#3c8f7a",
        "metallic": 0.12,
        "roughness": 0.24,
        "emissive_hex": "#7ee8c8",
        "emission_strength": 1.26,
    },
    "amber": {
        "base_hex": "#9c5b32",
        "metallic": 0.12,
        "roughness": 0.26,
        "emissive_hex": "#ffaa58",
        "emission_strength": 1.32,
    },
    "gold": {
        "base_hex": "#9c8236",
        "metallic": 0.12,
        "roughness": 0.24,
        "emissive_hex": "#f4d068",
        "emission_strength": 1.24,
    },
    "cyan": {
        "base_hex": "#3e8591",
        "metallic": 0.12,
        "roughness": 0.24,
        "emissive_hex": "#7ee8f2",
        "emission_strength": 1.24,
    },
    "orange_beacon": {
        "base_hex": "#8d4522",
        "metallic": 0.10,
        "roughness": 0.22,
        "emissive_hex": "#ff8a3d",
        "emission_strength": 1.15,
    },
}


def get_materials() -> dict[str, Any]:
    """Create (or retrieve) the complete 16-material Martian twilight aerospace PBR palette."""
    _require_bpy()
    return {
        mat_name: _create_pbr_material(mat_name, **spec)
        for mat_name, spec in MATERIAL_SPECS.items()
    }


def clone_material(
    base_mat: Any,
    new_name: str,
    *,
    base_hex: str | None = None,
    emissive_hex: str | None = None,
    emission_strength: float | None = None,
    roughness: float | None = None,
    metallic: float | None = None,
) -> Any:
    """Create a dedicated material copy for independently animated emissive nodes."""
    _require_bpy()
    existing = bpy.data.materials.get(new_name)
    if existing is not None:
        bpy.data.materials.remove(existing, do_unlink=True)
    mat = base_mat.copy()
    mat.name = new_name
    bsdf = _find_principled_bsdf(mat)
    if base_hex is not None:
        _set_socket(bsdf, ("Base Color",), hex_to_linear_rgba(base_hex))
    if emissive_hex is not None:
        _set_socket(bsdf, ("Emission Color", "Emission"), hex_to_linear_rgba(emissive_hex))
    if emission_strength is not None:
        _set_socket(bsdf, ("Emission Strength",), float(emission_strength))
    if roughness is not None:
        _set_socket(bsdf, ("Roughness",), float(roughness))
    if metallic is not None:
        _set_socket(bsdf, ("Metallic",), float(metallic))
    return mat


def _assign_material(obj: Any, mat: Any) -> None:
    if mat is None:
        return
    if obj.data.materials:
        obj.data.materials[0] = mat
    else:
        obj.data.materials.append(mat)


# ---------------------------------------------------------------------------
# Shading & Mesh Creation Primitives (Blender 5.3.1 Compatible)
# ---------------------------------------------------------------------------


def set_smooth_by_angle(
    obj: Any,
    angle_deg: float = 35.0,
    weighted_normal: bool = False,
) -> Any:
    """Apply angle-based smooth/sharp shading compatible with Blender 4.1–5.3.1.

    Blender 4.1+ removed `mesh.use_auto_smooth`. Instead, we set smooth shading on
    polygons and mark dihedral edges >= `angle_deg` as sharp (`edge.smooth = False`),
    which natively produces crisp split normals in viewport, Cycles/EEVEE, and glTF.
    """
    _require_bpy()
    if obj is None or obj.type != "MESH":
        return obj
    mesh = obj.data
    threshold = math.radians(max(0.0, min(180.0, float(angle_deg))))

    bm = bmesh.new()
    try:
        bm.from_mesh(mesh)
        bm.edges.ensure_lookup_table()
        bm.faces.ensure_lookup_table()
        for face in bm.faces:
            face.smooth = True
        for edge in bm.edges:
            if len(edge.link_faces) == 2:
                edge.smooth = edge.calc_face_angle(0.0) < threshold
            else:
                edge.smooth = False
        bm.to_mesh(mesh)
    finally:
        bm.free()

    mesh.update()

    if weighted_normal:
        existing = next((m for m in obj.modifiers if m.type == "WEIGHTED_NORMAL"), None)
        if existing is None:
            mod = obj.modifiers.new(name="WeightedNormal", type="WEIGHTED_NORMAL")
            if hasattr(mod, "keep_sharp"):
                mod.keep_sharp = True
            if hasattr(mod, "weight"):
                mod.weight = 50
    return obj


def _create_mesh_object(
    name: str,
    bm: Any,
    *,
    location: Sequence[float] = (0.0, 0.0, 0.0),
    rotation: Sequence[float] = (0.0, 0.0, 0.0),
    mat: Any = None,
    parent: Any = None,
    collection: Any = None,
    smooth_angle: float | None = 35.0,
    weighted_normal: bool = False,
    recalc_normals: bool = True,
) -> Any:
    _require_bpy()
    if recalc_normals and len(bm.faces) > 0:
        bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    obj.location = (float(location[0]), float(location[1]), float(location[2]))
    obj.rotation_mode = "XYZ"
    obj.rotation_euler = (float(rotation[0]), float(rotation[1]), float(rotation[2]))
    obj.scale = (1.0, 1.0, 1.0)

    _link_object(obj, collection)
    if parent is not None:
        parent_to(obj, parent, keep_transform=False)
    _assign_material(obj, mat)
    if smooth_angle is not None:
        set_smooth_by_angle(obj, angle_deg=smooth_angle, weighted_normal=weighted_normal)
    return obj


def add_empty(
    name: str,
    location: Sequence[float] = (0.0, 0.0, 0.0),
    rotation: Sequence[float] = (0.0, 0.0, 0.0),
    *,
    display_type: str = "PLAIN_AXES",
    display_size: float = 0.12,
    parent: Any = None,
    collection: Any = None,
) -> Any:
    """Create an Empty anchor / pivot / socket node with guaranteed unit scale."""
    _require_bpy()
    obj = bpy.data.objects.new(name, None)
    obj.empty_display_type = display_type
    obj.empty_display_size = float(display_size)
    obj.location = (float(location[0]), float(location[1]), float(location[2]))
    obj.rotation_mode = "XYZ"
    obj.rotation_euler = (float(rotation[0]), float(rotation[1]), float(rotation[2]))
    obj.scale = (1.0, 1.0, 1.0)
    _link_object(obj, collection)
    if parent is not None:
        parent_to(obj, parent, keep_transform=False)
    return obj


def add_box(
    name: str,
    size: Sequence[float],
    location: Sequence[float] = (0.0, 0.0, 0.0),
    rotation: Sequence[float] = (0.0, 0.0, 0.0),
    *,
    mat: Any = None,
    parent: Any = None,
    collection: Any = None,
) -> Any:
    """Create an axis-aligned sharp box centered on its local origin (unit scale)."""
    _require_bpy()
    sx, sy, sz = float(size[0]), float(size[1]), float(size[2])
    bm = bmesh.new()
    mat_scale = Matrix.Diagonal((sx, sy, sz, 1.0))
    bmesh.ops.create_cube(bm, size=1.0, matrix=mat_scale)
    return _create_mesh_object(
        name,
        bm,
        location=location,
        rotation=rotation,
        mat=mat,
        parent=parent,
        collection=collection,
        smooth_angle=30.0,
    )


def add_beveled_box(
    name: str,
    size: Sequence[float],
    location: Sequence[float] = (0.0, 0.0, 0.0),
    rotation: Sequence[float] = (0.0, 0.0, 0.0),
    *,
    bevel: float = 0.015,
    segments: int = 2,
    mat: Any = None,
    parent: Any = None,
    collection: Any = None,
    smooth_angle: float = 38.0,
    weighted_normal: bool = True,
) -> Any:
    """Create a hard-surface chamfered/beveled box with clean normals & unit scale."""
    _require_bpy()
    sx, sy, sz = float(size[0]), float(size[1]), float(size[2])
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Diagonal((sx, sy, sz, 1.0)))

    max_bevel = min(sx, sy, sz) * 0.42
    actual_bevel = max(0.0, min(float(bevel), max_bevel))
    if actual_bevel > 1e-5:
        bmesh.ops.bevel(
            bm,
            geom=list(bm.edges),
            offset=actual_bevel,
            offset_type="OFFSET",
            segments=max(1, int(segments)),
            profile=0.5,
            affect="EDGES",
            clamp_overlap=True,
        )

    return _create_mesh_object(
        name,
        bm,
        location=location,
        rotation=rotation,
        mat=mat,
        parent=parent,
        collection=collection,
        smooth_angle=smooth_angle,
        weighted_normal=weighted_normal,
    )


def add_cylinder(
    name: str,
    radius_bottom: float,
    radius_top: float | None = None,
    depth: float = 1.0,
    *,
    vertices: int = 24,
    location: Sequence[float] = (0.0, 0.0, 0.0),
    rotation: Sequence[float] = (0.0, 0.0, 0.0),
    cap_ends: bool = True,
    bevel: float = 0.0,
    bevel_segments: int = 1,
    mat: Any = None,
    parent: Any = None,
    collection: Any = None,
    smooth_angle: float = 38.0,
) -> Any:
    """Create a cylinder/frustum aligned along local Z, centered at local origin."""
    _require_bpy()
    r1 = float(radius_bottom)
    r2 = float(radius_bottom if radius_top is None else radius_top)
    d = float(depth)

    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm,
        cap_ends=bool(cap_ends),
        cap_tris=False,
        segments=max(3, int(vertices)),
        radius1=r1,
        radius2=r2,
        depth=d,
    )

    if bevel > 1e-5 and cap_ends:
        cap_edges = [
            e
            for e in bm.edges
            if len(e.link_faces) == 2 and e.calc_face_angle(0.0) > math.radians(55.0)
        ]
        safe_bevel = min(float(bevel), d * 0.35, max(1e-4, min(r1, r2) * 0.45))
        if cap_edges and safe_bevel > 1e-5:
            bmesh.ops.bevel(
                bm,
                geom=cap_edges,
                offset=safe_bevel,
                offset_type="OFFSET",
                segments=max(1, int(bevel_segments)),
                profile=0.5,
                affect="EDGES",
                clamp_overlap=True,
            )

    return _create_mesh_object(
        name,
        bm,
        location=location,
        rotation=rotation,
        mat=mat,
        parent=parent,
        collection=collection,
        smooth_angle=smooth_angle,
        weighted_normal=(bevel > 1e-5),
    )


def add_strut(
    name: str,
    start: Sequence[float],
    end: Sequence[float],
    radius_start: float,
    radius_end: float | None = None,
    *,
    vertices: int = 12,
    mat: Any = None,
    parent: Any = None,
    collection: Any = None,
    smooth_angle: float = 42.0,
) -> Any:
    """Create a structural strut connecting Blender points `start` -> `end`."""
    _require_bpy()
    p0 = Vector((float(start[0]), float(start[1]), float(start[2])))
    p1 = Vector((float(end[0]), float(end[1]), float(end[2])))
    delta = p1 - p0
    length = delta.length
    if length < 1e-6:
        raise ValueError(f"Strut {name!r} has zero length between {start} and {end}")

    mid = (p0 + p1) * 0.5
    direction = delta.normalized()
    z_axis = Vector((0.0, 0.0, 1.0))
    dot = z_axis.dot(direction)
    if dot < -0.999999:
        quat = Quaternion((1.0, 0.0, 0.0), math.pi)
    else:
        quat = z_axis.rotation_difference(direction)
    euler = quat.to_euler("XYZ")

    return add_cylinder(
        name,
        radius_bottom=float(radius_start),
        radius_top=float(radius_start if radius_end is None else radius_end),
        depth=length,
        vertices=vertices,
        location=(mid.x, mid.y, mid.z),
        rotation=(euler.x, euler.y, euler.z),
        cap_ends=True,
        mat=mat,
        parent=parent,
        collection=collection,
        smooth_angle=smooth_angle,
    )


def add_torus(
    name: str,
    major_radius: float,
    minor_radius: float,
    *,
    major_segments: int = 32,
    minor_segments: int = 12,
    location: Sequence[float] = (0.0, 0.0, 0.0),
    rotation: Sequence[float] = (0.0, 0.0, 0.0),
    mat: Any = None,
    parent: Any = None,
    collection: Any = None,
) -> Any:
    """Create a torus lying in the local XY plane (ring axis along local Z)."""
    _require_bpy()
    r_maj = float(major_radius)
    r_min = float(minor_radius)
    n_maj = max(3, int(major_segments))
    n_min = max(3, int(minor_segments))

    bm = bmesh.new()
    rings: list[list[Any]] = []
    for i in range(n_maj):
        theta = (2.0 * math.pi * i) / n_maj
        ct, st = math.cos(theta), math.sin(theta)
        ring: list[Any] = []
        for j in range(n_min):
            phi = (2.0 * math.pi * j) / n_min
            cp, sp = math.cos(phi), math.sin(phi)
            radial = r_maj + r_min * cp
            x = radial * ct
            y = radial * st
            z = r_min * sp
            ring.append(bm.verts.new((x, y, z)))
        rings.append(ring)

    for i in range(n_maj):
        r_a = rings[i]
        r_b = rings[(i + 1) % n_maj]
        for j in range(n_min):
            jn = (j + 1) % n_min
            bm.faces.new((r_a[j], r_b[j], r_b[jn], r_a[jn]))

    return _create_mesh_object(
        name,
        bm,
        location=location,
        rotation=rotation,
        mat=mat,
        parent=parent,
        collection=collection,
        smooth_angle=65.0,
    )


def _catmull_rom_samples(
    points: Sequence[Sequence[float]], steps_per_segment: int
) -> list[Any]:
    pts = [Vector((float(p[0]), float(p[1]), float(p[2]))) for p in points]
    if len(pts) < 2:
        raise ValueError("add_pipe_curve requires at least 2 control points")
    if len(pts) == 2 or steps_per_segment <= 1:
        return pts

    padded = [pts[0] + (pts[0] - pts[1])] + pts + [pts[-1] + (pts[-1] - pts[-2])]
    out: list[Any] = []
    for i in range(len(pts) - 1):
        p0, p1, p2, p3 = padded[i], padded[i + 1], padded[i + 2], padded[i + 3]
        for s in range(steps_per_segment):
            t = s / float(steps_per_segment)
            t2 = t * t
            t3 = t2 * t
            pos = 0.5 * (
                (2.0 * p1)
                + (-p0 + p2) * t
                + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * t2
                + (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * t3
            )
            out.append(pos)
    out.append(pts[-1])
    return out


def add_pipe_curve(
    name: str,
    points: Sequence[Sequence[float]],
    radius: float = 0.024,
    *,
    radial_segments: int = 10,
    curve_steps: int = 8,
    smooth_curve: bool = True,
    cap_ends: bool = True,
    mat: Any = None,
    parent: Any = None,
    collection: Any = None,
) -> Any:
    """Create a smooth swept conduit/cable mesh along 3D control points using parallel transport frames.

    Produces a real MESH object immediately (no bpy.ops dependency) with zero twist artifacts.
    """
    _require_bpy()
    if smooth_curve and len(points) >= 3:
        path = _catmull_rom_samples(points, max(2, int(curve_steps)))
    else:
        path = [Vector((float(p[0]), float(p[1]), float(p[2]))) for p in points]

    # Deduplicate adjacent near-identical points
    cleaned: list[Any] = [path[0]]
    for pt in path[1:]:
        if (pt - cleaned[-1]).length > 1e-6:
            cleaned.append(pt)
    if len(cleaned) < 2:
        raise ValueError(f"Pipe {name!r} has degenerate control points")

    # Tangents
    tangents: list[Any] = []
    n_pts = len(cleaned)
    for i in range(n_pts):
        if i == 0:
            t = cleaned[1] - cleaned[0]
        elif i == n_pts - 1:
            t = cleaned[-1] - cleaned[-2]
        else:
            t = cleaned[i + 1] - cleaned[i - 1]
        if t.length < 1e-8:
            t = Vector((0.0, 0.0, 1.0))
        tangents.append(t.normalized())

    # Initial normal via parallel transport (Bishop frame)
    t0 = tangents[0]
    ref = Vector((0.0, 0.0, 1.0)) if abs(t0.z) < 0.9 else Vector((1.0, 0.0, 0.0))
    normal = (ref - t0 * ref.dot(t0)).normalized()

    n_rad = max(4, int(radial_segments))
    r = float(radius)
    bm = bmesh.new()
    rings: list[list[Any]] = []

    for i, center in enumerate(cleaned):
        t = tangents[i]
        if i > 0:
            rot = tangents[i - 1].rotation_difference(t)
            normal = (rot @ normal)
            normal = (normal - t * normal.dot(t))
            if normal.length < 1e-6:
                ref = Vector((0.0, 0.0, 1.0)) if abs(t.z) < 0.9 else Vector((1.0, 0.0, 0.0))
                normal = (ref - t * ref.dot(t))
            normal.normalize()
        binormal = t.cross(normal).normalized()

        ring: list[Any] = []
        for j in range(n_rad):
            ang = (2.0 * math.pi * j) / n_rad
            offset = (normal * math.cos(ang) + binormal * math.sin(ang)) * r
            ring.append(bm.verts.new(center + offset))
        rings.append(ring)

    for i in range(len(rings) - 1):
        r_a, r_b = rings[i], rings[i + 1]
        for j in range(n_rad):
            jn = (j + 1) % n_rad
            bm.faces.new((r_a[j], r_a[jn], r_b[jn], r_b[j]))

    if cap_ends:
        bm.faces.new(list(reversed(rings[0])))
        bm.faces.new(list(rings[-1]))

    return _create_mesh_object(
        name,
        bm,
        location=(0.0, 0.0, 0.0),
        rotation=(0.0, 0.0, 0.0),
        mat=mat,
        parent=parent,
        collection=collection,
        smooth_angle=55.0,
    )


def add_dome(
    name: str,
    radius: float,
    *,
    segments: int = 24,
    rings: int = 12,
    hemisphere: bool = True,
    height_scale: float = 1.0,
    location: Sequence[float] = (0.0, 0.0, 0.0),
    rotation: Sequence[float] = (0.0, 0.0, 0.0),
    cap_bottom: bool = True,
    mat: Any = None,
    parent: Any = None,
    collection: Any = None,
) -> Any:
    """Create a smooth dome (hemisphere resting at local Z=0) or full sphere/ellipsoid."""
    _require_bpy()
    r = float(radius)
    n_seg = max(6, int(segments))
    n_ring = max(3, int(rings))
    z_scale = float(height_scale)

    bm = bmesh.new()
    top_vert = bm.verts.new((0.0, 0.0, r * z_scale))
    lat_rings: list[list[Any]] = []

    if hemisphere:
        phi_max = math.pi * 0.5
        ring_indices = range(1, n_ring + 1)
    else:
        phi_max = math.pi
        ring_indices = range(1, n_ring)

    for ri in ring_indices:
        phi = (phi_max * ri) / float(n_ring)
        sp, cp = math.sin(phi), math.cos(phi)
        ring: list[Any] = []
        for si in range(n_seg):
            theta = (2.0 * math.pi * si) / n_seg
            x = r * sp * math.cos(theta)
            y = r * sp * math.sin(theta)
            z = r * cp * z_scale
            ring.append(bm.verts.new((x, y, z)))
        lat_rings.append(ring)

    # Top cap triangles
    first_ring = lat_rings[0]
    for si in range(n_seg):
        sn = (si + 1) % n_seg
        bm.faces.new((top_vert, first_ring[si], first_ring[sn]))

    # Quad bands
    for ri in range(len(lat_rings) - 1):
        ra, rb = lat_rings[ri], lat_rings[ri + 1]
        for si in range(n_seg):
            sn = (si + 1) % n_seg
            bm.faces.new((ra[si], rb[si], rb[sn], ra[sn]))

    if hemisphere:
        if cap_bottom:
            bm.faces.new(list(reversed(lat_rings[-1])))
    else:
        bot_vert = bm.verts.new((0.0, 0.0, -r * z_scale))
        last_ring = lat_rings[-1]
        for si in range(n_seg):
            sn = (si + 1) % n_seg
            bm.faces.new((last_ring[si], bot_vert, last_ring[sn]))

    return _create_mesh_object(
        name,
        bm,
        location=location,
        rotation=rotation,
        mat=mat,
        parent=parent,
        collection=collection,
        smooth_angle=55.0,
    )


def add_lathe(
    name: str,
    profile_rz: Sequence[tuple[float, float]],
    *,
    segments: int = 32,
    location: Sequence[float] = (0.0, 0.0, 0.0),
    rotation: Sequence[float] = (0.0, 0.0, 0.0),
    close_profile: bool = False,
    mat: Any = None,
    parent: Any = None,
    collection: Any = None,
    smooth_angle: float = 45.0,
) -> Any:
    """Revolve a 2D (radius, z) profile around local Z (ideal for dishes & engine nozzles)."""
    _require_bpy()
    if len(profile_rz) < 2:
        raise ValueError("add_lathe requires at least 2 (r, z) points")

    n_seg = max(6, int(segments))
    bm = bmesh.new()
    rings: list[list[Any] | Any] = []

    for r_raw, z_raw in profile_rz:
        r = float(r_raw)
        z = float(z_raw)
        if abs(r) < 1e-6:
            rings.append(bm.verts.new((0.0, 0.0, z)))
        else:
            ring = []
            for s in range(n_seg):
                ang = (2.0 * math.pi * s) / n_seg
                ring.append(bm.verts.new((r * math.cos(ang), r * math.sin(ang), z)))
            rings.append(ring)

    pair_count = len(rings) if close_profile else len(rings) - 1
    for i in range(pair_count):
        a = rings[i]
        b = rings[(i + 1) % len(rings)]
        if isinstance(a, list) and isinstance(b, list):
            for s in range(n_seg):
                sn = (s + 1) % n_seg
                bm.faces.new((a[s], a[sn], b[sn], b[s]))
        elif not isinstance(a, list) and isinstance(b, list):
            for s in range(n_seg):
                sn = (s + 1) % n_seg
                bm.faces.new((a, b[sn], b[s]))
        elif isinstance(a, list) and not isinstance(b, list):
            for s in range(n_seg):
                sn = (s + 1) % n_seg
                bm.faces.new((a[s], a[sn], b))

    return _create_mesh_object(
        name,
        bm,
        location=location,
        rotation=rotation,
        mat=mat,
        parent=parent,
        collection=collection,
        smooth_angle=smooth_angle,
    )


def add_bolt_row(
    name: str,
    start: Sequence[float],
    end: Sequence[float],
    count: int,
    *,
    radius: float = 0.011,
    height: float = 0.009,
    sides: int = 6,
    normal: Sequence[float] = (0.0, 0.0, 1.0),
    mat: Any = None,
    parent: Any = None,
    collection: Any = None,
) -> Any:
    """Create a merged single-mesh row of hex/round fastener bolts from `start` to `end`."""
    _require_bpy()
    p0 = Vector((float(start[0]), float(start[1]), float(start[2])))
    p1 = Vector((float(end[0]), float(end[1]), float(end[2])))
    n_dir = Vector((float(normal[0]), float(normal[1]), float(normal[2]))).normalized()
    n_count = max(1, int(count))

    z_axis = Vector((0.0, 0.0, 1.0))
    if z_axis.dot(n_dir) < -0.999999:
        rot_mat = Quaternion((1.0, 0.0, 0.0), math.pi).to_matrix().to_4x4()
    else:
        rot_mat = z_axis.rotation_difference(n_dir).to_matrix().to_4x4()

    bm = bmesh.new()
    for i in range(n_count):
        t = 0.5 if n_count == 1 else i / float(n_count - 1)
        pos = p0.lerp(p1, t) + n_dir * (height * 0.5)
        xform = Matrix.Translation(pos) @ rot_mat
        bmesh.ops.create_cone(
            bm,
            cap_ends=True,
            cap_tris=False,
            segments=max(4, int(sides)),
            radius1=float(radius),
            radius2=float(radius) * 0.92,
            depth=float(height),
            matrix=xform,
        )

    return _create_mesh_object(
        name,
        bm,
        location=(0.0, 0.0, 0.0),
        rotation=(0.0, 0.0, 0.0),
        mat=mat,
        parent=parent,
        collection=collection,
        smooth_angle=30.0,
    )


def add_louver_panel(
    name: str,
    width: float,
    height: float,
    depth: float = 0.032,
    *,
    slats: int = 6,
    slat_angle_deg: float = 28.0,
    frame_thickness: float = 0.018,
    location: Sequence[float] = (0.0, 0.0, 0.0),
    rotation: Sequence[float] = (0.0, 0.0, 0.0),
    mat: Any = None,
    frame_mat: Any = None,
    parent: Any = None,
    collection: Any = None,
) -> Any:
    """Create a merged aerospace ventilation louver grille facing local -Y (front)."""
    _require_bpy()
    w, h, d = float(width), float(height), float(depth)
    ft = min(float(frame_thickness), w * 0.2, h * 0.2)
    n_slats = max(2, int(slats))
    angle = math.radians(float(slat_angle_deg))
    use_two_mats = frame_mat is not None and frame_mat is not mat

    bm = bmesh.new()
    # Outer 4-bar frame + recessed backing plate
    frame_parts = [
        ((w, d, ft), (0.0, 0.0, (h - ft) * 0.5)),
        ((w, d, ft), (0.0, 0.0, -(h - ft) * 0.5)),
        ((ft, d, h - 2.0 * ft), (-(w - ft) * 0.5, 0.0, 0.0)),
        ((ft, d, h - 2.0 * ft), ((w - ft) * 0.5, 0.0, 0.0)),
        ((w - ft, d * 0.22, h - ft), (0.0, d * 0.36, 0.0)),
    ]
    for (sx, sy, sz), (px, py, pz) in frame_parts:
        m = Matrix.Translation((px, py, pz)) @ Matrix.Diagonal((sx, sy, sz, 1.0))
        ret = bmesh.ops.create_cube(bm, size=1.0, matrix=m)
        if use_two_mats:
            verts_set = set(ret["verts"])
            for f in bm.faces:
                if all(v in verts_set for v in f.verts):
                    f.material_index = 1

    inner_w = max(0.01, w - 2.0 * ft)
    inner_h = max(0.01, h - 2.0 * ft)
    slat_thick = min(0.012, (inner_h / n_slats) * 0.36)
    slat_depth = d * 0.78
    rot_slat = Matrix.Rotation(angle, 4, "X")

    for i in range(n_slats):
        t = (i + 0.5) / float(n_slats)
        z = -inner_h * 0.5 + t * inner_h
        m = (
            Matrix.Translation((0.0, -d * 0.05, z))
            @ rot_slat
            @ Matrix.Diagonal((inner_w, slat_depth, slat_thick, 1.0))
        )
        bmesh.ops.create_cube(bm, size=1.0, matrix=m)

    obj = _create_mesh_object(
        name,
        bm,
        location=location,
        rotation=rotation,
        mat=mat,
        parent=parent,
        collection=collection,
        smooth_angle=30.0,
    )
    if use_two_mats:
        if not obj.data.materials:
            obj.data.materials.append(mat)
        obj.data.materials.append(frame_mat)
    return obj


def add_radiator_bank(
    name: str,
    fin_count: int,
    fin_size: Sequence[float],
    spacing: float,
    *,
    axis: str = "Z",
    location: Sequence[float] = (0.0, 0.0, 0.0),
    rotation: Sequence[float] = (0.0, 0.0, 0.0),
    bevel: float = 0.004,
    mat: Any = None,
    parent: Any = None,
    collection: Any = None,
) -> Any:
    """Create a merged thermal radiator fin array centered on its local origin."""
    _require_bpy()
    n_fins = max(1, int(fin_count))
    sx, sy, sz = float(fin_size[0]), float(fin_size[1]), float(fin_size[2])
    ax = axis.upper()
    if ax not in ("X", "Y", "Z"):
        raise ValueError(f"axis must be 'X', 'Y', or 'Z', got {axis!r}")

    bm = bmesh.new()
    span = (n_fins - 1) * float(spacing)
    for i in range(n_fins):
        offset = -0.5 * span + i * float(spacing)
        pos = (
            offset if ax == "X" else 0.0,
            offset if ax == "Y" else 0.0,
            offset if ax == "Z" else 0.0,
        )
        m = Matrix.Translation(pos) @ Matrix.Diagonal((sx, sy, sz, 1.0))
        ret = bmesh.ops.create_cube(bm, size=1.0, matrix=m)
        if bevel > 1e-5:
            verts_set = set(ret["verts"])
            edges = [e for e in bm.edges if e.verts[0] in verts_set and e.verts[1] in verts_set]
            safe_b = min(float(bevel), min(sx, sy, sz) * 0.35)
            if edges and safe_b > 1e-5:
                bmesh.ops.bevel(
                    bm,
                    geom=edges,
                    offset=safe_b,
                    offset_type="OFFSET",
                    segments=1,
                    profile=0.5,
                    affect="EDGES",
                    clamp_overlap=True,
                )

    return _create_mesh_object(
        name,
        bm,
        location=location,
        rotation=rotation,
        mat=mat,
        parent=parent,
        collection=collection,
        smooth_angle=35.0,
    )


def add_plate_with_bevel(
    name: str,
    width: float,
    height: float,
    thickness: float,
    *,
    bevel: float = 0.012,
    segments: int = 2,
    inset_border: float = 0.0,
    inset_depth: float = 0.0,
    location: Sequence[float] = (0.0, 0.0, 0.0),
    rotation: Sequence[float] = (0.0, 0.0, 0.0),
    mat: Any = None,
    parent: Any = None,
    collection: Any = None,
) -> Any:
    """Create an armor panel plate oriented facing local -Y (width=X, thickness=Y, height=Z).

    Supports optional chamfered front recess via `inset_border` & `inset_depth`.
    """
    _require_bpy()
    w, t, h = float(width), float(thickness), float(height)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Diagonal((w, t, h, 1.0)))

    if inset_border > 1e-5 and inset_depth > 1e-5:
        front_faces = [f for f in bm.faces if f.normal.y < -0.9]
        if front_faces:
            bmesh.ops.inset_individual(
                bm,
                faces=front_faces,
                thickness=min(float(inset_border), min(w, h) * 0.35),
                depth=-min(float(inset_depth), t * 0.6),
                use_even_offset=True,
            )

    safe_bevel = min(float(bevel), min(w, t, h) * 0.38)
    if safe_bevel > 1e-5:
        bmesh.ops.bevel(
            bm,
            geom=list(bm.edges),
            offset=safe_bevel,
            offset_type="OFFSET",
            segments=max(1, int(segments)),
            profile=0.5,
            affect="EDGES",
            clamp_overlap=True,
        )

    return _create_mesh_object(
        name,
        bm,
        location=location,
        rotation=rotation,
        mat=mat,
        parent=parent,
        collection=collection,
        smooth_angle=38.0,
        weighted_normal=True,
    )


# ---------------------------------------------------------------------------
# Optional Preview Lighting Rig (Isolated in _Preview, Never Exported to GLB)
# ---------------------------------------------------------------------------


def add_mars_preview_rig(
    target: Sequence[float] = (0.0, 0.0, 1.0),
    camera_loc: Sequence[float] = (2.6, -4.4, 2.0),
    pad_radius: float | None = None,
) -> dict[str, Any]:
    """Create Martian twilight preview lights, camera, and optional reference deck in `_Preview`.

    Objects in `_Preview` are automatically excluded by `export_glb()`.
    """
    _require_bpy()
    col = ensure_collection(PREVIEW_COLLECTION_NAME)
    for obj in list(col.objects):
        bpy.data.objects.remove(obj, do_unlink=True)

    # Key sun matching MarsOutpostScene sunDir=(-0.76, 0.245, -0.60) -> Blender (-0.76, +0.60, +0.245)
    sun_data = bpy.data.lights.new("Preview_MarsSun", type="SUN")
    sun_data.energy = 3.2
    sun_data.color = hex_to_linear_rgba("#ffc099")[:3]
    sun_obj = bpy.data.objects.new("Preview_MarsSun", sun_data)
    sun_dir = Vector((-0.76, 0.60, 0.245)).normalized()
    sun_obj.rotation_euler = sun_dir.to_track_quat("Z", "Y").to_euler("XYZ")
    _link_object(sun_obj, col)

    # Cool front-right twilight fill light matching Three.js skyFill at (16, 11, 18) -> Blender (16, -18, 11)
    fill_data = bpy.data.lights.new("Preview_TwilightFill", type="SUN")
    fill_data.energy = 1.15
    fill_data.color = hex_to_linear_rgba("#9eb6f4")[:3]
    fill_obj = bpy.data.objects.new("Preview_TwilightFill", fill_data)
    fill_dir = Vector((16.0, -18.0, 11.0)).normalized()
    fill_obj.rotation_euler = fill_dir.to_track_quat("Z", "Y").to_euler("XYZ")
    _link_object(fill_obj, col)

    # Subtle regolith bounce light from below-front
    bounce_data = bpy.data.lights.new("Preview_RegolithBounce", type="AREA")
    bounce_data.energy = 45.0
    bounce_data.size = 6.0
    bounce_data.color = hex_to_linear_rgba("#8a4e3d")[:3]
    bounce_obj = bpy.data.objects.new("Preview_RegolithBounce", bounce_data)
    bounce_obj.location = (0.0, -3.5, 0.25)
    bounce_obj.rotation_euler = (math.radians(95.0), 0.0, 0.0)
    _link_object(bounce_obj, col)

    # World twilight backdrop
    world = bpy.context.scene.world
    if world is None:
        world = bpy.data.worlds.new("MarsTwilightWorld")
        bpy.context.scene.world = world
    if world.node_tree:
        bg = next((n for n in world.node_tree.nodes if n.type == "BACKGROUND"), None)
        if bg is not None:
            _set_socket(bg, ("Color",), hex_to_linear_rgba("#382834"))
            _set_socket(bg, ("Strength",), 0.7)

    # Preview camera aimed at target
    cam_data = bpy.data.cameras.new("Preview_Camera")
    cam_data.lens = 45.0
    cam_obj = bpy.data.objects.new("Preview_Camera", cam_data)
    cam_pos = Vector((float(camera_loc[0]), float(camera_loc[1]), float(camera_loc[2])))
    tgt_pos = Vector((float(target[0]), float(target[1]), float(target[2])))
    cam_obj.location = cam_pos
    cam_obj.rotation_euler = (tgt_pos - cam_pos).to_track_quat("-Z", "Y").to_euler("XYZ")
    _link_object(cam_obj, col)
    bpy.context.scene.camera = cam_obj

    created: dict[str, Any] = {
        "collection": col,
        "sun": sun_obj,
        "fill": fill_obj,
        "camera": cam_obj,
    }
    if pad_radius is not None and pad_radius > 0:
        ref_mat = _create_pbr_material("_preview_pad", "#523734", metallic=0.16, roughness=0.80)
        pad_disc = add_cylinder(
            "Preview_PadDeck",
            radius_bottom=float(pad_radius),
            radius_top=float(pad_radius) * 0.96,
            depth=0.06,
            vertices=24,
            location=(0.0, 0.0, -0.03),
            mat=ref_mat,
            collection=col,
        )
        created["pad_disc"] = pad_disc
    return created


# ---------------------------------------------------------------------------
# Evaluation, Validation & GLB Export
# ---------------------------------------------------------------------------


def _is_in_preview_collection(obj: Any) -> bool:
    return any(col.name == PREVIEW_COLLECTION_NAME for col in obj.users_collection)


def _collect_hierarchy(root_obj: Any | None) -> list[Any]:
    _require_bpy()
    if root_obj is not None:
        result: list[Any] = []
        stack = [root_obj]
        while stack:
            curr = stack.pop()
            result.append(curr)
            stack.extend(curr.children)
        return result
    return [
        obj
        for obj in bpy.data.objects
        if not _is_in_preview_collection(obj) and obj.type in ("MESH", "EMPTY")
    ]


def compute_scene_stats(root_obj: Any | None = None) -> dict[str, Any]:
    """Compute evaluated triangle count, vertex count, and world bounding box."""
    _require_bpy()
    bpy.context.view_layer.update()
    depsgraph = bpy.context.evaluated_depsgraph_get()
    objs = _collect_hierarchy(root_obj)

    min_x = min_y = min_z = math.inf
    max_x = max_y = max_z = -math.inf
    tri_count = 0
    vert_count = 0
    mesh_count = 0
    empty_count = 0
    empty_meshes: list[str] = []
    nan_meshes: list[str] = []

    for obj in objs:
        if obj.type == "EMPTY":
            empty_count += 1
            continue
        if obj.type != "MESH":
            continue
        mesh_count += 1
        eval_obj = obj.evaluated_get(depsgraph)
        eval_mesh = eval_obj.to_mesh()
        try:
            eval_mesh.calc_loop_triangles()
            n_tris = len(eval_mesh.loop_triangles)
            n_verts = len(eval_mesh.vertices)
            tri_count += n_tris
            vert_count += n_verts
            if n_tris == 0 or n_verts == 0:
                empty_meshes.append(obj.name)
            world_mat = eval_obj.matrix_world
            has_nan = False
            for v in eval_mesh.vertices:
                wp = world_mat @ v.co
                if not (math.isfinite(wp.x) and math.isfinite(wp.y) and math.isfinite(wp.z)):
                    has_nan = True
                    continue
                if wp.x < min_x:
                    min_x = wp.x
                if wp.y < min_y:
                    min_y = wp.y
                if wp.z < min_z:
                    min_z = wp.z
                if wp.x > max_x:
                    max_x = wp.x
                if wp.y > max_y:
                    max_y = wp.y
                if wp.z > max_z:
                    max_z = wp.z
            if has_nan:
                nan_meshes.append(obj.name)
        finally:
            eval_obj.to_mesh_clear()

    has_bounds = math.isfinite(min_x)
    bbox_blender = (
        {
            "min": (round(min_x, 4), round(min_y, 4), round(min_z, 4)),
            "max": (round(max_x, 4), round(max_y, 4), round(max_z, 4)),
            "size": (
                round(max_x - min_x, 4),
                round(max_y - min_y, 4),
                round(max_z - min_z, 4),
            ),
        }
        if has_bounds
        else None
    )
    bbox_three_glb = (
        {
            "min": (round(min_x, 4), round(min_z, 4), round(-max_y, 4)),
            "max": (round(max_x, 4), round(max_z, 4), round(-min_y, 4)),
            "size": (
                round(max_x - min_x, 4),
                round(max_z - min_z, 4),
                round(max_y - min_y, 4),
            ),
        }
        if has_bounds
        else None
    )
    bbox_three_station = (
        {
            "min": (round(min_x, 4), round(min_z + PAD_DECK_Y, 4), round(-max_y, 4)),
            "max": (round(max_x, 4), round(max_z + PAD_DECK_Y, 4), round(-min_y, 4)),
        }
        if has_bounds
        else None
    )

    return {
        "meshes": mesh_count,
        "empties": empty_count,
        "triangles": tri_count,
        "vertices": vert_count,
        "empty_meshes": empty_meshes,
        "nan_meshes": nan_meshes,
        "bbox_blender": bbox_blender,
        "bbox_three_glb": bbox_three_glb,
        "bbox_three_station": bbox_three_station,
    }


def validate_station(
    station_id: str,
    expected_names: Iterable[str] | None = None,
    *,
    root_obj: Any = None,
    z_tolerance: float = 0.015,
    min_triangles: int = 500,
    max_triangles: int = 20000,
) -> dict[str, Any]:
    """Validate station hierarchy, required nodes, Z=0 floor seating, screen quad, and tri budget."""
    _require_bpy()
    bpy.context.view_layer.update()

    errors: list[str] = []
    warnings: list[str] = []

    root_name = f"station_{station_id}"
    root = root_obj if root_obj is not None else bpy.data.objects.get(root_name)
    if root is None:
        errors.append(f"Missing root object {root_name!r}")

    objs = _collect_hierarchy(root)
    obj_by_name = {o.name: o for o in objs}

    # Required node presence
    required: list[str] = list(STATION_REQUIRED_NODES.get(station_id, ()))
    if expected_names is not None:
        for name in expected_names:
            if name not in required:
                required.append(name)

    for req_name in required:
        if req_name not in obj_by_name:
            errors.append(f"Missing required node: {req_name!r}")

    # Warn/fail on Blender auto-disambiguated '.001' suffixes on contract nodes
    for o in objs:
        if "." in o.name and any(
            o.name.startswith(prefix)
            for prefix in ("station_", "anchor_", "screen_", "anim_", "socket_", "glow_")
        ):
            errors.append(f"Contract node has illegal dot/collision suffix: {o.name!r}")

    # Unit scale check on root & animated/socket nodes
    for o in objs:
        if o.name.startswith(("station_", "anim_", "socket_", "screen_", "anchor_")):
            sx, sy, sz = o.scale
            if max(abs(sx - 1.0), abs(sy - 1.0), abs(sz - 1.0)) > 1e-3:
                errors.append(
                    f"Node {o.name!r} must have unit scale (1,1,1), got ({sx:.3f}, {sy:.3f}, {sz:.3f})"
                )

    # PulseIM azimuth pivot contract check
    if station_id == "pulseim" and "anim_dish_azimuth" in obj_by_name:
        az = obj_by_name["anim_dish_azimuth"]
        rx, ry, rz = az.rotation_euler
        if max(abs(rx), abs(ry), abs(rz)) > 1e-3:
            errors.append(
                f"anim_dish_azimuth must have zero rotation (0,0,0) so Z-spin stays vertical, got ({rx:.3f}, {ry:.3f}, {rz:.3f})"
            )

    # Geometry & Z=0 floor check
    stats = compute_scene_stats(root)
    if stats["meshes"] == 0 or stats["triangles"] == 0:
        errors.append("Station has no non-empty meshes")
    if stats["empty_meshes"]:
        errors.append(f"Zero-triangle meshes found: {stats['empty_meshes']}")
    if stats["nan_meshes"]:
        errors.append(f"Non-finite vertices found in: {stats['nan_meshes']}")

    bbox = stats["bbox_blender"]
    if bbox is None:
        errors.append("Could not compute bounding box")
    else:
        min_x, min_y, min_z = bbox["min"]
        max_x, max_y, max_z = bbox["max"]
        if abs(min_z) > float(z_tolerance):
            errors.append(
                f"Lowest mesh Z = {min_z:.4f} deviates from Z=0.0 by more than {z_tolerance:.3f}m "
                "(must sit flush on pad deck)"
            )
        pad_r = STATION_PAD_RADII.get(station_id)
        if pad_r is not None:
            max_corner_r = max(
                math.hypot(min_x, min_y),
                math.hypot(min_x, max_y),
                math.hypot(max_x, min_y),
                math.hypot(max_x, max_y),
            )
            if max_corner_r > pad_r * 1.18:
                warnings.append(
                    f"XY footprint corner radius {max_corner_r:.2f}m exceeds pad radius {pad_r:.2f}m"
                )

    if stats["triangles"] < min_triangles:
        warnings.append(
            f"Triangle count {stats['triangles']} is below recommended minimum {min_triangles}"
        )
    elif stats["triangles"] > max_triangles:
        warnings.append(
            f"Triangle count {stats['triangles']} exceeds recommended ceiling {max_triangles}"
        )

    # Screen quad geometry & winding check for the 4 CRT stations
    if station_id in SCREEN_STATIONS:
        corner_names = [f"screen_{station_id}_{c}" for c in ("tl", "tr", "br", "bl")]
        if all(n in obj_by_name for n in corner_names):
            tl, tr, br, bl = [obj_by_name[n].matrix_world.translation.copy() for n in corner_names]
            if not (tr.x > tl.x and br.x > bl.x):
                errors.append(
                    f"Screen corners X order invalid (must have tr.x > tl.x and br.x > bl.x): "
                    f"tl={tuple(round(v,3) for v in tl)}, tr={tuple(round(v,3) for v in tr)}"
                )
            if not (tl.z > bl.z and tr.z > br.z):
                errors.append(
                    f"Screen corners Z order invalid (must have tl.z > bl.z and tr.z > br.z): "
                    f"tl={tuple(round(v,3) for v in tl)}, bl={tuple(round(v,3) for v in bl)}"
                )
            right = tr - tl
            down = bl - tl
            # For front-facing screen (-Y normal), right=(+X) x down=(-Z) -> (+Y), so down x right -> (-Y)!
            front_normal = down.cross(right)
            area = front_normal.length
            if area < 0.08:
                errors.append(f"Screen quad area too small ({area:.4f} m^2)")
            else:
                front_normal.normalize()
                if front_normal.y > -0.5:
                    errors.append(
                        f"Screen front normal {tuple(round(v, 3) for v in front_normal)} does not face Blender -Y (Three.js +Z)"
                    )
                coplanar_err = abs((br - tl).dot(front_normal))
                if coplanar_err > 0.005:
                    errors.append(
                        f"Screen corners are not coplanar (error = {coplanar_err:.4f}m > 0.005m)"
                    )

    ok = len(errors) == 0
    status_label = "PASS" if ok else "FAIL"
    print(f"[validate_station:{station_id}] {status_label}")
    print(
        f"  meshes={stats['meshes']} empties={stats['empties']} "
        f"tris={stats['triangles']} verts={stats['vertices']}"
    )
    if bbox:
        print(f"  bbox_blender: min={bbox['min']} max={bbox['max']} size={bbox['size']}")
    for w in warnings:
        print(f"  WARN: {w}")
    for e in errors:
        print(f"  ERROR: {e}")

    return {"ok": ok, "errors": errors, "warnings": warnings, "stats": stats}


MERGE_PROTECTED_PREFIXES: tuple[str, ...] = (
    "station_",
    "anchor_",
    "screen_",
    "anim_",
    "socket_",
    "glow_",
)

MERGE_PROTECTED_EXACT: frozenset[str] = frozenset(
    {"dish_reflector_tilt", "console_head"}
)


def _sanitize_ident(raw: str) -> str:
    """Normalize a name to strictly lowercase ASCII [a-z0-9_] without dots."""
    cleaned = "".join(ch.lower() if ch.isalnum() else "_" for ch in str(raw))
    while "__" in cleaned:
        cleaned = cleaned.replace("__", "_")
    return cleaned.strip("_") or "part"


def _is_merge_eligible_name(name: str) -> bool:
    """Return False for any contract/pivot node name that must never be merged."""
    if name in MERGE_PROTECTED_EXACT:
        return False
    return not name.startswith(MERGE_PROTECTED_PREFIXES)


def _unique_mesh_object_name(base_name: str) -> str:
    """Guarantee a dot-free unique object/mesh name (zero Blender '.001' suffix pollution)."""
    candidate = base_name
    idx = 2
    while candidate in bpy.data.objects or candidate in bpy.data.meshes:
        candidate = f"{base_name}_{idx}"
        idx += 1
    return candidate


def merge_static_meshes(
    root_obj: Any = None,
    *,
    verbose: bool = True,
) -> dict[str, Any]:
    """Safely batch static sibling meshes sharing the same parent and single material.

    Rules & guarantees:
    - Strictly skips `station_*`, `anchor_*`, `screen_*`, `anim_*`, `socket_*`, `glow_*`,
      `dish_reflector_tilt`, `console_head`, objects with children, multi-material meshes,
      and objects inside `_Preview`.
    - Evaluates each source object's full modifier stack (`WEIGHTED_NORMAL`, `BEVEL`, etc.)
      and bakes exact per-corner split normals (`eval_mesh.corner_normals`) into the merged
      mesh via `normals_split_custom_set`, preserving bevel highlights & sharp creases 1:1.
    - Bakes geometry into each group's parent local space so animated pivots (such as
      `anim_dish_azimuth`, `dish_reflector_tilt`, and `console_head`) remain 100% intact.
    - Guarantees dot-free unique names (`batch_<parent>_<material>`) with zero `.001` suffixes.
    """
    _require_bpy()
    if bpy.context.mode != "OBJECT":
        try:
            bpy.ops.object.mode_set(mode="OBJECT")
        except Exception:
            pass

    bpy.context.view_layer.update()
    before_stats = compute_scene_stats(root_obj)
    depsgraph = bpy.context.evaluated_depsgraph_get()

    all_objs = _collect_hierarchy(root_obj)
    groups: dict[tuple[Any, Any, bool], list[Any]] = {}

    for obj in all_objs:
        if obj is root_obj or obj.type != "MESH" or obj.data is None:
            continue
        if _is_in_preview_collection(obj):
            continue
        if len(obj.children) > 0:
            continue
        if not _is_merge_eligible_name(obj.name):
            continue
        if len(obj.data.polygons) == 0:
            continue
        if len(obj.data.materials) != 1 or obj.data.materials[0] is None:
            continue

        mat = obj.data.materials[0]
        vis_shadow = bool(getattr(obj, "visible_shadow", True))
        key = (obj.parent, mat, vis_shadow)
        groups.setdefault(key, []).append(obj)

    groups_merged = 0
    meshes_removed = 0
    created_names: list[str] = []

    for (parent_obj, mat, vis_shadow), group_objs in groups.items():
        if len(group_objs) < 2:
            continue

        parent_inv = (
            parent_obj.matrix_world.inverted()
            if parent_obj is not None
            else Matrix.Identity(4)
        )

        flat_verts: list[float] = []
        flat_loop_verts: list[int] = []
        flat_loop_starts: list[int] = []
        flat_loop_totals: list[int] = []
        loop_normals: list[tuple[float, float, float]] = []
        vert_offset = 0
        loop_offset = 0
        merged_sources: list[Any] = []

        for src_obj in group_objs:
            eval_obj = src_obj.evaluated_get(depsgraph)
            eval_mesh = eval_obj.to_mesh()
            try:
                n_verts = len(eval_mesh.vertices)
                n_polys = len(eval_mesh.polygons)
                n_loops = len(eval_mesh.loops)
                if n_verts == 0 or n_polys == 0 or n_loops == 0:
                    continue

                rel_mat = parent_inv @ eval_obj.matrix_world
                normal_mat = rel_mat.to_3x3().inverted_safe().transposed()
                flipped = rel_mat.determinant() < 0.0

                for v in eval_mesh.vertices:
                    p = rel_mat @ v.co
                    flat_verts.extend((float(p.x), float(p.y), float(p.z)))

                src_normals: list[Any] | None = None
                if hasattr(eval_mesh, "corner_normals"):
                    cn_coll = eval_mesh.corner_normals
                    if len(cn_coll) == n_loops:
                        src_normals = [cn.vector.copy() for cn in cn_coll]
                if src_normals is None:
                    if hasattr(eval_mesh, "calc_normals_split"):
                        eval_mesh.calc_normals_split()
                    src_normals = [lp.normal.copy() for lp in eval_mesh.loops]

                for poly in eval_mesh.polygons:
                    start = poly.loop_start
                    total = poly.loop_total
                    if total < 3:
                        continue
                    indices = (
                        range(start + total - 1, start - 1, -1)
                        if flipped
                        else range(start, start + total)
                    )
                    flat_loop_starts.append(loop_offset)
                    flat_loop_totals.append(total)
                    for li in indices:
                        flat_loop_verts.append(
                            eval_mesh.loops[li].vertex_index + vert_offset
                        )
                        n_vec = normal_mat @ src_normals[li]
                        if n_vec.length_squared > 1e-12:
                            n_vec.normalize()
                            loop_normals.append(
                                (float(n_vec.x), float(n_vec.y), float(n_vec.z))
                            )
                        else:
                            fn = normal_mat @ poly.normal
                            if fn.length_squared > 1e-12:
                                fn.normalize()
                                loop_normals.append(
                                    (float(fn.x), float(fn.y), float(fn.z))
                                )
                            else:
                                loop_normals.append((0.0, 0.0, 1.0))
                    loop_offset += total

                vert_offset += n_verts
                merged_sources.append(src_obj)
            finally:
                eval_obj.to_mesh_clear()

        total_verts = len(flat_verts) // 3
        total_loops = len(flat_loop_verts)
        total_polys = len(flat_loop_starts)
        if total_verts == 0 or total_polys == 0 or len(merged_sources) < 2:
            continue

        parent_tag = _sanitize_ident(
            parent_obj.name if parent_obj is not None else "scene"
        )
        mat_tag = _sanitize_ident(mat.name)
        merged_name = _unique_mesh_object_name(f"batch_{parent_tag}_{mat_tag}")

        merged_mesh = bpy.data.meshes.new(merged_name)
        merged_mesh.vertices.add(total_verts)
        merged_mesh.vertices.foreach_set("co", flat_verts)

        merged_mesh.loops.add(total_loops)
        merged_mesh.loops.foreach_set("vertex_index", flat_loop_verts)

        merged_mesh.polygons.add(total_polys)
        merged_mesh.polygons.foreach_set("loop_start", flat_loop_starts)
        merged_mesh.polygons.foreach_set("loop_total", flat_loop_totals)
        merged_mesh.polygons.foreach_set("use_smooth", [True] * total_polys)

        merged_mesh.update(calc_edges=True)
        merged_mesh.normals_split_custom_set(loop_normals)
        merged_mesh.update()
        merged_mesh.materials.append(mat)

        merged_obj = bpy.data.objects.new(merged_name, merged_mesh)
        merged_obj.location = (0.0, 0.0, 0.0)
        merged_obj.rotation_mode = "XYZ"
        merged_obj.rotation_euler = (0.0, 0.0, 0.0)
        merged_obj.scale = (1.0, 1.0, 1.0)
        if hasattr(merged_obj, "visible_shadow"):
            merged_obj.visible_shadow = vis_shadow

        target_cols = list(merged_sources[0].users_collection)
        if target_cols:
            for col in target_cols:
                _link_object(merged_obj, col)
        else:
            _link_object(merged_obj, None)

        if parent_obj is not None:
            parent_to(merged_obj, parent_obj, keep_transform=False)

        old_meshes = [o.data for o in merged_sources if o.data is not None]
        for src_obj in merged_sources:
            bpy.data.objects.remove(src_obj, do_unlink=True)
        for old_mesh in old_meshes:
            if old_mesh.users == 0:
                bpy.data.meshes.remove(old_mesh)

        groups_merged += 1
        meshes_removed += len(merged_sources) - 1
        created_names.append(merged_name)

    bpy.context.view_layer.update()
    after_stats = compute_scene_stats(root_obj)

    tri_delta = after_stats["triangles"] - before_stats["triangles"]
    dot_names = [o.name for o in _collect_hierarchy(root_obj) if "." in o.name]

    if verbose:
        print(
            f"[merge_static_meshes] meshes: {before_stats['meshes']} -> {after_stats['meshes']} "
            f"(-{meshes_removed}) | tris: {before_stats['triangles']} -> {after_stats['triangles']} "
            f"(delta={tri_delta}) | groups_merged={groups_merged}"
        )
        if tri_delta != 0:
            print(f"  WARN: triangle count changed by {tri_delta} after static merge")
        if dot_names:
            print(f"  WARN: unexpected dot-suffixed names after merge: {dot_names}")

    return {
        "meshes_before": before_stats["meshes"],
        "meshes_after": after_stats["meshes"],
        "tris_before": before_stats["triangles"],
        "tris_after": after_stats["triangles"],
        "tri_delta": tri_delta,
        "groups_merged": groups_merged,
        "meshes_removed": meshes_removed,
        "created_names": created_names,
        "dot_names": dot_names,
    }


def export_glb(
    filepath: str | Path,
    root_obj: Any = None,
    *,
    export_apply: bool = True,
    merge_static: bool = True,
) -> dict[str, Any]:
    """Export station model to GLB (Y-up, Draco OFF, preview collection excluded).

    IMPORTANT on `export_apply=True` and `merge_static=True`:
    - When `merge_static=True` (default), static sibling meshes sharing the same parent
      and material are safely merged with baked evaluated split/weighted normals before
      export, cutting WebGL draw calls while keeping all `station_*`, `anchor_*`,
      `screen_*`, `anim_*`, `socket_*`, `glow_*`, `dish_reflector_tilt`, and `console_head`
      nodes untouched.
    - `export_apply=True` applies modifiers on any remaining unmerged meshes without
      destroying parent-child hierarchy, object origins, or Empty pivots.
    - All `station_*`, `anim_*`, and `socket_*` nodes MUST maintain scale=(1,1,1)
      (verified by `validate_station`) so pivots like `anim_dish_azimuth` and
      `anim_dish_bar_0..6` rotate/scale cleanly in Three.js.
    """
    _require_bpy()
    out_path = Path(filepath)
    out_path.parent.mkdir(parents=True, exist_ok=True)

    if bpy.context.mode != "OBJECT":
        try:
            bpy.ops.object.mode_set(mode="OBJECT")
        except Exception:
            pass

    merge_summary = merge_static_meshes(root_obj, verbose=True) if merge_static else None

    export_objs = _collect_hierarchy(root_obj)
    if not export_objs:
        raise RuntimeError("export_glb: no objects found to export")

    for obj in bpy.data.objects:
        obj.select_set(False)
    for obj in export_objs:
        obj.select_set(True)
    if root_obj is not None:
        bpy.context.view_layer.objects.active = root_obj
    else:
        bpy.context.view_layer.objects.active = export_objs[0]

    desired_kwargs: dict[str, Any] = {
        "filepath": str(out_path),
        "export_format": "GLB",
        "use_selection": True,
        "export_yup": True,
        "export_apply": bool(export_apply),
        "export_materials": "EXPORT",
        "export_normals": True,
        "export_tangents": False,
        "export_cameras": False,
        "export_lights": False,
        "export_extras": False,
        "export_draco_mesh_compression_enable": False,
    }

    # Filter kwargs against the live Blender 5.3.1 glTF exporter RNA schema for forward safety.
    supported_props = set(bpy.ops.export_scene.gltf.get_rna_type().properties.keys())
    safe_kwargs = {k: v for k, v in desired_kwargs.items() if k in supported_props}

    result = bpy.ops.export_scene.gltf(**safe_kwargs)
    if "FINISHED" not in result:
        raise RuntimeError(f"glTF export did not finish cleanly: {result}")

    stats = compute_scene_stats(root_obj)
    file_bytes = out_path.stat().st_size if out_path.exists() else 0
    file_kb = file_bytes / 1024.0

    print(f"[export_glb] Exported -> {out_path}")
    print(
        f"  size={file_bytes} bytes ({file_kb:.1f} KB) | "
        f"meshes={stats['meshes']} empties={stats['empties']} tris={stats['triangles']}"
    )
    if stats["bbox_blender"]:
        print(f"  bbox_blender={stats['bbox_blender']}")
    if stats["bbox_three_glb"]:
        print(f"  bbox_three_glb={stats['bbox_three_glb']}")

    return {
        "filepath": str(out_path),
        "bytes": file_bytes,
        "kb": round(file_kb, 2),
        "merge": merge_summary,
        **stats,
    }
