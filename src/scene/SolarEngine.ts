import * as THREE from 'three';
import type { WorldKey } from '@/config/worlds';
import {
  ATMOSPHERE_FRAGMENT_SHADER,
  PLANET_SURFACE_FRAGMENT_SHADER,
  PLANET_VERTEX_SHADER,
} from './shaders/planetShaders';

export type FlightSpeedMode = 'cruise' | 'warp';
export type SolarClockMode = 'realtime' | 'slow' | 'manual';

export interface FlyOptions {
  mode?: FlightSpeedMode;
  immediate?: boolean;
}

export type SolarPhaseName = 'Dawn' | 'Day' | 'Dusk' | 'Night';

export interface EngineTelemetry {
  flying: boolean;
  marsBlend: number;
  marsVelocity: number;
  au: number;
  plateOpacity: number;
  solarHour: number;
  solarMode: SolarClockMode;
  facingLongitude: number;
  subsolarLongitude: number;
  facingPhase: SolarPhaseName;
}

export interface SolarEngineCallbacks {
  onReady?: () => void;
  onError?: (error: unknown) => void;
  onTelemetry?: (telemetry: EngineTelemetry) => void;
  onArrived?: (world: WorldKey) => void;
  onEarthHoverChange?: (hovering: boolean) => void;
}

interface SceneWorld {
  key: 'earth' | 'mars';
  au: number;
  rim: number;
  flareColor: number;
  lightDir: THREE.Vector3;
  tilt: number;
  spin: number;
  x: number;
  y: number;
  z: number;
  radius: number;
}

interface DockPose {
  pos: THREE.Vector3;
  target: THREE.Vector3;
  frame: number;
  dist: number;
}

const { lerp, smoothstep, smootherstep, clamp } = THREE.MathUtils;

function wrapHour(h: number): number {
  return ((h % 24) + 24) % 24;
}

function wrapLongitude(deg: number): number {
  return ((((deg + 180) % 360) + 360) % 360) - 180;
}

function getPhaseFromLocalHour(hour: number): SolarPhaseName {
  const h = wrapHour(hour);
  if (h >= 5 && h < 7.5) return 'Dawn';
  if (h >= 7.5 && h < 17) return 'Day';
  if (h >= 17 && h < 19.5) return 'Dusk';
  return 'Night';
}

function createSolidTexture(r: number, g: number, b: number, colorSpace: THREE.ColorSpace): THREE.DataTexture {
  const tex = new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1);
  tex.colorSpace = colorSpace;
  tex.needsUpdate = true;
  return tex;
}

function getLocalHourNow(): number {
  const now = new Date();
  return (
    now.getHours() +
    now.getMinutes() / 60 +
    now.getSeconds() / 3600 +
    now.getMilliseconds() / 3600000
  );
}

function getUtcOffsetHours(): number {
  return -new Date().getTimezoneOffset() / 60;
}

function shortestHourDelta(target: number, current: number): number {
  return ((target - current + 36) % 24) - 12;
}

function getSeasonalEarthSun(): { azimuth: number; dir: THREE.Vector3 } {
  const now = new Date();
  const startOfYear = new Date(now.getFullYear(), 0, 0);
  const dayOfYear = (now.getTime() - startOfYear.getTime()) / 86400000;
  const declRad = THREE.MathUtils.degToRad(
    -23.44 * Math.cos((2 * Math.PI * (dayOfYear + 10)) / 365),
  );
  // 从左后方照出细窄的蓝色边缘，让暗面仍能看见城市灯光。
  const sunAzimuth = -2.58;
  const elev = 0.26 + Math.sin(declRad) * 0.16;
  const cosE = Math.cos(elev);
  return {
    azimuth: sunAzimuth,
    dir: new THREE.Vector3(
      Math.sin(sunAzimuth) * cosE,
      Math.sin(elev),
      Math.cos(sunAzimuth) * cosE,
    ).normalize(),
  };
}

function createStarFlareTexture(): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const mid = size / 2;
  const core = ctx.createRadialGradient(mid, mid, 0, mid, mid, mid * 0.34);
  core.addColorStop(0, 'rgba(255,255,255,0.82)');
  core.addColorStop(0.32, 'rgba(255,255,255,0.22)');
  core.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = core;
  ctx.fillRect(0, 0, size, size);

  const drawRay = (w: number, h: number) => {
    const g = ctx.createLinearGradient(mid - w, mid - h, mid + w, mid + h);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.5, 'rgba(255,255,255,0.68)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.strokeStyle = g;
    ctx.lineWidth = 1.05;
    ctx.beginPath();
    ctx.moveTo(mid - w, mid - h);
    ctx.lineTo(mid + w, mid + h);
    ctx.stroke();
  };
  drawRay(mid * 0.85, 0);
  drawRay(0, mid * 0.85);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function evalCubic(
  p0: THREE.Vector3,
  p1: THREE.Vector3,
  p2: THREE.Vector3,
  p3: THREE.Vector3,
  t: number,
  out: THREE.Vector3,
): THREE.Vector3 {
  const mt = 1 - t;
  const mt2 = mt * mt;
  const t2 = t * t;
  out.set(
    mt2 * mt * p0.x + 3 * mt2 * t * p1.x + 3 * mt * t2 * p2.x + t2 * t * p3.x,
    mt2 * mt * p0.y + 3 * mt2 * t * p1.y + 3 * mt * t2 * p2.y + t2 * t * p3.y,
    mt2 * mt * p0.z + 3 * mt2 * t * p1.z + 3 * mt * t2 * p2.z + t2 * t * p3.z,
  );
  return out;
}

