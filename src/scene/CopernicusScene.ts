import * as THREE from 'three';

// Illustrative local relief, registered to the concept plate. Not a DEM.
function relief(x: number, y: number) {
  // Map the rim and three summits from the 1344 × 756 plate into plane units.
  const dx = x + .33;
  const dy = y - .015;
  const r = Math.hypot(dx / 1.08, dy / .8);
  const rough = Math.sin(x * 64 + y * 27) * Math.sin(y * 71 - x * 16);
  const rim = r + .014 * rough + .024 * Math.sin(7 * Math.atan2(dy, dx));
  const wall = THREE.MathUtils.smoothstep(rim, .54, 1);
  const peak = (a: number, b: number, width: number, length: number) =>
    Math.max(0, 1 - Math.hypot((x - a) / width, (y - b) / length));
  return .135 * wall + .048 * Math.exp(-((rim - .98) ** 2) * 90)
    + Math.max(.15 * peak(-.28, .1, .19, .23), .105 * peak(-.43, .12, .125, .15),
      .12 * peak(-.39, -.095, .115, .225))
    + .004 * rough;
}

export class CopernicusScene {
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(32, 1, .05, 20);
  private readonly surface = new THREE.PlaneGeometry(6.4, 4, 320, 200);
  private readonly material = new THREE.MeshBasicMaterial({ color: 0xeaeaea, transparent: true, depthWrite: false });
  private readonly texture: THREE.Texture;
  private failed = false;

  coversOrbit(progress: number) {
    return this.ready && !this.failed && progress >= .66;
  }
  ready = false;

  constructor(refresh: () => void, plateUrl = new URL('../../concepts/lunar-survey/copernicus-banana-b-dramatic.jpg', import.meta.url).href) {
    const { position, uv } = this.surface.attributes;
    const colors = new THREE.BufferAttribute(new Float32Array(position.count * 3), 3);
    this.surface.setAttribute('color', colors);
    this.material.vertexColors = true;
    for (let i = 0; i < position.count; ++i) {
      const x = position.getX(i);
      const y = position.getY(i);
      position.setZ(i, relief(x, y));
      const edge = Math.max(Math.abs(x / 1.6), Math.abs(y));
      // Fade before the UV boundary so the approach never stretches edge pixels.
      const intensity = 1 - THREE.MathUtils.smoothstep(edge, .84, 1);
      colors.setXYZ(i, intensity, intensity, intensity);
      uv.setXY(i, x / 3.2 + .5, y / 2 + .5);
    }
    this.texture = new THREE.TextureLoader().load(plateUrl, () => {
      this.ready = true;
      refresh();
    }, undefined, () => {
      // Keep the live lunar globe as a usable backdrop if the study plate fails.
      this.failed = true;
      this.ready = true;
      refresh();
    });
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.material.map = this.texture;
    this.scene.add(new THREE.Mesh(this.surface, this.material));
  }

  render(renderer: THREE.WebGLRenderer, aspect: number, progress: number) {
    if (!this.ready || this.failed || progress <= .51) return;
    const t = THREE.MathUtils.smootherstep(progress, .51, 1);
    const wide = aspect > 1.08;
    const halfHeight = wide ? Math.min(1, 1.65 / aspect) : Math.min(1.32, .83 / aspect);
    const x = wide ? -.25 + .16 * halfHeight * aspect * t : -.25;
    const y = wide ? .02 : -.38 * halfHeight * t;
    const distance = halfHeight / Math.tan(Math.PI * 16 / 180);
    this.camera.aspect = aspect;
    this.camera.position.set(x - .22 * (1 - t), y - 1.4 * (1 - t), distance * (1.19 - .19 * t));
    this.camera.lookAt(x, y, 0);
    this.camera.updateProjectionMatrix();
    this.material.opacity = THREE.MathUtils.smoothstep(progress, .51, .66);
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

  dispose() {
    this.texture.dispose();
    this.material.dispose();
    this.surface.dispose();
  }
}
