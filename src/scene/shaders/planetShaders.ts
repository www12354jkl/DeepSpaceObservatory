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
  uniform float surfaceRatio;
  void main() {
    vec3 normal = normalize(surfaceNormal);
    float facing = dot(normal, normalize(-viewPosition));
    // Distance from the viewing ray to the planet center, in shell radii.
    float rayRadius = sqrt(max(0.0, 1.0 - facing * facing));
    float height = clamp((rayRadius - surfaceRatio) / (1.0 - surfaceRatio), 0.0, 1.0);
    float density = exp(-4.3 * height) * (1.0 - smoothstep(0.62, 1.0, height));
    float sunlit = smoothstep(-0.24, 0.62, dot(normal, light));
    vec3 glow = mix(rim * 0.54, rim, 1.0 - height);
    gl_FragColor = vec4(glow, density * (0.022 + 0.58 * sunlit));
    #include <colorspace_fragment>
  }
`;
