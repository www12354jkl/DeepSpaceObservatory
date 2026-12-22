// Pure-code real-time GLSL cosmic nebula inspired by JWST / Carina Nebula deep-space imaging.
// Zero image textures; GLSL ES 1.00 safe (no uint / bitwise ops) so it compiles cleanly in WebGL1/2.

export const PROCEDURAL_NEBULA_VERTEX = /* glsl */ `
  varying vec2 screen;
  varying vec3 sunrise;
  uniform vec3 earth;
  uniform vec2 cursor;
  uniform float clock;
  uniform float uStandalone;

  void main() {
    screen = uv;
    // Tangent to the unit Earth in camera space. Offset the disc slightly across
    // the limb so depth testing reveals it gradually in the Observatory scene.
    vec3 center = (viewMatrix * vec4(earth, 1.0)).xyz;
    float distanceToEarth = max(0.001, length(center));
    vec3 axis = center / distanceToEarth;
    vec3 bearing = normalize(vec3(-0.79, 0.61, 0.0));
    vec3 tangent = bearing - axis * dot(bearing, axis);
    float tangentLen = length(tangent);
    vec3 outward = tangentLen > 0.0001 ? tangent / tangentLen : vec3(0.0, 1.0, 0.0);
    float rise = 0.005 + 0.014 * sin(clock * 0.095) + cursor.x * 0.018;
    vec3 ray = axis * sqrt(max(0.001, distanceToEarth * distanceToEarth - 1.0)) + outward * (1.0 + rise);
    vec4 clip = projectionMatrix * vec4(ray, 1.0);
    float visibility = (1.0 - smoothstep(3.0, 6.0, distanceToEarth))
      * smoothstep(-0.02, 0.01, rise)
      * (1.0 - uStandalone);
    sunrise = vec3(0.5 + 0.5 * clip.xy / max(0.01, clip.w), visibility);
    gl_Position = vec4(position.xy, 1.0, 1.0);
  }
`;

export const OBSERVATORY_OVERLAYS = /* glsl */ `
  // Subtle Observatory solar-system overlays (gated off inside Nebula Lab).
  vec3 observatoryOverlays(vec2 uv, vec3 baseLight) {
    vec3 col = baseLight;
    float mask = 1.0 - uStandalone;
    if (mask <= 0.001) return col;

    // Earth sunrise limb flare.
    vec2 disc = (uv - sunrise.xy) * vec2(aspect, 1.0);
    float r = length(disc);
    float glint = exp(-abs(disc.y) * 900.0 - abs(disc.x) * 17.0);
    col += sunrise.z * (
      vec3(1.0, 0.56, 0.21) * (0.85 * exp(-r * 34.0) + 0.52 * glint)
      + vec3(1.0, 0.89, 0.67) * 1.6 * exp(-r * 150.0)
    );

    // Distant spiral galaxy anchored in upper-left deep space.
    vec2 q = (uv - vec2(0.33 - pan * 0.045, 0.854) - cursor * 0.003) * vec2(aspect, 1.0);
    if (length(q) < 0.065) {
      q = mat2(0.88, -0.48, 0.48, 0.88) * q;
      q.y *= 3.1;
      float dist = length(q) * 20.0;
      float phase = atan(q.y, q.x + 0.00001) * 2.0 - log(0.1 + dist) * 8.0 - clock * 0.054;
      float arms = pow(0.5 + 0.5 * cos(phase + 0.27 * sin(q.x * 900.0)), 3.0);
      col += mask * (
        vec3(0.43, 0.47, 0.86) * (0.17 + 0.45 * arms) * exp(-dist * 2.6)
        + vec3(1.0, 0.73, 0.56) * 0.85 * exp(-dist * 9.0)
      ) * (1.0 - smoothstep(0.7, 1.25, dist));
    }
    return col;
  }
`;

