import * as THREE from 'three';
import { SaturnIceField } from './SaturnIceField';
import { iceVertex, iceFragment, saturnSurface, saturnRings, saturnVertex } from './shaders/saturn';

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
export interface RingScan { name: string; radius: number; x: number; y: number }

// Store opacity and reflectance in separate channels. A single row of mipmaps
// filters hundreds of narrow ringlets at oblique angles and during flight.
function ringProfile() {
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

// Everything in this group shares the same equatorial frame (north = +Y).
export class SaturnScene {
  readonly globe: THREE.Mesh;
  private readonly uniforms = {
    dive: { value: 0 },
    screenHeight: { value: 1 },
    profile: { value: ringProfile() },
    sun: { value: new THREE.Vector3() },
    clock: { value: 0 },
    albedo: { value: null as THREE.Texture | null },
    mapped: { value: false },
    compact: { value: false },
    scan: { value: new THREE.Vector4(0,0,0,0) },
    reveal: { value: 0 },
  };
  private readonly ice = iceGeometry();
  private readonly view = new THREE.Vector3();
  private readonly axis = new THREE.Vector3();
  private readonly inverse = new THREE.Quaternion();
  private readonly moon: THREE.Mesh;
  private readonly rings: THREE.Mesh;
  private selected?: typeof bands[number];
  private readonly radial = new THREE.Vector3();
  private readonly side = new THREE.Vector3();
  private readonly heading = new THREE.Vector3();
  private readonly endpoint = new THREE.Vector3();
  private iceField?: SaturnIceField;
  private started = false;
  private disposed = false;
  elevation = 18;

  constructor(private group: THREE.Group, private refresh: () => void) {
    group.visible = false;
    const surface = new THREE.ShaderMaterial({
      uniforms: this.uniforms, vertexShader: saturnVertex, fragmentShader: saturnSurface,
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
    this.moon = new THREE.Mesh(new THREE.SphereGeometry(.026, 32, 24), new THREE.ShaderMaterial({
      vertexShader: saturnVertex, fragmentShader: `
        varying vec3 n;
        void main(){
          float d = max(0., dot(normalize(n),normalize(vec3(-.85,.42,-.62))));
          gl_FragColor = vec4(vec3(.022,.024,.033)+vec3(1.,.86,.66)*sqrt(d),1.);
        }`,
    }));
    const dust = new THREE.Points(this.ice, new THREE.ShaderMaterial({
      uniforms: this.uniforms, vertexShader: iceVertex, fragmentShader: iceFragment,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    dust.renderOrder = 3;
    group.add(this.globe, rings, this.moon, dust);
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
    this.moon.position.set(-1.42, .64, -1.25).applyQuaternion(this.inverse);
    this.moon.visible = !compact;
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

  pick(ray: THREE.Raycaster, scan = true): 'globe' | Omit<RingScan,'x'|'y'> | null {
    // Respect the depth buffer, including the part of the near ring over the disc.
    const globe = ray.intersectObject(this.globe, false)[0];
    const ring = ray.intersectObject(this.rings, false)[0];
    if (!ring || (globe && globe.distance < ring.distance)) return globe ? 'globe' : null;
    const local = this.rings.worldToLocal(ring.point);
    const radius = Math.hypot(local.x, local.y);
    const band = bands.find(b => radius >= b.inner && radius < b.outer);
    if (!band) return globe ? 'globe' : null;
    if (!scan) return { name: band.name, radius };
    if (band !== this.selected) {
      this.selected = band;
      this.uniforms.reveal.value = 0;
    }
    this.uniforms.scan.value.set(band.inner, band.outer, Math.atan2(local.y,local.x), radius);
    return { name: band.name, radius };
  }

  clearScan(immediate = false) {
    this.selected = undefined;
    if (immediate) this.uniforms.reveal.value = 0;
  }

  update(camera: THREE.Camera, light: THREE.Vector3, dt: number, reduced: boolean, progress: number) {
    this.updateIceField(progress);
    this.uniforms.dive.value = progress;
    this.uniforms.screenHeight.value = Math.floor(window.innerHeight*Math.min(window.devicePixelRatio,1.75));
    this.view.subVectors(camera.position, this.group.position).normalize();
    this.elevation = THREE.MathUtils.radToDeg(Math.asin(Math.abs(this.view.dot(this.axis))));
    this.uniforms.sun.value.copy(light).applyQuaternion(this.inverse);
    if (!reduced) this.uniforms.clock.value += dt*(1-.7*progress);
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
      if (object instanceof THREE.Mesh || object instanceof THREE.Points) {
        object.geometry.dispose();
        object.material.dispose();
      }
    });
  }
}
