import { ringFlow } from './ringFlow';

export const saturnVertex = /* glsl */ `
  varying vec3 p, n, eye;
  varying vec2 tex;
  void main() {
    p = position;
    tex = uv;
    n = normalMatrix * normal;
    vec4 mv = modelViewMatrix * vec4(position, 1.);
    eye = -mv.xyz;
    gl_Position = projectionMatrix * mv;
  }
`;

const eclipse = /* glsl */ `
  uniform vec3 sun;
  uniform float clock;
  // Scale into unit-sphere space before finding the closest point on the solar ray.
  float sunlight(vec3 point) {
    vec3 stretch = vec3(1.,1./.9,1.);
    vec3 ray = normalize(sun*stretch);
    vec3 v = point*stretch;
    float dist = length(v - ray*min(0.,dot(ray,v)));
    return mix(.075,1.,smoothstep(.967,1.033,dist));
  }
`;

const common = eclipse + /* glsl */ `
  uniform float dive;
  uniform sampler2D profile;
  varying vec3 p, n, eye;
  varying vec2 tex;
  // Mipmapped radial profile is identical for visible rings and cast shadows.
  vec2 band(float r) {
    return texture2D(profile,vec2((r-1.)/1.4,.5)).rg;
  }
`;

export const saturnSurface = common + /* glsl */ `
  uniform sampler2D albedo;
  uniform bool mapped;
  void main() {
    vec3 normal = normalize(p / vec3(1.,.9,1.));
    float mu = dot(normal, sun);
    float latitude = p.y;
    float drift = clock*(.00055 + .00009*sin(latitude*26.));
    vec2 uv = tex + vec2(drift, .00045*sin(tex.x*50.265+latitude*74.+clock*.05));
    vec3 base = mapped ? texture2D(albedo,uv).rgb :
      vec3(.85,.64,.43)*(.86+.09*sin(latitude*52.)+.04*sin(latitude*178.));
    // Longitudinal harmonics are periodic at the texture seam.
    float lon = (tex.x + clock*.0005)*6.2831853;
    float jet = latitude*355. + 1.3*sin(lon*11.+latitude*34.) + .6*sin(lon*23.-latitude*28.);
    float wisps = sin(jet)*sin(jet*.47+sin(lon*18.));
    float detail = (1.-smoothstep(.003,.012,fwidth(latitude)))*(1.-latitude*latitude);
    base = mix(base,vec3(.9,.68,.46),.13)*vec3(1.08,.92,.86);
    base *= 1. + detail*(.051*wisps+.026*sin(latitude*155.));
    base *= mix(vec3(1.),vec3(.55,.68,.85),smoothstep(.79,.99,abs(latitude)));
    float limb = pow(1.-clamp(dot(normalize(n),normalize(eye)),0.,1.),3.);
    vec3 pos = p*vec3(1.,.9,1.);
    float t = -pos.y/(abs(sun.y)>.001 ? sun.y : .001);
    float shade = band(length(pos.xz+t*sun.xz)).r *
      smoothstep(.01,.06,abs(sun.y))*step(.0,t);
    float direct = max(0.,mu)*(1.-.96*sqrt(shade));
    float bounce = exp(-abs(latitude)*6.) * .023;
    vec3 c = base*(.004+bounce+1.13*direct*smoothstep(-1.25,.34,latitude)) + limb*vec3(.32,.23,.14)*max(0.,mu+.32);
    c = mix(c, c*.26 + pow(limb,3.)*vec3(1.1,.72,.39)*max(.04,mu+.34), dive);
    gl_FragColor = vec4(c,1.);
    #include <colorspace_fragment>
  }
`;

