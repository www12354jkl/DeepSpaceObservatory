// Pure-code real-time 3D spherical GLSL Uranus surface shader (0 KB planet textures).
// GLSL ES 1.00 safe (WebGL1/2 compatible: no uint, bitwise ops, negative pow bases, or equirectangular UV seams).
// Designed for a unit sphere where +Y is Uranus's spin axis and y = 0 is the equatorial ring plane.

export const PROCEDURAL_URANUS_VERTEX = /* glsl */ `
  varying vec3 localPos;
  varying vec3 surfaceNormal;
  varying vec3 viewPosition;
  void main() {
    localPos = position;
    surfaceNormal = normalMatrix * normal;
    vec4 viewVertex = modelViewMatrix * vec4(position, 1.0);
    viewPosition = viewVertex.xyz;
    gl_Position = projectionMatrix * viewVertex;
  }
`;

export const PROCEDURAL_URANUS_FRAGMENT = /* glsl */ `
  varying vec3 localPos;
  varying vec3 surfaceNormal;
  varying vec3 viewPosition;

  uniform vec3 light;
  uniform vec3 rim;
  uniform float rimGain;
  uniform float clock;
  uniform vec3 sunLocal;
  uniform float uBandDepth;
  uniform float uPolarHood;
  uniform float uStorms;
  uniform float uWindSpeed;
  uniform float uLimbHaze;
  uniform float uRingShadow;

  const float TAU = 6.2831853;
  const float WIND_CYCLE = 64.0;

  // Dave Hoskins trig-free 3D scalar hash (zero GPU precision banding, WebGL1/2 safe).
  float hash31(vec3 p3) {
    p3 = fract(p3 * 0.1031);
    p3 += dot(p3, p3.zyx + 31.32);
    return fract((p3.x + p3.y) * p3.z);
  }

  // Smooth quintic 3D value noise sampled directly on the unit sphere (zero seam / pinching).
  float vnoise3(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);

    float n000 = hash31(i + vec3(0.0, 0.0, 0.0));
    float n100 = hash31(i + vec3(1.0, 0.0, 0.0));
    float n010 = hash31(i + vec3(0.0, 1.0, 0.0));
    float n110 = hash31(i + vec3(1.0, 1.0, 0.0));
    float n001 = hash31(i + vec3(0.0, 0.0, 1.0));
    float n101 = hash31(i + vec3(1.0, 0.0, 1.0));
    float n011 = hash31(i + vec3(0.0, 1.0, 1.0));
    float n111 = hash31(i + vec3(1.0, 1.0, 1.0));

    float nx00 = mix(n000, n100, u.x);
    float nx10 = mix(n010, n110, u.x);
    float nx01 = mix(n001, n101, u.x);
    float nx11 = mix(n011, n111, u.x);

    float nxy0 = mix(nx00, nx10, u.y);
    float nxy1 = mix(nx01, nx11, u.y);

    return mix(nxy0, nxy1, u.z);
  }

  vec3 rotY(vec3 v, float a) {
    float c = cos(a);
    float s = sin(a);
    return vec3(v.x * c + v.z * s, v.y, -v.x * s + v.z * c);
  }

  float bandPeak(float x, float center, float width) {
    float d = (x - center) / width;
    return exp(-d * d);
  }

  // Energy-conserving anti-aliased Gaussian ring profile for cast shadows.
  float ringBandAA(float r, float at, float width, float aa) {
    float wEff = sqrt(width * width + aa * aa);
    float d = (r - at) / wEff;
    return exp(-d * d) * (width / wEff);
  }

  // Uranus zonal jet profile (Voyager 2 / Keck / Hubble inspired):
  // gentle retrograde equatorial flow transitioning to brisk prograde mid-to-high-latitude jets.
  float jetSpeed(float y) {
    float ay = abs(y);
    float eqRetro = -0.022 * exp(-ay * ay * 16.0);
    float dMid = (ay - 0.72) / 0.16;
    float midPro = 0.042 * exp(-dMid * dMid);
    float dSub = (ay - 0.42) / 0.14;
    float subFlow = 0.012 * exp(-dSub * dSub);
    return 0.006 + eqRetro + midPro + subFlow;
  }

  // ~11 delicate porcelain methane-haze bands with seasonal asymmetry.
  // Returns x = band lightness [0,1], y = shear mask [0,1], z = cool/warm ice-tint shift [-1,1].
  vec3 zonalProfile(float y) {
    float ay = abs(y);
    float northBias = smoothstep(-0.30, 0.45, y);

    // Serene celadon-aqua baseline
    float base = 0.56;

    // Softened amplitudes (~22-26% gentler than v1) for tranquil porcelain ice-giant jade
    float eqZone  = bandPeak(ay, 0.00, 0.155);
    float eqCore  = bandPeak(ay, 0.00, 0.056);
    float subEq   = bandPeak(ay, 0.195, 0.062);

    // Tropical gentle bright veils
    float tropZ   = bandPeak(ay, 0.315, 0.060);

    // Mid-latitude quiet teal belts & delicate pale-aqua zones
    float midB1   = bandPeak(ay, 0.435, 0.058);
    float midZ1   = bandPeak(ay, 0.535, 0.052);

    // Subpolar dark cyan collar trough (more defined on the sunlit +Y hemisphere)
    float subPolB = bandPeak(ay, 0.625, 0.050) * (0.66 + 0.46 * northBias);

    // Soft bright polar collar shelf (~45-55 deg, strongest on +Y)
    float collarZ = bandPeak(ay, 0.735, 0.056) * (0.55 + 0.65 * northBias);

    // Subtle multi-layered stratospheric haze strata
    float strata = 0.015 * sin(y * 36.0 + 0.3)
                 + 0.010 * sin(y * 74.0 - 0.8)
                 + 0.006 * cos(y * 142.0 + 1.1);
    float midMask = 1.0 - smoothstep(0.74, 0.94, ay);

    float lum = base
      + 0.100 * eqZone + 0.036 * eqCore
      - 0.068 * subEq
      + 0.062 * tropZ
      - 0.066 * midB1
      + 0.052 * midZ1
      - 0.080 * subPolB
      + 0.078 * collarZ
      + strata * midMask;

    // Gentle jet-shear boundaries where fine silky filaments collect
    float shear = bandPeak(ay, 0.140, 0.030)
                + bandPeak(ay, 0.258, 0.026)
                + bandPeak(ay, 0.382, 0.028)
                + bandPeak(ay, 0.495, 0.025)
                + bandPeak(ay, 0.585, 0.028)
                + bandPeak(ay, 0.685, 0.032);
    shear = clamp(shear, 0.0, 1.0);

    // Subtle spectral hue shift: equatorial slightly greener-celadon, high-lat slightly icier-blue
    float tint = 0.35 * eqZone - 0.28 * subPolB + 0.40 * collarZ - 0.18 * (1.0 - northBias) * smoothstep(0.42, 0.86, ay);

    return vec3(clamp(lum, 0.18, 0.96), shear, clamp(tint, -1.0, 1.0));
  }

  // Advected high-anisotropy 3D fBM + silky methane cirrus filaments on the unit sphere.
  // Returns x = silky eddy [0,1], y = wispy ridge [0,1], z = smooth warp [-1,1].
  vec3 cloudOctaves(vec3 sp, float polarMix, float advTime, float detail, float detailHi) {
    vec3 adv = rotY(sp, -advTime);

    vec3 s1 = mix(vec3(2.0, 22.0, 2.0), vec3(5.2, 5.0, 5.2), polarMix);
    float n1 = vnoise3(adv * s1 + vec3(1.3, -0.7, 2.4));

    vec3 adv2 = rotY(sp, -advTime * 1.18);
    vec3 s2 = mix(vec3(4.6, 52.0, 4.6), vec3(11.5, 11.0, 11.5), polarMix);
    float n2 = vnoise3(adv2 * s2 + vec3(-2.8 + n1 * 0.48, 1.4 + n1 * 0.18, 3.1));

    float ridge = 1.0 - abs(n2 * 2.0 - 1.0);
    ridge = ridge * ridge;

    // Derivative-filtered ultra-fine ice-haze filaments for close-up inspection
    float micro = 0.0;
    if (detail > 0.01) {
      vec3 s3 = mix(vec3(9.8, 118.0, 9.8), vec3(22.0, 21.0, 22.0), polarMix);
      float n3 = vnoise3(adv2 * s3 + vec3(3.7, -2.1, n2 * 0.55));
      micro = (n3 - 0.5) * detail;
      if (detailHi > 0.01) {
        vec3 s4 = mix(vec3(17.0, 212.0, 17.0), vec3(36.0, 34.0, 36.0), polarMix);
        float n4 = vnoise3(adv * s4 + vec3(-1.9, 2.7, n3 * 0.40));
        micro += (n4 - 0.5) * 0.55 * detailHi;
      }
    }

    float eddy = clamp(0.52 * n1 + 0.48 * n2 + micro * 0.44, 0.0, 1.0);
    float cirrus = clamp(ridge + micro * 0.52, 0.0, 1.0);
    float warp = (n1 - 0.5) * 0.95 + (n2 - 0.5) * 0.42;
    return vec3(eddy, cirrus, warp);
  }

  // Feathered high-altitude bright methane-ice convective plume with wind-sheared tail.
  float methanePlume(
    float lon,
    float lat,
    float rXZ,
    float lon0,
    float lat0,
    float semiLon,
    float semiLat,
    float tailDir,
    float strength,
    float wisp,
    float timeScaled
  ) {
    float centerLon = lon0 + jetSpeed(lat0) * timeScaled;
    float dLon = atan(sin(lon - centerLon), cos(lon - centerLon));
    float dxArc = dLon * max(0.18, rXZ);
    float dy = (lat - lat0) / semiLat;

    // Asymmetric downstream tail swept by zonal shear
    float along = dxArc * tailDir;
    float tailStretch = along > 0.0 ? 2.15 : 1.0;
    float dx = dxArc / (semiLon * tailStretch);
    float shearCurve = dy - along * 0.35;
    float r2 = dx * dx + shearCurve * shearCurve;
    if (r2 > 4.2) return 0.0;

    float core = exp(-r2 * 2.55);
    float halo = exp(-r2 * 0.72) * (0.48 + 0.52 * wisp);
    float filament = smoothstep(0.28, 0.88, wisp) * exp(-max(0.0, along / semiLon) * 1.15) * exp(-shearCurve * shearCurve * 3.8);
    return (core * 0.86 + halo * 0.34 + filament * 0.28) * strength;
  }

  // Restrained Hubble/Voyager-style anticyclonic dark spot with delicate bright companion crest.
  // Returns vec2(darkDepth, companionBright).
  vec2 darkSpot(
    float lon,
    float lat,
    float rXZ,
    float lon0,
    float lat0,
    float semiLon,
    float semiLat,
    float strength,
    float wisp,
    float timeScaled
  ) {
    float centerLon = lon0 + jetSpeed(lat0) * timeScaled;
    float dLon = atan(sin(lon - centerLon), cos(lon - centerLon));
    float dx = (dLon * max(0.20, rXZ)) / semiLon;
    float dy = (lat - lat0) / semiLat;
    float r2 = dx * dx + dy * dy;
    if (r2 > 4.8) return vec2(0.0);

    float core = exp(-r2 * 1.75) * (0.86 + 0.22 * wisp);
    float cr = sqrt(max(0.0001, r2)) - 0.92;
    float rimFade = exp(-cr * cr * 7.0) * 0.28;

    // Delicate high-altitude companion methane cloud hugging the poleward shoulder
    float compDx = dx * 0.82 - 0.16;
    float compDy = (dy - 0.82) * 1.85;
    float compR2 = compDx * compDx + compDy * compDy;
    float companion = exp(-compR2 * 2.35) * (0.58 + 0.42 * wisp);

    return vec2((core + rimFade * 0.45) * strength, companion * strength);
  }

  void main() {
    vec3 sp = normalize(localPos);
    float lat = sp.y;
    float absLat = abs(lat);
    float rXZ = length(sp.xz);
    float lon = rXZ > 0.0001 ? atan(sp.z, sp.x) : 0.0;

    float bandAmt = clamp(uBandDepth, 0.0, 2.2);
    float polarAmt = clamp(uPolarHood, 0.0, 2.2);
    float stormAmt = clamp(uStorms, 0.0, 2.4);
    float wind = max(0.0, uWindSpeed);
    float hazeAmt = clamp(uLimbHaze, 0.0, 2.4);
    float shadowAmt = clamp(uRingShadow, 0.0, 1.0);
    float timeScaled = clock * wind;

    // Exact ray-plane intersection against Uranus's equatorial ring plane (y = 0).
    // Evaluated in uniform control flow so fwidth() stays valid on WebGL1/2 & Metal.
    float absSy = abs(sunLocal.y);
    float safeSy = absSy > 0.001 ? sunLocal.y : 0.001;
    float ringT = -localPos.y / safeSy;
    float ringTClamped = clamp(ringT, -4.0, 4.0);
    float ringR = length(localPos.xz + ringTClamped * sunLocal.xz);

    // Evaluate all fwidth() calls in uniform control flow.
    float fwLat = fwidth(lat);
    float fwRing = fwidth(ringR);
    float detail = 1.0 - smoothstep(0.0032, 0.017, fwLat);
    float detailHi = 1.0 - smoothstep(0.0014, 0.0075, fwLat);
    float polarMix = smoothstep(0.66, 0.90, absLat);

    // Gentle planetary Rossby waves (strictly integer longitude harmonics => zero seam).
    float rossby = (
      0.0024 * sin(lon * 3.0 - timeScaled * 0.026 + lat * 11.0) +
      0.0015 * sin(lon * 6.0 - timeScaled * 0.038 - lat * 23.0) +
      0.0008 * cos(lon * 10.0 - timeScaled * 0.021 + lat * 38.0)
    ) * (1.0 - polarMix * 0.72);

    // Seamless two-phase crossfaded differential wind shear (zero pop, zero spiral collapse).
    float rate = jetSpeed(lat);
    float tMod = mod(timeScaled, WIND_CYCLE);
    // Weight of adv2: hide adv1 at the cycle boundary and adv2 at mid-cycle.
    float blend = 0.5 + 0.5 * cos(TAU * tMod / WIND_CYCLE);
    float adv1 = rate * (tMod - WIND_CYCLE * 0.5);
    float adv2 = rate * (mod(timeScaled + WIND_CYCLE * 0.5, WIND_CYCLE) - WIND_CYCLE * 0.5);

    vec3 clouds = vec3(0.0);
    if (blend < 0.995) {
      clouds += cloudOctaves(sp, polarMix, adv1, detail, detailHi) * (1.0 - blend);
    }
    if (blend > 0.005) {
      clouds += cloudOctaves(sp, polarMix, adv2, detail, detailHi) * blend;
    }

    float eddy = clouds.x;
    float cirrus = clouds.y;
    float warp = clouds.z;

    // Very soft latitudinal warp keeping Uranus's bands serene and silky
    vec3 zPre = zonalProfile(lat);
    float shearMask = zPre.y;
    float warpAmp = (0.0055 + 0.0085 * shearMask) * (0.35 + 0.65 * bandAmt) * (1.0 - 0.68 * polarMix);
    float latW = clamp(lat + rossby + warp * warpAmp, -0.999, 0.999);
    vec3 zInfo = zonalProfile(latW);

    // Subtle derivative-filtered parallel silk ribbons & methane wisps (softened for serene jade atmosphere)
    float silkWisp = (
      sin(latW * 240.0 + warp * 3.8 + sin(lon * 9.0 - timeScaled * 0.05) * 0.72) *
      sin(latW * 112.0 - warp * 2.4 + cos(lon * 14.0 - timeScaled * 0.035) * 0.55)
    ) * detail * (0.012 + 0.014 * shearMask) * bandAmt * (1.0 - polarMix);

    float microBands = (
      sin(latW * 168.0 + warp * 1.9) * 0.012 * detail +
      sin(latW * 316.0 - warp * 1.2) * 0.009 * detailHi +
      sin(latW * 540.0 + warp * 0.8) * 0.005 * detailHi
    ) * bandAmt * (1.0 - polarMix);

    // Porcelain ice-giant linear-space palette matching observatory Uranus cyan-celadon heritage
    vec3 colAbyss     = vec3(0.010, 0.032, 0.054); // Deep oceanic indigo shadow
    vec3 colDeepTeal  = vec3(0.128, 0.368, 0.442); // Soft quiet teal troughs
    vec3 colMidAqua   = vec3(0.188, 0.485, 0.552); // Tranquil aquamarine mid-tone
    vec3 colCeladon   = vec3(0.382, 0.688, 0.738); // Warm porcelain celadon lit tone
    vec3 colIceSilk   = vec3(0.545, 0.802, 0.844); // Luminous ice-cyan silk bands
    vec3 colPolarMilk = vec3(0.608, 0.824, 0.858); // JWST milky ice-cyan polar hood (leaves crisp headroom for plumes)
    vec3 colPolarCool = vec3(0.258, 0.508, 0.594); // Subdued cooler opposite (-Y) polar veil

    float bandCentered = 0.56 + (zInfo.x - 0.56) * bandAmt;
    float bandT = clamp((bandCentered - 0.24) / 0.68, 0.0, 1.0);

    vec3 lowTone  = mix(colDeepTeal, colMidAqua, smoothstep(0.04, 0.52, bandT));
    vec3 highTone = mix(colCeladon, colIceSilk, smoothstep(0.48, 0.98, bandT));
    vec3 albedo   = mix(lowTone, highTone, smoothstep(0.18, 0.78, bandT));

    // Gentle spectral shift between celadon equator and cooler icy high latitudes
    albedo *= mix(vec3(0.96, 1.01, 1.03), vec3(1.02, 1.00, 0.98), zInfo.z * 0.5 + 0.5);

    // Silky methane haze filaments & fine stratification
    float hazeSignal = ((eddy - 0.5) * 0.048 + (cirrus - 0.46) * (0.028 + 0.042 * shearMask)) * bandAmt;
    albedo *= 1.0 + clamp(hazeSignal + silkWisp + microBands, -0.14, 0.16);

    // Soft luminous equatorial porcelain ribbon
    float eqSilk = bandPeak(latW, 0.0, 0.078) * (0.55 + 0.45 * cirrus);
    albedo = mix(albedo, colIceSilk * 1.01, eqSilk * 0.10 * min(1.3, 0.5 + 0.5 * bandAmt));

    // Smooth geometric sphere normal ONLY — guarantees a 100% satin-smooth terminator!
    vec3 normal = normalize(surfaceNormal);
    vec3 view = normalize(-viewPosition);
    float facing = clamp(dot(normal, view), 0.0, 1.0);
    float rimBase = max(0.0001, 1.0 - facing);
    float mu = dot(normal, light);

    // Translucent stratospheric porcelain haze veil softening mid-latitude contrast into authentic Uranus mist
    float hazeVeil = (0.14 + 0.08 * rimBase) * (1.0 - smoothstep(0.68, 0.92, absLat)) / (0.62 + 0.38 * bandAmt);
    albedo = mix(albedo, mix(colCeladon, colIceSilk, 0.42), clamp(hazeVeil, 0.0, 0.30));

    // JWST 2023 signature asymmetric polar hood & polar collar (isotropic 3D turbulence breaks concentric regularity)
    float polarNoise = (eddy - 0.5) * 0.055 + (cirrus - 0.5) * 0.028;
    float polarRelief = 0.0;

    // North / sunlit seasonal pole (+Y): organic bright milky ice-cyan hood + broken luminous collar
    if (lat > 0.34 && polarAmt > 0.001) {
      vec3 pAdv = rotY(sp, -timeScaled * 0.018);
      float pw1 = vnoise3(pAdv * 3.8 + vec3(1.9, 0.5, -2.3));
      float pw2 = vnoise3(pAdv * 7.6 + vec3(-2.7, 1.8, 0.9));
      float polarBreak = (pw1 - 0.5) * 0.115 + (pw2 - 0.5) * 0.052 + (eddy - 0.5) * 0.042;
      float nLat = lat + polarBreak + rossby * 2.8;

      // Non-uniform widths & organic azimuthal variation break any rigid bullseye ring feel
      float troughW = 0.046 + 0.036 * pw1;
      float collarW = 0.050 + 0.034 * pw2;
      float jetBreak = smoothstep(0.16, 0.86, pw1 * 0.68 + pw2 * 0.32);

      float outerTrough = bandPeak(nLat, 0.610, troughW) * (0.42 + 0.88 * jetBreak);
      float collarRing  = bandPeak(nLat, 0.728, collarW) * (0.48 + 0.78 * (0.55 * jetBreak + 0.45 * cirrus));
      float hoodBody    = smoothstep(0.665, 0.910, nLat);

      // Gentle swirling internal polar ice-haze wisps (seam-free integer harmonics + isotropic noise)
      float pAng = lon - timeScaled * 0.032;
      float pSwirl = 0.5 + 0.5 * sin(rXZ * 16.0 + pw1 * 4.2 + eddy * 2.4 + cos(pAng * 2.0 + rXZ * 8.0) * 0.62 + sin(pAng * 5.0 - rXZ * 11.0) * 0.28);
      float pCore = 1.0 - smoothstep(0.0, 0.30, rXZ + polarBreak * 0.65);

      // Restrained patchy dark cyan moat outside the collar
      albedo = mix(albedo, colDeepTeal * 0.76, clamp(outerTrough * 0.28 * polarAmt, 0.0, 0.48));

      // Luminous broken polar collar framing the hood
      vec3 collarCol = mix(colIceSilk, colPolarMilk, 0.52 + 0.26 * cirrus);
      albedo = mix(albedo, collarCol, clamp(collarRing * 0.36 * polarAmt, 0.0, 0.62));

      // Translucent milky ice-cyan polar hood (calibrated so bright methane plumes shine clearly atop it)
      vec3 hoodCol = mix(vec3(0.505, 0.762, 0.812), colPolarMilk, clamp(0.36 + 0.34 * pSwirl + 0.30 * pCore, 0.0, 1.0));
      hoodCol += vec3(0.055, 0.072, 0.072) * pCore * (0.55 + 0.45 * pw2);
      float hoodBlend = clamp(hoodBody * (0.58 + 0.14 * pSwirl) * polarAmt, 0.0, 0.78);
      albedo = mix(albedo, hoodCol, hoodBlend);
      polarRelief += (collarRing * 0.038 + hoodBody * 0.025 - outerTrough * 0.022) * polarAmt;
    }

    // South / winter opposite pole (-Y): subdued cooler cyan-slate veil for authentic seasonal asymmetry
    if (lat < -0.38 && polarAmt > 0.001) {
      float sLat = -lat + polarNoise * 0.90 - rossby * 1.8;
      float sTrough = bandPeak(sLat, 0.64, 0.070) * (0.65 + 0.45 * eddy);
      float sCollar = bandPeak(sLat, 0.76, 0.064) * (0.60 + 0.45 * cirrus);
      float sHood   = smoothstep(0.66, 0.94, sLat);

      albedo = mix(albedo, colDeepTeal * 0.74, clamp(sTrough * 0.20 * polarAmt, 0.0, 0.36));
      albedo = mix(albedo, mix(colPolarCool, colMidAqua, 0.42 + 0.35 * eddy), clamp(sHood * 0.54 * polarAmt, 0.0, 0.72));
      albedo = mix(albedo, vec3(0.395, 0.675, 0.735), clamp(sCollar * 0.22 * polarAmt, 0.0, 0.42));
    }

    // High-altitude bright methane-ice convective plumes & restrained dark spot (above the haze veil!)
    float plumeMask = 0.0;
    float darkMask = 0.0;
    if (stormAmt > 0.001) {
      float wisp = 0.55 * cirrus + 0.45 * eddy;
      // 1: Signature JWST polar-collar pearl convective plume (+Y, sunlit side in Axial & Polar views)
      plumeMask += methanePlume(lon, lat, rXZ, -0.95,  0.66, 0.140, 0.046,  1.0, 1.05, wisp, timeScaled);
      // 2: Opposite JWST polar-collar companion pearl plume (+Y, diagonal balance in Polar bullseye)
      plumeMask += methanePlume(lon, lat, rXZ,  1.45,  0.72, 0.115, 0.040, -1.0, 0.88, wisp, timeScaled);
      // 3: Mid-latitude northern filamentary methane plume (graces Axial & Limb & Storms closeup)
      plumeMask += methanePlume(lon, lat, rXZ, -0.58,  0.36, 0.155, 0.036,  1.0, 0.82, wisp, timeScaled);
      // 4: Subtle southern mid-latitude ice plume (graces observatory cover hemisphere)
      plumeMask += methanePlume(lon, lat, rXZ,  2.35, -0.18, 0.130, 0.032,  1.0, 0.72, wisp, timeScaled);

      // Restrained Hubble/Voyager anticyclonic smoky cyan-blue dark spot with delicate bright companion eyebrow
      vec2 ds = darkSpot(lon, lat, rXZ, -1.35, 0.16, 0.165, 0.068, 0.96, wisp, timeScaled);
      darkMask = ds.x;
      plumeMask += ds.y * 0.72;

      float darkBlend = clamp(darkMask * 0.62 * stormAmt, 0.0, 0.72);
      vec3 spotCol = vec3(0.068, 0.225, 0.305); // Clean smoky cyan-blue vortex (never muddy black)
      albedo = mix(albedo, spotCol, darkBlend);

      float plumeBlend = clamp(plumeMask * 0.68 * stormAmt, 0.0, 0.92);
      vec3 plumeCol = vec3(0.945, 0.992, 1.0); // Crisp luminous icy methane convective crest
      albedo = mix(albedo, plumeCol, plumeBlend);
      polarRelief += (plumeMask * 0.055 - darkMask * 0.04) * stormAmt;
    }

    // Exact anti-aliased shadow from Uranus's 8 narrow rings (radii match URANUS_RING_FRAGMENT_SHADER).
    float aaR = max(0.0022, fwRing * 0.72);
    float dustVeil = 0.028 * ringBandAA(ringR, 1.560, 0.150, aaR);
    float fineRings =
      0.110 * ringBandAA(ringR, 1.365, 0.0050, aaR) +
      0.150 * ringBandAA(ringR, 1.428, 0.0055, aaR) +
      0.130 * ringBandAA(ringR, 1.462, 0.0045, aaR) +
      0.190 * ringBandAA(ringR, 1.525, 0.0050, aaR) +
      0.240 * ringBandAA(ringR, 1.578, 0.0060, aaR) +
      0.210 * ringBandAA(ringR, 1.632, 0.0050, aaR) +
      0.460 * ringBandAA(ringR, 1.735, 0.0115, aaR) +
      0.085 * ringBandAA(ringR, 1.795, 0.0055, aaR);
    float ringOptical = dustVeil + fineRings;
    float inShadowHalf = step(0.0, ringT) * smoothstep(0.008, 0.045, absSy);
    float ringShadow = clamp(1.0 - exp(-ringOptical * 1.75), 0.0, 0.88) * inShadowHalf * shadowAmt;

    // Velvet ice-giant daylight response blended gently with Minnaert dome fullness
    float daylight = smoothstep(-0.14, 0.88, mu);
    float lambert = max(0.0, mu);
    float minnaert = lambert > 0.0 ? pow(max(0.0001, lambert), 0.78) * pow(max(0.0001, facing), 0.16) : 0.0;
    float litCurve = mix(daylight, minnaert, 0.24);

    // Whisper-soft altitude relief strictly gated well inside the sunlit hemisphere
    float reliefGate = smoothstep(0.16, 0.52, mu);
    float reliefLift = 1.0 + clamp(polarRelief * 0.45, -0.04, 0.04) * reliefGate;

    float directFactor = (0.04 + 0.94 * litCurve) * reliefLift;
    vec3 sunlitColor = mix(colAbyss, albedo, directFactor);

    // Apply cast ring shadow to direct sunlight with subtle scattered cyan-blue skylight fill
    vec3 shadowFill = mix(colAbyss, vec3(0.036, 0.125, 0.175), daylight);
    vec3 color = mix(sunlitColor, shadowFill, ringShadow * 0.88);

    // Deep indigo-cyan atmospheric twilight glow wrapping the terminator
    float tg = (mu + 0.015) / 0.14;
    float terminator = exp(-tg * tg) * (1.0 - ringShadow * 0.72);
    color += vec3(0.24, 0.58, 0.68) * terminator * (0.048 + 0.032 * hazeAmt);

    // Opalescent methane limb brightening (real ice-giant high-altitude forward/backscatter)
    float opalescent = pow(rimBase, 2.55) * (0.12 + 0.10 * hazeAmt) * smoothstep(-0.18, 0.68, mu);
    vec3 opalTint = mix(vec3(0.46, 0.82, 0.88), vec3(0.66, 0.90, 0.94), smoothstep(0.35, 0.92, absLat));
    color += opalTint * opalescent * (1.0 - ringShadow * 0.42);

    // Preserve observatory detail-page breathing edge glow (driven by rimGain * rim)
    color += rimGain * rim * (pow(rimBase, 5.4) * (0.032 + 0.56 * smoothstep(-0.16, 0.66, mu)));

    gl_FragColor = vec4(color, 1.0);
    #include <colorspace_fragment>
  }
`;
