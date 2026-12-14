export const PLANET_VERTEX_SHADER = /* glsl */ `
  varying vec2 surfaceUv;
  varying vec3 surfaceNormal;
  varying vec3 viewPosition;
  void main() {
    surfaceUv = uv;
    surfaceNormal = normalMatrix * normal;
    vec4 viewVertex = modelViewMatrix * vec4(position, 1.0);
    viewPosition = viewVertex.xyz;
    gl_Position = projectionMatrix * viewVertex;
  }
`;

export const PLANET_SURFACE_FRAGMENT_SHADER = /* glsl */ `
  varying vec2 surfaceUv;
  varying vec3 surfaceNormal;
  varying vec3 viewPosition;
  uniform sampler2D day, clouds, night, specular;
  uniform vec3 light, rim;
  uniform float cloudShift;
  uniform bool isEarth;
  void main() {
    vec3 normal = normalize(surfaceNormal);
    vec3 viewDir = normalize(-viewPosition);
    float sun = dot(normal, light);
    float daylight = isEarth ? smoothstep(-0.055, 0.90, sun) : smoothstep(-0.12, 0.82, sun);
    float facing = clamp(dot(normal, viewDir), 0.0, 1.0);
    float edge = pow(1.0 - facing, isEarth ? 7.0 : 4.0);
    vec3 ground = texture2D(day, surfaceUv).rgb;
    float cloud = isEarth ? texture2D(clouds, surfaceUv + vec2(cloudShift, 0.0)).r : 0.0;
    ground = mix(ground, vec3(0.86, 0.91, 1.0), cloud * 0.86);
    vec3 color = ground * ((isEarth ? 0.0045 : 0.008) + daylight * 0.94);
    if (isEarth) {
      float nightMask = 1.0 - smoothstep(-0.24, 0.10, sun);
      color += texture2D(night, surfaceUv).rgb * nightMask * vec3(0.34, 0.27, 0.19);
      float twilightOffset = (sun + 0.01) / 0.072;
      float twilight = exp(-twilightOffset * twilightOffset);
      color += vec3(0.95, 0.42, 0.18) * twilight * (0.007 + edge * 0.044);

      // Restrained grazing sunlight glint on open oceans (masked by clouds)
      float ocean = texture2D(specular, surfaceUv).r;
      float clearOcean = ocean * (1.0 - cloud * 0.88);
      vec3 halfVec = normalize(light + viewDir);
      float specAlign = max(dot(normal, halfVec), 0.0);
      float glintCore = pow(specAlign, 44.0) * 0.34;
      float glintSheen = pow(specAlign, 11.0) * 0.11;
      float oceanLit = smoothstep(-0.08, 0.36, sun);
      float fresnelBoost = 0.32 + 0.68 * pow(1.0 - facing, 3.0);
      vec3 glintTint = mix(vec3(0.76, 0.90, 1.0), vec3(1.0, 0.84, 0.66), twilight * 0.65);
      color += glintTint * clearOcean * oceanLit * fresnelBoost * (glintCore + glintSheen);
    }
    float rimLight = isEarth ? 0.90 * smoothstep(-0.14, 0.68, sun) : 0.52 * smoothstep(-0.24, 0.95, sun);
    color += rim * edge * (0.025 + rimLight);
    gl_FragColor = vec4(color, 1.0);
    #include <colorspace_fragment>
  }
`;

export const ATMOSPHERE_FRAGMENT_SHADER = /* glsl */ `
  varying vec3 surfaceNormal;
  varying vec3 viewPosition;
  uniform vec3 light, rim;
  uniform float surfaceRatio, rimGain;
  void main() {
    vec3 normal = normalize(surfaceNormal);
    float facing = dot(normal, normalize(-viewPosition));
    // Distance from the viewing ray to the planet center, in shell radii.
    float rayRadius = sqrt(max(0.0, 1.0 - facing * facing));
    float height = clamp((rayRadius - surfaceRatio) / (1.0 - surfaceRatio), 0.0, 1.0);
    float density = exp(-4.3 * height) * (1.0 - smoothstep(0.62, 1.0, height));
    float sunlit = smoothstep(-0.24, 0.62, dot(normal, light));
    vec3 glow = mix(rim * 0.54, rim, 1.0 - height);
    gl_FragColor = vec4(glow, density * (0.022 + 0.58 * sunlit) * rimGain);
    #include <colorspace_fragment>
  }
`;