export const saturnRings = common + ringFlow + /* glsl */ `
  uniform float screenHeight;
  uniform bool compact;
  uniform vec4 scan;
  uniform float reveal;
  void main() {
    float r = length(p.xy);
    vec2 layer = band(r);
    float detail = 1.-smoothstep(.003,.024,fwidth(r));
    float a = atan(p.y,p.x);
    float motion = iceFlow(a,r,clock) * detail;
    // Neighbouring wakes fade out before the midpoint, so sample only one.
    vec3 lane = r < 1.55 ? vec3(1.465,.014,1.1)
              : r < 1.72 ? vec3(1.628,.012,2.3)
              : r < 1.87 ? vec3(1.816,.018,.7)
              : r < 2.01 ? vec3(1.913,.009,4.1)
              : r < 2.18 ? vec3(2.116,.016,3.8)
              : vec3(2.239,.009,1.9);
    float wake = detail*iceWake(a,r,lane.x,lane.y,clock,lane.z);
    float light = sunlight(vec3(p.x,0.,-p.y));
    float grain = compact ? 0. : .06*sin(r*975.)*(1.-smoothstep(.001,.004,fwidth(r)));
    float strength = layer.g*(1.+.46*motion+grain);
    vec3 c = mix(vec3(.085,.056,.046),vec3(.92,.66,.45),strength);
    c += vec3(.94,.77,.51)*wake;
    float alpha = clamp(layer.r*(1.+.23*motion+.45*wake),0.,.98);
    if (reveal > 0.) {
      float arc = abs(atan(sin(a-scan.z),cos(a-scan.z)));
      float width = max(fwidth(r),.001);
      float inside = smoothstep(scan.x-width,scan.x+width,r)
                   * (1.-smoothstep(scan.y-width,scan.y+width,r));
      float edge = 1.-smoothstep(.0,.002+width,min(abs(r-scan.x),abs(r-scan.y)));
      float trace = 1.-smoothstep(.0,.005+width,abs(r-scan.w));
      float extent = 1.25 * reveal * (2.-reveal);
      float sweep = 1.-smoothstep(.0,.10,abs(arc-extent));
      float glow = (1.-smoothstep(.0,extent+.001,arc))*smoothstep(.0,.34,reveal);
      float signal = glow*(.24*inside+.86*edge+1.25*trace)
                   + sweep*inside*sin(reveal*3.14159)*.98;
      c += vec3(1.,.66,.21)*signal;
      alpha = min(1.,alpha+.69*signal);
    }
    if (dive > 0.) {
      float ringCell = floor(r * 780.);
      float angCell = floor(fract((a - orbitalRate(r) * clock) / 6.2831853) * floor(ringCell * 6.2831853));
      vec2 h = fract(vec2(ringCell, angCell) * vec2(.1031, .1030));
      h += dot(h, h.yx + 33.33);
      float flecks = fract((h.x + h.y) * h.x);
      c *= mix(1., .54 + .36*flecks, dive);
      c += vec3(1.,.73,.38)*dive*smoothstep(.962,1.,flecks)*(.55+.45*sin(clock*5.5+r*4200.));
      alpha *= mix(1.,smoothstep(.53,.70,1.-gl_FragCoord.y/screenHeight),dive*.94);
    }
    gl_FragColor = vec4(c*light,alpha);
    #include <colorspace_fragment>
  }
`;

export const iceVertex = eclipse + ringFlow + /* glsl */ `
  varying float spark;
  void main(){
    float r = position.x;
    float a = position.y + orbitalRate(r)*clock;
    float phase = position.z*147.;
    vec3 pt = vec3(r*cos(a),.004*sin(a+phase),-r*sin(a));
    vec4 mv = modelViewMatrix*vec4(pt,1.);
    vec3 light = normalize(mat3(modelViewMatrix)*sun);
    float angle = dot(normalize(-mv.xyz),light);
    float glint = pow(max(0.,sin(clock*(.31+.46*position.z)+phase+angle*4.)),52.);
    spark = (.032+.69*glint)*sunlight(pt)*smoothstep(.0,.28,5./max(.01,-mv.z));
    gl_PointSize = 1.2+2.4*glint;
    gl_Position = projectionMatrix*mv;
  }
`;

