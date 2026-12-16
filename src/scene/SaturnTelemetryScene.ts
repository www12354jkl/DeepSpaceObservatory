import * as THREE from 'three';
import type { PlotFrame, PlotLine, PlotPoint } from '../data/telemetryPlot';

const ease = THREE.MathUtils.smoothstep;
const mix = THREE.MathUtils.lerp;
const overlay = { transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending };
const crystalBlend = { transparent: true, depthTest: false, depthWrite: false };
const maxPoints = 90;
const stepCount = 16;
const guideStops = [0, 0.25, 0.55, 0.8, 1];
const guideSegments = guideStops.length - 1;

const dustVertex = /* glsl */ `
  attribute vec3 seed;
  uniform float t, reveal, pixelRatio, floorY, motion;
  varying float vAlpha;
  varying float vMote;
  void main() {
    float k = seed.x;
    float phase = seed.y * 62.83185;
    float lift = smoothstep(k * 0.24, 0.76 + k * 0.24, reveal);
    float stream = step(0.66, seed.z);
    float mote = smoothstep(0.86, 1.0, k);
    vec3 p = position;
    float shimmer = 0.5 + 0.5 * sin(t * (0.85 + seed.z * 1.65) + phase);
    float depth = max(0.0, p.y - floorY);
    float fall = fract(seed.y + t * (0.052 + 0.036 * k) * motion);
    float wave = sin(phase + t * (0.55 + 0.45 * k)) + 0.45 * cos(phase * 1.37 - t * (0.38 + 0.28 * seed.z));
    float sway = mix(14.0, 1.6 + 1.4 * stream * fall, lift);
    p.x += (k - 0.5) * mix(78.0, 4.5, lift) + wave * sway;
    float driftY = (k - 0.5) * 10.5 * seed.z + (1.0 - stream) * sin(phase * 0.7 + t * 0.65 * motion) * 2.2;
    float targetY = p.y + driftY - stream * depth * pow(fall, 1.15);
    p.y = mix(floorY - 72.0 * k, targetY, lift);
    float streamEnv = mix(1.0, smoothstep(0.0, 0.14, fall) * smoothstep(1.0, 0.62, fall), stream);
    float horizonFade = smoothstep(floorY - 2.0, floorY + 26.0, p.y);
    float floorFade = mix(1.0, horizonFade, lift * (0.45 + 0.55 * stream));
    float sparkle = mix(0.24 + 0.62 * shimmer, 0.48 + 0.52 * pow(shimmer, 2.0), mote);
    vAlpha = sparkle * streamEnv * floorFade * (1.0 - 0.42 * stream) * smoothstep(0.0, 0.28, reveal);
    vMote = mote;
    float baseSize = 0.85 + 0.95 * pow(k, 2.2) + 2.4 * pow(mote, 1.4) + 0.65 * shimmer * (0.4 + 0.6 * mote);
    gl_PointSize = baseSize * pixelRatio;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }`;

const dustFragment = /* glsl */ `
  uniform vec3 tint;
  varying float vAlpha;
  varying float vMote;
  void main() {
    vec2 d = gl_PointCoord - 0.5;
    float r = length(d);
    if (r > 0.5) discard;
    float pinpoint = exp(-r * r * 22.0);
    float bokeh = exp(-r * r * 7.5) * 0.45 + exp(-r * r * 42.0) * 0.78;
    float shape = mix(pinpoint, bokeh, vMote) * (1.0 - smoothstep(0.34, 0.5, r));
    vec3 warmCore = vec3(1.0, 0.96, 0.88);
    vec3 col = mix(tint + vec3(0.08), warmCore, clamp(exp(-r * r * 36.0) * (0.28 + 0.42 * vMote), 0.0, 1.0));
    gl_FragColor = vec4(col, vAlpha * shape);
  }`;

const crystalVertex = /* glsl */ `
  attribute vec2 aCrystal;
  varying vec3 vNormal;
  varying vec3 vLocal;
  varying float vSelected;
  varying float vPhase;
  void main() {
    vNormal = normalize(mat3(modelViewMatrix) * mat3(instanceMatrix) * normal);
    vLocal = position;
    vSelected = aCrystal.x;
    vPhase = aCrystal.y;
    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  }`;

