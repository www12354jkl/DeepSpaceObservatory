import { ringFlow } from './ringFlow';

const eclipse = /* glsl */ `
  uniform vec3 sun;
  // Scale into unit-sphere space before finding the closest point on the solar ray.
  float sunlight(vec3 point) {
    vec3 stretch = vec3(1., 1. / .9, 1.);
    vec3 ray = normalize(sun * stretch);
    vec3 v = point * stretch;
    float dist = length(v - ray * min(0., dot(ray, v)));
    return mix(.075, 1., smoothstep(.967, 1.033, dist));
  }
`;

export const iceCrystalVertex = ringFlow + /* glsl */ `
  uniform vec3 sun;
  uniform float clock;
  uniform float dive;
  uniform float corridorPhi;
  uniform bool compact;

  attribute float aThickness;
  attribute vec4 aOrbit;
  attribute vec4 aDrift;
  attribute vec4 aSpinAxis;
  attribute vec4 aScale;

  varying vec3 vSaturnPos;
  varying vec3 vViewPos;
  varying vec3 vNormalView;
  varying vec3 vNormalSaturn;
  varying vec3 vSunView;
  varying vec3 vLocalPos;
  varying float vThickness;
  varying float vFade;
  varying float vTier;
  varying float vWarmth;
  varying float vNdcX;

  vec3 rotAxis(vec3 v, vec3 k, float angle) {
    float c = cos(angle);
    float s = sin(angle);
    return v * c + cross(k, v) * s + k * dot(k, v) * (1.0 - c);
  }

  void main() {
    float r = aOrbit.x;
    float span = max(aOrbit.z, 0.001);
    float rate = orbitalRate(r) * aDrift.y;
    float u = fract(aOrbit.w + (rate * clock) / span);
    float theta = corridorPhi + aOrbit.y + u * span;

    // Micro orbital wave tightly hugging the grazing ring sheet.
    float altY = aDrift.x + 0.0005 * sin(theta * 2.0 + aSpinAxis.w * 6.2831853);
    vec3 center = vec3(r * cos(theta), altY, -r * sin(theta));

    // Apply anisotropic scale (refined slightly on compact mobile), base orientation, and stately tumble.
    mat3 baseRot = mat3(instanceMatrix);
    float mobileScale = compact ? 0.80 : 1.0;
    vec3 scaleVec = aScale.xyz * mobileScale;
    vec3 scaledPos = position * scaleVec;
    vec3 scaledNorm = normalize(normal / max(scaleVec, vec3(0.0001)));
    vec3 spinAxis = normalize(aSpinAxis.xyz);
    float tumble = clock * aDrift.z;
    vec3 localPos = rotAxis(baseRot * scaledPos, spinAxis, tumble);
    vec3 localNorm = normalize(rotAxis(baseRot * scaledNorm, spinAxis, tumble));

    // Proper right-handed rotation (det = +1) from co-moving orbital frame to Saturn local frame.
    float ct = cos(theta);
    float st = sin(theta);
    vec3 eR = vec3(ct, 0.0, -st);
    vec3 eB = vec3(st, 0.0, ct);
    vec3 saturnOffset = eR * localPos.x + vec3(0.0, localPos.y, 0.0) + eB * localPos.z;
    vec3 saturnNorm = normalize(eR * localNorm.x + vec3(0.0, localNorm.y, 0.0) + eB * localNorm.z);
    vec3 saturnPos = center + saturnOffset;

    float edgeFade = smoothstep(0.0, 0.11, u) * (1.0 - smoothstep(0.89, 1.0, u));
    float tierDive = mix(smoothstep(0.52, 0.92, dive), smoothstep(0.60, 0.98, dive), aDrift.w);
    vFade = edgeFade * tierDive;

    vec4 mvPos = modelViewMatrix * vec4(saturnPos, 1.0);
    vec4 clipPos = projectionMatrix * mvPos;

    vSaturnPos = saturnPos;
    vViewPos = mvPos.xyz;
    vNormalView = normalize(mat3(modelViewMatrix) * saturnNorm);
    vNormalSaturn = saturnNorm;
    vSunView = normalize(mat3(modelViewMatrix) * sun);
    // Per-instance seeded object-space coordinates for unique 3D internal frost veins & fractures.
    vLocalPos = position * 2.6 + vec3(aSpinAxis.w * 19.3, aScale.w * 13.7, aOrbit.w * 29.1);
    vThickness = aThickness;
    vTier = aDrift.w;
    vWarmth = aScale.w;
    vNdcX = clipPos.x / max(clipPos.w, 0.001);

    gl_Position = clipPos;
  }
`;