/**
 * 纯原生 Three.js 太阳系引擎（与 Vue 响应式完全解耦）。
 * 目前承载已打磨好的地球（1× 真实天文钟 + 微漂云层 + 射线拖拽）与火星，以及三维往返跃迁。
 */
export class SolarEngine {
  private renderer: THREE.WebGLRenderer | null = null;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(42, 1, 0.1, 140);
  private callbacks: SolarEngineCallbacks;
  private motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  private disposed = false;
  private ready = false;

  private readonly baseFov = 42;
  private readonly earthSun = getSeasonalEarthSun();
  private readonly worlds: [SceneWorld, SceneWorld];
  private readonly lightUniform = { value: new THREE.Vector3() };
  private readonly cloudShiftUniform = { value: 0 };

  private globes: THREE.Mesh[] = [];
  private flares: { sprite: THREE.Sprite; world: SceneWorld }[] = [];
  private pathLine: THREE.Line | null = null;
  private pathGeometry: THREE.BufferGeometry | null = null;
  private readonly pathSegments = 84;

  private streaks: THREE.LineSegments | null = null;
  private streakGeom: THREE.BufferGeometry | null = null;
  private streakMat: THREE.LineBasicMaterial | null = null;
  private streakAnchors: { pos: THREE.Vector3; weight: number }[] = [];
  private readonly streakColorEarth = new THREE.Color(0x9ed4ff);
  private readonly streakColorMars = new THREE.Color(0xffb48e);
  private readonly streakHeadColor = new THREE.Color();

  private readonly camPos = new THREE.Vector3();
  private readonly prevCamPos = new THREE.Vector3();
  private readonly camVelocity = new THREE.Vector3(0, 0, -1);
  private readonly lookTarget = new THREE.Vector3();
  private readonly tempLight = new THREE.Vector3();
  private readonly tempSweepLight = new THREE.Vector3();
  private readonly tempFacingDir = new THREE.Vector3();
  private readonly tempInvQuat = new THREE.Quaternion();
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2();
  private hasInitializedCam = false;
  private textureLoader = new THREE.TextureLoader();
  private earthMaterial: THREE.ShaderMaterial | null = null;
  private marsMaterial: THREE.ShaderMaterial | null = null;
  private marsTexturePromise: Promise<void> | null = null;
  private earth2kPromise: Promise<void> | null = null;
  private earth4kScheduled = false;
  private earth4kIdleHandle: number | null = null;
  private earth4kTimeoutHandle: number | null = null;

  // 航程状态（锁住曲线端点 + 带刹车加速度惯性，支持零跳变半途折返）
  private readonly cruiseRate = 1 / 3;
  private readonly turnAcceleration = 2.5;
  private logicalWorld: WorldKey = 'earth';
  private destination = 0; // 0 = earth, 1 = mars（月球/土星实体就位前暂靠地球视角）
  private routeFrom = 0;
  private routeTo = 0;
  private flightU = 1;
  private flightRate = 0;

  // 地球 1× 真实天文钟状态
  private solarMode: SolarClockMode = 'realtime';
  private targetSolarHour = getLocalHourNow();
  private smoothSolarHour = this.targetSolarHour;
  private draggingEarth = false;
  private dragStartX = 0;
  private dragStartHour = this.targetSolarHour;
  private dragInteractiveBlocked = false;
  private lastHoverEarth = false;

  private textures: THREE.Texture[] = [];
  private sharedPlaceholders = new Set<THREE.Texture>();
  private geometries: THREE.BufferGeometry[] = [];
  private materials: THREE.Material[] = [];

  constructor(callbacks: SolarEngineCallbacks = {}) {
    this.callbacks = callbacks;
    this.worlds = [
      {
        key: 'earth',
        au: 1.0,
        rim: 0x71baff,
        flareColor: 0x9ad4ff,
        lightDir: this.earthSun.dir.clone(),
        tilt: 0.2,
        spin: 1.1,
        x: -4.8,
        y: -0.22,
        z: 0,
        radius: 1,
      },
      {
        key: 'mars',
        au: 1.52,
        rim: 0xff8752,
        flareColor: 0xffb38a,
        lightDir: new THREE.Vector3(-0.66, 0.54, -0.36).normalize(),
        tilt: -0.15,
        spin: 0.2,
        x: 4.8,
        y: 0.42,
        z: -5.6,
        radius: 0.76,
      },
    ];
    this.lightUniform.value.copy(this.worlds[0].lightDir);
  }

  private mapWorldToSceneIndex(world: WorldKey): number {
    return world === 'mars' ? 1 : 0;
  }

  private localHourToEarthSpin(localHour: number): number {
    const utcHour = localHour - getUtcOffsetHours();
    const subsolarLonDeg = (12 - utcHour) * 15;
    const phi = ((subsolarLonDeg + 180) * Math.PI) / 180;
    return Math.PI / 2 + this.earthSun.azimuth - phi;
  }

  private async loadPlanetTexture(
    name: string,
    colorSpace: THREE.ColorSpace = THREE.SRGBColorSpace,
  ): Promise<THREE.Texture> {
    const tex = await this.textureLoader.loadAsync(`/textures/${name}.webp`);
    tex.colorSpace = colorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    if (this.renderer) {
      tex.anisotropy = Math.min(4, this.renderer.capabilities.getMaxAnisotropy());
    }
    return tex;
  }

  private trackTexture(tex: THREE.Texture): THREE.Texture {
    this.textures.push(tex);
    return tex;
  }

  private replaceUniformTexture(
    material: THREE.ShaderMaterial,
    uniformKey: 'day' | 'clouds' | 'night' | 'specular',
    nextTex: THREE.Texture,
  ): void {
    const prev = material.uniforms[uniformKey]?.value as THREE.Texture | undefined;
    material.uniforms[uniformKey].value = nextTex;
    this.trackTexture(nextTex);
    if (prev && prev !== nextTex && !this.sharedPlaceholders.has(prev)) {
      const idx = this.textures.indexOf(prev);
      if (idx !== -1) this.textures.splice(idx, 1);
      prev.dispose();
    }
  }

