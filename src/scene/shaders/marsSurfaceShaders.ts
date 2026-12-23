import * as THREE from 'three';

export interface MarsSkyDome {
  mesh: THREE.Mesh;
  uniforms: {
    uTime: { value: number };
    uSunDir: { value: THREE.Vector3 };
    uFogColor: { value: THREE.Color };
  };
  dispose: () => void;
}

const SKY_VERTEX_SHADER = /* glsl */ `
varying vec3 vDir;

void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const SKY_FRAGMENT_SHADER = /* glsl */ `
precision highp float;

uniform float uTime;
uniform vec3 uSunDir;
uniform vec3 uFogColor;

varying vec3 vDir;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float hash31(vec3 p) {
  p = fract(p * vec3(443.8975, 397.2973, 491.1871));
  p += dot(p, p.yxz + 19.19);
  return fract((p.x + p.y) * p.z);
}

float noise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float fbm2(vec2 p) {
  float value = 0.0;
  float amp = 0.5;
  mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
  for (int i = 0; i < 4; i++) {
    value += amp * noise2(p);
    p = rot * p * 2.04 + vec2(7.3, 4.1);
    amp *= 0.5;
  }
  return value;
}

// Sparse pinpoint twilight stars in spherical cube-cell coordinates
float starLayer(vec3 dir, float scale, float threshold) {
  vec3 p = dir * scale;
  vec3 cell = floor(p);
  vec3 local = fract(p) - 0.5;
  float rnd = hash31(cell);
  if (rnd < threshold) return 0.0;
  vec3 jitter = vec3(
    hash31(cell + 13.7),
    hash31(cell + 29.3),
    hash31(cell + 51.1)
  ) - 0.5;
  float dist = length(local - jitter * 0.62);
  float bright = smoothstep(threshold, 1.0, rnd);
  float point = smoothstep(0.16, 0.02, dist);
  return point * bright;
}