const crystalFragment = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vLocal;
  varying float vSelected;
  varying float vPhase;
  uniform vec3 tint;
  uniform float strength;
  uniform float t;
  void main() {
    vec3 N = normalize(vNormal);
    vec3 V = vec3(0.0, 0.0, 1.0);
    vec3 L = normalize(vec3(-0.48, 0.76, 0.44));
    float sweepAngle = t * 0.75 + vPhase;
    vec3 Lsweep = normalize(vec3(cos(sweepAngle) * 0.65 - 0.25, 0.55 + 0.22 * sin(sweepAngle * 0.7), 0.58));

    float sunDiff = max(0.0, dot(N, L));
    float fillDiff = max(0.0, dot(N, normalize(vec3(0.62, -0.45, 0.35))));
    float ndv = clamp(abs(dot(N, V)), 0.0, 1.0);
    float fresnel = pow(1.0 - ndv, 2.35);

    vec3 core = tint * 0.28;
    vec3 sunlit = tint * (1.15 * pow(sunDiff, 1.15));
    vec3 cosmicFill = mix(tint, vec3(0.68, 0.84, 1.0), 0.45) * (0.20 * fillDiff);
    float tipCaustic = smoothstep(0.35, 1.25, abs(vLocal.y)) * 0.16;

    vec3 rimTint = mix(vec3(1.0, 0.93, 0.78), tint + vec3(0.35), 0.28);
    vec3 rim = rimTint * fresnel * (0.92 + 0.38 * sunDiff + 0.38 * vSelected);

    float sunSpec = pow(max(0.0, dot(N, normalize(L + V))), 28.0);
    float sweepSpec = pow(max(0.0, dot(N, normalize(Lsweep + V))), 36.0);
    float shimmerWave = 0.52 + 0.48 * sin(t * 1.15 + vPhase * 1.7);
    vec3 glintTint = mix(vec3(1.0, 0.96, 0.86), vec3(1.0), 0.4);
    vec3 glint = glintTint * (
      sunSpec * (0.95 + 0.60 * vSelected) +
      sweepSpec * (0.48 + 0.45 * vSelected) * shimmerWave
    );

    float selectGain = 1.0 + 0.22 * vSelected;
    vec3 col = (core + sunlit + cosmicFill + tint * tipCaustic) * selectGain + rim + glint;
    float alpha = strength * clamp(0.84 + 0.16 * clamp(fresnel + sunSpec + vSelected * 0.4, 0.0, 1.0), 0.0, 1.0);
    gl_FragColor = vec4(col, alpha);
  }`;

const glowVertex = /* glsl */ `
  attribute float aBoost;
  uniform float diameter;
  varying float vBoost;
  void main() {
    vBoost = aBoost;
    gl_PointSize = diameter * (1.0 + 0.38 * aBoost);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;

const glowFragment = /* glsl */ `
  uniform vec3 tint;
  uniform float opacity;
  uniform bool secondary;
  varying float vBoost;
  void main() {
    vec2 p = gl_PointCoord - 0.5;
    float r = length(p);
    if (r > 0.5) discard;
    vec2 v = secondary ? p : vec2(p.x - p.y, p.x + p.y) * 0.70710678;
    float edgeFade = 1.0 - smoothstep(0.28, 0.49, r);
    float halo = exp(-r * r * 26.0);
    float core = exp(-r * r * 115.0);
    float spikes = (
      exp(-abs(v.x) * 42.0) * exp(-v.y * v.y * 12.0) +
      exp(-abs(v.y) * 42.0) * exp(-v.x * v.x * 12.0)
    ) * edgeFade;
    vec3 warmWhite = vec3(1.0, 0.96, 0.88);
    float energy = (0.44 * halo + 0.58 * spikes + 0.55 * core) * (1.0 + 0.35 * vBoost);
    vec3 col = mix(tint, warmWhite, clamp(core * 0.78 + spikes * 0.42, 0.0, 1.0));
    gl_FragColor = vec4(col, opacity * clamp(energy, 0.0, 1.0));
  }`;

function buffer(capacity: number) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(capacity * 3), 3));
  return geometry;
}

