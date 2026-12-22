// Pure-code real-time 3D spherical GLSL Saturn surface shader (0 KB planet textures).
// GLSL ES 1.00 safe (WebGL1/2 compatible: no uint, bitwise ops, or equirectangular UV seams).
// Pairs with `saturnVertex` from `./saturn` on an oblate unit sphere (`scale.y = 0.9`, north = +Y).

export const PROCEDURAL_SATURN_FRAGMENT = /* glsl */ `
  uniform vec3 sun;
  uniform float clock;
  uniform float dive;
  uniform sampler2D profile;
  uniform float uBandContrast;
  uniform float uTurbulence;
  uniform float uWindSpeed;
  uniform float uHexagon;
  uniform float uRingShadow;

  varying vec3 p, n, eye;
  varying vec2 tex;

  const float TAU = 6.2831853;
  const float WIND_CYCLE = 56.0;

  // Mipmapped radial ring profile identical to visible rings and cast shadows.
  vec2 band(float r) {
    return texture2D(profile, vec2((r - 1.0) / 1.4, 0.5)).rg;
  }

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

  // Rotate unit-sphere vector around Saturn's spin axis (+Y).
  vec3 rotY(vec3 v, float a) {
    float c = cos(a);
    float s = sin(a);
    return vec3(v.x * c + v.z * s, v.y, -v.x * s + v.z * c);
  }

  // Cassini-inspired alternating zonal jet profile (rad/s at uWindSpeed = 1.0).
  float jetSpeed(float y) {
    float ay = abs(y);
    float eqJet = 0.038 * exp(-ay * ay * 30.0);
    float d1 = (ay - 0.30) / 0.085;
    float d2 = (ay - 0.50) / 0.072;
    float d3 = (ay - 0.66) / 0.064;
    float d4 = (ay - 0.84) / 0.068;
    float subEq = -0.012 * exp(-d1 * d1);
    float mid1  =  0.023 * exp(-d2 * d2);
    float mid2  = -0.011 * exp(-d3 * d3);
    float polar =  0.016 * exp(-d4 * d4);
    return 0.0085 + eqJet + subEq + mid1 + mid2 + polar;
  }

  // Smooth Gaussian band helper for layered belts and zones.
  float bandPeak(float x, float center, float width) {
    float d = (x - center) / width;
    return exp(-d * d);
  }

  // Analytic zonal luminance/shear profile (~16 alternating delicate Cassini zones & belts).
  // Returns x = albedo lightness factor, y = subtle sunlit relief proxy, z = jet-shear boundary mask.
  vec3 zonalProfile(float y) {
    float ay = abs(y);
    float northBias = smoothstep(-0.25, 0.35, y);

    // Bright velvety champagne base softened gently toward high latitudes (ammonia haze veil).
    float base = 0.84 - 0.14 * smoothstep(0.42, 0.86, ay);

    // Equatorial Zone (bright creamy ivory / pale peach-butter) + luminous central ribbon
    float ez = bandPeak(ay, 0.0, 0.135);
    float ezCore = bandPeak(ay, 0.0, 0.044);

    // North & South Equatorial Belts (warm sunlit honey-sandstone with fine intra-belt rift)
    float ebMain  = bandPeak(ay, 0.214, 0.064);
    float ebRift  = bandPeak(ay, 0.212, 0.016);
    float ebEdgeN = bandPeak(y, 0.162, 0.017);
    float ebEdgeS = bandPeak(y, -0.170, 0.019);

    // Tropical Zones (luminous warm apricot-parchment)
    float trz = bandPeak(ay, 0.326, 0.045);

    // Temperate Belts & Zones (layered honey caramel, muted sandstone, pale champagne)
    float tb  = bandPeak(ay, 0.415, 0.042);
    float tz  = bandPeak(ay, 0.505, 0.042);
    float ntb = bandPeak(ay, 0.594, 0.036);
    float ntz = bandPeak(ay, 0.672, 0.032);
    float spb = bandPeak(ay, 0.748, 0.034);
    float spz = bandPeak(ay, 0.812, 0.026);

    // Fine multi-layered satin stratification matching real Cassini ammonia decks.
    float strata = 0.024 * sin(y * 74.0 + 0.4)
                 + 0.016 * sin(y * 156.0 - 1.1)
                 + 0.010 * sin(y * 288.0 + 0.7);
    float midMask = 1.0 - smoothstep(0.76, 0.94, ay);

    float lum = base
      + 0.17 * ez + 0.065 * ezCore
      - (0.155 + 0.022 * northBias) * ebMain + 0.072 * ebRift
      - 0.042 * (ebEdgeN + ebEdgeS)
      + 0.105 * trz
      - 0.115 * tb
      + 0.088 * tz
      - 0.095 * ntb
      + 0.062 * ntz
      - 0.068 * spb
      + 0.042 * spz
      + strata * midMask;

    float h = 0.32 * ez + 0.16 * trz + 0.11 * tz - 0.18 * ebMain - 0.12 * tb - 0.08 * ntb;

    // Jet shear boundaries where delicate Kelvin-Helmholtz wisps form
    float shear = bandPeak(ay, 0.142, 0.022)
                + bandPeak(ay, 0.280, 0.020)
                + bandPeak(ay, 0.372, 0.022)
                + bandPeak(ay, 0.460, 0.020)
                + bandPeak(ay, 0.556, 0.019)
                + bandPeak(ay, 0.638, 0.020)
                + bandPeak(ay, 0.718, 0.022);
    shear = clamp(shear, 0.0, 1.0);

    return vec3(clamp(lum, 0.36, 1.16), h, shear);
  }

  // Advected high-anisotropy 3D fBM + silky ridged ammonia cirrus evaluated on the unit sphere.
  // Returns x = silky zonal eddy [0,1], y = fine cirrus filament [0,1], z = delicate warp [-1,1].
  vec3 cloudOctaves(vec3 sp, float polarMix, float advTime, float detail, float detailHi) {
    vec3 adv = rotY(sp, -advTime);

    // High zonal anisotropy yields taut silk ribbons in low/mid latitudes and isotropic swirls at poles.
    vec3 s1 = mix(vec3(2.4, 24.0, 2.4), vec3(6.0, 5.6, 6.0), polarMix);
    float n1 = vnoise3(adv * s1 + vec3(1.7, 0.3, -2.1));

    // Slightly faster shear offset for fine trailing Kelvin-Helmholtz curls.
    vec3 adv2 = rotY(sp, -advTime * 1.16);
    vec3 s2 = mix(vec3(5.6, 54.0, 5.6), vec3(13.0, 12.0, 13.0), polarMix);
    float n2 = vnoise3(adv2 * s2 + vec3(-3.4 + n1 * 0.55, 1.2 + n1 * 0.22, 2.8));

    float ridge = 1.0 - abs(n2 * 2.0 - 1.0);
    ridge = ridge * ridge;

    // Derivative-filtered ultra-fine silk filaments for close-up crispness beyond 4K maps.
    float micro = 0.0;
    if (detail > 0.01) {
      vec3 s3 = mix(vec3(11.0, 122.0, 11.0), vec3(25.0, 23.0, 25.0), polarMix);
      float n3 = vnoise3(adv2 * s3 + vec3(4.2, -1.7, n2 * 0.65));
      micro = (n3 - 0.5) * detail;
      if (detailHi > 0.01) {
        vec3 s4 = mix(vec3(18.0, 210.0, 18.0), vec3(38.0, 34.0, 38.0), polarMix);
        float n4 = vnoise3(adv * s4 + vec3(-2.3, 3.1, n3 * 0.45));
        micro += (n4 - 0.5) * 0.55 * detailHi;
      }
    }

    float eddy = clamp(0.50 * n1 + 0.50 * n2 + micro * 0.48, 0.0, 1.0);
    float cirrus = clamp(ridge + micro * 0.62, 0.0, 1.0);
    float warp = (n1 - 0.5) * 1.1 + (n2 - 0.5) * 0.45;
    return vec3(eddy, cirrus, warp);
  }

  // Smooth elliptical anticyclonic oval drifting rigidly at its latitude's jet speed.
  // Returns vec2(albedoDelta, domeHeight).
  vec2 stormOval(
    float lon,
    float lat,
    float rXZ,
    float ovalLon0,
    float ovalLat,
    float semiLon,
    float semiLat,
    float strength,
    float timeScaled
  ) {
    float centerLon = ovalLon0 + jetSpeed(ovalLat) * timeScaled;
    float dLon = atan(sin(lon - centerLon), cos(lon - centerLon));
    float dx = (dLon * rXZ) / semiLon;
    float dy = (lat - ovalLat) / semiLat;
    float r2 = dx * dx + dy * dy;
    if (r2 > 3.6) return vec2(0.0);

    float core = exp(-r2 * 1.65);
    float cr = sqrt(max(0.0001, r2)) - 1.05;
    float collar = exp(-cr * cr * 6.5);
    float ang = r2 > 0.0001 ? atan(dy, dx) : 0.0;
    float swirl = 0.06 * sin(ang * 2.0 + r2 * 4.5 - timeScaled * 0.14) * core;
    float delta = (0.125 * core - 0.085 * collar + swirl) * strength;
    return vec2(delta, core * 0.045 * strength);
  }

  void main() {
    vec3 sp = normalize(p);
    float lat = sp.y;
    float absLat = abs(lat);
    float rXZ = length(sp.xz);
    float lon = rXZ > 0.0001 ? atan(sp.z, sp.x) : 0.0;

    float contrast = clamp(uBandContrast, 0.0, 2.0);
    float turb = clamp(uTurbulence, 0.0, 2.4);
    float wind = max(0.0, uWindSpeed);
    float hexAmt = clamp(uHexagon, 0.0, 1.8);
    float timeScaled = clock * wind;

    // Evaluate all fwidth() calls in uniform control flow (WebGL1/2 & Metal safe).
    float fwLat = fwidth(lat);
    float fwPolar = fwidth(rXZ);
    float detail = 1.0 - smoothstep(0.0028, 0.015, fwLat);
    float detailHi = 1.0 - smoothstep(0.0012, 0.0068, fwLat);
    float polarMix = smoothstep(0.74, 0.92, absLat);

    // Subtle global planetary Rossby wave (integer harmonics = strictly seam-free).
    float rossby = (
      0.0019 * sin(lon * 5.0 - timeScaled * 0.042 + lat * 21.0) +
      0.0012 * sin(lon * 9.0 - timeScaled * 0.029 - lat * 36.0) +
      0.0007 * cos(lon * 14.0 - timeScaled * 0.051 + lat * 52.0)
    ) * (0.35 + 0.65 * turb) * (1.0 - polarMix);

    // Seamless two-phase crossfaded differential wind shear (zero wrap pop, zero spiral collapse).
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

    // Gentle latitude warp along jet boundaries (~45% tighter than v1 for satin Cassini bands).
    vec3 baseBandPre = zonalProfile(lat);
    float shearMask = baseBandPre.z;
    float warpAmp = (0.0038 + 0.0068 * shearMask) * turb * (1.0 - 0.76 * polarMix);
    float latW = clamp(lat + rossby + warp * warpAmp, -0.999, 0.999);

    vec3 zInfo = zonalProfile(latW);
    float lum = zInfo.x;
    float cloudRelief = zInfo.y * 0.045 + (eddy - 0.5) * 0.06 * turb + (cirrus - 0.5) * 0.04 * turb;

    // Crisp parallel silk micro-bands & delicate jet wisps (derivative-filtered against aliasing).
    float jetWisp = (
      sin(latW * 340.0 + warp * 4.8 + sin(lon * 13.0 - timeScaled * 0.08) * 0.85) *
      sin(latW * 165.0 - warp * 3.1 + cos(lon * 19.0 - timeScaled * 0.06) * 0.65)
    ) * detail * (0.022 + 0.024 * shearMask) * (0.35 + 0.65 * turb) * (1.0 - polarMix);

    float microBands = (
      sin(latW * 228.0 + warp * 2.1) * 0.020 * detail +
      sin(latW * 412.0 - warp * 1.4) * 0.015 * detailHi +
      sin(latW * 680.0 + warp * 0.9) * 0.009 * detailHi
    ) * (1.0 - polarMix);

    // Warm creamy peach-champagne Cassini palette calibrated to saturnSurface (saturn.ts L56).
    vec3 colIvory     = vec3(1.000, 0.745, 0.505); // Equatorial Zone luminous cream-peach
    vec3 colChampagne = vec3(0.905, 0.650, 0.430); // Tropical / temperate warm champagne
    vec3 colOchre     = vec3(0.755, 0.510, 0.315); // NEB / SEB warm sunlit honey-ochre
    vec3 colUmber     = vec3(0.585, 0.388, 0.240); // Deepest temperate velvet caramel
    vec3 colOlive     = vec3(0.465, 0.415, 0.320); // North subpolar warm champagne-olive haze
    vec3 colPewter    = vec3(0.485, 0.440, 0.395); // South subpolar soft warm pewter-parchment

    // Satin band mapping: bright creamy ammonia haze keeps dark belts velvety and luminous.
    float bandT = clamp((lum - 0.38) / 0.58, 0.0, 1.0);
    float bandContrasted = clamp(0.5 + (bandT - 0.5) * contrast, 0.0, 1.2);

    vec3 lowBelt = mix(colUmber, colOchre, smoothstep(0.06, 0.50, bandContrasted));
    vec3 highZone = mix(colChampagne, colIvory, smoothstep(0.48, 0.98, bandContrasted));
    vec3 albedo = mix(lowBelt, highZone, smoothstep(0.18, 0.76, bandContrasted));

    // Subtle seasonal warm/dusty shift between northern and southern equatorial belts.
    float nebWarm = bandPeak(latW, 0.214, 0.072);
    float sebGold = bandPeak(latW, -0.214, 0.072);
    albedo = mix(albedo, albedo * vec3(0.99, 0.955, 0.915), nebWarm * 0.28 * contrast);
    albedo = mix(albedo, albedo * vec3(1.02, 1.005, 0.955), sebGold * 0.25 * contrast);

    // Silky honey-ivory ammonia cirrus wisps & fine micro-strata.
    float curlSignal = (cirrus - 0.46) * (0.045 + 0.085 * shearMask) * turb + (eddy - 0.5) * 0.062 * turb;
    albedo *= 1.0 + clamp(curlSignal * (0.45 + 0.55 * contrast) + jetWisp + microBands, -0.22, 0.24);

    // Luminous pale-honey highlight along the equatorial zone crest.
    float eqRibbon = bandPeak(latW, 0.0, 0.058) * (0.60 + 0.40 * cirrus);
    albedo = mix(albedo, vec3(1.03, 0.80, 0.56), eqRibbon * 0.14 * (0.5 + 0.5 * contrast));

    // 3 ultra-restrained elliptical anticyclonic ovals drifting at their latitude's jet velocity.
    vec2 s1 = stormOval(lon, latW, rXZ,  0.72,  0.326, 0.128, 0.024, 0.90, timeScaled);
    vec2 s2 = stormOval(lon, latW, rXZ,  2.55, -0.415, 0.114, 0.021, 0.80, timeScaled);
    vec2 s3 = stormOval(lon, latW, rXZ, -1.62,  0.585, 0.092, 0.016, 0.72, timeScaled);
    float ovalDelta = (s1.x + s2.x + s3.x) * (0.5 + 0.5 * contrast) * (0.6 + 0.4 * turb);
    cloudRelief += (s1.y + s2.y + s3.y) * 0.75;
    albedo = mix(albedo, colIvory * 1.03, clamp(ovalDelta * 1.05, 0.0, 0.24));
    albedo *= 1.0 + min(ovalDelta, 0.0) * 0.75;

    // Warm subpolar transitions pushed properly poleward so 18° orbit stays champagne-gold.
    float northSub = smoothstep(0.76, 0.88, latW);
    float southSub = smoothstep(0.72, 0.86, -latW);
    albedo = mix(albedo, mix(colOlive, colOlive * 1.24, eddy), northSub * 0.62);
    albedo = mix(albedo, mix(colPewter, colPewter * 1.18, eddy), southSub * 0.64);

    // Soft cool south polar hood matching Cassini / saturn-4k.webp atmosphere.
    float southHood = smoothstep(0.84, 0.97, -latW);
    vec3 southHoodCol = mix(vec3(0.320, 0.345, 0.370), vec3(0.410, 0.410, 0.405), eddy * 0.6 + 0.2);
    albedo = mix(albedo, southHoodCol, southHood * 0.78);

    // Precompute view cosine for subtle oblique stratospheric haze veil over the polar cap.
    float ndotv = clamp(dot(normalize(n), normalize(eye)), 0.0, 1.0);
    float rim1 = max(0.0, 1.0 - ndotv);
    float limb = rim1 * rim1 * rim1;

    // Iconic Cassini North Polar Hood & organic single-jet North Polar Hexagon (high north latitude).
    if (lat > 0.78) {
      float northHoodMask = smoothstep(0.84, 0.925, lat);

      // Smooth C-infinity flat-sided regular hexagon harmonic (zero atan branch seams).
      float hexAngle = lon - timeScaled * 0.018;
      float hexPoly = (1.060 - 0.072 * cos(6.0 * hexAngle) + 0.018 * cos(12.0 * hexAngle)) / 1.060;
      float hexPoleFade = smoothstep(0.055, 0.16, rXZ);
      float hexFactor = mix(1.0, hexPoly, hexAmt * hexPoleFade);
      float polarMottle = 0.52 * eddy + 0.48 * cirrus;
      float organicRipple = 0.011 * turb * (eddy - 0.5) * hexPoleFade;
      float rHex = rXZ / max(0.5, hexFactor) + organicRipple;
      float aaHex = max(0.0045, fwPolar);

      // Muted aristocratic slate-cyan / petrol-teal polar hood palette.
      vec3 hoodOuter  = vec3(0.285, 0.352, 0.365);
      vec3 hoodInner  = vec3(0.165, 0.268, 0.312);
      vec3 hoodDeep   = vec3(0.095, 0.195, 0.252);
      vec3 jetRim     = vec3(0.425, 0.448, 0.405);
      vec3 vortexCore = vec3(0.036, 0.105, 0.148);

      // Soft swirled atmospheric filaments inside the polar cap (no rigid concentric onion rings).
      float swirlWave = 0.5 + 0.5 * sin(rHex * 30.0 + polarMottle * 3.8 + 0.45 * cos(6.0 * hexAngle + rHex * 12.0));
      vec3 polarCol = mix(hoodInner, hoodOuter, smoothstep(0.24, 0.54, rHex));
      polarCol *= 0.85 + 0.28 * polarMottle;
      polarCol = mix(polarCol, vec3(0.245, 0.335, 0.362), swirlWave * 0.28 * (1.0 - smoothstep(0.28, 0.46, rHex)));

      // ONE fluid Cassini hexagon main jet shear boundary (soft sage shoulder -> deep teal trough).
      float jetMod = 0.72 + 0.56 * polarMottle;
      float hexGain = smoothstep(0.0, 0.38, hexAmt) * (0.48 + 0.52 * contrast) * jetMod;
      float shoulder = 1.0 - smoothstep(0.010, 0.056 + aaHex, abs(rHex - 0.368));
      float trough   = 1.0 - smoothstep(0.008, 0.044 + aaHex, abs(rHex - 0.324));
      polarCol = mix(polarCol, jetRim, clamp(shoulder * 0.52 * hexGain, 0.0, 0.65));
      polarCol = mix(polarCol, hoodDeep, clamp(trough * 0.68 * hexGain, 0.0, 0.78));

      // Compact swirling dark deep-teal central polar vortex eye ("Cassini's Rose", rXZ < 0.145).
      float eyeMask = 1.0 - smoothstep(0.062, 0.148, rXZ);
      float eyeWall = bandPeak(rXZ, 0.132, 0.024);
      float eyeAngle = lon - timeScaled * 0.075;
      float spiral = 0.5 + 0.5 * sin(3.0 * eyeAngle + rXZ * 48.0 + polarMottle * 2.6);
      polarCol = mix(polarCol, vec3(0.295, 0.348, 0.325), eyeWall * (0.24 + 0.20 * spiral));
      polarCol = mix(polarCol, vortexCore, eyeMask * 0.88);
      polarCol += vec3(0.026, 0.064, 0.078) * spiral * eyeMask;

      // Subtle warm golden stratospheric veil when viewed obliquely (18° orbit stays harmonious).
      float obliqueHaze = smoothstep(0.18, 0.72, rim1) * 0.48;
      polarCol = mix(polarCol, vec3(0.560, 0.505, 0.425), obliqueHaze);

      albedo = mix(albedo, polarCol, northHoodMask * 0.90);
      cloudRelief += ((shoulder - trough) * 0.045 * hexGain - eyeMask * 0.04) * northHoodMask;
    }

    // Pure smooth oblate geometric normal (eliminates terminator sawtooth completely!).
    vec3 geomN = normalize(p / vec3(1.0, 0.9, 1.0));
    float mu = dot(geomN, sun);

    // Exact ring shadow projected onto Saturn's oblate globe (identical to saturnSurface).
    vec3 pos = p * vec3(1.0, 0.9, 1.0);
    float t = -pos.y / (abs(sun.y) > 0.001 ? sun.y : 0.001);
    float shade = band(length(pos.xz + t * sun.xz)).r
      * smoothstep(0.01, 0.06, abs(sun.y))
      * step(0.0, t)
      * clamp(uRingShadow, 0.0, 1.0);

    // Velvet satin gas-giant diffuse response; subtle relief strictly on the sunlit side.
    float lambert = max(0.0, mu);
    float minnaert = lambert > 0.0 ? pow(lambert, 0.84) * pow(max(0.0001, ndotv), 0.12) : 0.0;
    float reliefGate = smoothstep(0.06, 0.34, mu);
    float reliefLift = 1.0 + clamp(cloudRelief * 0.32, -0.035, 0.035) * reliefGate;
    float direct = mix(lambert, minnaert, 0.28) * reliefLift * (1.0 - 0.96 * sqrt(shade));
    float seasonal = mix(0.46, 1.04, smoothstep(-1.18, 0.34, lat));

    // Warm golden ring-shine bounce onto the shadowed hemisphere + subtle ambient glow.
    float nightSide = 1.0 - smoothstep(-0.32, 0.52, mu);
    float ringFacing = 0.35 + 0.65 * smoothstep(-0.08, 0.18, lat * sun.y);
    float ringBounce = exp(-absLat * 5.6) * 0.024
                     + nightSide * exp(-absLat * 3.8) * 0.038 * smoothstep(0.02, 0.22, abs(sun.y)) * ringFacing;

    // Soft creamy-amber Rayleigh limb scattering + faint cool twilight scattering whisper.
    float limbThin = pow(max(0.0001, rim1), 5.2);
    vec3 amberLimb = limb * vec3(0.35, 0.25, 0.15) * max(0.0, mu + 0.34);
    vec3 coolTwilight = limbThin * vec3(0.11, 0.18, 0.27)
      * smoothstep(-0.26, 0.52, mu)
      * (0.35 + 0.65 * smoothstep(0.68, 0.95, absLat));
    float tg = (mu + 0.01) / 0.14;
    float termGlow = exp(-tg * tg) * (1.0 - shade * 0.85);
    vec3 terminatorScat = vec3(0.072, 0.044, 0.024) * termGlow * (0.35 + 0.65 * limb);

    vec3 c = albedo * (0.004 + 1.13 * direct * seasonal)
           + albedo * vec3(1.08, 0.86, 0.60) * ringBounce
           + amberLimb + coolTwilight + terminatorScat;

    // Preserve exact dive telemetry lighting (pow(limb, 3) == (1-ndotv)^9) for /saturn/telemetry.
    float diveRim = limb * limb * limb;
    c = mix(c, c * 0.26 + diveRim * vec3(1.1, 0.72, 0.39) * max(0.04, mu + 0.34), dive);

    gl_FragColor = vec4(c, 1.0);
    #include <colorspace_fragment>
  }
`;