export const iceCrystalFragment = eclipse + /* glsl */ `
  uniform float screenHeight;
  uniform bool compact;

  varying vec3 vSaturnPos;
  varying vec3 vViewPos;
  varying vec3 vNormalView;
  varying vec3 vNormalSaturn;
  varying vec3 vSunView;
  varying vec3 vLocalPos;
  varying float vThickness;
  varying float vFade;
  varying float vTier;
  varying float vWarmth;
  varying float vNdcX;

  float hash31(vec3 p) {
    p = fract(p * vec3(0.1031, 0.1030, 0.0973));
    p += dot(p, p.yxz + 33.33);
    return fract((p.x + p.y) * p.z);
  }

  float vnoise3(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    vec3 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(
        mix(hash31(i + vec3(0.0, 0.0, 0.0)), hash31(i + vec3(1.0, 0.0, 0.0)), u.x),
        mix(hash31(i + vec3(0.0, 1.0, 0.0)), hash31(i + vec3(1.0, 1.0, 0.0)), u.x),
        u.y
      ),
      mix(
        mix(hash31(i + vec3(0.0, 0.0, 1.0)), hash31(i + vec3(1.0, 0.0, 1.0)), u.x),
        mix(hash31(i + vec3(0.0, 1.0, 1.0)), hash31(i + vec3(1.0, 1.0, 1.0)), u.x),
        u.y
      ),
      u.z
    );
  }

  // 2-octave ridged 3D crystalline fracture & internal frost vein field.
  float iceFracture(vec3 p) {
    float r1 = 1.0 - abs(vnoise3(p * 2.2) * 2.0 - 1.0);
    float r2 = 1.0 - abs(vnoise3(p * 5.1 + vec3(4.3, 2.7, 6.1)) * 2.0 - 1.0);
    return r1 * r1 * 0.60 + r2 * r2 * 0.40;
  }

  void main() {
    float screenY = gl_FragCoord.y / max(screenHeight, 1.0);
    // Stay strictly clear of the .readout gold divider (desktop ~0.194, mobile ~0.212) and chart baseline.
    float readoutStart = compact ? 0.232 : 0.215;
    float readoutEnd = compact ? 0.288 : 0.278;
    float readoutAlpha = smoothstep(readoutStart, readoutEnd, screenY);
    float chartGuard = 1.0 - smoothstep(0.350, 0.388, screenY);
    // Prevent awkward right/left viewport edge cropping on narrow mobile viewports.
    float edgeMargin = compact ? (1.0 - smoothstep(0.82, 0.95, abs(vNdcX))) : 1.0;

    float fade = vFade * readoutAlpha * chartGuard * edgeMargin;
    if (fade < 0.02) discard;

    // Base sharp cleavage normal blended subtly with shared smooth bevel normal.
    vec3 smoothN = normalize(vNormalView);
    vec3 sigmaX = dFdx(vViewPos);
    vec3 sigmaY = dFdy(vViewPos);
    vec3 rawFlat = cross(sigmaX, sigmaY);
    float flatLen = length(rawFlat);
    vec3 flatN = flatLen > 1e-7 ? rawFlat / flatLen : smoothN;
    if (dot(flatN, smoothN) < 0.0) flatN = -flatN;
    vec3 baseN = normalize(mix(flatN, smoothN, 0.14));

    // Procedural 3D internal frost veins + analytic screen-space micro-facet normal perturbation.
    float fracField = iceFracture(vLocalPos);
    float iceVeins = smoothstep(0.30, 0.88, fracField);
    float frostCrest = pow(smoothstep(0.46, 0.95, fracField), 2.2);

    vec3 r1 = cross(sigmaY, flatN);
    vec3 r2 = cross(flatN, sigmaX);
    float det = dot(sigmaX, r1);
    vec3 surfGrad = sign(det) * (dFdx(fracField) * r1 + dFdy(fracField) * r2);
    float bumpGain = 0.24 * smoothstep(1e-7, 2.5e-5, abs(det));
    vec3 N = abs(det) > 1e-7
      ? normalize(baseN - (bumpGain / max(abs(det), 1e-6)) * surfGrad)
      : baseN;

    vec3 V = normalize(-vViewPos);
    vec3 L = normalize(vSunView);
    vec3 nSaturn = normalize(vNormalSaturn);

    // Exact oblate Saturn eclipse shadow + smooth right-hemisphere shadow integration over Saturn's dark globe.
    float lit = sunlight(vSaturnPos);
    float viewHoriz = vViewPos.x / max(0.28, -vViewPos.z);
    float rightShadow = mix(1.0, 0.20, smoothstep(0.0, 0.34, viewHoriz));
    float ringRadius = length(vSaturnPos.xz);
    float ringGlow = mix(0.22, 1.0, smoothstep(1.28, 1.56, ringRadius));

    // Deep smoked-glass obsidian-indigo core (linear-space dark so cores never look chalky/beige).
    vec3 col = vec3(0.0024, 0.0034, 0.0064);

    // Subtle warm golden bounce from the sunlit B/A ring directly beneath.
    float underside = max(0.0, -nSaturn.y) * (0.10 + 0.06 * vTier) * lit * ringGlow * rightShadow;
    col += vec3(0.22, 0.12, 0.045) * underside;

    // Heavily restrained fracture-modulated diffuse (<= 0.18 linear) so interiors stay dark smoked glass.
    float ndotl = max(dot(N, L), 0.0);
    float diffuse = pow(ndotl, 1.5) * (0.42 + 0.58 * iceVeins);
    vec3 sunTint = mix(vec3(0.95, 0.78, 0.52), vec3(1.0, 0.88, 0.68), vWarmth);
    col += sunTint * diffuse * lit * rightShadow * (0.12 + 0.06 * vTier);

    // Tight razor-sharp backlit grazing Fresnel rim (pow 4.2): warm sunlit gold + glacial silver-blue counter-rim.
    float ndotv = clamp(abs(dot(N, V)), 0.0, 1.0);
    float fresnel = pow(1.0 - ndotv, 4.2);
    vec3 nRim = normalize(vec3(N.xy, N.z * 0.22));
    float rimAlign = smoothstep(-0.28, 0.66, dot(nRim, L));
    float rimLight = lit * mix(0.32, 1.0, rightShadow);

    vec3 warmRim = vec3(1.0, 0.85, 0.56) * (0.28 + 4.8 * rimAlign) * rimLight;
    vec3 coolRim = vec3(0.70, 0.88, 1.0) * (0.52 * (1.0 - 0.62 * rimAlign)) * (0.30 + 0.70 * lit);
    col += (warmRim + coolRim) * fresnel;

    // Focused backlit amber subsurface glow strictly along thin chipped crags & internal frost fractures.
    float backScatter = pow(clamp(dot(-V, L), 0.0, 1.0), 3.4);
    float thin = pow(1.0 - clamp(vThickness, 0.0, 1.0), 1.40);
    float sssEdge = (0.16 + 0.84 * pow(1.0 - ndotv, 2.0)) * (0.32 + 0.68 * iceVeins);
    col += vec3(1.0, 0.58, 0.20) * backScatter * thin * sssEdge * rimLight * (2.25 + 0.85 * vTier);

    // Delicate internal frost-fracture crest gleam near grazing angles (no flat Gouraud wash).
    col += vec3(1.0, 0.90, 0.68) * frostCrest * pow(1.0 - ndotv, 2.0) * (0.32 + 1.35 * rimAlign) * rimLight;

    // Pin-sharp micro-facet diamond specular glints catching the grazing sun on chipped ice ridges.
    vec3 H = normalize(L + V);
    float ndoth = max(dot(N, H), 0.0);
    float specPin = pow(ndoth, 68.0) * (3.4 + 2.6 * frostCrest);
    float specSpark = pow(ndoth, 20.0) * (0.22 + 0.52 * frostCrest);
    col += vec3(1.0, 0.97, 0.88) * (specPin + specSpark) * lit * mix(0.45, 1.0, rightShadow);

    // Translucent smoked-glass opacity: ~0.76 smoky obsidian core rising to 0.98 along glowing icy rims.
    float glassAlpha = mix(0.76, 0.98, clamp(fresnel * 1.4 + thin * 0.22 + specPin * 0.35, 0.0, 1.0));
    float alpha = clamp(fade * glassAlpha, 0.0, 1.0);
    gl_FragColor = vec4(col, alpha);
    #include <colorspace_fragment>
  }
`;

