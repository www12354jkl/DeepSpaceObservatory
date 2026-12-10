export type WorldKey = 'earth' | 'moon' | 'mars' | 'saturn' | 'uranus';

export interface WorldMeta {
  key: WorldKey;
  /** 英文显示名（用于 UI、标度尺、星图与抵达仪式） */
  name: string;
  /** 轨道编目大写名 */
  catalog: string;
  /** 英文板块短名 */
  section: string;
  /** 英文主标题 */
  heading: string;
  /** 英文板块副标 */
  intro: string;
  route: string;
  au: number;
  accent: string;
  kind: 'planet' | 'satellite';
  parent?: WorldKey;
}

export const WORLDS: Record<WorldKey, WorldMeta> = {
  earth: {
    key: 'earth',
    name: 'Earth',
    catalog: 'EARTH',
    section: 'Home',
    heading: 'Deep Space Observatory',
    intro: 'Projects, public technical notes, and quiet experiments across the solar system.',
    route: '/',
    au: 1.0,
    accent: '#a8d9ff',
    kind: 'planet',
  },
  moon: {
    key: 'moon',
    name: 'Luna',
    catalog: 'LUNA',
    section: 'Lab',
    heading: 'Lunar Lab',
    intro: 'Selected builds, live demos, and small interactive experiments in near-Earth orbit.',
    route: '/moon',
    au: 1.0,
    accent: '#d9e4f2',
    kind: 'satellite',
    parent: 'earth',
  },
  mars: {
    key: 'mars',
    name: 'Mars',
    catalog: 'MARS',
    section: 'Outpost',
    heading: 'Mars Outpost',
    intro: 'Orbital survey above Jezero crater — descend to the surface outpost to explore featured projects.',
    route: '/mars',
    au: 1.52,
    accent: '#ffc0a7',
    kind: 'planet',
  },
  saturn: {
    key: 'saturn',
    name: 'Saturn',
    catalog: 'SATURN',
    section: 'Tokens',
    heading: 'Token Telemetry',
    intro: 'Daily and monthly AI usage, rolling trends, and model-by-model token breakdown.',
    route: '/saturn',
    au: 9.54,
    accent: '#eed59b',
    kind: 'planet',
  },
  uranus: {
    key: 'uranus',
    name: 'Uranus',
    catalog: 'URANUS',
    section: 'About',
    heading: 'Uranus',
    intro: 'About · Revolving at 97.77°',
    route: '/uranus',
    au: 19.22,
    accent: '#9cd8db',
    kind: 'planet',
  },
};

/** 太阳系主干行星（不含作为地球卫星的月球） */
export const MAIN_PLANETS: WorldMeta[] = [WORLDS.earth, WORLDS.mars, WORLDS.saturn, WORLDS.uranus];

/** 地球从属卫星 */
export const EARTH_SATELLITES: WorldMeta[] = [WORLDS.moon];