export const URANUS_SURFACE_FRAGMENT_SHADER = /* glsl */ `
  varying vec2 surfaceUv;
  varying vec3 surfaceNormal;
  varying vec3 viewPosition;
  uniform vec3 light, rim;
  uniform float rimGain;
  void main() {
    vec3 normal = normalize(surfaceNormal);
    vec3 view = normalize(-viewPosition);
    float facing = clamp(dot(normal, view), 0.0, 1.0);
    float sun = dot(normal, light);
    // 收紧昼夜过渡，保留深邃深海青暗面与柔和青玉受光弧
    float daylight = smoothstep(-0.14, 0.88, sun);
    float terminator = exp(-pow((sun + 0.02) / 0.14, 2.0));
    float latitude = (surfaceUv.y - 0.5) * 2.0;
    float longitude = surfaceUv.x * 6.2831853;
    float drift = sin(longitude * 2.0 + latitude * 8.0) * 0.22 + sin(longitude * 5.0 - latitude * 13.0) * 0.08;
    // 丝滑克制的纬向甲烷云带与微淡极冠乳雾
    float bands =
      0.014 * sin(latitude * 13.0 + drift) +
      0.010 * sin(latitude * 29.0 - drift * 0.7) +
      0.006 * cos(latitude * 48.0 + drift * 0.5);
    float polarHood = smoothstep(0.46, 0.96, abs(latitude)) * 0.20;
    float eqBelt = exp(-pow(latitude / 0.24, 2.0)) * 0.05;

    vec3 deepShadow = vec3(0.012, 0.036, 0.056);
    vec3 midTeal = vec3(0.14, 0.42, 0.49);
    vec3 celadonLit = vec3(0.42, 0.72, 0.76);
    vec3 polarTint = vec3(0.68, 0.87, 0.90);

    vec3 albedo = mix(midTeal, celadonLit, smoothstep(0.08, 0.85, daylight));
    albedo = mix(albedo, polarTint, polarHood) + vec3(0.65, 0.92, 0.96) * (bands + eqBelt);
    // 临边大气雾化（真实冰巨星甲烷散射在球体边缘略微提亮泛青）
    float haze = pow(1.0 - facing, 2.6) * 0.16 * smoothstep(-0.15, 0.7, sun);
    vec3 color = mix(deepShadow, albedo, 0.04 + daylight * 0.92);
    color += vec3(0.28, 0.64, 0.70) * terminator * 0.055;
    color += rimGain * rim * (haze + pow(1.0 - facing, 5.5) * (0.035 + 0.56 * smoothstep(-0.16, 0.66, sun)));
    gl_FragColor = vec4(color, 1.0);
    #include <colorspace_fragment>
  }
`;

export const MOON_FRAGMENT_SHADER = /* glsl */ `
  varying vec2 surfaceUv;
  varying vec3 surfaceNormal;
  varying vec3 viewPosition;
  uniform vec3 light, ice;
  uniform float pattern;

  void main() {
    float lon = surfaceUv.x * 6.2831853 + pattern;
    float lat = (surfaceUv.y - 0.5) * 3.1415927;
    vec3 dir = vec3(cos(lon) * cos(lat), sin(lat), sin(lon) * cos(lat));
    // 极轻柔的冰壳反照率明暗变化，避免粗糙黑坑观感
    float frost = 0.04 * sin(dot(dir, vec3(9.0, 6.0, 8.0))) + 0.025 * cos(dot(dir, vec3(15.0, -11.0, 7.0)));
    vec3 normal = normalize(surfaceNormal);
    float sun = dot(normal, light);
    float facing = clamp(dot(normal, normalize(-viewPosition)), 0.0, 1.0);
    float lightLevel = 0.18 + 0.82 * smoothstep(-0.18, 0.78, sun);
    vec3 color = ice * (0.94 + frost) * lightLevel;
    color += vec3(0.76, 0.95, 0.98) * pow(1.0 - facing, 3.2) * (0.14 + 0.34 * smoothstep(-0.2, 0.75, sun));
    gl_FragColor = vec4(color, 1.0);
    #include <colorspace_fragment>
  }
`;

export const LUNA_VERTEX_SHADER = /* glsl */ `
  varying vec2 surfaceUv;
  varying vec3 surfaceNormal;
  varying vec3 viewPosition;
  void main() {
    surfaceUv = uv;
    surfaceNormal = normalize(normalMatrix * normal);
    vec4 viewVertex = modelViewMatrix * vec4(position, 1.0);
    viewPosition = viewVertex.xyz;
    gl_Position = projectionMatrix * viewVertex;
  }
`;

