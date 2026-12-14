import * as THREE from 'three';
import type { LunarLabId } from '@/data/lunarLabs';

const SITE_PLATE_URLS: Record<LunarLabId, string> = {
  terminator: new URL('../../concepts/lunar-survey/tranquillitatis-banana.jpg', import.meta.url).href,
  slingshot: new URL('../../concepts/lunar-survey/copernicus-banana-b-dramatic.jpg', import.meta.url).href,
  bezier: new URL('../../concepts/lunar-survey/tycho-banana.jpg', import.meta.url).href,
};

const CROSSFADE_DURATION = 0.42;

type ReliefFn = (x: number, y: number) => number;

// Illustrative local relief registered to each LRO study plate (not a DEM).
// Plate plane coordinates: x in [-1.6, 1.6], y in [-1.0, 1.0] (+y up), UV = (x/3.2 + 0.5, y/2 + 0.5).

function copernicusRelief(x: number, y: number): number {
  // Exact Copernicus framing & geometry preserved from the original CopernicusScene.
  const dx = x + 0.33;
  const dy = y - 0.015;
  const r = Math.hypot(dx / 1.08, dy / 0.8);
  const rough = Math.sin(x * 64 + y * 27) * Math.sin(y * 71 - x * 16);
  const rim = r + 0.014 * rough + 0.024 * Math.sin(7 * Math.atan2(dy, dx));
  const wall = THREE.MathUtils.smoothstep(rim, 0.54, 1);
  const peak = (a: number, b: number, width: number, length: number) =>
    Math.max(0, 1 - Math.hypot((x - a) / width, (y - b) / length));
  return (
    0.135 * wall +
    0.048 * Math.exp(-((rim - 0.98) ** 2) * 90) +
    Math.max(
      0.15 * peak(-0.28, 0.1, 0.19, 0.23),
      0.105 * peak(-0.43, 0.12, 0.125, 0.15),
      0.12 * peak(-0.39, -0.095, 0.115, 0.225),
    ) +
    0.004 * rough
  );
}

function tranquillitatisRelief(x: number, y: number): number {
  // Pure smooth macro topography registered to tranquillitatis-banana.jpg.
  // Pixel-scale rock roughness is sampled organically from the LRO plate in the fragment shader
  // so analytical vertex normals never alias the plane grid.

  // Bowl-shaped mare crater centered around (-0.13, +0.02), semi-axes rx ≈ 0.33, ry ≈ 0.25.
  const cdx = x + 0.13;
  const cdy = y - 0.02;
  const craterAngle = Math.atan2(cdy, cdx);
  const cr = Math.hypot(cdx / 0.33, cdy / 0.25);
  const crMod = cr + 0.014 * Math.sin(5 * craterAngle + 0.7);
  const bowlDepression = -0.105 * (1 - THREE.MathUtils.smoothstep(crMod, 0.16, 0.96));
  const rimCrest = 0.072 * Math.exp(-((crMod - 1.02) ** 2) * 26);
  const ejectaApron =
    0.030 *
    Math.exp(-(Math.max(0, crMod - 1.0) ** 2) * 1.9) *
    THREE.MathUtils.smoothstep(crMod, 0.84, 1.05);

  // Highland massif ridge belt curving along the western margin:
  // (-1.05, +0.76) -> (-1.25, +0.12) -> (-1.32, -0.58) across x in [-1.6, -0.75].
  const spineX = -1.23 + 0.19 * y + 0.075 * Math.sin(y * 3.1 + 0.35);
  const massifDist = (x - spineX) / 0.34;
  const massifBelt =
    0.095 *
    Math.exp(-(massifDist * massifDist)) *
    (1 - THREE.MathUtils.smoothstep(x, -0.92, -0.50));
  const peak = (a: number, b: number, w: number, h: number) => {
    const d = Math.hypot((x - a) / w, (y - b) / h);
    return Math.exp(-(d * d) * 2.2);
  };
  const massifPeaks =
    0.078 * peak(-0.88, 0.74, 0.30, 0.26) +
    0.072 * peak(-1.24, 0.42, 0.24, 0.27) +
    0.068 * peak(-1.22, 0.06, 0.23, 0.28) +
    0.064 * peak(-1.14, -0.46, 0.26, 0.30) +
    0.056 * peak(-1.34, -0.72, 0.24, 0.26);

  // Sinuous wrinkle ridges / rilles threading diagonally from (-1.1, -0.9) past the crater to (+0.1, +0.9).
  const ridgeCenter = -0.50 + 0.66 * y + 0.075 * Math.sin(y * 5.2 - 0.45);
  const ridgeMask = THREE.MathUtils.smoothstep(cr, 0.96, 1.38);
  const mainRille = 0.020 * Math.exp(-(((x - ridgeCenter) / 0.075) ** 2)) * ridgeMask;
  const southBranchCenter = 0.14 - 0.34 * (y + 0.55) + 0.04 * Math.sin(y * 7.5);
  const southBranch =
    0.013 *
    Math.exp(-(((x - southBranchCenter) / 0.065) ** 2)) *
    ridgeMask *
    (1 - THREE.MathUtils.smoothstep(y, -0.15, 0.25));

  // Calm eastern basaltic mare plain (x > +0.5) with broad low-frequency basin swell.
  const mareSwell = 0.006 * Math.sin(x * 1.9 + y * 1.5) * Math.cos(y * 2.1 - x * 0.9);

  return (
    bowlDepression +
    rimCrest +
    ejectaApron +
    massifBelt +
    massifPeaks +
    mainRille +
    southBranch +
    mareSwell
  );
}

