import * as THREE from 'three';

const { smoothstep } = THREE.MathUtils;
const up = new THREE.Vector3(0, 1, 0);
const axis = new THREE.Vector3(-.83, -.558, 0).normalize();
const normal = new THREE.Vector3(axis.y, -axis.x, -.29).normalize();
const crossAxis = new THREE.Vector3().crossVectors(normal, axis).normalize();

/** Local units are lunar radii. The orbiter is independent of user globe rotation. */
export class LunarSurvey {
  readonly group = new THREE.Group();
  private readonly bus = new THREE.Group();
  private readonly dish = new THREE.Group();
  private readonly panels = new THREE.Group();
  private readonly silver = new THREE.MeshStandardMaterial({ color: 0xdddfe4, metalness: .36, roughness: .32 });
  private readonly foil = new THREE.MeshStandardMaterial({ color: 0xd69b42, metalness: .48, roughness: .42 });
  private readonly cells = new THREE.MeshStandardMaterial({ color: 0x254477, metalness: .28, roughness: .24 });
  private readonly beam = new THREE.MeshBasicMaterial({
    color: 0x75dfff, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
  });
  private readonly pulse = new THREE.Mesh(new THREE.RingGeometry(.93, 1, 40),
    new THREE.MeshBasicMaterial({ color: 0xb3eaff, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
  private readonly scan = new THREE.Mesh(new THREE.PlaneGeometry(), this.beam);
  private readonly radial = new THREE.Vector3();
  private readonly sun = new THREE.Vector3();
  private readonly observer = new THREE.Vector3();
  private readonly right = new THREE.Vector3();
  private readonly link = new THREE.Vector3();
  private readonly basis = new THREE.Matrix4();
  private readonly inverse = new THREE.Quaternion();
  private readonly point = new THREE.Vector3();
  private readonly flash = new THREE.Mesh(new THREE.PlaneGeometry(.095, .095), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { power: { value: 0 } },
    vertexShader: `
      varying vec2 offset;
      void main() {
        offset = uv - .5;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      varying vec2 offset;
      uniform float power;
      void main() {
        float r = length(offset);
        gl_FragColor = vec4(1., .84, .63, power * (exp(-r*r*260.) + .32*exp(-r*r*22.)));
      }`,
  }));
  private readonly impactSite = new THREE.Vector3();
  private nextImpact = 8 + Math.random() * 5;
  private lastImpact = -1;

  constructor() {
    this.group.add(this.bus, this.pulse, this.flash);
    const box = new THREE.BoxGeometry();
    const block = (parent: THREE.Group, material: THREE.Material, x: number, y: number, z: number,
      w: number, h: number, d: number) => {
      const mesh = new THREE.Mesh(box, material);
      mesh.scale.set(w, h, d);
      mesh.position.set(x, y, z);
      parent.add(mesh);
    };
    this.bus.add(this.dish, this.panels, this.scan);
    block(this.bus, this.foil, 0, 0, 0, .064, .066, .058);
    block(this.bus, this.silver, 0, .024, 0, .071, .009, .064);
    block(this.bus, this.silver, 0, -.037, 0, .032, .019, .04);
    block(this.bus, this.silver, 0, 0, 0, .15, .005, .006);
    for (const side of [-1, 1]) {
      block(this.panels, this.silver, side * .117, 0, 0, .131, .048, .002);
      for (let i = 0; i < 4; i++) {
        block(this.panels, this.cells, side * (.069 + i * .032), 0, 0, .0305, .045, .003);
      }
    }
    block(this.bus, this.silver, 0, -.019, 0, .068, .004, .062);
    block(this.bus, this.cells, 0, -.047, 0, .022, .009, .028);
    block(this.bus, this.foil, -.027, .038, .018, .006, .026, .007);
    this.dish.position.set(0, .061, 0);
    block(this.bus, this.silver, 0, .045, 0, .006, .034, .006);
    const reflector = new THREE.Mesh(new THREE.LatheGeometry([
      new THREE.Vector2(0, 0), new THREE.Vector2(.02, .003),
      new THREE.Vector2(.036, .012), new THREE.Vector2(.036, .014),
      new THREE.Vector2(.02, .005), new THREE.Vector2(0, .002),
    ], 24), this.silver);
    this.dish.add(reflector);
    block(this.dish, this.foil, 0, .013, 0, .004, .025, .004);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(.0038, 8, 6),
      new THREE.MeshBasicMaterial({ color: 0xa9faff }));
    lamp.position.set(.026, .013, .03);
    this.bus.add(lamp);
    this.scan.geometry.setAttribute('position', new THREE.Float32BufferAttribute([
      -.005, 0, 0, .005, 0, 0, -.095, -1, 0, .095, -1, 0,
    ], 3));
    this.scan.position.y = -.048;
    this.group.visible = false;
  }