export const LUNA_SURFACE_FRAGMENT_SHADER = /* glsl */ `
  varying vec2 surfaceUv;
  varying vec3 surfaceNormal;
  varying vec3 viewPosition;
  uniform sampler2D day;
  uniform vec3 light;
  uniform float earthshine;

  void main() {
    vec3 macroNormal = normalize(surfaceNormal);
    vec3 viewDir = normalize(-viewPosition);
    float facing = clamp(dot(macroNormal, viewDir), 0.0, 1.0);

    vec3 texel = texture2D(day, surfaceUv).rgb;
    // Subtle photo-derived micro-relief so real craters catch raking light along the terminator
    float du = 1.0 / 2048.0;
    float dv = 1.0 / 1024.0;
    float lumC = dot(texel, vec3(0.299, 0.587, 0.114));
    float lumU = dot(texture2D(day, vec2(fract(surfaceUv.x + du), surfaceUv.y)).rgb, vec3(0.299, 0.587, 0.114));
    float lumV = dot(texture2D(day, vec2(surfaceUv.x, clamp(surfaceUv.y + dv, 0.001, 0.999))).rgb, vec3(0.299, 0.587, 0.114));

    vec3 upRef = abs(macroNormal.y) > 0.92 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
    vec3 tangent = normalize(cross(upRef, macroNormal));
    vec3 bitangent = cross(macroNormal, tangent);
    float reliefGain = 1.35 * smoothstep(0.05, 0.35, facing);
    vec3 bumpedNormal = normalize(
      macroNormal - tangent * ((lumU - lumC) * reliefGain) - bitangent * ((lumV - lumC) * reliefGain)
    );

    float sunMacro = dot(macroNormal, light);
    float sunLocal = dot(bumpedNormal, light);

    // Zero-atmosphere knife-edge lunar terminator + dusty regolith photometric curve
    float macroShadow = smoothstep(-0.04, 0.13, sunMacro);
    float diffuse = max(sunLocal, 0.0);
    float regolith = pow(diffuse, 0.78) * (0.76 + 0.24 / max(0.34, diffuse + facing));
    float directLight = regolith * macroShadow;

    // Gentle cool-silver lunar color grade harmonizing with the observatory palette
    vec3 albedo = mix(texel, texel * vec3(0.95, 0.98, 1.04), 0.55);

    // Soft cool-blue Earthshine kissing the dark lunar hemisphere
    float nightMask = 1.0 - smoothstep(-0.06, 0.16, sunMacro);
    vec3 earthDir = normalize(vec3(-0.46, 0.36, 0.81));
    float earthFacing = 0.44 + 0.56 * max(dot(bumpedNormal, earthDir), 0.0);
    vec3 earthshineTint = vec3(0.065, 0.125, 0.24) * earthshine * earthFacing * nightMask;

    // Crisp vacuum sunlit limb sheen + subtle blue dark-limb rim
    float sunlitLimb = pow(1.0 - facing, 5.0) * smoothstep(-0.02, 0.38, sunMacro) * 0.24;
    float earthLimb = pow(1.0 - facing, 3.8) * nightMask * earthshine * 0.13;

    vec3 color = albedo * (directLight * 1.18 + 0.005);
    color += albedo * earthshineTint;
    color += vec3(0.86, 0.92, 0.99) * sunlitLimb;
    color += vec3(0.34, 0.58, 0.88) * earthLimb;

    gl_FragColor = vec4(color, 1.0);
    #include <colorspace_fragment>
  }
`;

export const URANUS_RING_VERTEX_SHADER = /* glsl */ `
  varying vec3 ringPosition;
  varying float ringRadius;
  varying vec2 ringPlanePosition;
  void main() {
    ringPosition = mat3(modelMatrix) * position;
    ringRadius = length(position.xy);
    ringPlanePosition = position.xy;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const URANUS_RING_FRAGMENT_SHADER = /* glsl */ `
  varying vec3 ringPosition;
  varying float ringRadius;
  varying vec2 ringPlanePosition;
  uniform vec3 sunDirection;
  uniform float planetRadius;
  uniform vec2 timelineDirection;
  uniform float timelineStrength;
  float band(float at, float width) {
    float d = (ringRadius - at) / width;
    return exp(-d * d);
  }
  void main() {
    // 纤细锐利的真实天王星暗冰环层次：微弱内尘带 + 多道细冰丝（α/β/η/γ/δ）+ 醒目的外侧 ε 环
    float dustVeil = 0.028 * band(1.56, 0.15);
    float fineRings =
      0.11 * band(1.365, 0.005) +
      0.15 * band(1.428, 0.0055) +
      0.13 * band(1.462, 0.0045) +
      0.19 * band(1.525, 0.005) +
      0.24 * band(1.578, 0.006) +
      0.21 * band(1.632, 0.005) +
      0.46 * band(1.735, 0.0115) +
      0.085 * band(1.795, 0.0055);
    float density = dustVeil + fineRings;

    float axial = dot(ringPosition, sunDirection);
    float shadowDistance = length(ringPosition - axial * sunDirection) / planetRadius;
    // 背光侧落入天王星本体阴影（保留极微弱深空散射避免硬生截断）
    float sunlight = axial < 0.0 ? mix(0.055, 1.0, smoothstep(0.985, 1.035, shadowDistance)) : 1.0;
    float selectedArc = pow(max(0.0, dot(normalize(ringPlanePosition), timelineDirection)), 38.0);
    float timelineGlow = timelineStrength * selectedArc * (0.76 * band(1.735, 0.013) + 0.135 * band(1.735, 0.036));
    float alpha = clamp(density * sunlight + timelineGlow, 0.0, 1.0);
    if (alpha < 0.004) discard;

    vec3 ringTint = mix(vec3(0.46, 0.70, 0.76), vec3(0.78, 0.95, 0.97), clamp(fineRings * 1.45, 0.0, 1.0));
    vec3 color = mix(ringTint * (0.62 + density * 0.65), vec3(0.5, 0.95, 1.0), clamp(timelineGlow * 1.9, 0.0, 1.0));
    gl_FragColor = vec4(color, alpha);
    #include <colorspace_fragment>
  }
`;