function finalizeCrystalGeometry(positions: number[], indices: number[]) {
  const indexed = new THREE.BufferGeometry();
  indexed.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  indexed.setIndex(indices);
  const faceted = indexed.toNonIndexed();
  indexed.dispose();
  faceted.computeVertexNormals();
  return faceted;
}

// Primary series: slender hexagonal double-terminated crystal bipyramid with asymmetric girdle.
function createPrimaryCrystalGeometry() {
  const sides = 6;
  const positions: number[] = [0, 1.5, 0, 0, -1.36, 0];
  const upperOffset = 2;
  const lowerOffset = upperOffset + sides;
  for (let k = 0; k < sides; k++) {
    const a = (k / sides) * Math.PI * 2 + 0.16;
    const r = 0.66 * (1 + 0.11 * Math.cos(k * 2.1 + 0.4));
    const y = 0.42 + 0.065 * Math.sin(k * 1.7 + 0.3);
    positions.push(r * Math.cos(a), y, -r * Math.sin(a));
  }
  for (let k = 0; k < sides; k++) {
    const a = (k / sides) * Math.PI * 2 + 0.3;
    const r = 0.58 * (1 + 0.1 * Math.sin(k * 2.3 + 1.1));
    const y = -0.34 + 0.06 * Math.cos(k * 1.9 + 0.2);
    positions.push(r * Math.cos(a), y, -r * Math.sin(a));
  }
  const indices: number[] = [];
  for (let k = 0; k < sides; k++) {
    const next = (k + 1) % sides;
    const u0 = upperOffset + k;
    const u1 = upperOffset + next;
    const l0 = lowerOffset + k;
    const l1 = lowerOffset + next;
    indices.push(0, u0, u1);
    indices.push(u0, l0, l1, u0, l1, u1);
    indices.push(1, l1, l0);
  }
  return finalizeCrystalGeometry(positions, indices);
}

// Secondary comparison series: chamfered diamond-cut crystal tablet / oblique octagonal prism.
function createSecondaryCrystalGeometry() {
  const w = 0.98;
  const h = 0.88;
  const c = 0.27;
  const ring: [number, number][] = [
    [w * (1 - c), h * c],
    [w * c, h * (1 - c)],
    [-w * c, h * (1 - c)],
    [-w * (1 - c), h * c],
    [-w * (1 - c), -h * c],
    [-w * c, -h * (1 - c)],
    [w * c, -h * (1 - c)],
    [w * (1 - c), -h * c],
  ];
  const n = ring.length;
  const positions: number[] = [0.05, 0.03, 0.485, -0.06, -0.03, -0.58];
  const tableOffset = 2;
  const frontOffset = tableOffset + n;
  const backOffset = frontOffset + n;
  for (const [x, y] of ring) positions.push(x * 0.58 + 0.05, y * 0.58 + 0.03, 0.45);
  for (const [x, y] of ring) positions.push(x, y, 0.13);
  for (const [x, y] of ring) positions.push(x - 0.04, y - 0.02, -0.13);
  const indices: number[] = [];
  for (let k = 0; k < n; k++) {
    const next = (k + 1) % n;
    const ft0 = tableOffset + k;
    const ft1 = tableOffset + next;
    const fg0 = frontOffset + k;
    const fg1 = frontOffset + next;
    const bg0 = backOffset + k;
    const bg1 = backOffset + next;
    indices.push(0, ft0, ft1);
    indices.push(ft0, fg0, fg1, ft0, fg1, ft1);
    indices.push(fg0, bg0, bg1, fg0, bg1, fg1);
    indices.push(bg0, 1, bg1);
  }
  return finalizeCrystalGeometry(positions, indices);
}

class CrystalLine {
  private group = new THREE.Group();
  private line = new THREE.LineSegments(buffer(maxPoints * stepCount * 2), new THREE.LineBasicMaterial(overlay));
  private guides: THREE.LineSegments<THREE.BufferGeometry, THREE.LineBasicMaterial>;
  private crystals: THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private dust: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private glow: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private stable?: PlotFrame;
  private obj = new THREE.Object3D();
  private previous: (PlotPoint | null)[] = [];
  private current: (PlotPoint | null)[] = [];
  private last?: PlotLine;
  private tint = new THREE.Color();
  private startTint = new THREE.Color();
  private elapsed = 0;
  private scatter = true;
  private opacity = 0;
  private capacity: number;

