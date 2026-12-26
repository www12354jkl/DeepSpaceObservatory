"""Mars Outpost sculpted basalt & ventifact rock prototypes — Blender 5.3.1 generator.

Exports ``public/models/mars/mars_rocks.glb`` containing 5 independent rock prototype meshes
parented directly under ``mars_rocks`` (EMPTY, origin (0,0,0), zero rotation, unit scale):
  1. ``rock_ventifact`` — Wind-carved tri-ridged Martian ventifact (dreikanter) with concave facets
  2. ``rock_slab``      — Horizontally layered, stepped basalt fracture slab
  3. ``rock_outcrop``   — Sedimentary mini-outcrop with undercut wind-erosion notch & dipping cap
  4. ``rock_boulder``   — Angular ejecta boulder with crisp multi-plane spall fractures
  5. ``rock_cluster``   — 4-stone half-embedded angular gravel/cobble cluster

Contract notes:
- Pure ``bmesh`` deterministic algorithms (zero ``bpy.ops`` dependency, Blender 5.3.1 safe).
- Normalized horizontal radius ≈ 1.00 m around origin (0, 0), base slightly below Z = 0.0
  so Three.js ``scatterBasalt`` (``heightAt - size * 0.1``) embeds every rock cleanly on slopes.
- Shared single material ``mars_rock_mat``: Principled BSDF base ``#ffffff`` (multiplied by
  Three.js ``InstancedMesh.setColorAt``), roughness ``0.95``, metallic ``0.04``.
- Exported via ``mc.export_glb(..., merge_static=False)`` so all 5 prototype names remain intact.
- Target triangle budget: 1,300–1,900 tris total (expected ~1,552 tris, < 80 KB GLB).

Usage inside Blender 5.3.1:
    blender --background --python scripts/blender/build_mars_rocks.py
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
    from mathutils import Vector  # type: ignore[import-not-found]
except ImportError:
    bpy = bmesh = Vector = None  # type: ignore[assignment]


ROCK_COLLECTION = "MarsRocks"
ROOT_NAME = "mars_rocks"
MATERIAL_NAME = "mars_rock_mat"
DEFAULT_EXPORT_PATH = _SCRIPT_DIR.parents[1] / "public" / "models" / "mars" / "mars_rocks.glb"

PROTOTYPE_NAMES: tuple[str, ...] = (
    "rock_ventifact",
    "rock_slab",
    "rock_outcrop",
    "rock_boulder",
    "rock_cluster",
)

# ---------------------------------------------------------------------------
# Pure-Python Deterministic Geometry Kernels (testable outside Blender)
# ---------------------------------------------------------------------------

Vec3 = tuple[float, float, float]


def _v_add(a: Vec3, b: Vec3) -> Vec3:
    return (a[0] + b[0], a[1] + b[1], a[2] + b[2])


def _v_sub(a: Vec3, b: Vec3) -> Vec3:
    return (a[0] - b[0], a[1] - b[1], a[2] - b[2])


def _v_scale(a: Vec3, s: float) -> Vec3:
    return (a[0] * s, a[1] * s, a[2] * s)


def _v_dot(a: Vec3, b: Vec3) -> float:
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]


def _v_cross(a: Vec3, b: Vec3) -> Vec3:
    return (
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    )


def _v_norm(a: Vec3) -> Vec3:
    length = math.sqrt(_v_dot(a, a))
    if length < 1e-12:
        return (0.0, 0.0, 1.0)
    return (a[0] / length, a[1] / length, a[2] / length)


def _rot_xyz(p: Vec3, rx: float, ry: float, rz: float) -> Vec3:
    x, y, z = p
    cx, sx = math.cos(rx), math.sin(rx)
    y, z = y * cx - z * sx, y * sx + z * cx
    cy, sy = math.cos(ry), math.sin(ry)
    x, z = x * cy + z * sy, -x * sy + z * cy
    cz, sz = math.cos(rz), math.sin(rz)
    x, y = x * cz - y * sz, x * sz + y * cz
    return (x, y, z)


def _apply_shear_planes(
    p: Vec3,
    planes: Sequence[tuple[Vec3, float, float]],
) -> Vec3:
    """Clip a point gently against oriented fracture/wind-erosion planes."""
    x, y, z = p
    for normal_raw, dist, strength in planes:
        nx, ny, nz = _v_norm(normal_raw)
        proj = x * nx + y * ny + z * nz
        if proj > dist:
            push = (proj - dist) * strength
            x -= nx * push
            y -= ny * push
            z -= nz * push
    return (x, y, z)


def _signed_volume(verts: Sequence[Vec3], faces: Sequence[tuple[int, ...]]) -> float:
    vol = 0.0
    for f in faces:
        if len(f) < 3:
            continue
        p0 = verts[f[0]]
        for i in range(1, len(f) - 1):
            p1 = verts[f[i]]
            p2 = verts[f[i + 1]]
            vol += _v_dot(p0, _v_cross(p1, p2)) / 6.0
    return vol


def _ensure_outward_winding(
    verts: Sequence[Vec3],
    faces: Sequence[tuple[int, ...]],
) -> list[tuple[int, ...]]:
    if _signed_volume(verts, faces) >= 0.0:
        return list(faces)
    return [tuple(reversed(f)) for f in faces]


def _normalize_mesh_data(
    verts: Sequence[Vec3],
    faces: Sequence[tuple[int, ...]],
    *,
    target_xy_radius: float = 1.0,
    target_min_z: float = -0.32,
) -> tuple[list[Vec3], list[tuple[int, ...]]]:
    """Center mesh horizontally around XY bbox midpoint, normalize radius≈1.0, and seat base < 0."""
    xs = [v[0] for v in verts]
    ys = [v[1] for v in verts]
    zs = [v[2] for v in verts]
    cx = (min(xs) + max(xs)) * 0.5
    cy = (min(ys) + max(ys)) * 0.5
    cz_bot = min(zs)

    centered = [(v[0] - cx, v[1] - cy, v[2] - cz_bot) for v in verts]
    max_r = max(math.hypot(v[0], v[1]) for v in centered)
    scale = (target_xy_radius / max_r) if max_r > 1e-6 else 1.0

    # Shift vertically so the lowest point sinks to target_min_z (embed-safe on slopes)
    out_verts = [
        (v[0] * scale, v[1] * scale, v[2] * scale + target_min_z)
        for v in centered
    ]
    out_faces = _ensure_outward_winding(out_verts, faces)
    return out_verts, out_faces


def _build_icosphere_data(subdivisions: int = 2) -> tuple[list[Vec3], list[tuple[int, int, int]]]:
    """Pure-Python deterministic icosphere (subdiv=1 -> 80 tris, subdiv=2 -> 320 tris)."""
    phi = (1.0 + math.sqrt(5.0)) * 0.5
    base_verts: list[Vec3] = [
        (-1, phi, 0), (1, phi, 0), (-1, -phi, 0), (1, -phi, 0),
        (0, -1, phi), (0, 1, phi), (0, -1, -phi), (0, 1, -phi),
        (phi, 0, -1), (phi, 0, 1), (-phi, 0, -1), (-phi, 0, 1),
    ]
    verts = [_v_norm(v) for v in base_verts]
    faces: list[tuple[int, int, int]] = [
        (0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11),
        (1, 5, 9), (5, 11, 4), (11, 10, 2), (10, 7, 6), (7, 1, 8),
        (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9),
        (4, 9, 5), (2, 4, 11), (6, 2, 10), (8, 6, 7), (9, 8, 1),
    ]

    for _ in range(max(0, int(subdivisions))):
        edge_cache: dict[tuple[int, int], int] = {}
        new_faces: list[tuple[int, int, int]] = []

        def midpoint(i0: int, i1: int) -> int:
            key = (i0, i1) if i0 < i1 else (i1, i0)
            cached = edge_cache.get(key)
            if cached is not None:
                return cached
            m = _v_norm(_v_scale(_v_add(verts[i0], verts[i1]), 0.5))
            idx = len(verts)
            verts.append(m)
            edge_cache[key] = idx
            return idx

        for a, b, c in faces:
            ab = midpoint(a, b)
            bc = midpoint(b, c)
            ca = midpoint(c, a)
            new_faces.extend([
                (a, ab, ca),
                (b, bc, ab),
                (c, ca, bc),
                (ab, bc, ca),
            ])
        faces = new_faces

    return verts, _ensure_outward_winding(verts, faces)


def _build_layered_prism_data(
    segments: int,
    ring_specs: Sequence[tuple[float, float, float, float]],
    profile_fn: Any,
    *,
    top_dome: float = 0.03,
    bottom_drop: float = -0.02,
    top_tilt: tuple[float, float] = (0.0, 0.0),
) -> tuple[list[Vec3], list[tuple[int, ...]]]:
    """Build a watertight stratified sedimentary/basalt mesh from stacked polygon rings.

    Each entry in ``ring_specs`` is ``(z, radius_scale, shift_x, shift_y)``.
    """
    n_seg = max(6, int(segments))
    verts: list[Vec3] = []
    rings: list[list[int]] = []

    for ri, (z_base, r_scale, sx, sy) in enumerate(ring_specs):
        ring_indices: list[int] = []
        top_weight = ri / max(1, len(ring_specs) - 1)
        for si in range(n_seg):
            ang = (2.0 * math.pi * si) / n_seg
            rad, dz = profile_fn(ang, ri, top_weight)
            r = max(0.08, rad * r_scale)
            x = r * math.cos(ang) + sx
            y = r * math.sin(ang) + sy
            tilt_z = (x * top_tilt[0] + y * top_tilt[1]) * top_weight
            z = z_base + dz + tilt_z
            ring_indices.append(len(verts))
            verts.append((x, y, z))
        rings.append(ring_indices)

    faces: list[tuple[int, ...]] = []
    for ri in range(len(rings) - 1):
        ra, rb = rings[ri], rings[ri + 1]
        for si in range(n_seg):
            sn = (si + 1) % n_seg
            faces.append((ra[si], ra[sn], rb[sn], rb[si]))

    # Fan bottom & top caps with slight geological relief (no degenerate giant n-gon)
    b_ring = rings[0]
    bx = sum(verts[i][0] for i in b_ring) / n_seg
    by = sum(verts[i][1] for i in b_ring) / n_seg
    bz = min(verts[i][2] for i in b_ring) + bottom_drop
    bot_center = len(verts)
    verts.append((bx, by, bz))
    for si in range(n_seg):
        sn = (si + 1) % n_seg
        faces.append((bot_center, b_ring[sn], b_ring[si]))

    t_ring = rings[-1]
    tx = sum(verts[i][0] for i in t_ring) / n_seg
    ty = sum(verts[i][1] for i in t_ring) / n_seg
    tz = sum(verts[i][2] for i in t_ring) / n_seg + top_dome
    top_center = len(verts)
    verts.append((tx, ty, tz))
    for si in range(n_seg):
        sn = (si + 1) % n_seg
        faces.append((top_center, t_ring[si], t_ring[sn]))

    return verts, _ensure_outward_winding(verts, faces)


def _merge_mesh_parts(
    parts: Sequence[tuple[list[Vec3], list[tuple[int, ...]]]],
) -> tuple[list[Vec3], list[tuple[int, ...]]]:
    verts: list[Vec3] = []
    faces: list[tuple[int, ...]] = []
    offset = 0
    for p_verts, p_faces in parts:
        verts.extend(p_verts)
        faces.extend(tuple(idx + offset for idx in f) for f in p_faces)
        offset += len(p_verts)
    return verts, faces


# ---------------------------------------------------------------------------
# 5 Distinct Martian Rock Prototypes
# ---------------------------------------------------------------------------


def _gen_ventifact() -> tuple[list[Vec3], list[tuple[int, ...]]]:
    """Perseverance-style tri-ridged dreikanter ventifact with concave wind-scoured facets."""
    base_v, base_f = _build_icosphere_data(subdivisions=2)  # 320 tris
    # Three prevailing wind facet normals around Z converging toward an off-center ridge peak
    facet_normals = [
        _v_norm((math.cos(0.18), math.sin(0.18), 0.78)),
        _v_norm((math.cos(2.28), math.sin(2.28), 0.68)),
        _v_norm((math.cos(4.36), math.sin(4.36), 0.86)),
    ]
    planes: list[tuple[Vec3, float, float]] = [
        (facet_normals[0], 0.56, 0.88),
        (facet_normals[1], 0.54, 0.86),
        (facet_normals[2], 0.58, 0.90),
        ((0.08, -0.06, -1.0), 0.34, 0.95),  # buried root flat
        ((-0.24, 0.14, 0.96), 0.74, 0.82),  # wind-blunted apex chip
    ]

    verts: list[Vec3] = []
    for p in base_v:
        # Elongate slightly along prevailing wind direction & taper upward into sharp crest
        z_taper = 1.0 - max(0.0, p[2]) * 0.28
        x = p[0] * 1.12 * z_taper
        y = p[1] * 0.94 * z_taper
        z = p[2] * 0.70

        # Pull faces gently inward near facet centers to create realistic concave wind scoops
        best_dot = max(_v_dot(_v_norm((x, y, z)), fn) for fn in facet_normals)
        scoop = max(0.0, best_dot - 0.76) * 0.42
        # Subtle multi-frequency grain preserving dominant ridges
        grain = (
            math.sin(x * 4.2 + y * 2.5) * 0.045
            + math.cos(z * 5.8 - x * 3.1) * 0.032
        )
        radial_mod = 1.0 - scoop + grain
        q = (x * radial_mod + z * 0.16, y * radial_mod - z * 0.06, z)
        q = _apply_shear_planes(q, planes)
        # Sharpen ridge crest slightly along positive Z
        if q[2] > 0.24:
            q = (q[0] * 0.90, q[1] * 0.86, q[2] * 1.05)
        verts.append(q)

    return _normalize_mesh_data(verts, base_f, target_xy_radius=1.0, target_min_z=-0.36)


def _gen_slab() -> tuple[list[Vec3], list[tuple[int, ...]]]:
    """Horizontally cleaved basalt flagstone slab with stepped fracture margins (252 tris)."""
    def profile_fn(ang: float, ri: int, _t: float) -> tuple[float, float]:
        # Angular fracture silhouette (avoid smooth oval/pebble symmetry)
        r = (
            0.94
            + 0.17 * math.cos(2.0 * ang - 0.55)
            + 0.11 * math.sin(3.0 * ang + 0.85)
            + 0.065 * math.cos(5.0 * ang + 0.40)
            + 0.035 * math.sin(7.0 * ang - 0.25)
        )
        # Subtle fracture offset per geological stratum
        if ri in (2, 3):
            r += 0.055 * math.cos(3.0 * ang + 0.2)
        elif ri == 4:
            r += 0.030 * math.sin(4.0 * ang - 0.7)
        # Flatten Y slightly for a realistic elongated cleaved basalt plate
        aspect = 0.80 + 0.20 * abs(math.cos(ang + 0.22))
        dz = 0.022 * math.sin(2.0 * ang + 0.3) + 0.012 * math.cos(5.0 * ang - ri * 0.4)
        return (r * aspect, dz)

    # 7 stacked rings -> 18 * 6 * 2 + 36 = 252 tris
    ring_specs = [
        (-0.28, 0.90, 0.00, 0.00),   # buried apron
        (-0.12, 1.02, 0.02, -0.01),  # lower slab bulge
        (0.03, 0.98, 0.01, 0.00),    # bedding seam notch
        (0.13, 1.04, -0.02, 0.02),   # mid protruding ledge
        (0.28, 0.88, -0.05, 0.03),   # stepped upper fracture bench
        (0.37, 0.78, -0.07, 0.04),   # top bevel shoulder
        (0.42, 0.56, -0.09, 0.04),   # fractured flat cap
    ]
    verts, faces = _build_layered_prism_data(
        segments=18,
        ring_specs=ring_specs,
        profile_fn=profile_fn,
        top_dome=0.030,
        bottom_drop=-0.03,
        top_tilt=(0.06, -0.04),
    )
    return _normalize_mesh_data(verts, faces, target_xy_radius=1.0, target_min_z=-0.34)


def _gen_outcrop() -> tuple[list[Vec3], list[tuple[int, ...]]]:
    """Stratified sedimentary mini-outcrop with wind-undercut notch & tilted caprock (324 tris)."""
    def profile_fn(ang: float, ri: int, _t: float) -> tuple[float, float]:
        r = (
            0.90
            + 0.19 * math.cos(2.0 * ang + 0.40)
            + 0.10 * math.sin(3.0 * ang - 1.05)
            + 0.075 * math.cos(4.0 * ang + 0.72)
            + 0.040 * math.sin(6.0 * ang + 0.15)
        )
        # Pronounced wind-abraded hollow on lower windward side (-Y / +X flank)
        if ri in (2, 3):
            undercut = max(0.0, math.cos(ang + 1.15))
            r -= 0.16 * undercut
        # Crisp angular buttress ridge on rear-left flank
        if ri in (4, 5, 6):
            r += 0.065 * max(0.0, math.sin(ang - 0.8))
        dz = 0.026 * math.sin(3.0 * ang + 0.6) + 0.015 * math.cos(2.0 * ang - ri * 0.5)
        return (r, dz)

    # 9 stacked rings -> 18 * 8 * 2 + 36 = 324 tris
    ring_specs = [
        (-0.34, 1.04, 0.00, 0.00),   # wide buried talus foot
        (-0.14, 0.96, 0.02, -0.01),  # lower siltstone skirt
        (-0.02, 0.78, 0.04, 0.03),   # wind-undercut soft stratum (deep shadow slot!)
        (0.11, 0.75, 0.05, 0.04),    # undercut roof throat
        (0.20, 0.96, 0.01, 0.01),    # resistant cap overhang ledge
        (0.35, 0.92, -0.03, -0.01),  # hard sandstone band
        (0.46, 0.74, -0.08, 0.03),   # secondary dipping bench
        (0.58, 0.66, -0.10, 0.04),   # upper eroded face
        (0.66, 0.44, -0.12, 0.05),   # flat weathered mesa crest
    ]
    verts, faces = _build_layered_prism_data(
        segments=18,
        ring_specs=ring_specs,
        profile_fn=profile_fn,
        top_dome=0.035,
        bottom_drop=-0.03,
        top_tilt=(0.14, -0.09),
    )
    return _normalize_mesh_data(verts, faces, target_xy_radius=1.0, target_min_z=-0.36)


def _gen_boulder() -> tuple[list[Vec3], list[tuple[int, ...]]]:
    """Angular ejecta basalt boulder with crisp fracture faces & asymmetric mass (320 tris)."""
    base_v, base_f = _build_icosphere_data(subdivisions=2)  # 320 tris
    planes: list[tuple[Vec3, float, float]] = [
        ((0.76, 0.48, 0.36), 0.72, 0.90),
        ((-0.72, 0.54, 0.42), 0.74, 0.88),
        ((0.18, -0.84, 0.46), 0.70, 0.86),
        ((-0.34, -0.68, -0.28), 0.76, 0.84),
        ((0.64, -0.32, 0.68), 0.68, 0.85),
        ((-0.58, -0.18, 0.76), 0.72, 0.82),
        ((0.05, 0.12, 0.98), 0.58, 0.80),
        ((0.00, 0.00, -1.00), 0.46, 0.96),
    ]

    verts: list[Vec3] = []
    for p in base_v:
        # Subtle vesicular basalt roughness + block asymmetry
        n1 = math.sin(p[0] * 3.9 + p[1] * 2.3) * 0.095
        n2 = math.cos(p[2] * 4.8 - p[0] * 3.4) * 0.072
        n3 = math.sin(p[1] * 6.1 + p[2] * 4.2) * 0.036
        scale = 0.98 + n1 + n2 + n3
        q = (p[0] * scale * 1.08, p[1] * scale * 0.92, p[2] * scale * 0.84)
        q = _apply_shear_planes(q, planes)
        # Mild weight shift so silhouette reads grounded and geological
        q = (q[0] + q[2] * 0.12, q[1] - q[2] * 0.08, q[2])
        verts.append(q)

    return _normalize_mesh_data(verts, base_f, target_xy_radius=1.0, target_min_z=-0.42)


def _make_mini_angular_rock(
    subdivisions: int,
    radius: float,
    offset: Vec3,
    rot: Vec3,
    stretch: Vec3,
    planes: Sequence[tuple[Vec3, float, float]],
    phase: float,
) -> tuple[list[Vec3], list[tuple[int, ...]]]:
    base_v, base_f = _build_icosphere_data(subdivisions=subdivisions)
    verts: list[Vec3] = []
    for p in base_v:
        mod = (
            1.0
            + 0.11 * math.sin(p[0] * 4.1 + phase)
            + 0.08 * math.cos(p[1] * 4.7 - phase * 0.7)
            + 0.05 * math.sin(p[2] * 5.2 + p[0] * 2.1)
        )
        q = (p[0] * mod * stretch[0], p[1] * mod * stretch[1], p[2] * mod * stretch[2])
        q = _apply_shear_planes(q, planes)
        q = _rot_xyz(q, rot[0], rot[1], rot[2])
        q = _v_add(_v_scale(q, radius), offset)
        verts.append(q)
    return verts, base_f


def _gen_cluster() -> tuple[list[Vec3], list[tuple[int, ...]]]:
    """4-stone partially embedded basalt cobble/gravel cluster (336 tris)."""
    # Main angular boulder (80 tris)
    p_main = _make_mini_angular_rock(
        subdivisions=1,
        radius=0.58,
        offset=(-0.22, -0.08, 0.08),
        rot=(0.14, -0.18, 0.42),
        stretch=(1.10, 0.94, 0.80),
        planes=[
            ((0.68, 0.42, 0.56), 0.68, 0.86),
            ((-0.72, 0.25, 0.62), 0.72, 0.84),
            ((0.0, 0.0, -1.0), 0.44, 0.94),
        ],
        phase=0.6,
    )

    # Secondary tilted layered slab (12-sided, 4 stacked rings -> 12*3*2 + 24 = 96 tris)
    def slab_prof(ang: float, _ri: int, _t: float) -> tuple[float, float]:
        r = 0.88 + 0.16 * math.cos(2.0 * ang + 0.8) + 0.10 * math.sin(3.0 * ang - 0.5)
        return (r, 0.02 * math.cos(3.0 * ang))

    slab_v, slab_f = _build_layered_prism_data(
        segments=12,
        ring_specs=[
            (-0.18, 0.92, 0.0, 0.0),
            (0.00, 1.04, 0.02, -0.02),
            (0.14, 0.94, -0.02, 0.02),
            (0.24, 0.72, -0.04, 0.02),
        ],
        profile_fn=slab_prof,
        top_dome=0.025,
        bottom_drop=-0.02,
    )
    p_slab = (
        [_v_add(_v_scale(_rot_xyz(v, -0.16, 0.22, -0.65), 0.46), (0.46, 0.22, -0.06)) for v in slab_v],
        slab_f,
    )

    # Small wind-carved companion ventifact (80 tris)
    p_mid = _make_mini_angular_rock(
        subdivisions=1,
        radius=0.35,
        offset=(0.24, -0.46, -0.10),
        rot=(-0.12, 0.24, 1.85),
        stretch=(1.18, 0.82, 0.76),
        planes=[
            ((0.52, -0.42, 0.72), 0.62, 0.88),
            ((-0.65, 0.50, 0.54), 0.68, 0.86),
            ((0.0, 0.0, -1.0), 0.42, 0.94),
        ],
        phase=2.4,
    )

    # Embedded corner cobble fragment (80 tris)
    p_small = _make_mini_angular_rock(
        subdivisions=1,
        radius=0.28,
        offset=(-0.58, 0.36, -0.14),
        rot=(0.22, 0.16, -1.10),
        stretch=(1.04, 0.90, 0.72),
        planes=[
            ((0.20, 0.78, 0.58), 0.64, 0.88),
            ((0.0, 0.0, -1.0), 0.46, 0.92),
        ],
        phase=4.1,
    )

    verts, faces = _merge_mesh_parts([p_main, p_slab, p_mid, p_small])
    return _normalize_mesh_data(verts, faces, target_xy_radius=1.0, target_min_z=-0.35)


PROTOTYPE_BUILDERS: dict[str, tuple[Any, float]] = {
    "rock_ventifact": (_gen_ventifact, 45.0),
    "rock_slab": (_gen_slab, 44.0),
    "rock_outcrop": (_gen_outcrop, 45.0),
    "rock_boulder": (_gen_boulder, 48.0),
    "rock_cluster": (_gen_cluster, 46.0),
}


# ---------------------------------------------------------------------------
# Blender Mesh & Material Builders
# ---------------------------------------------------------------------------


def _create_rock_material() -> Any:
    """Create white matte Principled BSDF so Three.js InstancedMesh.setColorAt tints cleanly."""
    existing = bpy.data.materials.get(MATERIAL_NAME)
    if existing is not None:
        bpy.data.materials.remove(existing, do_unlink=True)
    mat = bpy.data.materials.new(name=MATERIAL_NAME)
    bsdf = mc._find_principled_bsdf(mat)
    mc._set_socket(bsdf, ("Base Color",), (1.0, 1.0, 1.0, 1.0))
    mc._set_socket(bsdf, ("Metallic",), 0.04)
    mc._set_socket(bsdf, ("Roughness",), 0.95)
    mc._set_socket(bsdf, ("Emission Color", "Emission"), (0.0, 0.0, 0.0, 1.0))
    mc._set_socket(bsdf, ("Emission Strength",), 0.0)
    if hasattr(mat, "use_backface_culling"):
        mat.use_backface_culling = True
    return mat


def _build_bmesh_object(
    name: str,
    verts: Sequence[Vec3],
    faces: Sequence[tuple[int, ...]],
    *,
    mat: Any,
    parent: Any,
    collection: Any,
    smooth_angle: float,
) -> Any:
    bm = bmesh.new()
    bm_verts = [bm.verts.new(v) for v in verts]
    bm.verts.ensure_lookup_table()
    for f_idx in faces:
        bm.faces.new([bm_verts[i] for i in f_idx])
    bm.faces.ensure_lookup_table()
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))

    return mc._create_mesh_object(
        name,
        bm,
        location=(0.0, 0.0, 0.0),
        rotation=(0.0, 0.0, 0.0),
        mat=mat,
        parent=parent,
        collection=collection,
        smooth_angle=smooth_angle,
        weighted_normal=False,
        recalc_normals=False,
    )


def validate_mars_rocks(
    root_obj: Any,
    *,
    min_total_triangles: int = 1300,
    max_total_triangles: int = 1900,
) -> dict[str, Any]:
    """Validate prototype naming, hierarchy, scale, normals, radius, seating & tri budget."""
    bpy.context.view_layer.update()
    errors: list[str] = []
    warnings: list[str] = []
    per_rock: dict[str, dict[str, Any]] = {}

    if root_obj is None or root_obj.name != ROOT_NAME:
        errors.append(f"Expected root object {ROOT_NAME!r}")

    children = {o.name: o for o in root_obj.children} if root_obj else {}
    total_tris = 0

    for proto in PROTOTYPE_NAMES:
        obj = children.get(proto)
        if obj is None:
            errors.append(f"Missing required rock prototype: {proto!r}")
            continue
        if obj.type != "MESH":
            errors.append(f"Prototype {proto!r} must be MESH, got {obj.type}")
            continue
        if "." in obj.name:
            errors.append(f"Prototype name contains illegal dot suffix: {obj.name!r}")
        if max(abs(c) for c in obj.location) > 1e-4:
            errors.append(f"Prototype {proto!r} must sit at local origin (0,0,0)")
        if max(abs(c) for c in obj.rotation_euler) > 1e-4:
            errors.append(f"Prototype {proto!r} must have zero rotation")
        if max(abs(c - 1.0) for c in obj.scale) > 1e-4:
            errors.append(f"Prototype {proto!r} must have unit scale (1,1,1)")
        if not obj.data.materials or obj.data.materials[0].name != MATERIAL_NAME:
            errors.append(f"Prototype {proto!r} must use single material {MATERIAL_NAME!r}")

        mesh = obj.data
        mesh.calc_loop_triangles()
        n_tris = len(mesh.loop_triangles)
        total_tris += n_tris

        bm = bmesh.new()
        bm.from_mesh(mesh)
        signed_vol = bm.calc_volume(signed=True)
        degen = sum(1 for f in bm.faces if f.calc_area() < 1e-7)
        bm.free()

        xs = [v.co.x for v in mesh.vertices]
        ys = [v.co.y for v in mesh.vertices]
        zs = [v.co.z for v in mesh.vertices]
        non_finite = any(
            not (math.isfinite(v.co.x) and math.isfinite(v.co.y) and math.isfinite(v.co.z))
            for v in mesh.vertices
        )
        max_xy_r = max(math.hypot(v.co.x, v.co.y) for v in mesh.vertices)
        min_z = min(zs)
        max_z = max(zs)

        if non_finite:
            errors.append(f"Prototype {proto!r} contains non-finite vertices")
        if signed_vol <= 0.0:
            errors.append(f"Prototype {proto!r} has inverted/zero volume ({signed_vol:.4f})")
        if degen > 0:
            warnings.append(f"Prototype {proto!r} has {degen} tiny/degenerate faces")
        if min_z >= -0.05:
            errors.append(f"Prototype {proto!r} min_z={min_z:.3f} must sit slightly below Z=0 for sand embedding")
        if not (0.85 <= max_xy_r <= 1.15):
            warnings.append(f"Prototype {proto!r} max XY radius={max_xy_r:.3f} outside [0.85, 1.15]")

        per_rock[proto] = {
            "tris": n_tris,
            "verts": len(mesh.vertices),
            "signed_volume": round(signed_vol, 4),
            "max_xy_radius": round(max_xy_r, 4),
            "bbox": {
                "min": (round(min(xs), 4), round(min(ys), 4), round(min_z, 4)),
                "max": (round(max(xs), 4), round(max(ys), 4), round(max_z, 4)),
            },
        }

    extra_children = sorted(set(children.keys()) - set(PROTOTYPE_NAMES))
    if extra_children:
        warnings.append(f"Unexpected extra children under {ROOT_NAME}: {extra_children}")

    if total_tris < min_total_triangles or total_tris > max_total_triangles:
        errors.append(
            f"Total triangle count {total_tris} outside budget [{min_total_triangles}, {max_total_triangles}]"
        )

    ok = len(errors) == 0
    print(f"[validate_mars_rocks] {'PASS' if ok else 'FAIL'} | total_tris={total_tris}")
    for proto, info in per_rock.items():
        print(
            f"  {proto:16s} tris={info['tris']:3d} verts={info['verts']:3d} "
            f"r_xy={info['max_xy_radius']:.3f} vol={info['signed_volume']:.3f} "
            f"bbox={info['bbox']['min']}..{info['bbox']['max']}"
        )
    for w in warnings:
        print(f"  WARN: {w}")
    for e in errors:
        print(f"  ERROR: {e}")

    return {
        "ok": ok,
        "total_triangles": total_tris,
        "prototypes": per_rock,
        "errors": errors,
        "warnings": warnings,
    }


def _add_preview_lineup(root_obj: Any) -> None:
    """Duplicate the 5 rock prototypes into a spread lineup inside `_Preview` without touching exports."""
    preview = mc.add_mars_preview_rig(
        target=(0.0, 0.0, 0.15),
        camera_loc=(0.0, -7.8, 2.3),
        pad_radius=None,
    )
    col = preview["collection"]
    # Tinted preview basalt so the white instancing shader reads naturally under preview lights
    preview_mat = mc._create_pbr_material("_preview_basalt", "#7f4d41", metallic=0.04, roughness=0.92)
    for idx, proto in enumerate(PROTOTYPE_NAMES):
        src = bpy.data.objects.get(proto)
        if src is None:
            continue
        dup = src.copy()
        dup.data = src.data.copy()
        dup.name = f"preview_{proto}"
        dup.parent = None
        dup.location = ((idx - 2) * 2.35, 0.0, 0.0)
        dup.data.materials[0] = preview_mat
        col.objects.link(dup)
        src.hide_render = True
        src.hide_viewport = True


def build_mars_rocks(
    export_path: str | Path | None = None,
    add_preview: bool = False,
) -> dict[str, Any]:
    """Build all 5 Martian basalt rock prototypes in Blender 5.3.1.

    Args:
        export_path: If provided, validates the collection and exports a GLB file
            with ``merge_static=False`` so every prototype node remains separate.
        add_preview: If True, builds an isolated lineup inside ``_Preview`` (never exported).
    """
    mc.clear_scene()
    col = mc.ensure_collection(ROCK_COLLECTION)
    mat = _create_rock_material()

    root = mc.add_empty(
        ROOT_NAME,
        location=(0.0, 0.0, 0.0),
        rotation=(0.0, 0.0, 0.0),
        display_type="PLAIN_AXES",
        display_size=0.4,
        collection=col,
    )

    for proto in PROTOTYPE_NAMES:
        builder_fn, smooth_deg = PROTOTYPE_BUILDERS[proto]
        verts, faces = builder_fn()
        _build_bmesh_object(
            proto,
            verts,
            faces,
            mat=mat,
            parent=root,
            collection=col,
            smooth_angle=smooth_deg,
        )

    validation = validate_mars_rocks(root)

    if add_preview:
        _add_preview_lineup(root)

    export_info: dict[str, Any] | None = None
    if export_path is not None:
        assert validation["ok"], f"mars_rocks validation failed: {validation['errors']}"
        # CRITICAL: merge_static=False keeps all 5 rock prototypes as distinct named meshes!
        export_info = mc.export_glb(export_path, root_obj=root, merge_static=False)

    return {
        "root": root,
        "validation": validation,
        "export": export_info,
    }


def _run_offline_math_checks() -> None:
    """Validate pure-Python rock builders outside Blender (counts, bounds, signed volume)."""
    total_tris = 0
    for proto in PROTOTYPE_NAMES:
        builder_fn, smooth_deg = PROTOTYPE_BUILDERS[proto]
        verts, faces = builder_fn()
        tris = sum(max(0, len(f) - 2) for f in faces)
        total_tris += tris
        vol = _signed_volume(verts, faces)
        xs = [v[0] for v in verts]
        ys = [v[1] for v in verts]
        zs = [v[2] for v in verts]
        max_r = max(math.hypot(v[0], v[1]) for v in verts)
        assert vol > 0.0, f"{proto} has non-positive volume {vol}"
        assert min(zs) < -0.05, f"{proto} min_z={min(zs):.3f} not embedded below 0"
        assert 0.90 <= max_r <= 1.05, f"{proto} radius={max_r:.3f} not normalized"
        assert all(math.isfinite(c) for v in verts for c in v), f"{proto} has NaN/Inf"
        # Check no zero-area triangles
        for f in faces:
            p0 = verts[f[0]]
            for i in range(1, len(f) - 1):
                cr = _v_cross(_v_sub(verts[f[i]], p0), _v_sub(verts[f[i + 1]], p0))
                area = 0.5 * math.sqrt(_v_dot(cr, cr))
                assert area > 1e-6, f"{proto} has degenerate face area={area}"
        print(
            f"[offline:{proto:15s}] tris={tris:3d} verts={len(verts):3d} smooth={smooth_deg:.0f}deg "
            f"r_xy={max_r:.3f} vol={vol:.3f} "
            f"min=({min(xs):.3f},{min(ys):.3f},{min(zs):.3f}) "
            f"max=({max(xs):.3f},{max(ys):.3f},{max(zs):.3f})"
        )
    assert 1300 <= total_tris <= 1900, f"total_tris={total_tris} outside [1300, 1900]"
    print(f"[offline:mars_rocks] PASS | total_tris={total_tris}")


if __name__ == "__main__":
    if mc.HAS_BPY:
        build_mars_rocks(export_path=DEFAULT_EXPORT_PATH, add_preview=False)
    else:
        _run_offline_math_checks()
