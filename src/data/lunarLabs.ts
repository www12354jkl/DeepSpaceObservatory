export type LunarLabId = 'terminator' | 'slingshot' | 'bezier';

export interface LunarLabControl {
  key: string;
  label: string;
  unit: string;
  min: number;
  max: number;
  step: number;
  defaultValue: number;
}

export interface LunarLabModule {
  id: LunarLabId;
  code: string;
  craterName: string;
  coordLabel: string;
  /** Selenographic latitude in degrees (-90..+90, north positive). */
  lat: number;
  /** Selenographic longitude in degrees (-180..+180, east positive). */
  lon: number;
  title: string;
  tabLabel: string;
  subtitle: string;
  category: string;
  summary: string;
  notes: readonly string[];
  snippetLang: string;
  snippet: string;
  controls: readonly [LunarLabControl, LunarLabControl];
}

export const LUNAR_LAB_PATH = '/moon/lab';

export function lunarLabHashPath(id: LunarLabId): string {
  return `${LUNAR_LAB_PATH}#${id}`;
}

export const LUNAR_LABS: readonly LunarLabModule[] = [
  {
    id: 'terminator',
    code: 'STN-01',
    craterName: 'Mare Tranquillitatis',
    coordLabel: '0.7°N 23.5°E',
    lat: 1,
    lon: 24,
    title: 'Terminator Shader Lab',
    tabLabel: 'Terminator Lab',
    subtitle: '用 Shader 写一道晨昏线',
    category: 'GLSL · Photometry',
    summary:
      'Compare atmospheric Rayleigh twilight scattering with the Moon’s vacuum knife-edge terminator and cool Earthshine fill.',
    notes: [
      '行星的晨昏线不是简单的明暗二分：地球有一层大气折射出的暖橙薄暮带，而月球几乎没有大气，光线掠过撞击坑壁时会拉出极其锋利的明暗对比。',
      '在着色器里，我们同时采样宏观球面法线与微观撞击坑高度场法线，再按月相角动态叠加地球反射的冷蓝色地照（Earthshine），让暗面在深空中依然保有雕塑感。',
    ],
    snippetLang: 'glsl',
    snippet: `float sunMacro = dot(macroNormal, uSunDir);
float sunLocal = dot(bumpedNormal, uSunDir);
float terminator = smoothstep(-0.02, 0.14, sunMacro);
float relief = pow(max(sunLocal, 0.0), 0.72) * terminator;
vec3 earthshine = vec3(0.14, 0.24, 0.40) * (1.0 - terminator) * uEarthshine;`,
    controls: [
      { key: 'sunAngle', label: 'Sun Elevation', unit: '°', min: -75, max: 75, step: 1, defaultValue: 18 },
      { key: 'scatter', label: 'Atmosphere Softness', unit: '%', min: 0, max: 100, step: 2, defaultValue: 16 },
    ],
  },
  {
    id: 'slingshot',
    code: 'STN-02',
    craterName: 'Copernicus',
    coordLabel: '9.6°N 20.1°W',
    lat: 9.6,
    lon: -20.1,
    title: 'Gravity Slingshot Sandbox',
    tabLabel: 'Slingshot Sandbox',
    subtitle: '地月引力弹弓沙盒',
    category: 'Orbital · Mechanics',
    summary: 'Explore how approach speed and periapsis altitude change a lunar flyby.',
    notes: [
      '把中央峰当作月心标记，青色曲线代表探测器相对月球的双曲线轨道。地貌用于定位和展示，轨迹与地表不按同一比例绘制。',
      'Velocity 是远离月球时的相对速度，Periapsis 是近月点距月面的高度。保持速度不变，降低高度，观察出射方向怎样改变。',
      '这里采用月心二体模型，入射和出射的远场速率相等，速度方向会改变。未计算地球和太阳引力。',
    ],
    snippetLang: 'ts',
    snippet: `const e = 1 + ((1737.4 + altitude) * velocity ** 2) / 4902.8;
const turn = 2 * Math.asin(1 / e);`,
    controls: [
      { key: 'periapsis', label: 'Periapsis', unit: ' km', min: 180, max: 1800, step: 20, defaultValue: 540 },
      { key: 'velocity', label: 'Entry Speed', unit: ' km/s', min: 0.8, max: 2.6, step: 0.05, defaultValue: 1.45 },
    ],
  },
  {
    id: 'bezier',
    code: 'STN-03',
    craterName: 'Tycho Crater',
    coordLabel: '43.3°S 11.2°W',
    lat: -41,
    lon: -11,
    title: 'Orbital Bézier Flight',
    tabLabel: 'Orbital Bézier',
    subtitle: '星际航线是怎么做的',
    category: 'Camera · Spline',
    summary:
      'Inspect how cubic Bézier camera arcs, derivative speed curves, and mid-flight turn braking keep interplanetary flights fluid.',
    notes: [
      '在深空观测站里，所有星球之间的跨轨飞跃都不是直线插值：起飞和进近由三次贝塞尔曲线控制抬升弧度，再叠加导数驱动的巡航倾转（Roll）与视野微张（FOV Surge）。',
      '即使在飞行半途点击折返或切换目标，引擎也会捕获当前瞬时相机位置与速度矢量作为新曲线的切线起点，保证零跳变、带惯性的丝滑转向。',
    ],
    snippetLang: 'ts',
    snippet: `const w = 1 - Math.pow(1 - clamp(u, 0, 1), 1.28);
const eased = smootherstep(w, 0, 1);
evalCubic(fromPos, cp1, cp2, toPos, eased, cameraPos);
const roll = flightDir * 0.052 * Math.sin(Math.PI * eased);`,
    controls: [
      { key: 'lift', label: 'Cruise Arc Lift', unit: '×', min: 0.2, max: 1.6, step: 0.05, defaultValue: 0.9 },
      { key: 'progress', label: 'Flight Scrub', unit: '%', min: 0, max: 100, step: 1, defaultValue: 46 },
    ],
  },
];

export function isLunarLabId(value: string): value is LunarLabId {
  return LUNAR_LABS.some((item) => item.id === value);
}

export function getLunarLab(id: LunarLabId): LunarLabModule {
  return LUNAR_LABS.find((item) => item.id === id) ?? LUNAR_LABS[0]!;
}