  private async loadEarth2kBundle(requireDay: boolean): Promise<{
    day: THREE.Texture;
    clouds: THREE.Texture | null;
    night: THREE.Texture | null;
    specular: THREE.Texture | null;
  } | null> {
    const [dayRes, cloudsRes, nightRes, specRes] = await Promise.allSettled([
      this.loadPlanetTexture('earth_daymap-2k'),
      this.loadPlanetTexture('earth_clouds-2k'),
      this.loadPlanetTexture('earth_nightmap-2k'),
      this.loadPlanetTexture('earth_specular-2k', THREE.NoColorSpace),
    ]);

    const fulfilled: THREE.Texture[] = [];
    const pick = (res: PromiseSettledResult<THREE.Texture>, label: string): THREE.Texture | null => {
      if (res.status === 'fulfilled') {
        fulfilled.push(res.value);
        return res.value;
      }
      console.warn(`Optional Earth texture "${label}" failed to load; falling back:`, res.reason);
      return null;
    };

    if (this.disposed) {
      [dayRes, cloudsRes, nightRes, specRes].forEach((r) => {
        if (r.status === 'fulfilled') r.value.dispose();
      });
      return null;
    }

    const day = dayRes.status === 'fulfilled' ? dayRes.value : null;
    if (day) fulfilled.push(day);
    const clouds = pick(cloudsRes, 'earth_clouds-2k');
    const night = pick(nightRes, 'earth_nightmap-2k');
    const specular = pick(specRes, 'earth_specular-2k');

    if (!day) {
      fulfilled.forEach((t) => t.dispose());
      if (requireDay) {
        throw dayRes.status === 'rejected' ? dayRes.reason : new Error('Failed to load earth_daymap-2k');
      }
      console.warn('Background Earth 2K daymap failed to load:', dayRes.status === 'rejected' ? dayRes.reason : 'unknown');
      return null;
    }

    return { day, clouds, night, specular };
  }

  private ensureMarsTexture(): Promise<void> {
    if (this.marsTexturePromise) return this.marsTexturePromise;
    this.marsTexturePromise = (async () => {
      try {
        const mars = await this.loadPlanetTexture('mars-2k');
        if (this.disposed || !this.marsMaterial) {
          mars.dispose();
          return;
        }
        this.replaceUniformTexture(this.marsMaterial, 'day', mars);
        if (this.ready && this.motionQuery.matches) this.render(0);
      } catch (err) {
        this.marsTexturePromise = null;
        console.warn('Background Mars texture preload failed:', err);
      }
    })();
    return this.marsTexturePromise;
  }

  private ensureEarth2kTextures(): Promise<void> {
    if (this.earth2kPromise) return this.earth2kPromise;
    this.earth2kPromise = (async () => {
      const bundle = await this.loadEarth2kBundle(false);
      if (!bundle) {
        if (!this.disposed) this.earth2kPromise = null;
        return;
      }
      if (this.disposed || !this.earthMaterial) {
        [bundle.day, bundle.clouds, bundle.night, bundle.specular].forEach((t) => t?.dispose());
        return;
      }
      this.replaceUniformTexture(this.earthMaterial, 'day', bundle.day);
      if (bundle.clouds) this.replaceUniformTexture(this.earthMaterial, 'clouds', bundle.clouds);
      if (bundle.night) this.replaceUniformTexture(this.earthMaterial, 'night', bundle.night);
      if (bundle.specular) this.replaceUniformTexture(this.earthMaterial, 'specular', bundle.specular);
      if (this.ready && this.motionQuery.matches) this.render(0);
      this.scheduleEarth4kUpgrade();
    })();
    return this.earth2kPromise;
  }