function tychoRelief(x: number, y: number): number {
  const dx = x + 0.29;
  const dy = y + 0.02;
  const r = Math.hypot(dx / 1.02, dy / 0.78);
  const theta = Math.atan2(dy, dx);
  const rough = Math.sin(x * 62 + y * 29) * Math.sin(y * 73 - x * 18);

  // Polygonal deep crater basin (~8 crisp lobes) with steep terraced walls rising from r ≈ 0.56..1.0.
  const rim =
    r +
    0.013 * rough +
    0.026 * Math.sin(8 * theta + 0.35) +
    0.011 * Math.cos(5 * theta - 0.6);
  const wall = THREE.MathUtils.smoothstep(rim, 0.56, 1.0);
  const terraceBand =
    THREE.MathUtils.smoothstep(rim, 0.56, 0.70) * (1 - THREE.MathUtils.smoothstep(rim, 0.88, 1.02));
  const terraces = 0.011 * Math.sin(rim * 28) * terraceBand;
  const rimCrest = 0.056 * Math.exp(-((rim - 0.99) ** 2) * 95);

  // Towering central peak massif: main sharp summit (-0.33, -0.05) + secondary NE summit (-0.20, +0.05).
  const peak = (a: number, b: number, width: number, length: number) =>
    Math.max(0, 1 - Math.hypot((x - a) / width, (y - b) / length));
  const centralMassif = Math.max(
    0.175 * peak(-0.33, -0.05, 0.18, 0.22),
    0.135 * peak(-0.20, 0.05, 0.13, 0.15),
    0.095 * peak(-0.27, -0.17, 0.10, 0.12),
  );

  // Small crisp crater pit on the southern floor (~(-0.14, -0.44)) + subdued eastern highland terrain.
  const pitR = Math.hypot((x + 0.14) / 0.058, (y + 0.44) / 0.052);
  const floorPit = -0.022 * (1 - THREE.MathUtils.smoothstep(pitR, 0.2, 0.95)) +
    0.012 * Math.exp(-((pitR - 1.02) ** 2) * 30);

  return 0.145 * wall + terraces + rimCrest + centralMassif + floorPit + 0.0042 * rough;
}