export const PROCEDURAL_NEBULA_FRAGMENT = /* glsl */ `
  precision highp float;

  varying vec2 screen;
  varying vec3 sunrise;

  uniform float clock;
  uniform float aspect;
  uniform float pan;
  uniform float surge;
  uniform vec2 cursor;
  uniform vec4 tint; // [mars, uranus, moon, saturn]
  uniform float uStandalone;
  uniform float uTurbulence;
  uniform float uDust;
  uniform float uRim;
  uniform float uSurgeWave;
  uniform float uExposure;
  uniform float uDetail;
  uniform vec2 uCursorVel;
  uniform float uNebulaTime;

  const mat2 OCTAVE_ROT = mat2(0.80, -0.60, 0.60, 0.80);

  // Trig-free Dave Hoskins scalar hash (fast, zero GPU precision banding).
  float square(float x) { return x * x; }

  float hash21(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  vec2 hash22(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.xx + p3.yz) * p3.zy);
  }

  // Fast smooth quintic value noise [0, 1] — ~3x faster than normalized gradient noise,
  // enabling 7–8 octaves of crisp single-pixel astrophotographic filament texture.
  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);

    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));

    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  // High-persistence fBM with rotated octaves & gentle non-folding fractal drift.
  float fbm(vec2 p, int octaves, vec2 drift) {
    float sum = 0.0;
    float amp = 0.50;
    float norm = 0.0;
    for (int i = 0; i < 8; i++) {
      if (i >= octaves) break;
      float n = vnoise(p + drift * float(i + 1) * 0.22);
      sum += amp * n;
      norm += amp;
      p = OCTAVE_ROT * p * 2.07 + vec2(19.31, 13.73) + vec2(n - 0.5, 0.5 - n) * 0.18;
      amp *= 0.55;
    }
    return sum / max(norm, 0.0001);
  }

  // Soft puffy billowed cumulus fBM (creates authentic cauliflower cosmic cloud heads).
  float billowFbm(vec2 p, int octaves, vec2 drift) {
    float sum = 0.0;
    float amp = 0.52;
    float norm = 0.0;
    float weight = 1.0;
    for (int i = 0; i < 8; i++) {
      if (i >= octaves) break;
      float n = vnoise(p + drift * float(i + 1) * 0.19);
      float puff = 1.0 - abs(2.0 * n - 1.0);
      puff = puff * puff * (0.45 + 0.55 * weight);
      weight = clamp(0.35 + puff * 0.95, 0.25, 1.0);
      sum += amp * puff;
      norm += amp;
      p = OCTAVE_ROT * p * 2.11 + vec2(7.83, 27.19);
      amp *= 0.57;
    }
    return sum / max(norm, 0.0001);
  }

  // Sharp ridged multifractal for razor-crisp ionization shock fronts & wispy filaments.
  float ridgedFbm(vec2 p, int octaves, vec2 drift, float sharpness) {
    float sum = 0.0;
    float amp = 0.54;
    float norm = 0.0;
    float weight = 1.0;
    for (int i = 0; i < 8; i++) {
      if (i >= octaves) break;
      float n = vnoise(p + drift * float(i + 1) * 0.21);
      float r = 1.0 - abs(2.0 * n - 1.0);
      r = pow(max(r, 0.0), sharpness);
      r *= weight;
      weight = clamp(r * 1.85, 0.18, 1.0);
      sum += amp * r;
      norm += amp;
      p = OCTAVE_ROT * p * 2.09 + vec2(23.17, 5.41);
      amp *= 0.56;
    }
    return sum / max(norm, 0.0001);
  }

  // Organic S-curve sweeping diagonally from lower-left to upper-right.
  float canyonCenter(float along) {
    return 0.135 * sin(along * 2.55 - 0.42)
         + 0.055 * sin(along * 5.20 + 1.08)
         - 0.025 * cos(along * 1.35 + 0.50)
         - 0.020;
  }

  // Porous multi-scale molecular dust heightfield — zero hard plastic edges!
  // Returns density in [0, 1] with natural jagged overhangs, bays, and detached cloudlets.
  float dustDensity(
    vec2 p,
    vec2 softWarp,
    vec2 basisT,
    vec2 basisN,
    float turb,
    vec2 drift,
    float billowPhase,
    float billowAmp,
    int octs
  ) {
    float along = dot(p, basisT);
    float across = dot(p, basisN);
    float d = across - canyonCenter(along);

    // Sculpt asymmetric fjord bays & bold overhanging Carina pillars along the spine.
    float bay1 = exp(-square((along + 0.46) * 3.5)) * 0.135;
    float bay2 = exp(-square((along - 0.09) * 3.6)) * 0.165;
    float bay3 = exp(-square((along - 0.62) * 3.4)) * 0.115;
    float spire1 = exp(-square((along + 0.18) * 6.2)) * 0.185;
    float spire2 = exp(-square((along - 0.36) * 4.8)) * 0.155;
    float spire3 = exp(-square((along + 0.68) * 5.5)) * 0.120;
    float sculpted = bay1 + bay2 + bay3 - spire1 - spire2 - spire3;

    // Gentle non-folding warp preserves natural cloud fluff without marbled rings.
    // Only exposed ridges erode. Propagate small ripples in the +along direction.
    float exposed = 1.0 - smoothstep(0.02, 0.25, abs(d + sculpted));
    float billowBreath = exposed * billowAmp * sin(along * 24.0 + across * 4.0 - billowPhase);
    vec2 sp = vec2(along * 2.95, across * 2.45) + softWarp * (0.48 + 0.36 * turb);
    float macroCloud = fbm(sp * 1.15, octs, drift * 0.85);
    float cauliflower = billowFbm(sp * 2.35 + vec2(3.7, -2.1) + drift * 0.28, octs, -drift * 1.05);

    // Distance profile rises from cavity (d > 0) into thick molecular cliff (d < 0),
    // then dissolves organically into pitch-black outer space (d < -0.45).
    float edgeWarp = (macroCloud - 0.5) * 0.44 + (cauliflower - 0.48) * 0.21 + billowBreath;
    float front = (1.0 - smoothstep(-0.14, 0.24, d + sculpted + edgeWarp));
    float back = smoothstep(-0.66, -0.10, d + (macroCloud - 0.5) * 0.34);
    float env = front * back;

    // Blend macro cloud masses with high-frequency porous cauliflower edges so cliffs feather naturally.
    float tex = mix(macroCloud, cauliflower, 0.58);
    float raw = env * (0.46 + 1.08 * tex);
    return smoothstep(0.18, 0.88, raw);
  }

  // ACES filmic tone curve (rich saturated jewel midtones, controlled highlights, true black void).
  vec3 acesFilm(vec3 x) {
    const float a = 2.51;
    const float b = 0.03;
    const float c = 2.43;
    const float d = 0.59;
    const float e = 0.14;
    return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
  }

  ${OBSERVATORY_OVERLAYS}

  void main() {
    float det = clamp(uDetail, 0.0, 1.0);
    float turb = clamp(uTurbulence, 0.2, 2.2);
    float dustAmt = max(0.0, uDust);
    float rimAmt = max(0.0, uRim);
    float surgeAmp = clamp(uSurgeWave, 0.0, 2.0);
    float warp = 0.10 * clamp(surge, 0.0, 1.5);

    // Aspect-preserving isotropic coordinate frame (true round vortices on every screen).
    vec2 pBase = (screen - 0.5) * vec2(aspect, 1.0);
    float portraitScale = mix(1.20, 1.0, smoothstep(0.52, 1.22, aspect));
    pBase *= portraitScale;

    float slopeX = mix(0.92, 1.28, smoothstep(0.55, 1.35, aspect));
    vec2 basisT = normalize(vec2(slopeX, 1.0));
    vec2 basisN = vec2(-basisT.y, basisT.x);

    // The ridge is anchored to the sky. Only the foreground has appreciable parallax.
    float flowT = uNebulaTime;
    float earthW = clamp(1.0 - tint.x - tint.y - tint.z - tint.w, 0.0, 1.0);
    vec2 pFar  = pBase * 0.94 - cursor * 0.001 + vec2(0.004 * pan, 0.0);
    vec2 pMid  = pBase - cursor * 0.004 + vec2(0.014 * pan, 0.0);
    vec2 pNear = pBase * (1.06 - 0.095 * warp) - cursor * 0.012 + vec2(0.032 * pan, 0.0);

    // Generous early-out in pure #000000 upper-left & lower-right corners.
    float coarseAlong = dot(pMid, basisT);
    float coarseAcross = dot(pMid, basisN);
    float coarseDist = coarseAcross - (canyonCenter(coarseAlong));
    float cornerBand = (1.0 - smoothstep(0.42, 0.76, abs(coarseDist)));

    vec3 light = vec3(0.0);
    float dustAlpha = 0.0;

    if (cornerBand > 0.002) {
      int octWarp  = det >= 0.72 ? 4 : 3;
      int octHero  = det >= 0.85 ? 8 : (det >= 0.55 ? 6 : 5);
      int octMid   = det >= 0.80 ? 7 : (det >= 0.50 ? 5 : 4);
      int octDeriv = det >= 0.75 ? 5 : (det >= 0.45 ? 4 : 3);

      // Fixed low-frequency domains keep the same identifiable dust pillars.
      vec2 driftA = vec2(0.24, 0.0);
      vec2 driftB = vec2(0.0, -0.28);
      vec2 driftMid = vec2(0.0, 0.26);
      vec2 wp = pMid * 2.35;
      vec2 q = vec2(
        fbm(wp + driftA * 0.95, octWarp, driftA * 0.65),
        fbm(wp + vec2(5.2, 1.3) + driftB * 0.95, octWarp, -driftB * 0.65)
      ) - 0.5;

      vec2 qRot = q + 0.26 * vec2(-q.y, q.x);
      vec2 r = vec2(
        fbm(wp * 1.12 + (1.18 * turb * (1.0 + warp * 0.32)) * qRot + vec2(1.7, 9.2) - driftB * 0.85, octWarp, driftMid * 0.65),
        fbm(wp * 1.12 + (1.18 * turb * (1.0 + warp * 0.32)) * qRot + vec2(8.3, 2.8) + driftA * 0.85, octWarp, -driftMid * 0.65)
      ) - 0.5;

      vec2 softWarp = q * 0.34 + r * (0.42 * turb);

      // ---- Far Depth Plane: Rich Ionized Emission Cavity with Stellar-Wind Undercurrent ----
      float alongFar = dot(pFar, basisT);
      float acrossFar = dot(pFar, basisN);
      float dFar = acrossFar - (canyonCenter(alongFar)) - (softWarp.y * 0.24 + softWarp.x * 0.10);

      // Distant diffuse gas barely shifts. The ionised skin moves along the ridge.
      vec2 farFlow = basisT * (flowT * 0.002);
      vec2 farCoord = pFar * 3.15 + softWarp * 0.72;
      float farBillow = fbm(farCoord - farFlow * 0.45, octMid, driftA * 0.60);
      float farPuff = billowFbm(farCoord * 1.65 - vec2(4.1, 2.9) - farFlow * 0.85, octHero, -driftB * 0.72);
      float farShock = ridgedFbm(farCoord * 2.10 + vec2(2.7, -5.3) - farFlow * 1.2, octHero, driftB * 0.68, 2.35);

      // Tight canyon spine keeps glowing core narrow & dramatic, never a wide white wash.
      float spine = exp(-square(dFar * 5.2));
      float broadHaze = exp(-square((dFar + 0.04) * 2.25)) * (1.0 - smoothstep(0.04, 0.58, abs(dFar)));

      // Backlighting is steady. Changing optical depth modulates visibility.
      float pockA = exp(-square((alongFar + 0.44) * 3.8) - square((dFar - 0.02) * 8.5));
      float pockB = exp(-square((alongFar - 0.06) * 4.2) - square((dFar - 0.03) * 8.8));
      float pockC = exp(-square((alongFar - 0.54) * 3.5) - square((dFar - 0.01) * 8.0));
      float hotspots = pockA * 0.78 + pockB * 1.05 + pockC * 0.72;

      // ---- Mid Depth Plane: Textured Molecular Dust Pillars + Beer-Lambert ----
      float alongMid = coarseAlong;
      float dMid = coarseDist;

      // A short flash illuminates successive dust sheets around a localized source.
      // Vary the source and onset while the envelope is zero between events.
      float epoch = floor(flowT / 106.0);
      float seed = hash21(vec2(epoch, 19.7));
      float age = (mod(flowT, 106.0) - 23.0 - 42.0 * seed) / 15.0;
      float source = seed < 0.5 ? -0.44 : 0.06;
      vec2 offset = vec2(alongMid - source, dMid - 0.03);
      float path = length(offset) + softWarp.y * 0.095;
      float waveDist = (path - age * 0.39) / 0.068;
      float envelope = smoothstep(0.0, 0.16, age) * (1.0 - smoothstep(0.54, 1.0, age));
      float surgeWave = exp(-waveDist * waveDist) * envelope * surgeAmp * farPuff;

      float cavity = spine * (0.28 + 0.78 * farPuff) * (0.58 + 0.65 * farShock) * (1.0 + 0.12 * surgeWave + 0.16 * warp)
                   + broadHaze * 0.24 * farBillow * (0.60 + 0.50 * farPuff)
                   + hotspots * (0.28 + 0.72 * farPuff);
      float backMist = broadHaze * smoothstep(0.18, 0.85, farBillow) * (0.50 + 0.50 * farPuff);

      // Light direction points from the dust cliffs toward the bright ionized canyon (+N).
      vec2 corePull = basisN * 0.90 + basisT * (
        0.22 * sin((alongMid + 0.44) * -3.6) * exp(-abs(alongMid + 0.44) * 1.6)
        + 0.28 * sin((alongMid - 0.06) * -3.2) * exp(-abs(alongMid - 0.06) * 1.5)
        + 0.18 * sin((alongMid - 0.54) * -3.6) * exp(-abs(alongMid - 0.54) * 1.6)
      );
      vec2 lightDir = normalize(corePull);

      float billowPhase = flowT * 0.045;
      float billowAmp = 0.006;
      float dust = dustDensity(pMid, softWarp, basisT, basisN, turb, driftMid, billowPhase, billowAmp, octHero);
      // One crisp near-edge offset + one wider subsurface scattering offset (fast, zero halo bloat).
      float dustNear = dustDensity(pMid + lightDir * 0.014, softWarp, basisT, basisN, turb, driftMid, billowPhase, billowAmp, octDeriv);
      float dustWide = dustDensity(pMid + lightDir * 0.052, softWarp, basisT, basisN, turb, driftMid, billowPhase, billowAmp, max(2, octDeriv - 1));

      // Beer-Lambert optical absorption eclipses bright cavity behind dense dust cliffs.
      float opticalDepth = dust * (2.0 + 2.5 * dustAmt);
      float transmittance = exp(-opticalDepth);

      // Directional cliff slope facing the starlight -> razor-crisp glowing ionization rims!
      float sharpSlope = max(dust - dustNear, 0.0);
      float wideSlope = max(dust - dustWide, 0.0);
      float crestGate = smoothstep(0.08, 0.48, dust) * exp(-max(dustNear - 0.06, 0.0) * 4.2);

      // High-frequency dust grain texture inside BOTH the sunlit rims AND shadowed cliff face!
      vec2 grainUv = pMid * 8.5 + softWarp * 1.2;
      grainUv -= (basisT + 0.32 * basisN) * (flowT * 0.009);
      float cliffTex = billowFbm(grainUv, octMid, driftB * 0.78);
      float fineCrest = ridgedFbm(grainUv * 1.35 - vec2(1.9, 4.7), octMid, -driftMid * 0.85, 2.5);

      float rimWaveGain = (1.0 + 0.32 * surgeWave) * (1.0 + warp * 0.45);
      float sssWaveGain = (1.0 + 0.26 * surgeWave) * (1.0 + warp * 0.25);
      float rimLightMask = (0.34 + 0.85 * spine + 0.82 * hotspots + 0.25 * broadHaze)
                         * smoothstep(-0.46, 0.08, dMid + (farBillow - 0.5) * 0.16);
      float rimCrisp = pow(clamp(sharpSlope * 4.2, 0.0, 1.0), 1.45) * crestGate;
      float rimSss = pow(clamp(wideSlope * 1.65, 0.0, 1.0), 1.25) * smoothstep(0.10, 0.72, dust);
      float rim = (rimCrisp * (0.85 + 0.95 * fineCrest) * rimWaveGain
                 + rimSss * 0.42 * (0.45 + 0.65 * cliffTex) * sssWaveGain)
                * rimLightMask * rimAmt;

      // Terraced fractal ridges catching faint secondary bounce down inside the dark cliff wall!
      float terrace = smoothstep(0.02, 0.18, sharpSlope) * (1.0 - crestGate)
                    * smoothstep(0.28, 0.95, dust) * (0.42 + 0.78 * fineCrest)
                    * smoothstep(-0.56, -0.02, dMid);

      // ---- Near Depth Plane: Delicate Gossamer Outer Smoke Wisps (outward drift + cursor brush) ----
      float alongNear = dot(pNear, basisT);
      float dNear = dot(pNear, basisN) - (canyonCenter(alongNear)) - softWarp.y * 0.22;
      // Soft wispy ionized shells drifting gently off the outer ridge & lower flank.
      float wispEnv = exp(-square((dNear - 0.14) * 3.1)) * smoothstep(-0.14, 0.06, dNear)
                    + 0.45 * exp(-square((dNear + 0.22) * 3.3)) * smoothstep(-0.54, -0.14, dNear);

      // Smooth dipole wake when desktop cursor brushes across foreground wisps (zero effect on mid/far planes).
      vec2 pCursor = cursor * vec2(aspect * 0.5, 0.5) * portraitScale;
      vec2 pCursorNear = pCursor * (1.06 - 0.095 * warp) - cursor * 0.012 + vec2(0.032 * pan, 0.0);
      vec2 toCursor = pNear - pCursorNear;
      float cursorDist = length(toCursor);
      float cursorMask = exp(-(cursorDist * cursorDist) / (0.34 * 0.34));
      float cSpeed = length(uCursorVel);
      vec2 cVelClamped = cSpeed > 1.6 ? uCursorVel * (1.6 / cSpeed) : uCursorVel;
      float cSpeedClamped = min(cSpeed, 1.6);
      vec2 tangentWake = vec2(-toCursor.y, toCursor.x)
                       * ((toCursor.x * cVelClamped.y - toCursor.y * cVelClamped.x) / max(cursorDist * cursorDist + 0.02, 0.02));
      vec2 cursorOffset = (cVelClamped * 0.035 + tangentWake * 0.015) * cursorMask;
      float cursorGlow = clamp(cursorMask * cSpeedClamped * 0.0625, 0.0, 0.10);

      // Advect all octaves together. Dense cores stay put as wisps peel off.
      vec2 nearFlow = (basisT + basisN * 0.38) * (flowT * 0.020);
      vec2 nearCoord = pNear * 3.85 + vec2(r.x, -r.y) * (0.85 * turb) - cursorOffset;
      float wispFilament = ridgedFbm(nearCoord + vec2(-2.4, 6.1) - nearFlow, octHero, vec2(0.0), 2.55);
      float wispVeil = fbm(nearCoord * 0.62 + vec2(4.2, -1.7) - nearFlow * 0.62, octMid, driftB * 0.85);
      float wisps = wispEnv * pow(max(wispFilament, 0.0), 1.65) * smoothstep(0.22, 0.80, wispVeil)
                  * (0.45 + 0.65 * transmittance) * (1.0 + warp * 0.24);

      // Subtle embedded newborn stars strictly inside the brightest ionized cavity pockets.
      vec2 starGrid = pFar * 130.0 + vec2(7.3, -11.9);
      vec2 sId = floor(starGrid);
      vec2 sUv = fract(starGrid) - 0.5;
      float sRand = hash21(sId);
      float protoStars = 0.0;
      if (sRand > 0.988) {
        vec2 j = (hash22(sId + 3.1) - 0.5) * 0.62;
        float dStar = length(sUv - j);
        float twinkle = 0.8 + 0.2 * surgeWave;
        protoStars = exp(-dStar * dStar * 190.0) * twinkle * transmittance * smoothstep(0.22, 0.95, cavity + hotspots);
      }

      // ---- 5-Planet Museum-Grade Palette Harmony ----
      // Default: Earth (JWST deep-space sapphire, electric cobalt, velvety charcoal-indigo, cold cyan-teal wisps)
      vec3 cDustDark  = vec3(0.018, 0.022, 0.056);
      vec3 cDustShelf = vec3(0.072, 0.096, 0.250);
      vec3 cMist      = vec3(0.058, 0.120, 0.320);
      vec3 cMid       = vec3(0.070, 0.245, 0.590);
      vec3 cCore      = vec3(0.180, 0.495, 0.940);
      vec3 cRim       = vec3(0.490, 0.810, 1.000);
      vec3 cHot       = vec3(0.920, 0.968, 1.000);
      vec3 cWisp      = vec3(0.065, 0.435, 0.555);

      // tint.x -> Mars: dusty ochre-terracotta clouds & warm burnt-amber backlit ridges
      if (tint.x > 0.001) {
        float m = clamp(tint.x, 0.0, 1.0);
        cDustDark  = mix(cDustDark,  vec3(0.032, 0.016, 0.013), m);
        cDustShelf = mix(cDustShelf, vec3(0.175, 0.068, 0.042), m);
        cMist      = mix(cMist,      vec3(0.205, 0.082, 0.048), m);
        cMid       = mix(cMid,       vec3(0.465, 0.178, 0.086), m);
        cCore      = mix(cCore,      vec3(0.795, 0.355, 0.135), m);
        cRim       = mix(cRim,       vec3(1.000, 0.655, 0.320), m);
        cHot       = mix(cHot,       vec3(1.000, 0.905, 0.745), m);
        cWisp      = mix(cWisp,      vec3(0.365, 0.165, 0.118), m);
      }
      // tint.y -> Uranus: crisp glacial aquamarine & frost-cyan ice filaments
      if (tint.y > 0.001) {
        float u = clamp(tint.y, 0.0, 1.0);
        cDustDark  = mix(cDustDark,  vec3(0.009, 0.025, 0.038), u);
        cDustShelf = mix(cDustShelf, vec3(0.028, 0.138, 0.188), u);
        cMist      = mix(cMist,      vec3(0.028, 0.165, 0.220), u);
        cMid       = mix(cMid,       vec3(0.055, 0.365, 0.455), u);
        cCore      = mix(cCore,      vec3(0.155, 0.665, 0.775), u);
        cRim       = mix(cRim,       vec3(0.540, 0.920, 0.980), u);
        cHot       = mix(cHot,       vec3(0.900, 0.985, 1.000), u);
        cWisp      = mix(cWisp,      vec3(0.110, 0.545, 0.615), u);
      }
      // tint.z -> Moon: restrained cool moonlit silver-white nebula mist
      if (tint.z > 0.001) {
        float l = clamp(tint.z, 0.0, 1.0);
        cDustDark  = mix(cDustDark,  vec3(0.020, 0.024, 0.034), l);
        cDustShelf = mix(cDustShelf, vec3(0.105, 0.118, 0.155), l);
        cMist      = mix(cMist,      vec3(0.115, 0.130, 0.172), l);
        cMid       = mix(cMid,       vec3(0.245, 0.278, 0.348), l);
        cCore      = mix(cCore,      vec3(0.495, 0.550, 0.648), l);
        cRim       = mix(cRim,       vec3(0.790, 0.850, 0.940), l);
        cHot       = mix(cHot,       vec3(0.940, 0.962, 0.995), l);
        cWisp      = mix(cWisp,      vec3(0.310, 0.360, 0.455), l);
      }
      // tint.w -> Saturn: smoky obsidian dust pillars with warm liquid champagne-gold cliff rims
      if (tint.w > 0.001) {
        float s = clamp(tint.w, 0.0, 1.0);
        cDustDark  = mix(cDustDark,  vec3(0.013, 0.014, 0.020), s);
        cDustShelf = mix(cDustShelf, vec3(0.072, 0.068, 0.095), s);
        cMist      = mix(cMist,      vec3(0.075, 0.074, 0.105), s);
        cMid       = mix(cMid,       vec3(0.235, 0.172, 0.105), s);
        cCore      = mix(cCore,      vec3(0.625, 0.425, 0.205), s);
        cRim       = mix(cRim,       vec3(1.000, 0.775, 0.415), s);
        cHot       = mix(cHot,       vec3(1.000, 0.928, 0.765), s);
        cWisp      = mix(cWisp,      vec3(0.275, 0.220, 0.155), s);
      }

      // Restrained cosmic indigo-violet depth inside Earth's recessed dust shelves & mist (non-neon).
      vec3 dustDarkCol  = mix(cDustDark,  vec3(0.036, 0.026, 0.082), 0.42 * earthW * smoothstep(0.10, 0.80, dust));
      vec3 dustShelfCol = mix(cDustShelf, vec3(0.155, 0.086, 0.315), 0.56 * earthW * smoothstep(0.16, 0.85, cliffTex));
      vec3 backMistCol  = mix(cMist,      vec3(0.145, 0.088, 0.320), 0.42 * earthW * smoothstep(0.20, 0.85, farPuff));

      // ---- Balanced Radiance Composition (HDR -> ACES Filmic, Zero Blown-Out White Slabs!) ----
      vec3 cavityCol = backMistCol * backMist * 0.88
                     + mix(cMid, cCore, smoothstep(0.25, 1.15, cavity)) * cavity * 0.64
                     + cHot * pow(max(hotspots * farPuff, 0.0), 2.15) * 0.55;

      // Textured dark molecular dust clouds with lifted velvety bounce (~+12–15%) & fractal shelves.
      float dustShade = smoothstep(0.14, 0.88, cliffTex) * 0.68 + 0.32 * rimSss;
      vec3 dustBodyCol = mix(dustDarkCol, dustShelfCol, 0.26 + 0.66 * dustShade) * (0.62 + 0.62 * dust)
                       + mix(dustShelfCol, cMid, 0.32) * terrace * 0.58;

      vec3 bodyCol = cavityCol * transmittance
                   + dustBodyCol * (1.0 - transmittance) * smoothstep(0.06, 0.42, dust);

      // Razor-crisp glowing ionization rim hugging every fractal dust peak.
      vec3 rimCol = mix(cRim, cHot, smoothstep(0.45, 1.25, rim));
      bodyCol += rimCol * rim * 0.72;

      // Gossamer translucent cyan-teal outer smoke filaments + subtle cursor wake + newborn protostars.
      bodyCol += cWisp * wisps * 0.78;
      bodyCol += mix(cWisp, cRim, 0.5) * cursorGlow * (0.30 + 0.70 * wispFilament);
      bodyCol += cHot * protoStars * 0.95;

      // Clean diagonal outer void fade ensures true #000000 in upper-left & lower-right corners.
      float voidMask = cornerBand * (1.0 - smoothstep(0.30, 0.68, abs(dMid)));
      vec3 hdr = bodyCol * voidMask * (0.98 * uExposure);
      light = acesFilm(hdr);
      dustAlpha = (1.0 - transmittance) * smoothstep(0.18, 0.72, dust) * voidMask * 0.74;
    }

    // Match NebulaSky title-readability darkening when inside the real Observatory (uStandalone < 0.5).
    float shade = smoothstep(0.18, 0.51, screen.x + 0.33 * abs(screen.y - 0.55));
    float obsGain = mix(0.28, 0.82, shade) * mix(0.64, 1.0, smoothstep(0.55, 1.2, aspect));
    obsGain *= 0.16 + 0.84 * smoothstep(0.08, 0.34, screen.y);
    obsGain *= 1.0 - 0.46 * smoothstep(0.84, 0.99, screen.y);
    obsGain *= 1.0 - 0.60 * (1.0 - smoothstep(0.58, 1.0, aspect))
             * (1.0 - smoothstep(0.06, 0.24, abs(screen.y - 0.36)));
    float gain = mix(obsGain, 1.0, uStandalone);

    // Moon orbit keeps a serene, softened lunar mist (fuller in standalone Lab, muted in Observatory).
    float moonDim = mix(1.0 - 0.62 * tint.z, 1.0 - 0.16 * tint.z, uStandalone);
    light *= gain * moonDim;

    // Optional Earth sunrise limb flare & distant spiral galaxy (Observatory only).
    light = observatoryOverlays(screen, light);

    // Preserve NebulaSky alpha convention while letting dense dust pillars gently dim canvas stars behind them.
    float intensity = max(max(light.r, light.g), light.b);
    float alpha = clamp(max(intensity, dustAlpha * gain * moonDim), 0.0, 1.0);
    gl_FragColor = vec4(light / max(0.001, alpha), alpha);
  }
`;