export const ringDustVertex = eclipse + ringFlow + /* glsl */ `
  uniform float clock;
  uniform float dive;
  uniform float screenHeight;
  uniform float corridorPhi;

  attribute vec4 aDust;

  varying float vAlpha;
  varying float vGlint;
  varying float vCool;

  void main() {
    float r = position.x;
    float span = max(position.z, 0.001);
    float rate = orbitalRate(r) * (0.94 + 0.12 * aDust.z);
    float u = fract(aDust.x + (rate * clock) / span);
    float theta = corridorPhi + position.y + u * span;

    float altY = aDust.y + 0.0005 * sin(theta * 4.0 + aDust.w * 6.2831853);
    vec3 pt = vec3(r * cos(theta), altY, -r * sin(theta));
    vec4 mv = modelViewMatrix * vec4(pt, 1.0);

    vec3 lightView = normalize(mat3(modelViewMatrix) * sun);
    float viewAlign = dot(normalize(-mv.xyz), lightView);
    float phase = aDust.w * 173.13;
    float pulse = 0.5 + 0.5 * sin(clock * (1.05 + 1.85 * aDust.z) + phase + viewAlign * 4.6);
    float glint = pow(pulse, 26.0);

    float lit = sunlight(pt);
    float viewHoriz = mv.x / max(0.28, -mv.z);
    float rightShadow = mix(1.0, 0.38, smoothstep(0.05, 0.38, viewHoriz));
    float edgeFade = smoothstep(0.0, 0.10, u) * (1.0 - smoothstep(0.90, 1.0, u));
    float diveFade = smoothstep(0.48, 0.94, dive);
    float depthFade = smoothstep(0.18, 0.65, -mv.z) * (1.0 - smoothstep(2.45, 3.15, -mv.z));

    vGlint = glint;
    vCool = fract(aDust.w * 37.7);
    vAlpha = (0.15 + 0.19 * aDust.z + 1.40 * glint) * lit * rightShadow * edgeFade * diveFade * depthFade;

    float distScale = clamp(1.42 / max(0.32, -mv.z), 0.50, 2.25);
    float dprScale = clamp(screenHeight / 900.0, 0.82, 2.20);
    gl_PointSize = (1.35 + 1.65 * aDust.z + 3.45 * glint) * distScale * dprScale;
    gl_Position = projectionMatrix * mv;
  }
`;

