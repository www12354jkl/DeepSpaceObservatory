import { OBSERVATORY_OVERLAYS } from './proceduralNebula';

// Field C. All layers sample the full sky, without a spine or a central falloff.
export const NEBULA_FIELD_FRAGMENT = /* glsl */ `
  varying vec2 screen;
  varying vec3 sunrise;
  uniform float clock, uStandalone;
  uniform float aspect, pan, surge, uNebulaTime, uDetail;
  uniform float uTurbulence, uRim, uDust, uExposure, uSurgeWave;
  uniform vec2 cursor, uCursorVel;
  uniform vec4 tint;

  ${OBSERVATORY_OVERLAYS}

  float hash(vec2 p) {
    vec3 q = fract(p.xyx * vec3(.1031, .1030, .0973));
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }

  float noise2(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f*f*(3.0-2.0*f);
    return mix(mix(hash(i), hash(i+vec2(1,0)), f.x),
               mix(hash(i+vec2(0,1)), hash(i+1.0), f.x), f.y);
  }

  // Rotate each octave to avoid axis-aligned wisps. Signed around zero.
  float field(vec2 p, int octaves) {
    float a = .57, sum = 0.0;
    for (int i=0; i<8; i++) {
      if (i>=octaves) break;
      sum += a * (noise2(p)-.5);
      p = mat2(1.62,1.23,-1.23,1.62) * p + vec2(9.3,2.7);
      a *= .54;
    }
    return sum;
  }

  vec3 palette(vec3 earth, vec3 mars, vec3 ice, vec3 moon, vec3 gold) {
    return earth * max(0.0,1.0-dot(tint,vec4(1))) + mars*tint.x + ice*tint.y + moon*tint.z + gold*tint.w;
  }

  void main() {
    int detail = uDetail < .85 ? 5 : 7;
    vec2 uv = (screen-.5)*vec2(aspect,1.0);
    vec2 p = uv * mix(1.48,1.0,smoothstep(.46,1.28,aspect)) + vec2(4.2,8.7);
    p += vec2(pan*.056,0.0) - cursor*.005;
    float t = uNebulaTime;
    vec2 wind = vec2(.86,.50) * t;
    vec2 q = vec2(field(p*2.4,4), field(p*2.4+7.1,4));
    vec2 bend = p + q * (.20*uTurbulence);
    vec2 eddy = vec2(field(bend*4.8,5),field(bend*4.8-5.9,5));
    vec2 gas = bend + eddy * (.09*uTurbulence);

    float depth = field(p*2.8+q*.5,detail);
    float hue = smoothstep(-.17,.16,field(bend*3.6+2.5,4));
    float haze = field(gas*5.6-wind*.002,detail);
    float clouds = smoothstep(-.26,.32,depth*.51+haze*.91);
    vec3 blue = palette(vec3(.105,.32,.60),vec3(.61,.24,.12),vec3(.10,.47,.56),vec3(.31,.38,.49),vec3(.62,.45,.26));
    vec3 violet = palette(vec3(.33,.15,.58),vec3(.39,.12,.23),vec3(.14,.22,.49),vec3(.25,.24,.39),vec3(.39,.24,.27));
    vec3 gasColor = mix(blue,violet,hue);

    // A folded sheet of dust. Light catches one edge while the far side absorbs it.
    float grit = field(p*47.0+eddy*2.4-wind*.031,detail-1);
    float sheet = field(gas*6.7+1.7,detail+1) + .19*depth + .17*grit;
    float dust = smoothstep(-.045,.13,sheet) * uDust;
    float transmission = exp(-1.45*dust);
    float rim = exp(-abs(sheet+.026)*39.0);
    float knots = smoothstep(-.03,.26,haze+.31*depth);
    vec2 brush = uv-cursor*vec2(aspect,1.0)*.5;
    vec2 front = gas-uv*surge*.012-cursor*.008-clamp(uCursorVel,vec2(-1),vec2(1))*.006*exp(-dot(brush,brush)*36.0);
    float strand = field(front*13.0-wind*.032,detail);
    float veil = exp(-abs(strand)*21.0)*smoothstep(-.1,.18,haze);
    float grain = field(front*28.0-wind*.043,4) + .6*grit;
    // A second, finer web crosses low-density gaps independently of the dust sheet.
    float web = field(p*8.7 + eddy*.85 - wind*.006,detail);
    float lace = smoothstep(-.14,.25,web+.36*grain);

    // Sparse light echoes illuminate the existing sheet without moving the dust.
    float cycle = floor(t/106.0);
    vec2 origin = vec2(hash(vec2(cycle,1)),hash(vec2(cycle,2)))-.5;
    float age = (mod(t,106.0)-37.0-origin.x*26.0)/15.0;
    float path = length(uv-origin*.68)+.07*sheet-age*.46;
    float echo = exp(-path*path*220.0)*smoothstep(0.0,.2,age)*(1.0-smoothstep(.5,1.0,age))*uSurgeWave;
    vec3 light = gasColor * (.038 + clouds*clouds*.64 + knots*.23);
    light *= transmission*(1.0+.7*grain);
    vec3 edge = mix(gasColor,vec3(.82,.91,1.0),.38);
    light += edge * (rim*(.045+.65*knots)*uRim + .13*veil) * max(.0,.68+grain) * (1.0+echo);
    light += mix(violet,blue,.64) * (.075*lace+.19*lace*lace) * (.86+grit);
    light += gasColor * echo*clouds*.3;
    float title = 1.0-smoothstep(.0,.33,length((screen-vec2(.16,.53))*vec2(.85,1.)));
    light *= (1.0-.54*title)*(1.0-.25*tint.z)*uExposure;
    light += vec3(.009,.015,.037);
    // Keep the orbital rail and compass legible without dimming the lab study.
    float portrait = 1.0 - smoothstep(.58, 1.18, aspect);
    float rail = smoothstep(.10, .36, screen.y);
    float compass = smoothstep(.80, .99, screen.y);
    float gain = mix(.18, .88, rail) * (1.0 - .52*compass);
    gain *= 1.0 - .55*portrait*(1.0 - smoothstep(.36, .61, screen.y));
    light = observatoryOverlays(screen, light * mix(gain, 1.0, uStandalone));
    float intensity = max(max(light.r, light.g), light.b);
    float alpha = min(1.0, max(intensity, .36*dust));
    gl_FragColor = vec4(light/alpha,alpha);
  }
`;