  update(time: number, moon: THREE.Mesh, earth: THREE.Group, camera: THREE.Camera,
    light: THREE.Vector3, motion: boolean, scale: number): void {
    // First-order eccentric anomaly, with the Moon at one focus.
    const mean = .80 + time * .108;
    const eccentricity = .085;
    const angle = mean + eccentricity * Math.sin(mean);
    const pos = this.bus.position.copy(axis).multiplyScalar(Math.cos(angle) - eccentricity)
      .addScaledVector(crossAxis, Math.sqrt(1 - eccentricity ** 2) * Math.sin(angle)).multiplyScalar(1.37);
    const radial = this.radial.copy(pos).normalize();
    // Roll continuously with the orbit instead of flipping at the pole.
    this.basis.makeBasis(this.point.crossVectors(radial, normal).normalize(), radial, normal);
    this.bus.quaternion.setFromRotationMatrix(this.basis);
    this.bus.rotateY(-.76);
    this.bus.scale.setScalar(scale);
    this.inverse.copy(this.bus.quaternion).invert();
    // Match the observer-relative phase basis of the lunar surface shader.
    const observer = this.observer.subVectors(camera.position, this.group.position).normalize();
    const right = this.right.crossVectors(up, observer).normalize();
    const sun = this.sun.copy(observer).multiplyScalar(light.z).addScaledVector(right, light.x)
      .addScaledVector(this.point.crossVectors(observer, right), light.y);
    const behind = pos.dot(sun);
    const exposure = behind >= 0 ? 1 : smoothstep(pos.lengthSq() - behind * behind, .90, 1.09);
    this.silver.color.setHex(0xdddfe4).multiplyScalar(.085 + .915 * exposure);
    this.foil.color.setHex(0xd69b42).multiplyScalar(.08 + .92 * exposure);
    this.cells.color.setHex(0x254477).multiplyScalar(.22 + .78 * exposure);
    const localSun = this.point.copy(sun).applyQuaternion(this.inverse);
    // Symmetric wing hinges track the Sun within their mechanical travel.
    const tilt = Math.atan2(-localSun.y, localSun.z);
    this.panels.rotation.x = THREE.MathUtils.clamp(Math.atan(Math.tan(tilt)), -.91, .91);
    const link = this.link.subVectors(earth.position, this.group.position)
      .addScaledVector(pos, -this.group.scale.x).normalize();
    const ray = pos.dot(link);
    const visibleEarth = ray > 0 || pos.lengthSq() - ray * ray > 1.01;
    this.dish.quaternion.setFromUnitVectors(up, this.point.copy(link).applyQuaternion(this.inverse));
    const wave = (time % 12) / 1.7;
    this.pulse.visible = motion && visibleEarth && wave < 1;
    if (this.pulse.visible) {
      this.pulse.position.copy(pos).addScaledVector(radial, .061 * scale).addScaledVector(link, .36 * wave);
      this.pulse.quaternion.setFromUnitVectors(this.point.set(0, 0, 1), link);
      this.pulse.scale.setScalar(.025 + wave * .12);
      this.pulse.material.opacity = .42 * Math.sin(wave * Math.PI);
    }
    this.scan.scale.y = (pos.length() - 1) / scale - .042;
    this.beam.opacity = motion ? .078 * smoothstep(Math.sin(time * .52), .22, .9) : 0;
    this.scan.visible = this.beam.opacity > .001;
    this.updateImpact(time, moon, camera, motion);
  }

  private updateImpact(time: number, moon: THREE.Mesh, camera: THREE.Camera, motion: boolean) {
    const dir = this.observer;
    const sun = this.sun;
    if (motion && time >= this.nextImpact) {
      this.nextImpact = time + 18 + Math.random() * 26;
      for (let i = 0; i < 30; ++i) {
        const site = this.impactSite.randomDirection();
        if (site.dot(dir) > .55 && site.dot(sun) < -.24) {
          site.applyQuaternion(this.inverse.copy(moon.quaternion).invert());
          this.lastImpact = time;
          break;
        }
      }
    }
    const age = time - this.lastImpact;
    this.flash.visible = motion && age >= 0 && age < .5;
    if (!this.flash.visible) return;
    this.flash.position.copy(this.impactSite).applyQuaternion(moon.quaternion).multiplyScalar(1.002);
    this.flash.quaternion.copy(camera.quaternion);
    if (this.flash.position.dot(sun) > -.08 || this.flash.position.dot(dir) < .36) this.flash.visible = false;
    this.flash.material.uniforms.power.value = smoothstep(age, 0, .055) * Math.exp(-9 * (age - .055));
  }
}
