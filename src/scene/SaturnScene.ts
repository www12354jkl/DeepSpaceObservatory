import * as THREE from 'three';
import { SaturnIceField } from './SaturnIceField';
import { PROCEDURAL_SATURN_FRAGMENT } from './shaders/proceduralSaturn';
import {
  iceVertex,
  iceFragment,
  saturnSurface,
  saturnRings,
  saturnVertex,
  titanHalo,
  titanSurface,
  titanTrailFragment,
  titanTrailVertex,
} from './shaders/saturn';

export const saturnFov = 9;
const rad = THREE.MathUtils.degToRad;
const bands = [
  { name: 'D Ring', inner: 1.11, outer: 1.24, density: .07 },
  { name: 'C Ring', inner: 1.24, outer: 1.53, density: .28 },
  { name: 'B Ring', inner: 1.53, outer: 1.95, density: .89 },
  { name: 'Cassini Division', inner: 1.95, outer: 2.03, density: .074 },
  { name: 'A Ring', inner: 2.03, outer: 2.27, density: .62 },
  { name: 'F Ring', inner: 2.317, outer: 2.323, density: .56 },
];
export interface RingScan {
  kind: 'ring' | 'moon';
  name: string;
  radius: number;
  subtitle?: string;
  action?: string;
  x: number;
  y: number;
}

// Store opacity and reflectance in separate channels. A single row of mipmaps
// filters hundreds of narrow ringlets at oblique angles and during flight.
export function createRingProfile(): THREE.DataTexture {
  const count = 4096;
  const bytes = new Uint8Array(count * 4);
  for (let i = 0; i < count; i++) {
    const r = 1 + 1.4 * (i + .5) / count;
    const zone = bands.find(b => r >= b.inner && r < b.outer)?.density ?? 0;
    const strata = Math.sin(81*r) + Math.sin(218*r + Math.sin(58*r)*3)
      + Math.sin(423*r) + Math.sin(1170*r) + Math.sin(2190*r);
    const groove = Math.pow(Math.abs(Math.sin(183*r + 2*Math.sin(47*r))), 12);
    const line = 1 + .13*strata - .45*groove;
    const depth = zone * (r > 2.21 && r < 2.225 ? .15 : 1);
    bytes[i*4] = 255 * Math.min(.96, depth * Math.max(.15,line));
    bytes[i*4+1] = 255 * THREE.MathUtils.clamp(.76*line + .21*depth - .35, .015, 1);
    bytes[i*4+3] = 255;
  }
  const map = new THREE.DataTexture(bytes, count, 1);
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}

function iceGeometry() {
  const vertices = new Float32Array(2000*3);
  for (let i = 0; i < vertices.length; i += 3) {
    const r = 1.26 + Math.random() * 1.01;
    vertices[i] = r > 1.95 && r < 2.03 ? r - .3 : r;
    vertices[i+1] = Math.random()*Math.PI*2;
    vertices[i+2] = Math.random();
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 2.34);
  return geometry;
}