export const iceFragment = /* glsl */ `
  varying float spark;
  void main(){
    float fade = 1.-smoothstep(.05,.5,length(gl_PointCoord-.5));
    gl_FragColor = vec4(1.,.92,.76,spark*fade);
  }
`;

export const titanSurface = eclipse + /* glsl */ `
  uniform vec3 titanPos;
  uniform float titanHover;
  varying vec3 p, n, eye;
  void main() {
    vec3 normal = normalize(p);
    float mu = dot(normal, sun);
    float ecl = sunlight(titanPos);
    float lat = normal.y;
    float band = .93 + .06*sin(lat*9. + .7) + .025*sin(lat*21. - .4);
    vec3 albedo = mix(vec3(.84,.46,.16), vec3(.98,.72,.34), smoothstep(-.36,.58,lat)) * band;
    albedo *= mix(1., .74, smoothstep(.66,.96,lat));
    // Thick N2/CH4 atmosphere softens the terminator compared with airless moons.
    float direct = pow(smoothstep(-.22,.88,mu), 1.24) * ecl;
    float ndotv = clamp(dot(normalize(n), normalize(eye)), 0., 1.);
    float limb = pow(1. - ndotv, 2.35);
    float rimSun = smoothstep(-.38,.54,mu) * ecl;
    vec3 orangeScatter = vec3(1.12,.58,.18) * limb * (.32 + .78*rimSun);
    vec3 blueHaze = vec3(.52,.78,1.) * pow(1. - ndotv, 5.2) * (.18 + .54*rimSun);
    vec3 night = vec3(.028,.021,.028) + vec3(.1,.058,.026) * (1. - ndotv);
    vec3 c = night + albedo * (.04 + 1.12*direct) + orangeScatter + blueHaze;
    c *= 1. + .18*titanHover;
    gl_FragColor = vec4(c, 1.);
    #include <colorspace_fragment>
  }
`;

export const titanHalo = eclipse + /* glsl */ `
  uniform float dive;
  uniform vec3 titanPos;
  uniform float titanHover;
  varying vec3 p, n, eye;
  void main() {
    float edge = clamp(dot(normalize(-n), normalize(eye)), 0., 1.);
    float glow = pow(edge, 2.8);
    float sunSide = smoothstep(-.48,.72,dot(normalize(p), sun));
    float ecl = sunlight(titanPos);
    float fade = 1. - smoothstep(.0,.35,dive);
    vec3 c = mix(vec3(.96,.52,.16), vec3(1.,.78,.42), edge) * (.28 + .72*sunSide) * ecl;
    float alpha = glow * (.58 + .42*titanHover) * fade;
    gl_FragColor = vec4(c, alpha);
    #include <colorspace_fragment>
  }
`;

export const titanTrailVertex = /* glsl */ `
  attribute float aArc;
  varying float vArc;
  void main() {
    vArc = aArc;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
  }
`;

export const titanTrailFragment = /* glsl */ `
  uniform float dive;
  uniform float titanHover;
  varying float vArc;
  void main() {
    float gap = smoothstep(.022,.06,abs(vArc));
    float wake = step(vArc, 0.) * pow(max(0., 1. - abs(vArc)/.62), 1.85);
    float lead = step(0., vArc) * pow(max(0., 1. - vArc/.26), 1.45)
      * smoothstep(.22,.66,sin(vArc*185.)) * .58;
    float fade = 1. - smoothstep(.0,.35,dive);
    float alpha = (wake + lead) * gap * (.28 + .54*titanHover) * fade;
    vec3 c = mix(vec3(.96,.72,.38), vec3(1.,.9,.68), titanHover * .65 + wake * .35);
    gl_FragColor = vec4(c, alpha);
    #include <colorspace_fragment>
  }
`;