export const ringDustFragment = /* glsl */ `
  uniform float screenHeight;
  uniform bool compact;

  varying float vAlpha;
  varying float vGlint;
  varying float vCool;

  void main() {
    float screenY = gl_FragCoord.y / max(screenHeight, 1.0);
    float readoutFade = smoothstep(compact ? 0.225 : 0.205, compact ? 0.280 : 0.265, screenY);
    float chartGuard = 1.0 - smoothstep(0.345, 0.388, screenY);
    float mask = vAlpha * readoutFade * chartGuard;
    if (mask < 0.004) discard;

    vec2 p = gl_PointCoord - 0.5;
    float d = length(p);
    if (d > 0.5) discard;

    float core = exp(-d * d * 20.0);
    float spike = (
      exp(-abs(p.x) * 24.0) * exp(-p.y * p.y * 13.0) +
      exp(-abs(p.y) * 24.0) * exp(-p.x * p.x * 13.0)
    ) * (0.20 + 0.80 * vGlint);
    float shape = core * 0.88 + spike * 0.68;

    vec3 warm = mix(vec3(1.0, 0.82, 0.52), vec3(1.0, 0.97, 0.90), vGlint * 0.82);
    vec3 col = mix(warm, vec3(0.68, 0.86, 1.0), vCool * 0.22 * (1.0 - vGlint));

    float energy = shape * mask;
    gl_FragColor = vec4(col * energy, energy);
    #include <colorspace_fragment>
  }
`;