  constructor(
    scene: THREE.Scene,
    private secondary: boolean,
  ) {
    const guideGeometry = buffer(maxPoints * guideSegments * 2);
    guideGeometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(maxPoints * guideSegments * 2 * 3), 3));
    this.guides = new THREE.LineSegments(
      guideGeometry,
      new THREE.LineBasicMaterial({ ...overlay, vertexColors: true }),
    );

    const crystalGeometry = secondary ? createSecondaryCrystalGeometry() : createPrimaryCrystalGeometry();
    crystalGeometry.setAttribute('aCrystal', new THREE.InstancedBufferAttribute(new Float32Array(maxPoints * 2), 2));
    const crystalMaterial = new THREE.ShaderMaterial({
      ...crystalBlend,
      uniforms: {
        tint: { value: this.tint },
        strength: { value: 1 },
        t: { value: 0 },
      },
      vertexShader: crystalVertex,
      fragmentShader: crystalFragment,
    });
    this.crystals = new THREE.InstancedMesh(crystalGeometry, crystalMaterial, maxPoints);

    const glowGeometry = buffer(maxPoints);
    glowGeometry.setAttribute('aBoost', new THREE.BufferAttribute(new Float32Array(maxPoints), 1));
    this.glow = new THREE.Points(
      glowGeometry,
      new THREE.ShaderMaterial({
        ...overlay,
        uniforms: {
          tint: { value: this.tint },
          diameter: { value: 38 },
          opacity: { value: 1 },
          secondary: { value: secondary },
        },
        vertexShader: glowVertex,
        fragmentShader: glowFragment,
      }),
    );

    this.capacity = 4000;
    const particles = buffer(this.capacity);
    const seeds = Float32Array.from({ length: this.capacity * 3 }, () => Math.random());
    particles.setAttribute('seed', new THREE.BufferAttribute(seeds, 3));
    this.dust = new THREE.Points(
      particles,
      new THREE.ShaderMaterial({
        ...overlay,
        vertexShader: dustVertex,
        fragmentShader: dustFragment,
        uniforms: {
          tint: { value: this.tint },
          t: { value: 0 },
          reveal: { value: 0 },
          floorY: { value: 0 },
          pixelRatio: { value: 1 },
          motion: { value: 1 },
        },
      }),
    );
    this.group.add(this.line, this.guides, this.crystals, this.dust, this.glow);
    this.group.children.forEach((obj) => {
      obj.frustumCulled = false;
    });
    scene.add(this.group);
  }

  change(series: PlotLine, scatter: boolean) {
    // Match positions along the whole axis when changing window length.
    // A rapid second selection starts from the shape currently on screen.
    this.previous = series.points.map((_, i) => {
      const x = i / (series.points.length - 1);
      const old = this.current[Math.round(x * (this.current.length - 1))];
      return old ? { x, y: old.y } : null;
    });
    this.current = series.points.map((p) => p && { ...p });
    this.startTint.copy(this.tint);
    if (!this.last) this.startTint.set(series.color);
    this.last = series;
    this.scatter = scatter && !!this.previous.length;
    this.stable = undefined;
    this.elapsed = 0;
  }

  update(frame: PlotFrame, dt: number, reveal: number, reduced: boolean, dpr: number) {
    const series = this.last;
    if (!series) return;
    this.elapsed = reduced ? 1 : Math.min(1, this.elapsed + dt / 0.52);
    const k = ease(this.elapsed, 0, 1);
    const amount = this.scatter && !reduced ? 1 - 0.52 * Math.sin(k * Math.PI) : 1;
    const visible = this.secondary && frame.lines.length < 2 ? 0 : 1;
    this.opacity = reduced ? visible : THREE.MathUtils.clamp(this.opacity + (visible ? dt : -dt) * 5, 0, 1);
    const alpha = reveal * amount * this.opacity;
    this.group.visible = alpha > 0.001;
    if (!this.group.visible) return;
    const { width: w, height: h } = frame;
    this.group.position.set(frame.x, -frame.y, 0);
    this.tint.set(series.color).lerp(this.startTint, 1 - k);
    const line = this.line.geometry.getAttribute('position'),
      guides = this.guides.geometry.getAttribute('position'),
      guideColors = this.guides.geometry.getAttribute('color');
    const dust = this.dust.geometry.getAttribute('position');
    const uniforms = this.dust.material.uniforms;
    const nextT = reduced ? 0 : uniforms.t.value + dt;
    uniforms.t.value = nextT;
    uniforms.motion.value = reduced ? 0 : 1;
    uniforms.floorY.value = -h;
    uniforms.reveal.value = alpha;
    uniforms.pixelRatio.value = dpr;
    const crystalUniforms = this.crystals.material.uniforms;
    crystalUniforms.t.value = nextT;
    crystalUniforms.strength.value = alpha;
    const halo = this.glow.material.uniforms;
    const density = series.points.length <= 7 ? 1.14 : series.points.length > 30 ? 0.64 : 1;
    halo.diameter.value = (w < 700 ? 28 : 38) * density * dpr;
    halo.opacity.value = alpha;
    const settled = k === 1 && alpha === 1;
    if (settled && this.stable === frame) return;
    this.stable = settled ? frame : undefined;
    const lights = this.glow.geometry.getAttribute('position');
    const glowBoost = this.glow.geometry.getAttribute('aBoost');
    const crystalMeta = this.crystals.geometry.getAttribute('aCrystal');
    let v = 0,
      nodes = 0,
      g = 0,
      glows = 0;
    const raised = ease(reveal, 0, 0.93) * (0.72 + 0.28 * amount);
    const pointCount = Math.min(series.points.length, maxPoints);
    let activeIdx = -1,
      activeX = 0,
      activeY = 0,
      activeSize = 0;
    const placeCrystal = (idx: number, cx: number, cy: number, csize: number, isActive: boolean) => {
      this.obj.position.set(cx, cy, 0);
      if (this.secondary) {
        this.obj.rotation.set(0.24, 0.34 + ((idx % 5) - 2) * 0.16, 0.06);
      } else {
        this.obj.rotation.set(0.28, 0.48 + idx * 0.41, 0.11 * Math.sin(idx * 1.3 + 0.5));
      }
      this.obj.scale.set(csize, csize, csize);
      this.obj.updateMatrix();
      crystalMeta.setXY(nodes, isActive ? 1 : 0, idx * 0.63 + (this.secondary ? 2.1 : 0));
      this.crystals.setMatrixAt(nodes++, this.obj.matrix);
    };
    for (let i = 0; i < pointCount; i++) {
      const pt = series.points[i],
        here = this.current[i];
      if (!pt || !here) continue;
      const prev = this.previous[i] ?? pt;
      here.x = mix(prev.x, pt.x, k);
      here.y = mix(prev.y, pt.y, k);
      const x = here.x * w,
        y = -h * mix(1.22, here.y, raised);
      const selected = frame.active === i;
      const size = (w < 700 ? 4.3 : 5.6) * (selected ? 1.55 : series.points.length > 30 ? 0.66 : 1) * alpha;
      if (selected) {
        activeIdx = i;
        activeX = x;
        activeY = y;
        activeSize = size;
      } else {
        placeCrystal(i, x, y, size, false);
      }
      if (series.points.length <= 30 || i % 3 === 0 || selected) {
        glowBoost.setX(glows, selected ? 1 : 0);
        lights.setXYZ(glows++, x, y, 0);
        const guideTop = y - size * (this.secondary ? 0.8 : 1.05);
        if (guideTop > -h + 1) {
          const peak = selected ? 0.92 : 0.55;
          const power = selected ? 1.9 : 2.4;
          for (let s = 0; s < guideSegments; s++) {
            const f0 = guideStops[s];
            const f1 = guideStops[s + 1];
            const w0 = peak * Math.pow(1 - f0, power);
            const w1 = peak * Math.pow(1 - f1, power);
            const y0 = mix(guideTop, -h, f0);
            const y1 = mix(guideTop, -h, f1);
            guides.setXYZ(g, x, y0, 0);
            guideColors.setXYZ(g, this.tint.r * w0, this.tint.g * w0, this.tint.b * w0);
            g++;
            guides.setXYZ(g, x, y1, 0);
            guideColors.setXYZ(g, this.tint.r * w1, this.tint.g * w1, this.tint.b * w1);
            g++;
          }
        }
      }
    }
    if (activeIdx >= 0) placeCrystal(activeIdx, activeX, activeY, activeSize, true);
    this.glow.geometry.setDrawRange(0, glows);
    lights.needsUpdate = true;
    glowBoost.needsUpdate = true;
    this.crystals.count = nodes;
    this.crystals.instanceMatrix.needsUpdate = true;
    crystalMeta.needsUpdate = true;
    this.guides.material.opacity = (this.secondary ? 0.34 : 0.42) * alpha;
    this.guides.geometry.setDrawRange(0, g);
    guides.needsUpdate = true;
    guideColors.needsUpdate = true;

    const count = (w < 700 ? 1000 : this.capacity) / frame.lines.length;
    const samples = series.segments.reduce((n, seg) => n + seg.length, 0);
    let particle = 0,
      sample = 0;
    for (const segment of series.segments) {
      let lastX = 0,
        lastY = 0;
      for (let j = 0; j < segment.length; j++) {
        const pt = segment[j];
        const f = pt.x * (series.points.length - 1);
        const left = Math.floor(f + 1e-6),
          t = Math.max(0, f - left);
        const prev = this.previous[left];
        const next = this.previous[left + 1] ?? prev;
        const x = w * mix(prev && next ? mix(prev.x, next.x, t) : pt.x, pt.x, k);
        const targetY = mix(prev && next ? mix(prev.y, next.y, t) : pt.y, pt.y, k);
        const y = -h * mix(1.22, targetY, raised);
        if (j && (!this.secondary || j % 6 < 4)) {
          line.setXYZ(v++, lastX, lastY, 0);
          line.setXYZ(v++, x, y, 0);
        }
        lastX = x;
        lastY = y;
        const end = Math.round((++sample * count) / samples);
        for (; particle < end; particle++) dust.setXYZ(particle, x, y, 0);
      }
    }
    this.dust.geometry.setDrawRange(0, particle);
    dust.needsUpdate = true;
    this.line.geometry.setDrawRange(0, v);
    this.line.material.color.copy(this.tint);
    this.line.material.opacity = alpha * 0.88;
    line.needsUpdate = true;
  }

  dispose() {
    this.crystals.dispose();
    for (const mesh of [this.line, this.guides, this.crystals, this.dust, this.glow]) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    this.group.removeFromParent();
  }
}

