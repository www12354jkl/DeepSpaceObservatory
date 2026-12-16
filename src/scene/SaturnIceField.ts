import * as THREE from 'three';
import {
  iceCrystalFragment,
  iceCrystalVertex,
  ringDustFragment,
  ringDustVertex,
} from './shaders/saturnIce';

export interface SaturnIceSharedUniforms {
  sun: { value: THREE.Vector3 };
  clock: { value: number };
  dive: { value: number };
  screenHeight: { value: number };
  compact: { value: boolean };
}

interface CleaveCut {
  nx: number;
  ny: number;
  nz: number;
  d: number;
  strength: number;
}

interface IceArchetypeConfig {
  seed: number;
  stretch: [number, number, number];
  ridgeAmp: number;
  cragFreq: number;
  taperY: number;
  flattenBase: number;
  cuts: readonly CleaveCut[];
}

interface CrystalSpec {
  r: number;
  u: number;
  alt: number;
  size: number;
  arch: 0 | 1 | 2;
  tier: 0 | 1;
  compact: boolean;
}

interface ArchetypeBatch {
  mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  compactCount: number;
  fullCount: number;
}

const DEG = THREE.MathUtils.degToRad;
const GOLDEN_RATIO = 0.6180339887498949;
const DUST_FULL = 1400;
const DUST_COMPACT = 450;

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash3(x: number, y: number, z: number, seed: number): number {
  let h =
    Math.imul(x, 374761393) +
    Math.imul(y, 668265263) +
    Math.imul(z, 2147483647) +
    Math.imul(seed, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function vnoise3(x: number, y: number, z: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fy = y - iy;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const uz = fz * fz * (3 - 2 * fz);
  const n000 = hash3(ix, iy, iz, seed);
  const n100 = hash3(ix + 1, iy, iz, seed);
  const n010 = hash3(ix, iy + 1, iz, seed);
  const n110 = hash3(ix + 1, iy + 1, iz, seed);
  const n001 = hash3(ix, iy, iz + 1, seed);
  const n101 = hash3(ix + 1, iy, iz + 1, seed);
  const n011 = hash3(ix, iy + 1, iz + 1, seed);
  const n111 = hash3(ix + 1, iy + 1, iz + 1, seed);
  const nx00 = n000 + (n100 - n000) * ux;
  const nx10 = n010 + (n110 - n010) * ux;
  const nx01 = n001 + (n101 - n001) * ux;
  const nx11 = n011 + (n111 - n011) * ux;
  const nxy0 = nx00 + (nx10 - nx00) * uy;
  const nxy1 = nx01 + (nx11 - nx01) * uy;
  return nxy0 + (nxy1 - nxy0) * uz;
}

function ridgedFbm3(x: number, y: number, z: number, freq: number, seed: number): number {
  const r1 = 1 - Math.abs(vnoise3(x * freq, y * freq, z * freq, seed) * 2 - 1);
  const r2 = 1 - Math.abs(vnoise3(x * freq * 2.15 + 3.7, y * freq * 2.15 - 2.4, z * freq * 2.15 + 5.1, seed + 19) * 2 - 1);
  const r3 = 1 - Math.abs(vnoise3(x * freq * 4.3 - 1.9, y * freq * 4.3 + 4.1, z * freq * 4.3 - 3.3, seed + 53) * 2 - 1);
  return r1 * r1 * 0.56 + r2 * r2 * 0.30 + r3 * r3 * 0.14;
}

// Compute each ring radius's front-arc grazing window [dMin, span] relative to camera radial azimuth.
// Keeps hero & mid-plane shards cleanly above the readout divider (screenY > 0.22) and below the chart axis.
function orbitWindow(r: number): { dMin: number; span: number } {
  const tangent = -Math.acos(Math.min(0.96, r / 2.71));
  const dMin = Math.max(DEG(-62), tangent + DEG(1.0));
  const tOuter = THREE.MathUtils.clamp((r - 1.24) / (1.96 - 1.24), 0, 1);
  const dMax = THREE.MathUtils.lerp(DEG(10), DEG(-29), tOuter);
  return { dMin, span: Math.max(DEG(16), dMax - dMin) };
}

// Sculpt a high-detail (320-tri) craggy glacier-ice cluster from IcosahedronGeometry(1, 2) using
// 3-octave ridged fracture displacement + directional cleavage compressions.
// Computes shared area-weighted smooth bevel normals (`normal`) and true local chord `aThickness`.
function buildSculptedIceCluster(cfg: IceArchetypeConfig): THREE.BufferGeometry {
  const base = new THREE.IcosahedronGeometry(1, 2);
  const srcPos = base.getAttribute('position') as THREE.BufferAttribute;
  const vertCount = srcPos.count;
  const positions = new Float32Array(vertCount * 3);

  const normalizedCuts = cfg.cuts.map(c => ({
    n: new THREE.Vector3(c.nx, c.ny, c.nz).normalize(),
    d: c.d,
    strength: c.strength,
  }));

  const p = new THREE.Vector3();
  const u = new THREE.Vector3();

  // Displace purely as a function of exact unit sphere direction so shared corners stay 100% watertight.
  for (let i = 0; i < vertCount; i++) {
    u.fromBufferAttribute(srcPos, i).normalize();
    const ridge = ridgedFbm3(u.x, u.y, u.z, cfg.cragFreq, cfg.seed);
    const cleft = vnoise3(u.x * 2.1 - 5.2, u.y * 2.1 + 1.8, u.z * 2.1 + 3.4, cfg.seed + 97);
    const radial = 0.62 + cfg.ridgeAmp * ridge - 0.18 * Math.pow(cleft, 2);

    p.copy(u).multiplyScalar(radial);
    p.x *= cfg.stretch[0];
    p.y *= cfg.stretch[1];
    p.z *= cfg.stretch[2];

    // Taper upper crest into jagged crystalline ridge peaks and seat underside cleanly into the ring lane.
    if (cfg.taperY > 0 && p.y > 0) {
      const pinch = Math.max(0.28, 1 - p.y * cfg.taperY);
      p.x *= pinch;
      p.z *= 0.85 + 0.15 * pinch;
    }
    if (cfg.flattenBase > 0 && p.y < 0) {
      p.y *= 1 - cfg.flattenBase;
    }

    // Directional cleavage planes retain ~18-24% ridged micro-crag relief so faces never look flat-plastic.
    for (const cut of normalizedCuts) {
      const over = p.dot(cut.n) - cut.d;
      if (over > 0) p.addScaledVector(cut.n, -over * cut.strength);
    }

    positions[i * 3] = p.x;
    positions[i * 3 + 1] = p.y;
    positions[i * 3 + 2] = p.z;
  }
  base.dispose();

  // Center on unique vertex centroid and normalize max radius to 0.86.
  const keyOf = (x: number, y: number, z: number) =>
    `${Math.round(x * 2500)},${Math.round(y * 2500)},${Math.round(z * 2500)}`;

  const uniqueMap = new Map<string, THREE.Vector3>();
  for (let i = 0; i < vertCount; i++) {
    const x = positions[i * 3];
    const y = positions[i * 3 + 1];
    const z = positions[i * 3 + 2];
    const k = keyOf(x, y, z);
    if (!uniqueMap.has(k)) uniqueMap.set(k, new THREE.Vector3(x, y, z));
  }

  const centroid = new THREE.Vector3();
  for (const v of uniqueMap.values()) centroid.add(v);
  centroid.divideScalar(Math.max(1, uniqueMap.size));

  let maxR = 0;
  for (let i = 0; i < vertCount; i++) {
    const x = positions[i * 3] - centroid.x;
    const y = positions[i * 3 + 1] - centroid.y;
    const z = positions[i * 3 + 2] - centroid.z;
    positions[i * 3] = x;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = z;
    maxR = Math.max(maxR, Math.hypot(x, y, z));
  }
  const scale = maxR > 1e-5 ? 0.86 / maxR : 1;
  for (let i = 0; i < positions.length; i++) positions[i] *= scale;

  // Compute area-weighted shared smooth bevel normals across identical 3D positions.
  const smoothNormals = new Map<string, THREE.Vector3>();
  const uniqueVerts: { key: string; pos: THREE.Vector3 }[] = [];
  const seenVerts = new Set<string>();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const fn = new THREE.Vector3();

  for (let t = 0; t < vertCount; t += 3) {
    a.set(positions[t * 3], positions[t * 3 + 1], positions[t * 3 + 2]);
    b.set(positions[(t + 1) * 3], positions[(t + 1) * 3 + 1], positions[(t + 1) * 3 + 2]);
    c.set(positions[(t + 2) * 3], positions[(t + 2) * 3 + 1], positions[(t + 2) * 3 + 2]);
    e1.subVectors(b, a);
    e2.subVectors(c, a);
    fn.crossVectors(e1, e2);

    for (const v of [a, b, c]) {
      const k = keyOf(v.x, v.y, v.z);
      let acc = smoothNormals.get(k);
      if (!acc) {
        acc = new THREE.Vector3();
        smoothNormals.set(k, acc);
      }
      acc.add(fn);
      if (!seenVerts.has(k)) {
        seenVerts.add(k);
        uniqueVerts.push({ key: k, pos: v.clone() });
      }
    }
  }
  for (const acc of smoothNormals.values()) {
    if (acc.lengthSq() > 1e-10) acc.normalize();
    else acc.set(0, 1, 0);
  }

  // Estimate local 3D optical chord thickness per unique vertex: thin protruding crags & sharp tips
  // approach 0.05 (translucent backlit amber glass), dense inner cores approach 1.0 (dark smoked obsidian).
  const thicknessMap = new Map<string, number>();
  const diff = new THREE.Vector3();
  for (const uv of uniqueVerts) {
    const sn = smoothNormals.get(uv.key)!;
    let minChord = 1.4;
    let hits = 0;
    for (const other of uniqueVerts) {
      if (other.key === uv.key) continue;
      diff.subVectors(other.pos, uv.pos);
      const along = -diff.dot(sn);
      if (along <= 0.04) continue;
      const perpSq = diff.lengthSq() - along * along;
      if (perpSq < 0.16 && along < minChord) {
        minChord = along;
        hits++;
      }
    }
    const radialFactor = THREE.MathUtils.clamp(1.16 - uv.pos.length() * 0.78, 0.12, 1.0);
    const chordFactor = hits > 0 ? THREE.MathUtils.clamp(minChord / 1.08, 0.05, 1.0) : radialFactor;
    const combined = THREE.MathUtils.clamp(chordFactor * 0.62 + radialFactor * 0.38, 0.04, 1.0);
    thicknessMap.set(uv.key, Math.pow(combined, 0.85));
  }

  const normals = new Float32Array(vertCount * 3);
  const thickness = new Float32Array(vertCount);
  for (let i = 0; i < vertCount; i++) {
    const k = keyOf(positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]);
    const sn = smoothNormals.get(k)!;
    normals[i * 3] = sn.x;
    normals[i * 3 + 1] = sn.y;
    normals[i * 3 + 2] = sn.z;
    thickness[i] = thicknessMap.get(k) ?? 0.5;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geometry.setAttribute('aThickness', new THREE.BufferAttribute(thickness, 1));
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 2.5);
  return geometry;
}

// Archetype 0: Grounded jagged glacier-ice ridge crag (broad irregular base tapering into sharp backlit crests).
function createGlacierCragGeometry(): THREE.BufferGeometry {
  return buildSculptedIceCluster({
    seed: 1031,
    stretch: [1.18, 0.64, 1.32],
    ridgeAmp: 0.54,
    cragFreq: 1.55,
    taperY: 0.82,
    flattenBase: 0.44,
    cuts: [
      { nx: 0.76, ny: 0.54, nz: 0.36, d: 0.56, strength: 0.78 },
      { nx: -0.70, ny: 0.60, nz: -0.38, d: 0.52, strength: 0.80 },
      { nx: 0.18, ny: 0.44, nz: -0.88, d: 0.64, strength: 0.76 },
      { nx: -0.24, ny: -0.94, nz: 0.18, d: 0.28, strength: 0.82 },
    ],
  });
}

// Archetype 1: Slender fractured crystalline ice splinter with jagged oblique spine & translucent tips.
function createSplinterClusterGeometry(): THREE.BufferGeometry {
  return buildSculptedIceCluster({
    seed: 2477,
    stretch: [0.62, 0.48, 1.46],
    ridgeAmp: 0.58,
    cragFreq: 1.75,
    taperY: 0.45,
    flattenBase: 0.18,
    cuts: [
      { nx: 0.82, ny: 0.48, nz: 0.30, d: 0.38, strength: 0.82 },
      { nx: -0.84, ny: -0.44, nz: 0.32, d: 0.36, strength: 0.82 },
      { nx: 0.34, ny: 0.86, nz: -0.38, d: 0.34, strength: 0.78 },
      { nx: -0.30, ny: -0.84, nz: -0.44, d: 0.34, strength: 0.78 },
      { nx: 0.22, ny: 0.32, nz: 0.92, d: 0.78, strength: 0.72 },
    ],
  });
}

// Archetype 2: Rugged cleaved crystalline ring boulder with angular notches and chipped craggy ridges.
function createFracturedBoulderGeometry(): THREE.BufferGeometry {
  return buildSculptedIceCluster({
    seed: 4159,
    stretch: [1.04, 0.74, 1.08],
    ridgeAmp: 0.60,
    cragFreq: 1.68,
    taperY: 0.35,
    flattenBase: 0.22,
    cuts: [
      { nx: 0.64, ny: 0.66, nz: 0.39, d: 0.52, strength: 0.80 },
      { nx: -0.72, ny: 0.52, nz: -0.46, d: 0.50, strength: 0.80 },
      { nx: 0.48, ny: -0.68, nz: -0.56, d: 0.50, strength: 0.78 },
      { nx: -0.54, ny: -0.58, nz: 0.61, d: 0.52, strength: 0.76 },
      { nx: 0.12, ny: 0.38, nz: 0.92, d: 0.58, strength: 0.74 },
    ],
  });
}

// Refined hero composition (~10-24px backlit shards on desktop, ~7-15px on compact mobile):
// Hugs the sunlit ring plane tightly (alt -0.001..+0.0052) with natural radial depth spread,
// staying cleanly above the .readout gold divider and clear of mobile viewport edges.
const HERO_SPECS: readonly Omit<CrystalSpec, 'tier'>[] = [
  // 8 Compact-safe foreground heroes (3 glacierCrag, 3 splinterCluster, 2 fracturedBoulder)
  { r: 1.44, u: 0.67, alt: 0.0044, size: 0.0142, arch: 0, compact: true },
  { r: 1.36, u: 0.62, alt: 0.0032, size: 0.0102, arch: 1, compact: true },
  { r: 1.49, u: 0.66, alt: 0.0048, size: 0.0132, arch: 2, compact: true },
  { r: 1.32, u: 0.65, alt: 0.0022, size: 0.0084, arch: 0, compact: true },
  { r: 1.40, u: 0.72, alt: 0.0028, size: 0.0096, arch: 1, compact: true },
  { r: 1.28, u: 0.64, alt: 0.0014, size: 0.0072, arch: 2, compact: true },
  { r: 1.47, u: 0.71, alt: 0.0038, size: 0.0092, arch: 0, compact: true },
  { r: 1.35, u: 0.67, alt: 0.0018, size: 0.0076, arch: 1, compact: true },

  // 12 Desktop wide-framing heroes (4 glacierCrag, 4 splinterCluster, 4 fracturedBoulder)
  { r: 1.84, u: 0.56, alt: 0.0052, size: 0.0168, arch: 0, compact: false },
  { r: 1.76, u: 0.44, alt: 0.0042, size: 0.0148, arch: 2, compact: false },
  { r: 1.92, u: 0.36, alt: 0.0046, size: 0.0134, arch: 1, compact: false },
  { r: 1.68, u: 0.34, alt: 0.0032, size: 0.0108, arch: 0, compact: false },
  { r: 1.62, u: 0.54, alt: 0.0040, size: 0.0136, arch: 1, compact: false },
  { r: 1.88, u: 0.20, alt: 0.0036, size: 0.0086, arch: 2, compact: false },
  { r: 1.54, u: 0.38, alt: 0.0020, size: 0.0076, arch: 0, compact: false },
  { r: 1.72, u: 0.22, alt: 0.0024, size: 0.0074, arch: 1, compact: false },
  { r: 1.48, u: 0.28, alt: 0.0010, size: 0.0062, arch: 2, compact: false },
  { r: 1.38, u: 0.87, alt: 0.0030, size: 0.0088, arch: 0, compact: false },
  { r: 1.44, u: 0.90, alt: 0.0034, size: 0.0082, arch: 1, compact: false },
  { r: 1.30, u: 0.84, alt: 0.0014, size: 0.0066, arch: 2, compact: false },
];

export class SaturnIceField {
  readonly group = new THREE.Group();
  private readonly corridorPhi = { value: 0 };
  private readonly radialLocal = new THREE.Vector3();
  private readonly crystalMaterial: THREE.ShaderMaterial;
  private readonly dustMaterial: THREE.ShaderMaterial;
  private readonly batches: ArchetypeBatch[] = [];
  private readonly dustGeometry: THREE.BufferGeometry;
  private readonly dustPoints: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;

  constructor(
    shared: SaturnIceSharedUniforms,
    radial: THREE.Vector3,
    inverse: THREE.Quaternion,
  ) {
    this.reframe(radial, inverse);

    this.crystalMaterial = new THREE.ShaderMaterial({
      uniforms: {
        sun: shared.sun,
        clock: shared.clock,
        dive: shared.dive,
        screenHeight: shared.screenHeight,
        compact: shared.compact,
        corridorPhi: this.corridorPhi,
      },
      vertexShader: iceCrystalVertex,
      fragmentShader: iceCrystalFragment,
      transparent: true,
      depthWrite: true,
      depthTest: true,
    });

    this.dustMaterial = new THREE.ShaderMaterial({
      uniforms: {
        sun: shared.sun,
        clock: shared.clock,
        dive: shared.dive,
        screenHeight: shared.screenHeight,
        compact: shared.compact,
        corridorPhi: this.corridorPhi,
      },
      vertexShader: ringDustVertex,
      fragmentShader: ringDustFragment,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    const rng = mulberry32(491073);

    // Collect Tier 1 (Hero) and Tier 2 (Mid-Plane) specs per archetype,
    // placing compact instances strictly at indices [0 .. compactCount - 1].
    const perArch: [CrystalSpec[], CrystalSpec[], CrystalSpec[]] = [[], [], []];
    const perArchExtra: [CrystalSpec[], CrystalSpec[], CrystalSpec[]] = [[], [], []];

    for (const hero of HERO_SPECS) {
      const spec: CrystalSpec = { ...hero, tier: 1 };
      (hero.compact ? perArch : perArchExtra)[hero.arch].push(spec);
    }

    // 144 Mid-plane streaming ice shards tightly hugging the sunlit ring sheet (48 compact / 144 desktop).
    for (let i = 0; i < 144; i++) {
      const compact = i < 48;
      let r = compact
        ? 1.24 + Math.pow(rng(), 0.90) * 0.36
        : 1.22 + Math.pow(rng(), 0.86) * 0.78;
      // Keep the Cassini Division (1.95..2.03) naturally sparse.
      if (r > 1.95 && r < 2.025 && rng() < 0.85) {
        r = r < 1.99 ? r - 0.08 : r + 0.05;
      }
      const u = ((i + 0.5) * GOLDEN_RATIO + rng() * 0.04) % 1;
      const alt = -0.0012 + rng() * 0.0056;
      const distTaper = THREE.MathUtils.lerp(0.84, 1.12, THREE.MathUtils.clamp((r - 1.22) / 0.78, 0, 1));
      const size = (0.0018 + Math.pow(rng(), 2.2) * 0.0036) * distTaper;
      const arch = (i % 3) as 0 | 1 | 2;
      const spec: CrystalSpec = { r, u, alt, size, arch, tier: 0, compact };
      (compact ? perArch : perArchExtra)[arch].push(spec);
    }

    const archetypes = [
      createGlacierCragGeometry(),
      createSplinterClusterGeometry(),
      createFracturedBoulderGeometry(),
    ];

    const rotMatrix = new THREE.Matrix4();
    const rotQuat = new THREE.Quaternion();
    const rotEuler = new THREE.Euler();
    const spinAxis = new THREE.Vector3();

    for (let arch = 0; arch < 3; arch++) {
      const compactList = perArch[arch];
      const fullList = [...compactList, ...perArchExtra[arch]];
      const count = fullList.length;
      const geom = archetypes[arch];

      const aOrbit = new Float32Array(count * 4);
      const aDrift = new Float32Array(count * 4);
      const aSpinAxis = new Float32Array(count * 4);
      const aScale = new Float32Array(count * 4);

      const mesh = new THREE.InstancedMesh(geom, this.crystalMaterial, count);
      mesh.frustumCulled = false;
      mesh.renderOrder = 4;

      for (let i = 0; i < count; i++) {
        const spec = fullList[i];
        const { dMin, span } = orbitWindow(spec.r);

        aOrbit[i * 4] = spec.r;
        aOrbit[i * 4 + 1] = dMin;
        aOrbit[i * 4 + 2] = span;
        aOrbit[i * 4 + 3] = spec.u;

        // Stately slow tumble on grounded hero crags; gentler sparkle tumble on mid-plane shards.
        const speedMul = spec.tier === 1 ? 0.86 + rng() * 0.22 : 0.92 + rng() * 0.20;
        const spinDir = rng() < 0.5 ? -1 : 1;
        const spinSpeed = spinDir * (spec.tier === 1 ? 0.05 + rng() * 0.11 : 0.18 + rng() * 0.36);
        aDrift[i * 4] = spec.alt;
        aDrift[i * 4 + 1] = speedMul;
        aDrift[i * 4 + 2] = spinSpeed;
        aDrift[i * 4 + 3] = spec.tier;

        spinAxis.set(rng() * 2 - 1, rng() * 2 - 1, rng() * 2 - 1);
        if (spinAxis.lengthSq() < 1e-4) spinAxis.set(0.25, 0.92, 0.28);
        spinAxis.normalize();
        aSpinAxis[i * 4] = spinAxis.x;
        aSpinAxis[i * 4 + 1] = spinAxis.y;
        aSpinAxis[i * 4 + 2] = spinAxis.z;
        aSpinAxis[i * 4 + 3] = rng();

        // Natural irregular crystalline proportions without oversized stretching.
        const s = spec.size;
        let sx = s;
        let sy = s;
        let sz = s;
        if (arch === 0) {
          sx = s * (0.96 + rng() * 0.28);
          sy = s * (0.62 + rng() * 0.24);
          sz = s * (1.08 + rng() * 0.32);
        } else if (arch === 1) {
          sx = s * (0.68 + rng() * 0.24);
          sy = s * (0.58 + rng() * 0.24);
          sz = s * (1.16 + rng() * 0.36);
        } else {
          sx = s * (0.86 + rng() * 0.28);
          sy = s * (0.70 + rng() * 0.26);
          sz = s * (0.94 + rng() * 0.30);
        }
        aScale[i * 4] = sx;
        aScale[i * 4 + 1] = sy;
        aScale[i * 4 + 2] = sz;
        aScale[i * 4 + 3] = rng();

        // Seat glacier crags mostly upright along the ring horizon; tumble splinters & boulders freely.
        if (arch === 0 && spec.tier === 1) {
          rotEuler.set((rng() - 0.5) * 0.38, rng() * Math.PI * 2, (rng() - 0.5) * 0.34);
        } else {
          rotEuler.set(rng() * Math.PI * 2, rng() * Math.PI * 2, rng() * Math.PI * 2);
        }
        rotQuat.setFromEuler(rotEuler);
        rotMatrix.makeRotationFromQuaternion(rotQuat);
        mesh.setMatrixAt(i, rotMatrix);
      }

      geom.setAttribute('aOrbit', new THREE.InstancedBufferAttribute(aOrbit, 4));
      geom.setAttribute('aDrift', new THREE.InstancedBufferAttribute(aDrift, 4));
      geom.setAttribute('aSpinAxis', new THREE.InstancedBufferAttribute(aSpinAxis, 4));
      geom.setAttribute('aScale', new THREE.InstancedBufferAttribute(aScale, 4));
      mesh.instanceMatrix.needsUpdate = true;

      this.batches.push({ mesh, compactCount: compactList.length, fullCount: count });
      this.group.add(mesh);
    }

    // Tier 3 · Grazing Diamond-Dust Sparkle Veil (1400 desktop / 450 compact).
    const dustPos = new Float32Array(DUST_FULL * 3);
    const dustAttr = new Float32Array(DUST_FULL * 4);
    for (let i = 0; i < DUST_FULL; i++) {
      const compactTier = i < DUST_COMPACT;
      let r = compactTier
        ? 1.22 + Math.pow(rng(), 0.88) * 0.44
        : 1.20 + Math.pow(rng(), 0.84) * 0.84;
      if (r > 1.95 && r < 2.03 && rng() < 0.88) {
        r = r < 1.99 ? r - 0.09 : r + 0.05;
      }
      const { dMin, span } = orbitWindow(r);
      const u = ((i + 0.5) * GOLDEN_RATIO + rng() * 0.03) % 1;
      const altY = -0.0018 + Math.pow(rng(), 1.30) * 0.009;

      dustPos[i * 3] = r;
      dustPos[i * 3 + 1] = dMin;
      dustPos[i * 3 + 2] = span;

      dustAttr[i * 4] = u;
      dustAttr[i * 4 + 1] = altY;
      dustAttr[i * 4 + 2] = Math.pow(rng(), 1.6);
      dustAttr[i * 4 + 3] = rng();
    }

    this.dustGeometry = new THREE.BufferGeometry();
    this.dustGeometry.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
    this.dustGeometry.setAttribute('aDust', new THREE.BufferAttribute(dustAttr, 4));
    this.dustGeometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 2.5);

    this.dustPoints = new THREE.Points(this.dustGeometry, this.dustMaterial);
    this.dustPoints.frustumCulled = false;
    this.dustPoints.renderOrder = 3;
    this.group.add(this.dustPoints);
  }

  reframe(radial: THREE.Vector3, inverse: THREE.Quaternion) {
    this.radialLocal.copy(radial).applyQuaternion(inverse);
    this.corridorPhi.value = Math.atan2(-this.radialLocal.z, this.radialLocal.x);
  }

  update(progress: number, compact: boolean) {
    this.group.visible = progress > 0.52;
    for (const batch of this.batches) {
      batch.mesh.count = compact ? batch.compactCount : batch.fullCount;
    }
    this.dustGeometry.setDrawRange(0, compact ? DUST_COMPACT : DUST_FULL);
  }

  dispose() {
    this.group.parent?.remove(this.group);
    for (const batch of this.batches) {
      batch.mesh.geometry.dispose();
      batch.mesh.dispose();
    }
    this.batches.length = 0;
    this.crystalMaterial.dispose();
    this.dustGeometry.dispose();
    this.dustMaterial.dispose();
  }
}