  private scheduleEarth4kUpgrade(): void {
    if (this.earth4kScheduled || this.disposed) return;
    const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    if (conn?.saveData) return;
    this.earth4kScheduled = true;

    const runUpgrade = async () => {
      if (this.disposed || !this.earthMaterial) return;
      const entries = [
        ['day', 'earth_daymap-4k'],
        ['clouds', 'earth_clouds-4k'],
        ['night', 'earth_nightmap-4k'],
      ] as const;
      const results = await Promise.allSettled(
        entries.map(([, name]) => this.loadPlanetTexture(name)),
      );
      if (this.disposed || !this.earthMaterial) {
        results.forEach((r) => {
          if (r.status === 'fulfilled') r.value.dispose();
        });
        return;
      }
      let upgradedAny = false;
      results.forEach((res, idx) => {
        const [uniformKey, name] = entries[idx];
        if (res.status === 'fulfilled') {
          this.replaceUniformTexture(this.earthMaterial!, uniformKey, res.value);
          upgradedAny = true;
        } else {
          console.warn(`Background Earth 4K texture "${name}" skipped:`, res.reason);
        }
      });
      if (upgradedAny && this.ready && this.motionQuery.matches) this.render(0);
    };

    const idleWindow = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
    };
    if (typeof idleWindow.requestIdleCallback === 'function') {
      this.earth4kIdleHandle = idleWindow.requestIdleCallback(() => {
        this.earth4kIdleHandle = null;
        void runUpgrade();
      }, { timeout: 1400 });
    } else {
      this.earth4kTimeoutHandle = window.setTimeout(() => {
        this.earth4kTimeoutHandle = null;
        void runUpgrade();
      }, 450);
    }
  }

  async mount(canvas: HTMLCanvasElement, initialWorld: WorldKey = 'earth'): Promise<void> {
    this.logicalWorld = initialWorld;
    this.destination = this.mapWorldToSceneIndex(initialWorld);
    this.routeFrom = this.destination;
    this.routeTo = this.destination;
    this.flightU = 1;
    this.flightRate = 0;

    try {
      this.renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
      const startOnMars = this.destination === 1;

      const earthPlaceholderDay = this.trackTexture(createSolidTexture(14, 24, 42, THREE.SRGBColorSpace));
      const earthPlaceholderBlack = this.trackTexture(createSolidTexture(0, 0, 0, THREE.NoColorSpace));
      const marsPlaceholderDay = this.trackTexture(createSolidTexture(96, 48, 34, THREE.SRGBColorSpace));
      this.sharedPlaceholders.add(earthPlaceholderDay);
      this.sharedPlaceholders.add(earthPlaceholderBlack);
      this.sharedPlaceholders.add(marsPlaceholderDay);

      let earthDay: THREE.Texture = earthPlaceholderDay;
      let earthClouds: THREE.Texture = earthPlaceholderBlack;
      let earthNight: THREE.Texture = earthPlaceholderBlack;
      let earthSpecular: THREE.Texture = earthPlaceholderBlack;
      let marsDay: THREE.Texture = marsPlaceholderDay;

      if (startOnMars) {
        marsDay = await this.loadPlanetTexture('mars-2k');
        if (this.disposed) {
          marsDay.dispose();
          return;
        }
        this.trackTexture(marsDay);
      } else {
        const bundle = await this.loadEarth2kBundle(true);
        if (!bundle || this.disposed) return;
        earthDay = this.trackTexture(bundle.day);
        if (bundle.clouds) earthClouds = this.trackTexture(bundle.clouds);
        if (bundle.night) earthNight = this.trackTexture(bundle.night);
        if (bundle.specular) earthSpecular = this.trackTexture(bundle.specular);
      }

      const surfaceBase = new THREE.ShaderMaterial({
        uniforms: {
          light: this.lightUniform,
          rim: { value: new THREE.Color() },
          cloudShift: this.cloudShiftUniform,
          clouds: { value: earthClouds },
          night: { value: earthNight },
          specular: { value: earthSpecular },
          day: { value: earthDay },
          isEarth: { value: true },
        },
        vertexShader: PLANET_VERTEX_SHADER,
        fragmentShader: PLANET_SURFACE_FRAGMENT_SHADER,
      });

      const atmosphereBase = new THREE.ShaderMaterial({
        uniforms: {
          light: this.lightUniform,
          rim: { value: new THREE.Color() },
          surfaceRatio: { value: 1 / 1.028 },
        },
        vertexShader: PLANET_VERTEX_SHADER,
        fragmentShader: ATMOSPHERE_FRAGMENT_SHADER,
        transparent: true,
        depthWrite: false,
        side: THREE.BackSide,
        blending: THREE.AdditiveBlending,
      });

      const flareTexture = createStarFlareTexture();
      this.textures.push(flareTexture);

      const sphereGeom = new THREE.SphereGeometry(1, 80, 56);
      this.geometries.push(sphereGeom);

      const dayTextures = [earthDay, marsDay];
      this.globes = this.worlds.map((world, idx) => {
        const material = surfaceBase.clone();
        // 显式共享 light 与 cloudShift，避免 ShaderMaterial.clone() 深拷贝断联
        material.uniforms.light = this.lightUniform;
        material.uniforms.cloudShift = this.cloudShiftUniform;
        material.uniforms.day.value = dayTextures[idx];
        material.uniforms.isEarth.value = world.key === 'earth';
        material.uniforms.rim.value.setHex(world.rim);

        if (world.key === 'earth') {
          this.earthMaterial = material;
        } else {
          this.marsMaterial = material;
        }

        const haloScale = world.key === 'earth' ? 1.043 : 1.028;
        const air = atmosphereBase.clone();
        air.uniforms.light = this.lightUniform;
        air.uniforms.rim.value.setHex(world.rim);
        air.uniforms.surfaceRatio.value = 1 / haloScale;

        this.materials.push(material, air);

        const globe = new THREE.Mesh(sphereGeom, material);
        const halo = new THREE.Mesh(sphereGeom, air);
        halo.scale.setScalar(haloScale);

        const group = new THREE.Group();
        group.add(globe, halo);
        group.position.set(world.x, world.y, world.z);
        group.scale.setScalar(world.radius);
        globe.rotation.set(0, world.spin, world.tilt, 'ZXY');
        this.scene.add(group);

        const flareMat = new THREE.SpriteMaterial({
          map: flareTexture,
          color: world.flareColor,
          transparent: true,
          opacity: 0,
          depthWrite: false,
          depthTest: false,
          blending: THREE.AdditiveBlending,
        });
        this.materials.push(flareMat);
        const flare = new THREE.Sprite(flareMat);
        flare.position.set(world.x, world.y, world.z);
        flare.visible = false;
        this.scene.add(flare);
        this.flares.push({ sprite: flare, world });

        return globe;
      });
      surfaceBase.dispose();
      atmosphereBase.dispose();

      // 地球首帧精准对准真实 UTC 天文经度
      this.globes[0].rotation.y = this.localHourToEarthSpin(this.smoothSolarHour);

      // 生长式三维贝塞尔虚线航道
      const homePos = new THREE.Vector3(this.worlds[0].x, this.worlds[0].y, this.worlds[0].z);
      const marsPos = new THREE.Vector3(this.worlds[1].x, this.worlds[1].y, this.worlds[1].z);
      const trajectory = new THREE.QuadraticBezierCurve3(
        homePos.clone().add(new THREE.Vector3(0, 0, -0.6)),
        new THREE.Vector3(0.2, -2.5, -2.2),
        marsPos.clone().add(new THREE.Vector3(0, 0, -0.6)),
      );
      this.pathGeometry = new THREE.BufferGeometry().setFromPoints(
        trajectory.getPoints(this.pathSegments),
      );
      const pathMat = new THREE.LineDashedMaterial({
        color: 0x9ab8da,
        dashSize: 0.14,
        gapSize: 0.12,
        transparent: true,
        opacity: 0,
      });
      this.geometries.push(this.pathGeometry);
      this.materials.push(pathMat);
      this.pathLine = new THREE.Line(this.pathGeometry, pathMat);
      this.pathLine.computeLineDistances();
      this.pathLine.visible = false;
      this.scene.add(this.pathLine);

      // 稀疏 3D 迎面微光星尘（顶点色头亮尾淡）
      const streakCount = 96;
      this.streakAnchors = Array.from({ length: streakCount }, () => {
        let p: THREE.Vector3;
        do {
          p = new THREE.Vector3(
            THREE.MathUtils.randFloat(-12.5, 12.5),
            THREE.MathUtils.randFloat(-6.8, 6.8),
            THREE.MathUtils.randFloat(-10.5, 11.5),
          );
        } while (p.distanceTo(homePos) < 1.95 || p.distanceTo(marsPos) < 1.75);
        return { pos: p, weight: 0.35 + Math.random() * 0.78 };
      });
      this.streakGeom = new THREE.BufferGeometry();
      this.streakGeom.setAttribute(
        'position',
        new THREE.BufferAttribute(new Float32Array(streakCount * 6), 3),
      );
      this.streakGeom.setAttribute(
        'color',
        new THREE.BufferAttribute(new Float32Array(streakCount * 6), 3),
      );
      this.streakMat = new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      this.geometries.push(this.streakGeom);
      this.materials.push(this.streakMat);
      this.streaks = new THREE.LineSegments(this.streakGeom, this.streakMat);
      this.streaks.frustumCulled = false;
      this.streaks.visible = false;
      this.scene.add(this.streaks);

      this.ready = true;
      this.motionQuery.addEventListener('change', this.handleMotionChange);
      this.resize(window.innerWidth, window.innerHeight);
      this.startLoop();
      this.callbacks.onReady?.();

      // 非阻塞后台预加载：先 2K 秒开，再预拉另一颗星球并静默升 4K
      if (startOnMars) {
        this.marsTexturePromise = Promise.resolve();
        void this.ensureEarth2kTextures();
      } else {
        this.earth2kPromise = Promise.resolve();
        void this.ensureMarsTexture();
        this.scheduleEarth4kUpgrade();
      }
    } catch (error) {
      this.callbacks.onError?.(error);
    }
  }

  private handleMotionChange = () => {
    this.startLoop();
  };

  setInteractiveBlocked(blocked: boolean): void {
    this.dragInteractiveBlocked = blocked;
    if (blocked && this.draggingEarth) {
      this.draggingEarth = false;
    }
    if (blocked && this.lastHoverEarth) {
      this.lastHoverEarth = false;
      this.callbacks.onEarthHoverChange?.(false);
    }
  }

  private canDragEarth(): boolean {
    return (
      this.ready &&
      !this.dragInteractiveBlocked &&
      this.logicalWorld === 'earth' &&
      this.destination === 0 &&
      this.routeFrom === this.routeTo
    );
  }

  isPointerOverEarth(clientX: number, clientY: number): boolean {
    if (!this.canDragEarth() || !this.globes[0]) return false;
    this.pointerNdc.set(
      (clientX / window.innerWidth) * 2 - 1,
      -(clientY / window.innerHeight) * 2 + 1,
    );
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    return this.raycaster.intersectObject(this.globes[0], false).length > 0;
  }

  handlePointerDown(clientX: number, clientY: number): boolean {
    if (!this.isPointerOverEarth(clientX, clientY)) return false;
    this.draggingEarth = true;
    this.dragStartX = clientX;
    this.dragStartHour = this.smoothSolarHour;
    return true;
  }

  handlePointerMove(clientX: number, clientY: number, isOverUi: boolean): void {
    if (!this.draggingEarth) {
      const over = !isOverUi && this.isPointerOverEarth(clientX, clientY);
      if (over !== this.lastHoverEarth) {
        this.lastHoverEarth = over;
        this.callbacks.onEarthHoverChange?.(over);
      }
      return;
    }
    const dx = clientX - this.dragStartX;
    if (Math.abs(dx) > 3) {
      this.solarMode = 'manual';
    }
    const hoursPerPx = 14 / Math.max(420, window.innerWidth * 0.55);
    this.targetSolarHour = this.dragStartHour + dx * hoursPerPx;
    if (this.motionQuery.matches) {
      this.smoothSolarHour = this.targetSolarHour;
      this.render(0);
    }
  }

  handlePointerUp(clientX?: number, clientY?: number): boolean {
    if (!this.draggingEarth) return false;
    this.draggingEarth = false;
    const over =
      typeof clientX === 'number' && typeof clientY === 'number'
        ? this.isPointerOverEarth(clientX, clientY)
        : false;
    this.lastHoverEarth = over;
    this.callbacks.onEarthHoverChange?.(over);
    return true;
  }

  setSolarHourManual(hour: number): void {
    this.solarMode = 'manual';
    this.targetSolarHour = hour;
    const diff = shortestHourDelta(this.targetSolarHour, this.smoothSolarHour);
    this.smoothSolarHour = this.targetSolarHour - diff;
    if (this.motionQuery.matches) {
      this.smoothSolarHour = this.targetSolarHour;
      this.render(0);
    }
  }

  setSolarMode(mode: SolarClockMode): void {
    this.solarMode = mode;
    if (mode === 'realtime') {
      const live = getLocalHourNow();
      this.targetSolarHour = this.smoothSolarHour + shortestHourDelta(live, this.smoothSolarHour);
      if (this.motionQuery.matches) {
        this.smoothSolarHour = live;
        this.targetSolarHour = live;
        this.render(0);
      }
    }
  }

  resize(width: number, height: number): void {
    if (!this.renderer || width <= 0 || height <= 0) return;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    this.renderer.setSize(width, height, false);
    if (this.ready) this.render(0);
  }

  flyTo(target: WorldKey, options: FlyOptions = {}): boolean {
    this.logicalWorld = target;
    const nextIdx = this.mapWorldToSceneIndex(target);
    if (nextIdx === 1) {
      void this.ensureMarsTexture();
    } else {
      void this.ensureEarth2kTextures();
    }
    const immediate = Boolean(options.immediate || this.motionQuery.matches);

    if (nextIdx !== 0) {
      this.draggingEarth = false;
      if (this.lastHoverEarth) {
        this.lastHoverEarth = false;
        this.callbacks.onEarthHoverChange?.(false);
      }
    }

    if (immediate) {
      this.destination = nextIdx;
      this.dockAtDestination();
      if (this.ready) this.render(0);
      return false;
    }

    const willFly = nextIdx !== this.destination || this.routeFrom !== this.routeTo;
    if (nextIdx !== this.destination && this.routeFrom === this.routeTo) {
      this.routeFrom = this.destination;
      this.routeTo = nextIdx;
      this.flightU = 0;
      this.flightRate = options.mode === 'warp' ? 1 / 0.7 : this.cruiseRate;
    }
    this.destination = nextIdx;
    return willFly && this.routeFrom !== this.routeTo;
  }

  private dockAtDestination(): void {
    this.routeFrom = this.destination;
    this.routeTo = this.destination;
    this.flightU = 1;
    this.flightRate = 0;
  }

  private completeFlight(dt: number): void {
    const wasFlying = this.routeFrom !== this.routeTo;
    this.dockAtDestination();
    this.render(dt);
    if (wasFlying) this.callbacks.onArrived?.(this.logicalWorld);
  }

  private easeFlight(u: number): number {
    const w = 1 - Math.pow(1 - clamp(u, 0, 1), 1.28);
    return smootherstep(w, 0, 1);
  }

  private easeFlightDerivative(u: number): number {
    const cu = clamp(u, 0, 1);
    if (cu <= 0 || cu >= 1) return 0;
    const oneMinusU = 1 - cu;
    const w = 1 - Math.pow(oneMinusU, 1.28);
    const dwDu = 1.28 * Math.pow(oneMinusU, 0.28);
    const dsDw = 30 * w * w * (1 - w) * (1 - w);
    return dsDw * dwDu;
  }

  private getDockPose(worldIdx: 0 | 1, compact: boolean, aspect: number): DockPose {
    const world = this.worlds[worldIdx];
    const earth = worldIdx === 0;
    const desktopZoom = earth ? Math.min(1.16, 0.74 * aspect) : Math.min(1.02, 0.68 * aspect);
    const zoom = compact ? Math.min(0.62, 1.14 * aspect) : desktopZoom;
    const frame = world.radius / zoom;
    const offset = (compact ? 0.17 : earth ? 0.78 : 0.72) * aspect;
    const offsetY = compact ? -0.29 : earth ? 0.27 : 0.11;
    const dist = frame / Math.tan(THREE.MathUtils.degToRad(this.baseFov / 2));
    const pos = new THREE.Vector3(
      world.x - offset * frame,
      world.y + offsetY * frame,
      world.z + dist,
    );
    const target = new THREE.Vector3(pos.x, pos.y, world.z);
    return { pos, target, frame, dist };
  }

  private startLoop(): void {
    if (!this.renderer) return;
    if (this.motionQuery.matches) {
      this.renderer.setAnimationLoop(null);
      this.completeFlight(0);
      return;
    }
    let previous: number | undefined;
    this.renderer.setAnimationLoop((time) => {
      if (this.motionQuery.matches || this.disposed) return;
      const elapsed = Math.min((time - (previous ?? time)) / 1000, 0.05);
      previous = time;

      if (this.routeFrom !== this.routeTo) {
        const goal = this.destination === this.routeTo ? 1 : 0;
        const targetRate = goal === 1 ? this.cruiseRate : -this.cruiseRate;
        const previousRate = this.flightRate;
        const rateStep = this.turnAcceleration * elapsed;
        this.flightRate += clamp(targetRate - this.flightRate, -rateStep, rateStep);
        this.flightU = clamp(
          this.flightU + ((previousRate + this.flightRate) * elapsed) / 2,
          0,
          1,
        );
        if (this.flightU === goal) {
          this.completeFlight(elapsed);
          return;
        }
      }

      this.cloudShiftUniform.value = (this.cloudShiftUniform.value + elapsed * 0.0022) % 1;
      if (this.globes[1]) this.globes[1].rotation.y += elapsed * 0.09;
      this.render(elapsed);
    });
  }

  private render(dt: number): void {
    if (!this.renderer || !this.ready) return;
    const compact = window.innerWidth <= 760;
    const aspect = this.camera.aspect;
    const earthDock = this.getDockPose(0, compact, aspect);
    const marsDock = this.getDockPose(1, compact, aspect);
    const flying = this.routeFrom !== this.routeTo;
    const home = this.worlds[0];
    const marsWorld = this.worlds[1];

    const s = flying ? this.easeFlight(this.flightU) : 1;
    const marsBlend = flying ? lerp(this.routeFrom, this.routeTo, s) : this.destination;
    const marsVelocity =
      flying && !this.motionQuery.matches
        ? (this.routeTo - this.routeFrom) *
          this.easeFlightDerivative(this.flightU) *
          this.flightRate
        : 0;

    const warpedTime = 1 - Math.pow(1 - clamp(this.flightU, 0, 1), 1.28);
    const warpFactor = flying ? Math.pow(Math.sin(Math.PI * warpedTime), 1.45) : 0;

    if (!flying) {
      const dock = this.destination === 0 ? earthDock : marsDock;
      this.camPos.copy(dock.pos);
      this.lookTarget.copy(dock.target);
    } else if (this.routeFrom === 0 && this.routeTo === 1) {
      const cp1 = new THREE.Vector3(
        home.x - 1.5,
        home.y + 1.45,
        Math.max(earthDock.pos.z + 3.8, 7.6),
      );
      const cp2 = new THREE.Vector3(
        marsWorld.x + 1.5,
        marsWorld.y + 1.25,
        marsDock.pos.z + 4.8,
      );
      evalCubic(earthDock.pos, cp1, cp2, marsDock.pos, s, this.camPos);

      const lookS = this.easeFlight(clamp(this.flightU * 1.12, 0, 1));
      const lcp1 = new THREE.Vector3(home.x + 0.8, home.y - 0.3, home.z - 1.5);
      const lcp2 = new THREE.Vector3(marsWorld.x + 0.35, marsWorld.y + 0.15, marsWorld.z);
      evalCubic(earthDock.target, lcp1, lcp2, marsDock.target, lookS, this.lookTarget);
    } else {
      const cp1 = new THREE.Vector3(
        marsWorld.x + 1.8,
        marsWorld.y + 1.35,
        Math.max(earthDock.pos.z + 3.2, 6.6),
      );
      const cp2 = new THREE.Vector3(
        home.x - 1.2,
        home.y - 0.55,
        earthDock.pos.z + 5.6,
      );
      evalCubic(marsDock.pos, cp1, cp2, earthDock.pos, s, this.camPos);

      const lookS = this.easeFlight(clamp(this.flightU * 1.12, 0, 1));
      const lcp1 = new THREE.Vector3(marsWorld.x - 2.2, marsWorld.y + 0.1, marsWorld.z + 2.4);
      const lcp2 = new THREE.Vector3(earthDock.target.x + 0.35, earthDock.target.y, home.z);
      evalCubic(marsDock.target, lcp1, lcp2, earthDock.target, lookS, this.lookTarget);
    }

    if (this.hasInitializedCam && dt > 0.0001) {
      this.camVelocity.subVectors(this.camPos, this.prevCamPos).divideScalar(dt);
    } else {
      this.camVelocity.set(0, 0, -1);
    }
    this.prevCamPos.copy(this.camPos);
    this.hasInitializedCam = true;

    const nextFov = this.baseFov + 13.5 * warpFactor;
    if (Math.abs(this.camera.fov - nextFov) > 0.02) {
      this.camera.fov = nextFov;
      this.camera.updateProjectionMatrix();
    }

    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.lookTarget);

    if (flying) {
      const dir = this.routeTo > this.routeFrom ? 1 : -1;
      this.camera.rotateZ(dir * 0.052 * Math.sin(Math.PI * s));
    }

    // 地球 1× 真实天文钟自转更新
    if (this.solarMode === 'slow' && !this.motionQuery.matches) {
      this.targetSolarHour += dt * (24 / 75);
      this.smoothSolarHour = this.targetSolarHour;
    } else if (this.solarMode === 'realtime') {
      const live = getLocalHourNow();
      this.targetSolarHour = this.smoothSolarHour + shortestHourDelta(live, this.smoothSolarHour);
    }
    if (this.motionQuery.matches || dt <= 0) {
      this.smoothSolarHour = this.targetSolarHour;
    } else if (this.solarMode !== 'slow') {
      const k = 1 - Math.exp(-dt * (this.draggingEarth ? 14 : 7));
      this.smoothSolarHour += (this.targetSolarHour - this.smoothSolarHour) * k;
    }
    if (this.globes[0]) {
      this.globes[0].rotation.y = this.localHourToEarthSpin(this.smoothSolarHour);
    }

    this.tempLight.copy(home.lightDir).lerp(marsWorld.lightDir, marsBlend).normalize();
    if (flying) {
      const sweepAngle = Math.sin(Math.PI * s) * (this.routeTo > this.routeFrom ? 0.26 : -0.26);
      this.tempSweepLight
        .set(
          this.tempLight.x * Math.cos(sweepAngle) - this.tempLight.z * Math.sin(sweepAngle),
          this.tempLight.y + 0.08 * Math.sin(Math.PI * s),
          this.tempLight.x * Math.sin(sweepAngle) + this.tempLight.z * Math.cos(sweepAngle),
        )
        .normalize();
      this.lightUniform.value.copy(this.tempSweepLight);
    } else {
      this.lightUniform.value.copy(this.tempLight);
    }

    // 生长式三维贝塞尔虚线航道
    if (this.pathLine && this.pathGeometry) {
      const pathMat = this.pathLine.material as THREE.LineDashedMaterial;
      if (flying && warpFactor > 0.02) {
        const head = smootherstep(this.flightU, 0.06, 0.52);
        const tail = smootherstep(this.flightU, 0.42, 0.86);
        const [startFrac, endFrac] =
          this.routeTo > this.routeFrom ? [tail, head] : [1 - head, 1 - tail];
        const startIdx = Math.floor(startFrac * this.pathSegments);
        const count = Math.max(0, Math.ceil((endFrac - startFrac) * this.pathSegments) + 1);
        this.pathGeometry.setDrawRange(startIdx, count);
        pathMat.opacity = 0.56 * Math.sin(Math.PI * clamp(this.flightU, 0, 1));
        this.pathLine.visible = count > 1 && pathMat.opacity > 0.01;
      } else {
        this.pathLine.visible = false;
      }
    }

    // 远方十字星芒融化
    for (const { sprite, world } of this.flares) {
      if (!flying) {
        sprite.visible = false;
        continue;
      }
      const dist = this.camera.position.distanceTo(sprite.position);
      const farGlow = smoothstep(dist, world.radius * 8.2, world.radius * 13.0);
      const opacity = farGlow * 0.62 * Math.sin(Math.PI * clamp(this.flightU, 0, 1));
      sprite.visible = opacity > 0.01;
      if (sprite.visible) {
        sprite.material.opacity = opacity;
        const scale = world.radius * (1.8 + farGlow * 1.3);
        sprite.scale.set(scale, scale, 1);
      }
    }

    // 稀疏 3D 迎面微光星尘
    if (this.streaks && this.streakGeom && this.streakMat) {
      if (flying && warpFactor > 0.03) {
        const speedMag = Math.min(this.camVelocity.length(), 20);
        const trailVec = this.camVelocity
          .clone()
          .normalize()
          .multiplyScalar(0.14 + speedMag * 0.068 * warpFactor);
        this.streakHeadColor
          .copy(this.streakColorEarth)
          .lerp(this.streakColorMars, marsBlend);
        const posAttr = this.streakGeom.attributes.position as THREE.BufferAttribute;
        const colAttr = this.streakGeom.attributes.color as THREE.BufferAttribute;
        const arr = posAttr.array as Float32Array;
        const cArr = colAttr.array as Float32Array;
        for (let i = 0; i < this.streakAnchors.length; i++) {
          const { pos, weight } = this.streakAnchors[i];
          const base = i * 6;
          arr[base] = pos.x - trailVec.x * weight * 0.2;
          arr[base + 1] = pos.y - trailVec.y * weight * 0.2;
          arr[base + 2] = pos.z - trailVec.z * weight * 0.2;
          arr[base + 3] = pos.x + trailVec.x * weight;
          arr[base + 4] = pos.y + trailVec.y * weight;
          arr[base + 5] = pos.z + trailVec.z * weight;

          const headBright = 0.45 + 0.55 * weight;
          cArr[base] = this.streakHeadColor.r * headBright;
          cArr[base + 1] = this.streakHeadColor.g * headBright;
          cArr[base + 2] = this.streakHeadColor.b * headBright;
          cArr[base + 3] = 0;
          cArr[base + 4] = 0;
          cArr[base + 5] = 0;
        }
        posAttr.needsUpdate = true;
        colAttr.needsUpdate = true;
        this.streakMat.opacity = 0.72 * warpFactor;
        this.streaks.visible = true;
      } else {
        this.streaks.visible = false;
      }
    }

    const goal = this.destination === this.routeTo ? 1 : 0;
    const distToGoal = Math.abs(goal - this.flightU);
    const plateOpacity = flying ? smoothstep(distToGoal, 0.03, 0.24) * 0.78 : 1;
    const au = flying
      ? lerp(this.worlds[this.routeFrom].au, this.worlds[this.routeTo].au, s)
      : this.worlds[this.destination].au;

    const activeHour = wrapHour(
      this.solarMode === 'manual' ? this.targetSolarHour : this.smoothSolarHour,
    );
    const utcHour = activeHour - getUtcOffsetHours();
    const subsolarLongitude = wrapLongitude((12 - utcHour) * 15);
    let facingLongitude = wrapLongitude(subsolarLongitude + THREE.MathUtils.radToDeg(-this.earthSun.azimuth));
    const earthGlobe = this.globes[0];
    if (earthGlobe) {
      this.tempFacingDir
        .set(
          this.camera.position.x - home.x,
          this.camera.position.y - home.y,
          this.camera.position.z - home.z,
        )
        .normalize();
      this.tempInvQuat.copy(earthGlobe.quaternion).invert();
      this.tempFacingDir.applyQuaternion(this.tempInvQuat);
      const phi = ((Math.atan2(this.tempFacingDir.z, -this.tempFacingDir.x) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
      facingLongitude = wrapLongitude((phi / (Math.PI * 2)) * 360 - 180);
    }
    const facingPhase = getPhaseFromLocalHour(utcHour + facingLongitude / 15);

    this.callbacks.onTelemetry?.({
      flying,
      marsBlend,
      marsVelocity,
      au,
      plateOpacity,
      solarHour: activeHour,
      solarMode: this.solarMode,
      facingLongitude,
      subsolarLongitude,
      facingPhase,
    });

    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.disposed = true;
    const idleWindow = window as Window & { cancelIdleCallback?: (id: number) => void };
    if (this.earth4kIdleHandle !== null && typeof idleWindow.cancelIdleCallback === 'function') {
      idleWindow.cancelIdleCallback(this.earth4kIdleHandle);
      this.earth4kIdleHandle = null;
    }
    if (this.earth4kTimeoutHandle !== null) {
      window.clearTimeout(this.earth4kTimeoutHandle);
      this.earth4kTimeoutHandle = null;
    }
    this.motionQuery.removeEventListener('change', this.handleMotionChange);
    this.renderer?.setAnimationLoop(null);
    this.renderer?.dispose();
    this.renderer = null;
    this.textures.forEach((t) => t.dispose());
    this.geometries.forEach((g) => g.dispose());
    this.materials.forEach((m) => m.dispose());
  }
}
