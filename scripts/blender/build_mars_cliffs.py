"""Blender 5.3.1 procedural builder for Mars Outpost macro crater rim cliffs (`mars_cliffs.glb`).

Usage:
    blender --background --python scripts/blender/build_mars_cliffs.py
    blender --background --python scripts/blender/build_mars_cliffs.py -- --output public/models/mars/mars_cliffs.glb

Design contract:
- Pure `bmesh` + deterministic multi-frequency ridged fBM / Voronoi terrace & gully sculpting
  (zero `bpy.ops` dependency, zero external textures, Blender 5.3.1 compatible).
- Preserves the existing Three.js desert floor (`heightAt(x, z)` in MarsOutpostScene.ts);
  every cliff tier extends its talus scree foot down to Blender Z = -2.40 (Three.js y = -2.40)
  so no horizontal seam or floating gap ever appears along dunes or crater edges.
- Semi-circular crater amphitheater spans wide enough across 1920x1080, 1280x800, 390x844
  portrait, landing descent, and CRT close-up angles that no outer cliff cutoff is exposed.
- Carves a sunset saddle along sunDir=(-0.76, +0.60, +0.245) and clamps the ridge silhouette
  well below Phobos (+17.6 deg azimuth, +8.17 deg elevation from default camera).
- Writes linear RGB vertex colors into mesh attribute `Color` (domain='POINT', type='FLOAT_COLOR')
  linked to `mars_cliffs_mat` Principled BSDF Base Color so both Blender preview and glTF 2.0
  `COLOR_0` export match Three.js `enhanceEscarpmentMaterial()`.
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
else:  # pragma: no cover - allows syntax/math verification outside Blender
    bpy = None  # type: ignore[assignment]
    bmesh = None  # type: ignore[assignment]


DEFAULT_OUTPUT = Path(__file__).resolve().parents[2] / "public" / "models" / "mars" / "mars_cliffs.glb"

# Default MarsOutpostScene panorama camera in Blender Z-up coordinates:
# Three.js (0, 4.23, 19) -> Blender (0, -19, 4.23)
CAM_X = 0.0
CAM_Y = -19.0
CAM_Z = 4.23

# Phobos direction in Blender Z-up (Three.js normalize(0.30, 0.142, -0.943))
PHOBOS_AZ_RAD = math.atan2(0.30, 0.943)  # ~ +17.65 deg right of +Y
PHOBOS_CLEAR_ELEV_RAD = math.radians(5.3)  # leaves ~2.9 deg sky margin under Phobos (8.17 deg)

# Sunset direction in Blender Z-up (Three.js (-0.76, 0.245, -0.60))
SUNSET_AZ_RAD = math.atan2(-0.76, 0.60)  # ~ -51.7 deg left of +Y

BURIED_FOOT_Z = -2.40


# ---------------------------------------------------------------------------
# Deterministic Pure-Python Geological Noise Primitives
# ---------------------------------------------------------------------------


def _clamp(v: float, lo: float, hi: float) -> float:
    return lo if v < lo else (hi if v > hi else v)


def _lerp(a: float, b: float, t: float) -> float:
    return a + (b - a) * t


def _smoothstep(edge0: float, edge1: float, x: float) -> float:
    if edge1 == edge0:
        return 0.0
    t = _clamp((x - edge0) / (edge1 - edge0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def _hash2(ix: int, iy: int, seed: int) -> float:
    n = (ix * 374761393 + iy * 668265263 + seed * 1442695041) & 0xFFFFFFFF
    n = ((n ^ (n >> 13)) * 1274126177) & 0xFFFFFFFF
    n = n ^ (n >> 16)
    return (n & 0xFFFFFF) / float(0xFFFFFF)


def _value_noise2(x: float, y: float, seed: int = 0) -> float:
    ix = math.floor(x)
    iy = math.floor(y)
    fx = x - ix
    fy = y - iy
    ux = fx * fx * (3.0 - 2.0 * fx)
    uy = fy * fy * (3.0 - 2.0 * fy)
    a = _hash2(ix, iy, seed)
    b = _hash2(ix + 1, iy, seed)
    c = _hash2(ix, iy + 1, seed)
    d = _hash2(ix + 1, iy + 1, seed)
    return _lerp(_lerp(a, b, ux), _lerp(c, d, ux), uy)


def _fbm2(x: float, y: float, octaves: int = 4, seed: int = 0) -> float:
    total = 0.0
    amp = 0.5
    norm = 0.0
    px, py = x, y
    for i in range(octaves):
        total += amp * _value_noise2(px, py, seed + i * 31)
        norm += amp
        # Gentle octave rotation breaks grid axis alignment
        nx = px * 1.62 - py * 1.21 + 3.17
        ny = px * 1.21 + py * 1.62 - 2.43
        px, py = nx, ny
        amp *= 0.5
    return total / norm if norm > 0.0 else 0.0


def _ridged_fbm2(x: float, y: float, octaves: int = 4, seed: int = 0) -> float:
    total = 0.0
    amp = 0.55
    norm = 0.0
    px, py = x, y
    for i in range(octaves):
        n = _value_noise2(px, py, seed + i * 47)
        ridge = 1.0 - abs(n * 2.0 - 1.0)
        total += amp * (ridge * ridge)
        norm += amp
        nx = px * 1.71 + py * 1.13 + 5.11
        ny = -px * 1.13 + py * 1.71 + 1.93
        px, py = nx, ny
        amp *= 0.52
    return total / norm if norm > 0.0 else 0.0


def _voronoi_cell_edge2(x: float, y: float, seed: int = 0) -> tuple[float, float]:
    """Return (edge_distance, cell_id) for angular fractured rock buttresses & talus ribs."""
    ix = math.floor(x)
    iy = math.floor(y)
    f1 = 999.0
    f2 = 999.0
    best_id = 0.0
    for oy in (-1, 0, 1):
        for ox in (-1, 0, 1):
            cx = ix + ox
            cy = iy + oy
            jx = _hash2(cx, cy, seed)
            jy = _hash2(cx, cy, seed + 19)
            dx = (cx + jx) - x
            dy = (cy + jy) - y
            dist = math.sqrt(dx * dx + dy * dy)
            if dist < f1:
                f2 = f1
                f1 = dist
                best_id = _hash2(cx, cy, seed + 73)
            elif dist < f2:
                f2 = dist
    return (f2 - f1, best_id)


def _gauss_deg(az_rad: float, center_deg: float, width_deg: float) -> float:
    d = math.degrees(az_rad) - center_deg
    return math.exp(-0.5 * (d / width_deg) ** 2)


def _phobos_cap_height(x: float, y: float) -> float | None:
    """Return max safe ridge Z when (x, y) lies near the Phobos viewing corridor."""
    dx = x - CAM_X
    dy = y - CAM_Y
    horiz = math.hypot(dx, dy)
    if horiz < 1e-3:
        return None
    az = math.atan2(dx, dy)
    d_deg = abs(math.degrees(az - PHOBOS_AZ_RAD))
    if d_deg >= 12.5:
        return None
    blend = _smoothstep(12.5, 5.5, d_deg)
    cap_z = CAM_Z + horiz * math.tan(PHOBOS_CLEAR_ELEV_RAD)
    # Return soft-blended ceiling (callers min() with a generous default)
    return _lerp(cap_z + 18.0, cap_z, blend)


# ---------------------------------------------------------------------------
# Geological Cross-Section Profile (19 rows -> 18 quad strips per column)
# ---------------------------------------------------------------------------

# Each row: (height_frac, back_offset_mul, brightness_mul, is_bench_or_crest, scree_weight)
# - height_frac == None on row 0 and row 18 indicates absolute BURIED_FOOT_Z (-2.40).
# - back_offset_mul moves vertices along local radial outward direction (+away from camera):
#   negative pulls forward toward camera (sweeping talus apron); positive steps back up cliff.
CLIFF_PROFILE: tuple[tuple[float | None, float, float, float, float], ...] = (
    (None, -0.98, 0.56, 0.0, 1.00),   # 0: deeply buried front scree foot (Z = -2.40)
    (0.06, -0.78, 0.72, 0.2, 0.96),   # 1: lower debris apron
    (0.16, -0.58, 0.86, 0.3, 0.88),   # 2: mid talus cone
    (0.28, -0.40, 0.90, 0.2, 0.72),   # 3: upper scree transition
    (0.37, -0.30, 0.66, 0.0, 0.32),   # 4: lower cliff overhang undercut
    (0.49, -0.22, 0.94, 0.1, 0.08),   # 5: lower sedimentary wall face
    (0.515, -0.10, 1.12, 0.9, 0.45),  # 6: bench 1 horizontal dust terrace
    (0.545, -0.06, 0.63, 0.0, 0.05),  # 7: shadow notch above bench 1
    (0.67, -0.02, 0.88, 0.1, 0.04),   # 8: middle escarpment face
    (0.715, 0.04, 1.04, 0.2, 0.06),   # 9: upper middle rim
    (0.74, 0.14, 1.14, 0.95, 0.42),   # 10: bench 2 horizontal terrace ledge
    (0.77, 0.18, 0.62, 0.0, 0.04),    # 11: caprock base undercut
    (0.91, 0.22, 0.90, 0.1, 0.02),    # 12: upper caprock vertical face
    (0.975, 0.27, 1.10, 0.5, 0.08),   # 13: chamfered caprock lip
    (1.00, 0.38, 1.20, 1.0, 0.35),    # 14: mesa crown front crest
    (0.99, 0.64, 1.10, 0.9, 0.28),    # 15: broad flat plateau top
    (0.91, 0.92, 0.86, 0.4, 0.12),    # 16: rear crest shoulder
    (0.46, 1.22, 0.70, 0.1, 0.18),    # 17: rear descending backslope
    (None, 1.54, 0.54, 0.0, 0.25),    # 18: deeply buried rear skirt (Z = -2.40)
)


TIER_SPECS: tuple[dict[str, Any], ...] = (
    {
        "name": "cliffs_near",
        "seed": 11,
        "nx": 220,
        "base_y": 35.8,
        "half_width": 64.0,
        "wing_curve": 5.2,
        "base_hex": "#814033",
        "slope_scale": 0.96,
        "gully_amp": 1.15,
        "noise_scale": 1.0,
        "depth_jitter": 2.0,
        "min_y_guard": 24.5,
        "phobos_x_range": (8.0, 28.0),
        "phobos_max_z": 5.4,
    },
    {
        "name": "cliffs_mid",
        "seed": 29,
        "nx": 240,
        "base_y": 60.0,
        "half_width": 88.0,
        "wing_curve": 7.2,
        "base_hex": "#9d5040",
        "slope_scale": 0.90,
        "gully_amp": 1.40,
        "noise_scale": 0.85,
        "depth_jitter": 2.4,
        "min_y_guard": 46.0,
        "phobos_x_range": (14.0, 38.0),
        "phobos_max_z": 10.2,
    },
    {
        "name": "cliffs_far",
        "seed": 53,
        "nx": 260,
        "base_y": 92.5,
        "half_width": 122.0,
        "wing_curve": 9.0,
        "base_hex": "#794852",
        "slope_scale": 0.82,
        "gully_amp": 1.75,
        "noise_scale": 0.68,
        "depth_jitter": 3.0,
        "min_y_guard": 74.0,
        "phobos_x_range": (20.0, 55.0),
        "phobos_max_z": 14.2,
    },
)


def _eval_tier_height(tier_name: str, x: float, y: float, u: float, seed: int) -> tuple[float, float, float]:
    """Return (crest_height_z, gully_depth_01, plateau_mask_01) for a cliff column."""
    az = math.atan2(x - CAM_X, max(1.0, y - CAM_Y))
    abs_u = abs(u)

    macro = _fbm2(u * 4.6 + 2.1, seed * 0.13, octaves=4, seed=seed)
    ridge = _ridged_fbm2(u * 9.5 + 1.4, seed * 0.27, octaves=4, seed=seed + 101)
    v_edge, v_id = _voronoi_cell_edge2(u * 13.5 + 3.2, seed * 0.19, seed=seed + 211)
    gully = _smoothstep(0.0, 0.26, 1.0 - v_edge) * (0.45 + 0.55 * (1.0 - ridge))

    if tier_name == "cliffs_near":
        # Open center basin so outpost silhouettes sit cleanly against horizon haze;
        # stronger terraced headlands on both framing flanks.
        wing_left = _gauss_deg(az, -32.0, 15.0) * 3.2
        wing_right = _gauss_deg(az, 36.0, 14.0) * 2.9
        far_wing = _smoothstep(0.55, 0.95, abs_u) * 2.0
        center_dip = 1.0 - 0.22 * _gauss_deg(az, 0.0, 16.0)

        raw = (2.85 + wing_left + wing_right + far_wing) * center_dip
        raw += (macro - 0.46) * 2.3 + (ridge - 0.36) * 1.55 - gully * 0.68
        # Step mesas sharply into sedimentary bench ceilings
        plateau = _smoothstep(0.42, 0.68, macro * 0.6 + v_id * 0.4)
        terrace = round(raw / 1.35) * 1.35
        h = _lerp(raw, terrace, plateau * 0.55)
        h = _clamp(h, 1.85, 6.70)
        # Keep right-side Phobos corridor comfortably <= 5.2m on near tier
        if 8.0 <= x <= 28.0:
            blend = _smoothstep(28.0, 22.0, x) * _smoothstep(8.0, 12.0, x)
            h = min(h, _lerp(6.70, 5.10, blend))
        # Soft fade at extreme edges prevents hard vertical end cuts
        h *= _lerp(1.0, 0.62, _smoothstep(0.88, 1.0, abs_u))

    elif tier_name == "cliffs_mid":
        # Iconic Gale/Jezero flat-topped mesas & buttes separated by deep canyons
        mesa_l = _gauss_deg(az, -29.0, 8.2) * 5.2
        butte_lc = _gauss_deg(az, -11.5, 4.4) * 3.0
        mesa_r = _gauss_deg(az, 36.5, 9.2) * 5.4
        buttress_fr = _gauss_deg(az, 53.0, 7.5) * 3.5
        mesa_fl = _gauss_deg(az, -46.0, 8.5) * 2.6

        canyon_center = 1.0 - 0.16 * _gauss_deg(az, 3.0, 9.5)
        sunset_notch = 1.0 - 0.26 * _gauss_deg(az, math.degrees(SUNSET_AZ_RAD), 11.0)

        raw = (4.60 + mesa_l + butte_lc + mesa_r + buttress_fr + mesa_fl) * canyon_center * sunset_notch
        raw += (macro - 0.45) * 2.9 + (ridge - 0.35) * 2.0 - gully * 1.05

        # Stronger flat-top mesa clamping on elevated buttes
        plateau = _smoothstep(0.36, 0.66, max(mesa_l / 5.2, mesa_r / 5.4, butte_lc / 3.0) * 0.8 + macro * 0.25)
        mesa_cap = _lerp(raw, round(raw / 1.95) * 1.95, 0.72)
        h = _lerp(raw, mesa_cap, plateau)
        h = _clamp(h, 3.45, 11.40)
        if 14.0 <= x <= 38.0:
            blend = _smoothstep(38.0, 32.0, x) * _smoothstep(14.0, 19.0, x)
            h = min(h, _lerp(11.40, 9.60, blend))
        h *= _lerp(1.0, 0.68, _smoothstep(0.90, 1.0, abs_u))

    else:  # cliffs_far
        # Sweeping monumental crater rim silhouette receding smoothly into Martian fog
        rim_arch = 10.6 + 2.5 * math.cos(u * math.pi * 0.52)
        left_peak = _gauss_deg(az, -32.0, 14.0) * 3.2
        right_peak = _gauss_deg(az, 40.0, 14.0) * 3.6
        sunset_saddle = 1.0 - 0.24 * _gauss_deg(az, math.degrees(SUNSET_AZ_RAD), 13.0)

        raw = (rim_arch + left_peak + right_peak) * sunset_saddle
        raw += (macro - 0.48) * 3.6 + (ridge - 0.34) * 2.8 - gully * 1.05
        plateau = _smoothstep(0.45, 0.78, macro)
        h = _lerp(raw, round(raw / 2.2) * 2.2, plateau * 0.40)
        h = _clamp(h, 7.80, 15.80)
        if 20.0 <= x <= 55.0:
            blend = _smoothstep(55.0, 48.0, x) * _smoothstep(20.0, 26.0, x)
            h = min(h, _lerp(15.80, 13.60, blend))
        h *= _lerp(1.0, 0.74, _smoothstep(0.91, 1.0, abs_u))

    # Hard sky-clearance guard so no tier ever eclipses Phobos from the panorama camera
    cap = _phobos_cap_height(x, y)
    if cap is not None:
        h = min(h, cap)

    return (h, _clamp(gully, 0.0, 1.0), _clamp(plateau, 0.0, 1.0))


def _create_cliffs_material() -> Any:
    """Create shared matte sandstone/shale material driven by the linear vertex color layer."""
    mat_name = "mars_cliffs_mat"
    mat = bpy.data.materials.get(mat_name)
    if mat is None:
        mat = bpy.data.materials.new(name=mat_name)

    bsdf = mc._find_principled_bsdf(mat)
    nt = mat.node_tree
    nodes = nt.nodes
    links = nt.links

    vcol = next((n for n in nodes if n.type == "VERTEX_COLOR"), None)
    if vcol is None:
        vcol = nodes.new("ShaderNodeVertexColor")
        vcol.location = (-280, 40)
    if hasattr(vcol, "layer_name"):
        vcol.layer_name = "Color"

    base_in = bsdf.inputs.get("Base Color")
    col_out = vcol.outputs.get("Color")
    if base_in is not None and col_out is not None:
        links.new(col_out, base_in)

    mc._set_socket(bsdf, ("Metallic",), 0.02)
    mc._set_socket(bsdf, ("Roughness",), 0.98)
    mc._set_socket(bsdf, ("Specular IOR Level", "Specular"), 0.16)
    mc._set_socket(bsdf, ("Emission Strength",), 0.0)
    if hasattr(mat, "use_backface_culling"):
        mat.use_backface_culling = True
    return mat


def _build_cliff_tier(spec: dict[str, Any], root: Any, mat: Any, col: Any) -> Any:
    """Construct a single outward-wound curved geological cliff amphitheater tier."""
    name: str = spec["name"]
    seed: int = spec["seed"]
    nx: int = spec["nx"]
    ny: int = len(CLIFF_PROFILE) - 1
    base_y: float = spec["base_y"]
    half_w: float = spec["half_width"]
    wing_curve: float = spec["wing_curve"]
    slope_scale: float = spec["slope_scale"]
    gully_amp: float = spec["gully_amp"]
    noise_scale: float = spec["noise_scale"]
    depth_jitter: float = spec["depth_jitter"]

    base_lin = mc.hex_to_linear_rgba(spec["base_hex"])
    br, bg, bb = base_lin[0], base_lin[1], base_lin[2]

    # Precompute column spine & geological relief
    cols_x: list[float] = []
    cols_y: list[float] = []
    cols_h: list[float] = []
    cols_gully: list[float] = []
    cols_plat: list[float] = []
    cols_nx: list[float] = []
    cols_ny: list[float] = []

    for i in range(nx + 1):
        u = (i / float(nx)) * 2.0 - 1.0  # [-1, +1]
        x = u * half_w
        y_arc = base_y - wing_curve * (u * u)

        # Undulate planform ridge line for realistic promontories & embayments
        plan_wave = (
            (_fbm2(u * 5.2 + 0.7, seed * 0.31, octaves=3, seed=seed + 17) - 0.5) * 2.0 * depth_jitter
            + (_ridged_fbm2(u * 11.4 - 1.2, seed * 0.17, octaves=3, seed=seed + 83) - 0.45) * depth_jitter * 0.65
        )
        y = y_arc + plan_wave
        h, gully, plat = _eval_tier_height(name, x, y, u, seed)

        cols_x.append(x)
        cols_y.append(y)
        cols_h.append(h)
        cols_gully.append(gully)
        cols_plat.append(plat)

    # Compute smooth outward (+Y, away from camera) radial normal per column
    for i in range(nx + 1):
        i0 = max(0, i - 1)
        i1 = min(nx, i + 1)
        tx = cols_x[i1] - cols_x[i0]
        ty = cols_y[i1] - cols_y[i0]
        t_len = math.hypot(tx, ty)
        if t_len < 1e-6:
            cols_nx.append(0.0)
            cols_ny.append(1.0)
        else:
            # Tangent runs roughly (+X, 0); outward (+back away from camera) is (-ty, +tx)
            ox = -ty / t_len
            oy = tx / t_len
            if oy < 0.0:
                ox, oy = -ox, -oy
            cols_nx.append(ox)
            cols_ny.append(oy)

    # Build vertex & linear color arrays
    verts_co: list[tuple[float, float, float]] = []
    vert_colors: list[tuple[float, float, float, float]] = []

    for j, (h_frac, back_mul, bright, bench_w, scree_w) in enumerate(CLIFF_PROFILE):
        for i in range(nx + 1):
            u = (i / float(nx)) * 2.0 - 1.0
            x_c = cols_x[i]
            y_c = cols_y[i]
            h = cols_h[i]
            gully = cols_gully[i]
            plat = cols_plat[i]
            ox = cols_nx[i]
            oy = cols_ny[i]

            # Fine angular rock chipping along cliff faces (suppressed slightly on flat benches)
            chip = (
                _fbm2(i * 0.23 * noise_scale + j * 0.61, j * 0.87 - i * 0.09, octaves=2, seed=seed + 313)
                - 0.5
            ) * 2.0
            v_rib = math.sin(u * 92.0 + seed * 1.7 + j * 0.14) * 0.5 + 0.5
            strata_step = math.sin((0.0 if h_frac is None else h_frac) * math.pi * 6.0) * 0.06

            # Gullies carve recessed chutes back into upper cliff faces and push debris fans forward at base
            if j <= 3:
                radial_mod = -gully * scree_w * 0.95 * (h * 0.22)
            elif j <= 13:
                radial_mod = gully * gully_amp * (1.0 - bench_w * 0.45) - (v_rib - 0.5) * 0.55
            else:
                radial_mod = gully * gully_amp * 0.25

            # Gently expand plateau depth on mesa-topped columns for monumental thickness
            plat_stretch = (1.0 + 0.35 * plat) if j >= 14 else 1.0
            back_off = back_mul * h * slope_scale * plat_stretch + radial_mod + chip * (0.28 + 0.14 * gully)

            px = x_c + ox * back_off
            py = y_c + oy * back_off
            min_y_guard = float(spec.get("min_y_guard", -999.0))
            if py < min_y_guard:
                py = min_y_guard

            if h_frac is None:
                pz = BURIED_FOOT_Z
            else:
                z_jitter = chip * (0.14 if bench_w > 0.6 else 0.24) + strata_step * (1.0 - bench_w * 0.5)
                pz = h_frac * h + z_jitter
                # Keep upper terrain strictly beneath the Phobos clearance ceiling & TERRAIN_SPEC box
                if j >= 12:
                    cap = _phobos_cap_height(px, py)
                    if cap is not None:
                        pz = min(pz, cap)
                    px0, px1 = spec["phobos_x_range"]
                    if px0 <= px <= px1:
                        pz = min(pz, float(spec["phobos_max_z"]))
                # Ensure lower non-buried rows stay cleanly above buried skirt
                if j == 1:
                    pz = max(pz, -1.15)

            verts_co.append((px, py, pz))

            # Layered linear vertex colors feeding Three.js enhanceEscarpmentMaterial()
            gully_dark = 1.0 - gully * (0.24 * (1.0 - scree_w) + 0.08 * scree_w)
            chip_mod = 1.0 + chip * 0.085
            crest_warm = 1.0 + 0.12 * bench_w
            # Shift talus & benches subtly toward warm ochre-rust; shadow crevices slightly cooler plum
            r_mul = bright * gully_dark * chip_mod * (1.0 + 0.10 * scree_w) * crest_warm
            g_mul = bright * gully_dark * chip_mod * (1.0 + 0.03 * bench_w)
            b_mul = bright * gully_dark * chip_mod * (1.0 - 0.09 * scree_w + 0.05 * (1.0 - bright))

            cr = _clamp(br * r_mul, 0.015, 0.95)
            cg = _clamp(bg * g_mul, 0.012, 0.92)
            cb = _clamp(bb * b_mul, 0.012, 0.90)
            vert_colors.append((cr, cg, cb, 1.0))

    # Build Blender mesh directly via bmesh with consistent outward winding
    # d/di (+X) x d/dj (+Z on front face, +Y on flat bench) -> normal faces camera (-Y) & sky (+Z)
    bm = bmesh.new()
    bm_verts = [bm.verts.new(co) for co in verts_co]
    stride = nx + 1
    for j in range(ny):
        row0 = j * stride
        row1 = (j + 1) * stride
        for i in range(nx):
            v00 = bm_verts[row0 + i]
            v10 = bm_verts[row0 + i + 1]
            v11 = bm_verts[row1 + i + 1]
            v01 = bm_verts[row1 + i]
            bm.faces.new((v00, v10, v11, v01))

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()

    # Attach POINT FLOAT_COLOR attribute "Color" (stores linear RGB directly)
    color_attr = mesh.color_attributes.new(name="Color", type="FLOAT_COLOR", domain="POINT")
    flat_rgba: list[float] = []
    for c in vert_colors:
        flat_rgba.extend(c)
    color_attr.data.foreach_set("color", flat_rgba)
    if hasattr(mesh.color_attributes, "active_color"):
        mesh.color_attributes.active_color = color_attr
    if hasattr(mesh.color_attributes, "render_color_index"):
        mesh.color_attributes.render_color_index = 0

    obj = bpy.data.objects.new(name, mesh)
    obj.location = (0.0, 0.0, 0.0)
    obj.rotation_mode = "XYZ"
    obj.rotation_euler = (0.0, 0.0, 0.0)
    obj.scale = (1.0, 1.0, 1.0)
    mc._link_object(obj, col)
    mc.parent_to(obj, root, keep_transform=False)
    mc._assign_material(obj, mat)
    mc.set_smooth_by_angle(obj, angle_deg=44.0, weighted_normal=False)
    return obj


def _validate_cliffs(
    root: Any,
    *,
    min_triangles: int = 18000,
    max_triangles: int = 32000,
) -> dict[str, Any]:
    """Validate macro cliff tiers: triangle budget, burial depth, outward normals, colors & Phobos gap."""
    bpy.context.view_layer.update()
    errors: list[str] = []
    warnings: list[str] = []
    stats = mc.compute_scene_stats(root)

    expected = [spec["name"] for spec in TIER_SPECS]
    objs = {o.name: o for o in mc._collect_hierarchy(root)}
    for name in expected:
        if name not in objs:
            errors.append(f"Missing cliff tier mesh: {name!r}")
            continue
        obj = objs[name]
        mesh = obj.data
        if "Color" not in mesh.color_attributes:
            errors.append(f"Cliff mesh {name!r} missing vertex color attribute 'Color'")
        zs = [v.co.z for v in mesh.vertices]
        min_z = min(zs)
        if min_z > -2.2:
            errors.append(f"Cliff mesh {name!r} foot min_z={min_z:.3f} must be <= -2.20m")

        # Verify front-facing winding (faces in front/crest bands must average -Y and +Z)
        front_ny = [f.normal.y for f in mesh.polygons if f.center.z > 0.2 and f.center.y < 110.0 and f.normal.y < 0.1]
        up_nz = [f.normal.z for f in mesh.polygons if f.normal.z > 0.0]
        if not front_ny or (sum(front_ny) / len(front_ny)) > -0.25:
            errors.append(f"Cliff mesh {name!r} front normals appear inverted or too flat")
        if not up_nz or (sum(up_nz) / len(up_nz)) < 0.20:
            errors.append(f"Cliff mesh {name!r} upward normals appear inverted")

        # Check TERRAIN_SPEC Phobos X-corridor height cap and foreground buffer clearance
        tier_spec = next(s for s in TIER_SPECS if s["name"] == name)
        min_y_val = min(v.co.y for v in mesh.vertices)
        if name == "cliffs_near" and min_y_val < 24.0:
            errors.append(f"cliffs_near front scree min_y={min_y_val:.2f}m encroaches inside 24.0m buffer")
        px0, px1 = tier_spec["phobos_x_range"]
        pmax_z = float(tier_spec["phobos_max_z"])
        corridor_max_z = max((v.co.z for v in mesh.vertices if px0 <= v.co.x <= px1), default=-99.0)
        if corridor_max_z > pmax_z + 0.15:
            errors.append(
                f"{name} exceeds TERRAIN_SPEC Phobos X-corridor cap: {corridor_max_z:.2f}m > {pmax_z:.2f}m"
            )

        # Verify Phobos corridor clearance (< 6.0 deg elevation inside +/-8 deg of Phobos azimuth)
        max_phobos_deg = -90.0
        for v in mesh.vertices:
            dx = v.co.x - CAM_X
            dy = v.co.y - CAM_Y
            horiz = math.hypot(dx, dy)
            if horiz < 1.0:
                continue
            az = math.atan2(dx, dy)
            if abs(math.degrees(az - PHOBOS_AZ_RAD)) <= 8.0:
                elev = math.degrees(math.atan2(v.co.z - CAM_Z, horiz))
                if elev > max_phobos_deg:
                    max_phobos_deg = elev
        if max_phobos_deg > 6.0:
            errors.append(
                f"Cliff mesh {name!r} encroaches on Phobos sky corridor: {max_phobos_deg:.2f} deg > 6.0 deg"
            )

    if stats["empty_meshes"]:
        errors.append(f"Empty cliff meshes: {stats['empty_meshes']}")
    if stats["nan_meshes"]:
        errors.append(f"NaN vertices found in: {stats['nan_meshes']}")
    if stats["triangles"] < min_triangles or stats["triangles"] > max_triangles:
        errors.append(
            f"Total cliff triangles {stats['triangles']} outside target [{min_triangles}, {max_triangles}]"
        )

    dot_names = [name for name in objs if "." in name]
    if dot_names:
        errors.append(f"Illegal dot-suffixed node names: {dot_names}")

    ok = len(errors) == 0
    print(f"[validate_cliffs] {'PASS' if ok else 'FAIL'} | meshes={stats['meshes']} tris={stats['triangles']} verts={stats['vertices']}")
    if stats["bbox_blender"]:
        print(f"  bbox_blender={stats['bbox_blender']}")
    for w in warnings:
        print(f"  WARN: {w}")
    for e in errors:
        print(f"  ERROR: {e}")
    return {"ok": ok, "errors": errors, "warnings": warnings, "stats": stats}


def build_mars_cliffs(
    export_path: str | Path | None = None,
    add_preview: bool = False,
) -> Any:
    """Build the 3-tier Martian crater rim amphitheater, validate, and optionally export GLB."""
    mc._require_bpy()
    mc.clear_scene()

    col = mc.ensure_collection("mars_cliffs")
    root = mc.add_empty(
        "mars_cliffs",
        location=(0.0, 0.0, 0.0),
        rotation=(0.0, 0.0, 0.0),
        display_size=1.0,
        collection=col,
    )
    mat = _create_cliffs_material()

    for spec in TIER_SPECS:
        _build_cliff_tier(spec, root, mat, col)

    if add_preview:
        mc.add_mars_preview_rig(
            target=(0.0, 48.0, 4.5),
            camera_loc=(CAM_X, CAM_Y, CAM_Z),
            pad_radius=None,
        )

    bpy.context.view_layer.update()
    report = _validate_cliffs(root)
    if export_path is not None:
        assert report["ok"], report["errors"]
        # Preserve the 3 named tier meshes and their linear vertex color attributes intact
        mc.export_glb(export_path, root_obj=root, export_apply=True, merge_static=False)

    return root


def _parse_cli_args(argv: Sequence[str]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Build Mars Outpost mars_cliffs.glb")
    parser.add_argument(
        "--output",
        type=Path,
        default=DEFAULT_OUTPUT,
        help="Destination GLB filepath (default: public/models/mars/mars_cliffs.glb)",
    )
    parser.add_argument(
        "--preview",
        action="store_true",
        help="Add Martian twilight preview lights and camera inside _Preview collection",
    )
    return parser.parse_args(argv)


if __name__ == "__main__":
    raw_argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    args = _parse_cli_args(raw_argv)
    build_mars_cliffs(export_path=args.output, add_preview=args.preview)