export class SaturnTelemetryScene {
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera(0, 1, 0, -1, 0.1, 100);
  private curves: CrystalLine[] = [];
  private last?: PlotFrame;
  private reveal = 0;

  render(renderer: THREE.WebGLRenderer, frame: PlotFrame | null, dt: number, reduced: boolean, open: boolean) {
    if (frame && frame.lines !== this.last?.lines) {
      const scatter = frame.key !== this.last?.key;
      frame.lines.forEach((line, i) => {
        this.curves[i] ??= new CrystalLine(this.scene, i === 1);
        this.curves[i].change(line, scatter);
      });
    }
    if (frame) this.last = frame;
    if (!this.last) return;
    this.reveal = reduced ? Number(open) : THREE.MathUtils.clamp(this.reveal + dt * (open ? 1.66 : -3.6), 0, 1);
    if (!this.reveal) return;
    this.camera.position.z = 24;
    this.camera.right = window.innerWidth;
    this.camera.bottom = -window.innerHeight;
    this.camera.updateProjectionMatrix();
    for (const curve of this.curves) curve.update(this.last, dt, this.reveal, reduced, renderer.getPixelRatio());
    const clear = renderer.autoClear;
    try {
      renderer.autoClear = false;
      renderer.render(this.scene, this.camera);
    } finally {
      renderer.autoClear = clear;
    }
  }

  dispose() {
    this.curves.forEach((c) => c.dispose());
  }
}