const SITE_RELIEF: Record<LunarLabId, ReliefFn> = {
  terminator: tranquillitatisRelief,
  slingshot: copernicusRelief,
  bezier: tychoRelief,
};

const TERMINATOR_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  varying vec2 vPlatePos;
  varying vec3 vNormal;
  varying float vElevation;

  void main() {
    vUv = uv;
    vPlatePos = position.xy;
    vNormal = normal;
    vElevation = position.z;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const TERMINATOR_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uMap;
  uniform vec2 uTexelSize;
  uniform float uSunAngle;
  uniform float uScatter;
  uniform float uOpacity;

  varying vec2 vUv;
  varying vec2 vPlatePos;
  varying vec3 vNormal;
  varying float vElevation;

  void main() {
    vec3 photo = texture2D(uMap, vUv).rgb;
    float lum = dot(photo, vec3(0.2126, 0.7152, 0.0722));

    // Combine analytical 3D macro relief normals with subtle pixel-scale LRO micro-slope normals
    // so every mare ridge and crater rim catches grazing sunlight and twilight color.
    vec3 nMacro = normalize(vNormal);
    vec2 stepUv = uTexelSize * 1.5;
    float lumL = dot(texture2D(uMap, vUv - vec2(stepUv.x, 0.0)).rgb, vec3(0.2126, 0.7152, 0.0722));
    float lumR = dot(texture2D(uMap, vUv + vec2(stepUv.x, 0.0)).rgb, vec3(0.2126, 0.7152, 0.0722));
    float lumD = dot(texture2D(uMap, vUv - vec2(0.0, stepUv.y)).rgb, vec3(0.2126, 0.7152, 0.0722));
    float lumU = dot(texture2D(uMap, vUv + vec2(0.0, stepUv.y)).rgb, vec3(0.2126, 0.7152, 0.0722));
    vec3 nMicro = normalize(vec3((lumL - lumR) * 1.65, (lumD - lumU) * 1.65, 1.0));
    vec3 N = normalize(vec3(nMacro.xy * 0.92 + nMicro.xy * 0.72, nMacro.z));

    // Sunlight arrives from the right (+X), matching the baked LRO shadow orientation.
    float sunRad = radians(clamp(uSunAngle, -75.0, 75.0));
    float sinSun = sin(sunRad);
    float elevFactor = smoothstep(-75.0, 75.0, uSunAngle);
    float elevRad = radians(mix(4.5, 72.0, elevFactor));
    float cosE = cos(elevRad);
    vec3 sunDir = normalize(vec3(cosE * 0.96, cosE * 0.24, sin(elevRad)));

    // Curved selenographic terminator meridian synchronized with TerminatorSurvey's optical guide:
    // sunAngle = 0° tracks the 42% optical meridian (-0.156);
    // default +18° places the terminator right along the western crater apron (-0.30);
    // extreme negative/positive sweeps plunge the mare into full Earthshine or full high-angle daylight.
    float px = vPlatePos.x / 1.6;
    float absSin = abs(sinSun);
    float sinWarp = absSin > 0.0001 ? pow(absSin, 2.4) * sign(sinSun) : 0.0;
    float termX = -0.156 - 0.36 * sinSun - 0.56 * sinWarp;
    float topoAdvance = (vElevation - 0.03) * 0.50;
    float arc = -0.045 * sinSun * vPlatePos.y * vPlatePos.y;
    float distFromTerm = (px + arc + topoAdvance) - termX;

    // 0% scatter -> razor-sharp vacuum lunar terminator; 100% -> broad Earth-like Rayleigh twilight band.
    float scatterCurve = uScatter > 0.0001 ? pow(uScatter, 0.85) : 0.0;
    float halfWidth = mix(0.052, 0.46, scatterCurve);
    float ndotl = dot(N, sunDir);
    float slopeShift = (ndotl - sunDir.z) * mix(0.14, 0.055, uScatter);
    float termFactor = smoothstep(-halfWidth, halfWidth, distFromTerm + slopeShift);

    // Direct lunar photometry: sculptural grazing contrast at low sun, luminous full flood at high sun.
    float reliefExp = mix(0.84, 0.36, smoothstep(-20.0, 68.0, uSunAngle));
    float ndotlPos = max(ndotl, 0.0);
    float reliefShade = ndotlPos > 0.0001 ? pow(ndotlPos, reliefExp) : 0.0;
    float sunBoost = mix(0.82, 1.24, smoothstep(-35.0, 75.0, uSunAngle));
    float directGain = mix(0.60, 1.26, reliefShade) * sunBoost;
    vec3 sunTint = mix(vec3(1.00, 0.955, 0.90), vec3(0.97, 0.985, 1.01), smoothstep(-10.0, 55.0, uSunAngle));
    vec3 dayColor = photo * sunTint * directGain;

    // Night side: cool blue Earthshine fill (sRGB-calibrated around vec3(0.11, 0.19, 0.34))
    // plus crisp silver grazing rim light along sun-facing crater rims and western massif crests.
    vec3 earthDir = normalize(vec3(-0.35, 0.42, 0.84));
    float earthBounce = 0.56 + 0.44 * max(dot(N, earthDir), 0.0);
    vec3 earthshineTint = vec3(0.068, 0.148, 0.34);
    vec3 nightColor =
      photo * earthshineTint * (0.58 + 0.68 * earthBounce) +
      vec3(0.0028, 0.0072, 0.021) * earthBounce;

    float grazingSlope = smoothstep(0.18, 0.68, max(dot(N, normalize(vec3(0.94, 0.24, 0.20))), 0.0));
    float ridgeCrest = smoothstep(0.10, 0.42, lum) * (0.55 + 0.45 * smoothstep(0.02, 0.16, vElevation));
    float rimDist = max(0.0, -distFromTerm) / 0.85;
    float rimZone = exp(-(rimDist * rimDist));
    nightColor += vec3(0.24, 0.36, 0.54) * grazingSlope * ridgeCrest * rimZone * (0.34 + 0.16 * (1.0 - uScatter));

    // Earth-like Rayleigh atmospheric twilight band (warm amber-gold sRGB ~(1.0, 0.56, 0.28) -> twilight indigo).
    float scatterVis = smoothstep(0.0, 1.0, uScatter);
    float amberSigma = max(0.075, halfWidth * 0.76);
    float amberD = (distFromTerm - halfWidth * 0.10) / amberSigma;
    float amberBand = exp(-(amberD * amberD));
    float indigoSigma = max(0.095, halfWidth * 0.94);
    float indigoD = (distFromTerm + halfWidth * 0.42) / indigoSigma;
    float indigoBand = exp(-(indigoD * indigoD));
    float reliefCatch = 0.45 + 0.55 * smoothstep(-0.14, 0.64, ndotl);

    vec3 rayleighAmber = vec3(1.0, 0.34, 0.08);
    vec3 rayleighIndigo = vec3(0.055, 0.095, 0.32);
    vec3 twilight =
      rayleighAmber * amberBand * scatterVis * (photo * 0.96 * reliefCatch + vec3(0.048, 0.017, 0.005)) +
      rayleighIndigo * indigoBand * scatterVis * (photo * 0.62 + vec3(0.011, 0.017, 0.052));

    vec3 lit = mix(nightColor, dayColor, termFactor) + twilight;

    // Identical edge vignette fade to Copernicus so the orbital approach never stretches edge pixels.
    float edge = max(abs(vPlatePos.x / 1.6), abs(vPlatePos.y));
    float vignette = 1.0 - smoothstep(0.84, 1.0, edge);
    lit *= vignette;

    gl_FragColor = vec4(lit, uOpacity);
    #include <colorspace_fragment>
  }
`;

interface SiteEntry {
  id: LunarLabId;
  geometry: THREE.PlaneGeometry;
  material: THREE.MeshBasicMaterial | THREE.ShaderMaterial;
  mesh: THREE.Mesh;
  texture: THREE.Texture | null;
  status: 'idle' | 'loading' | 'ready' | 'failed';
}

export class LunarSurveyScene {
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(32, 1, 0.05, 20);
  private readonly loader = new THREE.TextureLoader();
  private readonly sites = new Map<LunarLabId, SiteEntry>();
  private readonly refresh: () => void;

  private disposed = false;
  private displayedSite: LunarLabId | null = null;
  private pendingSite: LunarLabId | null = null;
  private outgoingSite: LunarLabId | null = null;
  private incomingSite: LunarLabId | null = null;
  private crossfade = 1;

  private sunAngle = 18;
  private scatter = 0.16;

  constructor(refresh: () => void) {
    this.refresh = refresh;
  }

  private buildSite(id: LunarLabId): SiteEntry {
    const existing = this.sites.get(id);
    if (existing) return existing;

    const geometry = new THREE.PlaneGeometry(6.4, 4, 320, 200);
    const reliefFn = SITE_RELIEF[id];
    const { position, uv, normal } = geometry.attributes;
    const isTerminator = id === 'terminator';

    let colors: THREE.BufferAttribute | null = null;
    if (!isTerminator) {
      colors = new THREE.BufferAttribute(new Float32Array(position.count * 3), 3);
      geometry.setAttribute('color', colors);
    }

    const eps = 0.008;
    for (let i = 0; i < position.count; ++i) {
      const x = position.getX(i);
      const y = position.getY(i);
      position.setZ(i, reliefFn(x, y));
      uv.setXY(i, x / 3.2 + 0.5, y / 2 + 0.5);

      if (isTerminator) {
        // Analytical central-difference surface normal from the continuous relief field.
        const dzdx = (reliefFn(x + eps, y) - reliefFn(x - eps, y)) / (2 * eps);
        const dzdy = (reliefFn(x, y + eps) - reliefFn(x, y - eps)) / (2 * eps);
        const invLen = 1 / Math.hypot(dzdx, dzdy, 1);
        normal.setXYZ(i, -dzdx * invLen, -dzdy * invLen, invLen);
      } else if (colors) {
        const edge = Math.max(Math.abs(x / 1.6), Math.abs(y));
        // Fade before the UV boundary so the approach never stretches edge pixels.
        const intensity = 1 - THREE.MathUtils.smoothstep(edge, 0.84, 1);
        colors.setXYZ(i, intensity, intensity, intensity);
      }
    }
    position.needsUpdate = true;
    uv.needsUpdate = true;
    if (isTerminator) normal.needsUpdate = true;

    const material: THREE.MeshBasicMaterial | THREE.ShaderMaterial = isTerminator
      ? new THREE.ShaderMaterial({
          uniforms: {
            uMap: { value: null },
            uTexelSize: { value: new THREE.Vector2(1 / 1344, 1 / 756) },
            uSunAngle: { value: this.sunAngle },
            uScatter: { value: this.scatter },
            uOpacity: { value: 0 },
          },
          vertexShader: TERMINATOR_VERTEX_SHADER,
          fragmentShader: TERMINATOR_FRAGMENT_SHADER,
          transparent: true,
          depthWrite: false,
          depthTest: false,
        })
      : new THREE.MeshBasicMaterial({
          color: 0xeaeaea,
          vertexColors: true,
          transparent: true,
          depthWrite: false,
          depthTest: false,
        });

    const mesh = new THREE.Mesh(geometry, material);
    mesh.visible = false;
    mesh.frustumCulled = false;
    this.scene.add(mesh);

    const entry: SiteEntry = {
      id,
      geometry,
      material,
      mesh,
      texture: null,
      status: 'idle',
    };
    this.sites.set(id, entry);
    return entry;
  }

  private ensureSiteLoaded(id: LunarLabId): SiteEntry {
    const entry = this.buildSite(id);
    if (entry.status !== 'idle') return entry;

    entry.status = 'loading';
    const plateUrl = SITE_PLATE_URLS[id];
    const texture = this.loader.load(
      plateUrl,
      (loaded) => {
        if (this.disposed) {
          loaded.dispose();
          return;
        }
        entry.status = 'ready';
        if (entry.material instanceof THREE.ShaderMaterial) {
          entry.material.uniforms.uMap.value = loaded;
          const img = loaded.image as { width?: number; height?: number } | undefined;
          if (img?.width && img?.height) {
            entry.material.uniforms.uTexelSize.value.set(1 / img.width, 1 / img.height);
          }
        } else {
          entry.material.map = loaded;
          entry.material.needsUpdate = true;
        }

        if (this.pendingSite === id) {
          this.activateLoadedSite(id);
        }
        this.refresh();
      },
      undefined,
      () => {
        if (this.disposed) return;
        // Keep the live lunar globe as a usable backdrop if a study plate fails.
        entry.status = 'failed';
        if (this.pendingSite === id && !this.hasReadyDisplayedSite()) {
          this.displayedSite = id;
        }
        this.refresh();
      },
    );
    texture.colorSpace = THREE.SRGBColorSpace;
    entry.texture = texture;
    return entry;
  }

  private getDominantVisibleSite(): LunarLabId | null {
    if (this.incomingSite && this.crossfade >= 0.5) return this.incomingSite;
    return this.outgoingSite ?? this.displayedSite;
  }

  private activateLoadedSite(id: LunarLabId): void {
    const currentVisible = this.getDominantVisibleSite();
    if (currentVisible && currentVisible !== id && this.isSiteUsable(currentVisible)) {
      this.outgoingSite = currentVisible;
      this.incomingSite = id;
      this.crossfade = 0;
    } else {
      this.displayedSite = id;
      this.outgoingSite = null;
      this.incomingSite = null;
      this.crossfade = 1;
    }
  }

  private isSiteUsable(id: LunarLabId | null): boolean {
    if (!id) return false;
    return this.sites.get(id)?.status === 'ready';
  }

  private hasReadyDisplayedSite(): boolean {
    return this.isSiteUsable(this.displayedSite) || this.isSiteUsable(this.incomingSite);
  }

  private setMeshOpacity(entry: SiteEntry, opacity: number): void {
    if (entry.material instanceof THREE.ShaderMaterial) {
      entry.material.uniforms.uOpacity.value = opacity;
    } else {
      entry.material.opacity = opacity;
    }
  }

  setSite(site: LunarLabId | null, allowCrossfade = false): void {
    this.pendingSite = site;
    if (!site) return;

    const entry = this.ensureSiteLoaded(site);
    if (!allowCrossfade) {
      this.outgoingSite = null;
      this.incomingSite = null;
      this.crossfade = 1;
      this.displayedSite = entry.status === 'ready' || entry.status === 'failed' ? site : null;
      return;
    }

    // Already zoomed into a station: hold the current site with zero flicker until the target plate loads.
    if (entry.status === 'ready') {
      this.activateLoadedSite(site);
    } else if (entry.status === 'failed') {
      this.outgoingSite = null;
      this.incomingSite = null;
      this.crossfade = 1;
      this.displayedSite = site;
    }
  }

  setTerminatorParams(sunAngle: number, scatter: number): void {
    this.sunAngle = THREE.MathUtils.clamp(sunAngle, -75, 75);
    this.scatter = THREE.MathUtils.clamp(scatter, 0, 1);
    const entry = this.sites.get('terminator');
    if (entry && entry.material instanceof THREE.ShaderMaterial) {
      entry.material.uniforms.uSunAngle.value = this.sunAngle;
      entry.material.uniforms.uScatter.value = this.scatter;
    }
  }

  isSiteReady(site: LunarLabId): boolean {
    const status = this.sites.get(site)?.status;
    return status === 'ready' || status === 'failed';
  }

  hasDisplayedSite(): boolean {
    return this.hasReadyDisplayedSite();
  }

  coversOrbit(progress: number): boolean {
    return this.hasReadyDisplayedSite() && progress >= 0.66;
  }

  render(
    renderer: THREE.WebGLRenderer,
    aspect: number,
    progress: number,
    dt = 0,
    reducedMotion = false,
  ): void {
    if (this.outgoingSite && this.incomingSite) {
      this.crossfade = reducedMotion ? 1 : Math.min(1, this.crossfade + dt / CROSSFADE_DURATION);
      if (this.crossfade >= 1) {
        this.displayedSite = this.incomingSite;
        this.outgoingSite = null;
        this.incomingSite = null;
      }
    }

    if (progress <= 0.51) return;

    const outgoing = this.outgoingSite ? (this.sites.get(this.outgoingSite) ?? null) : null;
    const incoming = this.incomingSite ? (this.sites.get(this.incomingSite) ?? null) : null;
    const active = this.displayedSite ? (this.sites.get(this.displayedSite) ?? null) : null;

    const isCrossfading =
      outgoing !== null &&
      incoming !== null &&
      outgoing.status === 'ready' &&
      incoming.status === 'ready';

    if (!isCrossfading && (!active || active.status !== 'ready')) return;

    const t = THREE.MathUtils.smootherstep(progress, 0.51, 1);
    const wide = aspect > 1.08;
    const halfHeight = wide ? Math.min(1, 1.65 / aspect) : Math.min(1.32, 0.83 / aspect);
    const x = wide ? -0.25 + 0.16 * halfHeight * aspect * t : -0.25;
    const y = wide ? 0.02 : -0.38 * halfHeight * t;
    const distance = halfHeight / Math.tan((Math.PI * 16) / 180);

    this.camera.aspect = aspect;
    this.camera.position.set(x - 0.22 * (1 - t), y - 1.4 * (1 - t), distance * (1.19 - 0.19 * t));
    this.camera.lookAt(x, y, 0);
    this.camera.updateProjectionMatrix();

    const masterOpacity = THREE.MathUtils.smoothstep(progress, 0.51, 0.66);

    for (const entry of this.sites.values()) {
      entry.mesh.visible = false;
    }

    if (isCrossfading && outgoing && incoming) {
      const blend = THREE.MathUtils.smootherstep(this.crossfade, 0, 1);
      // Draw outgoing at full opacity underneath and blend incoming over it when fully opaque
      // so the composite equals lerp(A, B, blend) with constant luminance and zero dark dip.
      outgoing.mesh.visible = true;
      outgoing.mesh.renderOrder = 1;
      incoming.mesh.visible = true;
      incoming.mesh.renderOrder = 2;

      if (masterOpacity >= 0.999) {
        this.setMeshOpacity(outgoing, 1);
        this.setMeshOpacity(incoming, blend);
      } else {
        this.setMeshOpacity(outgoing, masterOpacity * (1 - blend));
        this.setMeshOpacity(incoming, masterOpacity * blend);
      }
    } else if (active && active.status === 'ready') {
      active.mesh.visible = true;
      active.mesh.renderOrder = 1;
      this.setMeshOpacity(active, masterOpacity);
    }

    const clear = renderer.autoClear;
    if (this.coversOrbit(progress)) {
      renderer.render(this.scene, this.camera);
      return;
    }
    try {
      renderer.autoClear = false;
      renderer.clearDepth();
      renderer.render(this.scene, this.camera);
    } finally {
      renderer.autoClear = clear;
    }
  }

  dispose(): void {
    this.disposed = true;
    for (const entry of this.sites.values()) {
      entry.texture?.dispose();
      entry.material.dispose();
      entry.geometry.dispose();
    }
    this.sites.clear();
  }
}