void main() {
  vec3 dir = normalize(vDir);
  vec3 sun = normalize(uSunDir);
  float h = dir.y;
  float hPos = max(h, 0.0);

  // Martian inverted dusk vertical gradient: dusty ochre-apricot horizon -> smoky plum -> twilight indigo -> deep zenith
  vec3 colHorizon = vec3(0.59, 0.36, 0.29);
  vec3 colLowHaze = vec3(0.71, 0.46, 0.37);
  vec3 colMidDusk = vec3(0.28, 0.23, 0.34);
  vec3 colUpper = vec3(0.085, 0.125, 0.235);
  vec3 colZenith = vec3(0.024, 0.042, 0.095);

  vec3 sky = mix(colHorizon, colLowHaze, smoothstep(0.0, 0.075, hPos));
  sky = mix(sky, colMidDusk, smoothstep(0.055, 0.21, hPos));
  sky = mix(sky, colUpper, smoothstep(0.18, 0.44, hPos));
  sky = mix(sky, colZenith, smoothstep(0.42, 0.85, hPos));

  // Warm dust scatter belt glowing along the sunset hemisphere horizon
  float sunCos = dot(dir, sun);
  float horizSun = clamp(dot(normalize(vec3(dir.x, 0.0, dir.z) + vec3(0.0, 0.0, -1e-4)), normalize(vec3(sun.x, 0.0, sun.z))), 0.0, 1.0);
  float sunsetBand = pow(horizSun, 2.2) * exp(-abs(h - 0.055) * 10.5);
  sky += vec3(0.30, 0.14, 0.085) * sunsetBand;

  // Authentic Martian inverted-sunset Mie scattering: cool pale steel-blue halo locked to uSunDir
  float mieOuter = pow(max(sunCos, 0.0), 10.0) * smoothstep(-0.04, 0.09, h);
  float mieCore = pow(max(sunCos, 0.0), 64.0) * smoothstep(-0.02, 0.06, h);
  sky = mix(sky, vec3(0.50, 0.59, 0.72), mieOuter * 0.36);
  sky += vec3(0.22, 0.30, 0.42) * mieCore * 0.62;
  sky += vec3(0.18, 0.12, 0.10) * pow(max(sunCos, 0.0), 4.0) * exp(-hPos * 5.6) * 0.38;

  // High-altitude Martian water/CO2 ice cirrus wisps catching faint dusk salmon & violet light
  if (h > 0.025 && h < 0.56) {
    vec2 cloudUv = dir.xz / (h + 0.17) * 0.52;
    vec2 drift = vec2(uTime * 0.0028, -uTime * 0.0012);
    float warp = fbm2(cloudUv * 1.4 + drift * 0.7);
    float streak = fbm2(vec2(cloudUv.x * 2.1 + warp * 1.15, cloudUv.y * 0.78 - warp * 0.65) + drift);
    float wisps = smoothstep(0.52, 0.82, streak) * smoothstep(0.03, 0.14, h) * (1.0 - smoothstep(0.28, 0.54, h));
    vec3 cloudColor = mix(vec3(0.36, 0.34, 0.46), vec3(0.84, 0.58, 0.49), pow(horizSun, 1.5) * 0.75 + 0.15);
    sky = mix(sky, cloudColor, wisps * 0.34);
  }

  // Crisp zenith twilight stars emerging naturally in the dark indigo upper sky
  float starMask = smoothstep(0.11, 0.38, h) * (1.0 - mieOuter * 0.85);
  if (starMask > 0.005) {
    float s1 = starLayer(dir, 104.0, 0.990);
    float s2 = starLayer(dir + vec3(0.31, -0.17, 0.23), 172.0, 0.9945) * 0.74;
    float tintHash = hash31(floor(dir * 104.0) + 7.1);
    vec3 starTint = mix(vec3(0.84, 0.91, 1.0), vec3(1.0, 0.92, 0.84), tintHash);
    sky += starTint * (s1 + s2) * starMask * 1.05;
  }

  // Delicate sunlit crescent Phobos hanging cleanly in open upper-right twilight sky below TopBar
  vec3 phobosCenter = normalize(vec3(0.30, 0.142, -0.943));
  vec3 pAxisU = normalize(cross(vec3(0.0, 1.0, 0.0), phobosCenter));
  vec3 pAxisV = cross(phobosCenter, pAxisU);
  float pDot = dot(dir, phobosCenter);
  if (pDot > 0.9994) {
    vec2 pOff = vec2(dot(dir, pAxisU), dot(dir, pAxisV));
    float pAng = atan(pOff.y, pOff.x);
    // Slightly irregular potato silhouette of Phobos
    float pRad = 0.0074 * (1.0 + 0.12 * cos(2.0 * pAng - 0.5) + 0.06 * sin(3.0 * pAng + 0.8));
    float pDist = length(pOff);
    float pEdge = 1.0 - smoothstep(pRad * 0.80, pRad * 1.04, pDist);
    if (pEdge > 0.001) {
      vec2 pNormXY = pOff / max(pRad, 1e-4);
      float pZ = sqrt(max(0.0, 1.0 - dot(pNormXY, pNormXY)));
      vec3 pNormal = normalize(pAxisU * pNormXY.x + pAxisV * pNormXY.y - phobosCenter * pZ);
      float crater = fbm2(pNormXY * 4.8 + vec2(2.3, 1.7));
      // Phase-consistent sunlight matching uSunDir (with subtle Martian dusk bounce on dark limb)
      float lit = smoothstep(-0.14, 0.68, dot(pNormal, sun));
      vec3 darkSide = sky * 0.68 + vec3(0.055, 0.062, 0.088);
      vec3 litSide = vec3(0.92, 0.84, 0.76) * (0.82 + 0.28 * crater);
      vec3 phobosCol = mix(darkSide, litSide, lit);
      sky = mix(sky, phobosCol, pEdge * 0.92);
    }
  }

  // Seamless atmospheric horizon mist lock with scene.fog (FogExp2)
  float fogLock = 1.0 - smoothstep(-0.04, 0.068, h);
  sky = mix(sky, uFogColor, fogLock * 0.96);

  // Subtle screen-space micro-dither to prevent 8-bit twilight banding
  float dither = (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
  gl_FragColor = vec4(sky + dither, 1.0);
}
`;

export function createMarsSkyDome(
  sunDir = new THREE.Vector3(-0.76, 0.245, -0.60).normalize(),
  fogColor = new THREE.Color('#966253'),
): MarsSkyDome {
  const geometry = new THREE.SphereGeometry(155, 48, 32);
  const uniforms = {
    uTime: { value: 0 },
    uSunDir: { value: sunDir.clone().normalize() },
    uFogColor: { value: fogColor.clone() },
  };
  const material = new THREE.ShaderMaterial({
    vertexShader: SKY_VERTEX_SHADER,
    fragmentShader: SKY_FRAGMENT_SHADER,
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    toneMapped: false,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;

  return {
    mesh,
    uniforms,
    dispose: () => {
      geometry.dispose();
      material.dispose();
    },
  };
}

const WORLD_POS_VERT_HEADER = /* glsl */ `
varying vec3 vMarsWorldPos;
`;

const WORLD_POS_VERT_BODY = /* glsl */ `
vec4 marsWp = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
  marsWp = instanceMatrix * marsWp;
#endif
marsWp = modelMatrix * marsWp;
vMarsWorldPos = marsWp.xyz;
`;

const NOISE_GLSL_HELPERS = /* glsl */ `
float marsHash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

float marsNoise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = marsHash21(i);
  float b = marsHash21(i + vec2(1.0, 0.0));
  float c = marsHash21(i + vec2(0.0, 1.0));
  float d = marsHash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float marsFbm2(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 m = mat2(0.8, -0.6, 0.6, 0.8);
  for (int i = 0; i < 3; i++) {
    v += a * marsNoise2(p);
    p = m * p * 2.03 + vec2(5.2, 1.7);
    a *= 0.5;
  }
  return v;
}
`;

/**
 * Injects world-space non-tiling Martian aeolian ripples, slope-based bedrock vs silt
 * blending, and fine micro-grit variation onto the terrain MeshStandardMaterial while
 * preserving native Three.js PBR shadows, IBL, and FogExp2.
 */
export function enhanceMarsTerrainMaterial(material: THREE.MeshStandardMaterial): void {
  material.customProgramCacheKey = () => 'mars-regolith-v1';
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${WORLD_POS_VERT_HEADER}`)
      .replace('#include <project_vertex>', `#include <project_vertex>\n${WORLD_POS_VERT_BODY}`);

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\nvarying vec3 vMarsWorldPos;\n${NOISE_GLSL_HELPERS}`,
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `
        #include <color_fragment>
        {
          vec2 wp = vMarsWorldPos.xz;
          float camDist = length(vMarsWorldPos - cameraPosition);
          float detailFade = 1.0 - smoothstep(14.0, 62.0, camDist);

          // Multi-scale wind-carved aeolian ripples (non-repeating world coordinates)
          float driftWarp = marsFbm2(wp * 0.11);
          float macroDune = marsFbm2(wp * 0.045 + vec2(3.1, -1.9));
          float ripplePhase = wp.x * 2.35 + wp.y * 1.15 + driftWarp * 3.8;
          float primaryRipples = sin(ripplePhase) * 0.5 + 0.5;
          float microRipples = sin(wp.x * 6.8 + wp.y * 3.1 + driftWarp * 6.5) * 0.5 + 0.5;
          float grit = marsNoise2(wp * 5.2 + driftWarp * 1.6);

          // Geometric face normal in world space for slope-driven bedrock exposure (NaN-safe)
          vec3 faceCross = cross(dFdx(vMarsWorldPos), dFdy(vMarsWorldPos));
          vec3 faceN = faceCross / max(length(faceCross), 1e-6);
          float slope = 1.0 - clamp(faceN.y, 0.0, 1.0);

          vec3 darkBedrock = vec3(0.24, 0.12, 0.10);
          vec3 warmSilt = vec3(0.76, 0.44, 0.28);
          vec3 ridgeHighlight = vec3(0.86, 0.56, 0.38);

          float dustMask = clamp(macroDune * 0.65 + (1.0 - smoothstep(0.08, 0.42, slope)) * 0.45, 0.0, 1.0);
          vec3 worldTint = mix(darkBedrock, warmSilt, dustMask);
          float rippleRelief = (primaryRipples * 0.68 + microRipples * 0.32 - 0.5) * detailFade;
          worldTint = mix(worldTint, ridgeHighlight, clamp(rippleRelief * 0.55 + 0.12, 0.0, 0.42));
          worldTint *= 0.90 + (grit - 0.5) * 0.18 * detailFade + rippleRelief * 0.20;

          // Blend seamlessly with existing vertex-colored terrain & subtle sand canvas map
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.42 + worldTint * 0.72, 0.68);
        }
        `,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        /* glsl */ `
        #include <roughnessmap_fragment>
        {
          float rippleSpec = sin(vMarsWorldPos.x * 2.35 + vMarsWorldPos.z * 1.15) * 0.5 + 0.5;
          // Subtle dry silica glint along windward ripple crests
          roughnessFactor = clamp(roughnessFactor - rippleSpec * 0.055, 0.78, 0.99);
        }
        `,
      );
  };
  material.needsUpdate = true;
}

/**
 * Injects Gale-Crater-style horizontal sedimentary rock strata, vertical fracture
 * micro-crevices, and subtle sunset crest warmth onto the layered escarpments.
 */
export function enhanceEscarpmentMaterial(material: THREE.MeshStandardMaterial): void {
  material.customProgramCacheKey = () => 'mars-escarpment-strata-v1';
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${WORLD_POS_VERT_HEADER}`)
      .replace('#include <project_vertex>', `#include <project_vertex>\n${WORLD_POS_VERT_BODY}`);

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\nvarying vec3 vMarsWorldPos;\n${NOISE_GLSL_HELPERS}`,
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `
        #include <color_fragment>
        {
          // Gently warped horizontal sedimentary strata bands
          float fold = marsFbm2(vec2(vMarsWorldPos.x * 0.045, vMarsWorldPos.z * 0.035)) * 1.65;
          float h = vMarsWorldPos.y + fold;
          float strataBroad = sin(h * 2.65) * 0.5 + 0.5;
          float strataFine = sin(h * 7.8 + fold * 2.1) * 0.5 + 0.5;
          float strataSharp = smoothstep(0.32, 0.72, strataBroad * 0.65 + strataFine * 0.35);

          // Vertical fracture veining
          float crack = marsNoise2(vec2(vMarsWorldPos.x * 0.42 + vMarsWorldPos.z * 0.25, vMarsWorldPos.y * 0.18));
          float jointDark = smoothstep(0.24, 0.52, crack);

          vec3 darkShale = diffuseColor.rgb * vec3(0.68, 0.60, 0.64);
          vec3 ochreBand = diffuseColor.rgb * vec3(1.18, 1.04, 0.92);
          vec3 calcBand = diffuseColor.rgb * vec3(1.26, 1.12, 0.98);

          vec3 banded = mix(darkShale, ochreBand, strataSharp);
          banded = mix(banded, calcBand, smoothstep(0.84, 0.96, strataFine) * 0.38);
          banded *= 0.84 + 0.18 * jointDark;

          // Subtle upward-facing scree dust accumulation on ledges (NaN-safe)
          vec3 faceCross = cross(dFdx(vMarsWorldPos), dFdy(vMarsWorldPos));
          vec3 faceN = faceCross / max(length(faceCross), 1e-6);
          float ledgeDust = smoothstep(0.45, 0.88, clamp(faceN.y, 0.0, 1.0));
          banded = mix(banded, banded * vec3(1.16, 0.98, 0.86), ledgeDust * 0.45);

          diffuseColor.rgb = banded;
        }
        `,
      );
  };
  material.needsUpdate = true;
}

/**
 * Injects upward-facing Martian rust silt dusting onto angular basalt rocks while
 * keeping steep wind-scoured faces dark charcoal-basalt.
 */
export function enhanceBasaltRockMaterial(material: THREE.MeshStandardMaterial): void {
  material.customProgramCacheKey = () => 'mars-basalt-dust-v1';
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${WORLD_POS_VERT_HEADER}`)
      .replace('#include <project_vertex>', `#include <project_vertex>\n${WORLD_POS_VERT_BODY}`);

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\nvarying vec3 vMarsWorldPos;\n${NOISE_GLSL_HELPERS}`,
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `
        #include <color_fragment>
        {
          vec3 faceCross = cross(dFdx(vMarsWorldPos), dFdy(vMarsWorldPos));
          vec3 faceN = faceCross / max(length(faceCross), 1e-6);
          float upMask = smoothstep(0.28, 0.82, clamp(faceN.y, 0.0, 1.0));
          float grain = marsNoise2(vMarsWorldPos.xz * 3.8 + vMarsWorldPos.y * 2.4);

          vec3 rawBasalt = diffuseColor.rgb * vec3(0.56, 0.48, 0.48);
          vec3 martianSilt = vec3(0.66, 0.36, 0.24) * (0.86 + 0.26 * grain);
          diffuseColor.rgb = mix(rawBasalt, martianSilt, upMask * (0.55 + 0.25 * grain));
        }
        `,
      );
  };
  material.needsUpdate = true;
}