function titanTrailGeometry(radius: number) {
  const segments = 96;
  const start = -0.62;
  const end = 0.26;
  const positions = new Float32Array((segments + 1) * 3);
  const arcs = new Float32Array(segments + 1);
  for (let i = 0; i <= segments; i++) {
    const a = start + ((end - start) * i) / segments;
    positions[i * 3] = Math.cos(a) * radius;
    positions[i * 3 + 1] = Math.sin(a) * radius;
    positions[i * 3 + 2] = 0;
    arcs[i] = a;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aArc', new THREE.BufferAttribute(arcs, 1));
  return geometry;
}

const TITAN_BASE_POS = new THREE.Vector3(-1.34, 0.62, -1.28);
const TITAN_RADIUS = 0.036;
const TITAN_ORBIT_RADIUS = TITAN_BASE_POS.length();
const TITAN_ORBIT_SPEED = 0.0095;

// Everything in this group shares the same equatorial frame (north = +Y).
export class SaturnScene {
  readonly globe: THREE.Mesh;
  private readonly uniforms = {
    dive: { value: 0 },
    screenHeight: { value: 1 },
    profile: { value: createRingProfile() },
    sun: { value: new THREE.Vector3() },
    clock: { value: 0 },
    albedo: { value: null as THREE.Texture | null },
    mapped: { value: false },
    compact: { value: false },
    scan: { value: new THREE.Vector4(0,0,0,0) },
    reveal: { value: 0 },
    titanPos: { value: new THREE.Vector3() },
    titanHover: { value: 0 },
    uBandContrast: { value: 1.0 },
    uTurbulence: { value: 1.0 },
    uWindSpeed: { value: 1.0 },
    uHexagon: { value: 1.0 },
    uRingShadow: { value: 1.0 },
  };
  private readonly ice = iceGeometry();
  private readonly view = new THREE.Vector3();
  private readonly axis = new THREE.Vector3();
  private readonly inverse = new THREE.Quaternion();
  private readonly moon: THREE.Mesh;
  private readonly titanHit: THREE.Mesh;
  private readonly titanOrbitPlane = new THREE.Group();
  private readonly titanTrail: THREE.Line;
  private readonly titanU = new THREE.Vector3(1, 0, 0);
  private readonly titanV = new THREE.Vector3(0, 1, 0);
  private readonly titanN = new THREE.Vector3(0, 0, 1);
  private readonly titanBasis = new THREE.Matrix4();
  private readonly titanWorld = new THREE.Vector3();
  private titanAngle = 0;
  private titanHovered = false;
  private readonly rings: THREE.Mesh;
  private selected?: typeof bands[number];
  private readonly radial = new THREE.Vector3();
  private readonly side = new THREE.Vector3();
  private readonly heading = new THREE.Vector3();
  private readonly endpoint = new THREE.Vector3();
  private readonly procedural: boolean;
  private iceField?: SaturnIceField;
  private started = false;
  private disposed = false;
  elevation = 18;

  constructor(private group: THREE.Group, private refresh: () => void) {
    group.visible = false;
    const useTextureSaturn =
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('saturn') === 'texture';
    this.procedural = !useTextureSaturn;
    const surface = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: saturnVertex,
      fragmentShader: this.procedural ? PROCEDURAL_SATURN_FRAGMENT : saturnSurface,
    });
    this.globe = new THREE.Mesh(new THREE.SphereGeometry(1, 144, 96), surface);
    this.globe.scale.y = .9;
    const rings = new THREE.Mesh(new THREE.RingGeometry(1.105, 2.34, 512), new THREE.ShaderMaterial({
      uniforms: this.uniforms, vertexShader: saturnVertex, fragmentShader: saturnRings,
      side: THREE.DoubleSide, transparent: true, depthWrite: false,
    }));
    rings.rotation.x = -Math.PI / 2;
    this.rings = rings;
    rings.renderOrder = 2;
    this.moon = new THREE.Mesh(
      new THREE.SphereGeometry(TITAN_RADIUS, 48, 36),
      new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        vertexShader: saturnVertex,
        fragmentShader: titanSurface,
      }),
    );
    const halo = new THREE.Mesh(
      new THREE.SphereGeometry(TITAN_RADIUS * 1.68, 32, 24),
      new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        vertexShader: saturnVertex,
        fragmentShader: titanHalo,
        side: THREE.BackSide,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    halo.renderOrder = 3;
    this.titanHit = new THREE.Mesh(
      new THREE.SphereGeometry(0.105, 12, 10),
      new THREE.MeshBasicMaterial({
        transparent: true,
        opacity: 0,
        depthWrite: false,
        colorWrite: false,
      }),
    );
    this.moon.add(halo, this.titanHit);

    this.titanTrail = new THREE.Line(
      titanTrailGeometry(TITAN_ORBIT_RADIUS),
      new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        vertexShader: titanTrailVertex,
        fragmentShader: titanTrailFragment,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.titanTrail.renderOrder = 1;
    this.titanOrbitPlane.add(this.titanTrail);

    const dust = new THREE.Points(this.ice, new THREE.ShaderMaterial({
      uniforms: this.uniforms, vertexShader: iceVertex, fragmentShader: iceFragment,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    dust.renderOrder = 3;
    group.add(this.globe, rings, this.moon, this.titanOrbitPlane, dust);
  }

  private syncTitanTransform() {
    const c = Math.cos(this.titanAngle) * TITAN_ORBIT_RADIUS;
    const s = Math.sin(this.titanAngle) * TITAN_ORBIT_RADIUS;
    this.moon.position.set(
      this.titanU.x * c + this.titanV.x * s,
      this.titanU.y * c + this.titanV.y * s,
      this.titanU.z * c + this.titanV.z * s,
    );
    this.uniforms.titanPos.value.copy(this.moon.position);
    this.titanTrail.rotation.z = this.titanAngle;
  }

  // Derive a fixed inclination for each viewport from the final dock, not the
  // moving camera. The apparent elevation then changes naturally during flight.
  frame(dock: THREE.Vector3, compact: boolean) {
    const view = this.view.subVectors(dock, this.group.position).normalize();
    const axis = this.axis.set(-.125, 1, 0);
    axis.addScaledVector(view, -axis.dot(view)).normalize()
      .multiplyScalar(Math.cos(rad(18))).addScaledVector(view, Math.sin(rad(18)));
    this.radial.set(.64, 0, .77).projectOnPlane(axis).normalize();
    this.side.crossVectors(axis, this.radial);
    this.group.quaternion.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, axis);
    this.inverse.copy(this.group.quaternion).invert();
    this.titanU.copy(TITAN_BASE_POS).applyQuaternion(this.inverse).normalize();
    this.titanV.copy(this.titanU).cross(THREE.Object3D.DEFAULT_UP).normalize();
    this.titanN.crossVectors(this.titanU, this.titanV).normalize();
    this.titanBasis.makeBasis(this.titanU, this.titanV, this.titanN);
    this.titanOrbitPlane.quaternion.setFromRotationMatrix(this.titanBasis);
    this.syncTitanTransform();
    this.moon.visible = !compact;
    this.titanOrbitPlane.visible = !compact;
    this.uniforms.compact.value = compact;
    this.ice.setDrawRange(0, compact ? 600 : 2000);
    this.iceField?.reframe(this.radial, this.inverse);
  }

  // Move along an arc outside the F ring. Keep the projected radius growing
  // while the field of view widens from the telephoto orbit to the near plane.
  approach(pos: THREE.Vector3, target: THREE.Vector3, progress: number, aspect: number) {
    const r = this.group.scale.x;
    const start = this.view.subVectors(pos, this.group.position);
    const distance = start.length();
    this.endpoint.copy(this.radial).addScaledVector(this.axis, Math.tan(rad(5))).normalize();
    start.normalize().lerp(this.endpoint, progress).normalize();
    const range = distance * Math.pow(2.72*r/distance, progress);
    pos.copy(this.group.position).addScaledVector(start, range);
    const angle = Math.min(.56, .302 + .065 * aspect);
    this.heading.copy(this.radial).negate().addScaledVector(this.side, -angle)
      .addScaledVector(this.axis, -.023).normalize();
    target.copy(pos).addScaledVector(this.endpoint.set(0,0,-1).lerp(this.heading, progress).normalize(), range);
    return THREE.MathUtils.radToDeg(2*Math.atan(THREE.MathUtils.lerp(distance*Math.tan(rad(saturnFov/2)), r*.81, progress)/range));
  }

  private updateIceField(progress: number) {
    if (progress <= .52) {
      if (this.iceField) {
        this.iceField.dispose();
        this.iceField = undefined;
      }
      return;
    }
    if (!this.iceField) {
      this.iceField = new SaturnIceField(this.uniforms, this.radial, this.inverse);
      this.group.add(this.iceField.group);
    }
    this.iceField.update(progress, this.uniforms.compact.value);
  }

  prepare(renderer: THREE.WebGLRenderer, camera: THREE.Camera) {
    if (this.started) return;
    this.started = true;
    void renderer.compileAsync(this.group, camera).catch(() => { /* compiled on first draw */ });
    if (this.procedural) return;
    const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    const allow4k = !conn?.saveData && renderer.capabilities.maxTextureSize >= 4096;
    void this.loadMaps(allow4k);
  }

  private async loadMaps(allow4k: boolean) {
    const loader = new THREE.TextureLoader();
    for (const size of allow4k ? [2, 4] : [2]) {
      const texture = await loader.loadAsync(`/textures/saturn-${size}k.webp`).catch(() => null);
      if (this.disposed) { texture?.dispose(); return; }
      if (!texture) continue;
      texture.wrapS = THREE.RepeatWrapping;
      texture.colorSpace = THREE.SRGBColorSpace;
      this.uniforms.albedo.value?.dispose();
      this.uniforms.albedo.value = texture;
      this.uniforms.mapped.value = true;
      this.refresh();
    }
  }

  titanScreenPoint(camera: THREE.Camera, width: number, height: number): { x: number; y: number } | null {
    if (!this.moon.visible) return null;
    this.moon.getWorldPosition(this.titanWorld);
    this.titanWorld.project(camera);
    if (this.titanWorld.z > 1) return null;
    return {
      x: (this.titanWorld.x * 0.5 + 0.5) * width,
      y: (-this.titanWorld.y * 0.5 + 0.5) * height,
    };
  }

  pick(ray: THREE.Raycaster, scan = true): 'globe' | Omit<RingScan, 'x' | 'y'> | null {
    // Respect the depth buffer, including Titan and the near ring over the disc.
    const globe = ray.intersectObject(this.globe, false)[0];
    if (this.moon.visible && this.uniforms.dive.value < 0.05) {
      const titan = ray.intersectObject(this.titanHit, false)[0];
      if (titan && (!globe || titan.distance < globe.distance)) {
        if (scan) {
          this.titanHovered = true;
          this.selected = undefined;
        }
        return {
          kind: 'moon',
          name: 'Titan',
          radius: 20.27,
          subtitle: '1.22M KM · N₂ / CH₄',
          action: 'CLICK → MODELS ↗',
        };
      }
    }
    if (scan) this.titanHovered = false;
    const ring = ray.intersectObject(this.rings, false)[0];
    if (!ring || (globe && globe.distance < ring.distance)) return globe ? 'globe' : null;
    const local = this.rings.worldToLocal(ring.point);
    const radius = Math.hypot(local.x, local.y);
    const band = bands.find(b => radius >= b.inner && radius < b.outer);
    if (!band) return globe ? 'globe' : null;
    if (!scan) return { kind: 'ring', name: band.name, radius };
    if (band !== this.selected) {
      this.selected = band;
      this.uniforms.reveal.value = 0;
    }
    this.uniforms.scan.value.set(band.inner, band.outer, Math.atan2(local.y,local.x), radius);
    return { kind: 'ring', name: band.name, radius };
  }

  clearScan(immediate = false) {
    this.selected = undefined;
    this.titanHovered = false;
    if (immediate) {
      this.uniforms.reveal.value = 0;
      this.uniforms.titanHover.value = 0;
    }
  }

  update(camera: THREE.Camera, light: THREE.Vector3, dt: number, reduced: boolean, progress: number) {
    this.updateIceField(progress);
    this.uniforms.dive.value = progress;
    this.uniforms.screenHeight.value = Math.floor(window.innerHeight*Math.min(window.devicePixelRatio,1.75));
    this.view.subVectors(camera.position, this.group.position).normalize();
    this.elevation = THREE.MathUtils.radToDeg(Math.asin(Math.abs(this.view.dot(this.axis))));
    this.uniforms.sun.value.copy(light).applyQuaternion(this.inverse);
    if (!reduced) {
      this.uniforms.clock.value += dt*(1-.7*progress);
      if (progress < 0.05) {
        const hoverBrake = 1 - this.uniforms.titanHover.value;
        this.titanAngle = (this.titanAngle + dt * TITAN_ORBIT_SPEED * hoverBrake) % (Math.PI * 2);
        this.syncTitanTransform();
      }
    }
    const hoverTarget = this.titanHovered && progress < 0.05 ? 1 : 0;
    this.uniforms.titanHover.value = reduced
      ? hoverTarget
      : THREE.MathUtils.clamp(
          this.uniforms.titanHover.value + dt * (hoverTarget ? 5.2 : -4.2),
          0,
          1,
        );
    const reveal = this.uniforms.reveal;
    reveal.value = reduced ? Number(!!this.selected)
      : THREE.MathUtils.clamp(reveal.value + dt * (this.selected ? 1.6 : -4.5), 0, 1);
  }

  dispose() {
    this.disposed = true;
    this.updateIceField(0);
    this.uniforms.profile.value.dispose();
    this.uniforms.albedo.value?.dispose();
    this.group.traverse(object => {
      if (object instanceof THREE.Mesh || object instanceof THREE.Points || object instanceof THREE.Line) {
        object.geometry.dispose();
        (object.material as THREE.Material).dispose();
      }
    });
  }
}
