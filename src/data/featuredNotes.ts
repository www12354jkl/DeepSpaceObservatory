export interface FeaturedNote {
  slug: string;
  shortLabel: string;
  title: string;
  meta: string;
  satPos: 'top-left' | 'top-right' | 'bottom-right';
  satAngle: number;
  paragraphs: string[];
}

export const FEATURED_NOTES: FeaturedNote[] = [
  {
    slug: 'flight',
    shortLabel: '星际飞行',
    title: '星际飞行是怎么做的',
    meta: 'Mars Satellite · Camera & Motion',
    satPos: 'top-left',
    satAngle: -2.42,
    paragraphs: [
      '这次飞行由相机完成。地球和火星各自待在同一个 Three.js 场景里，拉开真实的 Z 轴纵深。',
      '起飞时镜头沿着地球边缘绕弧离轨，中段拉宽视野穿过三维微光星尘，临近火星时带着轻微侧倾减速俯冲，最后平稳回正停在暖橙弧光旁。',
    ],
  },
  {
    slug: 'shader',
    shortLabel: '晨昏线',
    title: '用 Shader 写一道晨昏线',
    meta: 'Mars Satellite · Shaders',
    satPos: 'top-right',
    satAngle: -0.58,
    paragraphs: [
      '在视图空间计算法线与太阳方向的点积，让太阳停留在左后上方黄金弧光位，地球陆地按真实 UTC 经度以 1 天 1 圈的真实速度自西向东运转。',
      '越过暖橙瑞利散射晨昏线进入暗面后，地表城市灯火自然亮起，高空云层则以极缓慢的独立速度微漂。',
    ],
  },
  {
    slug: 'satellite',
    shortLabel: '卫星结构',
    title: '为什么把笔记挂成卫星',
    meta: 'Mars Satellite · Architecture',
    satPos: 'bottom-right',
    satAngle: 0.72,
    paragraphs: [
      '主干轨道只放行星级大板块，月球作为卫星连在地球旁，火星则把最常看或最得意的几篇长文挂成外围卫星。',
      '打开太阳系总星图时，既能一眼看懂全站骨架，又能跳过列表直接飞进某篇代表作。',
    ],
  },
];

export const FEATURED_NOTES_BY_SLUG: Record<string, FeaturedNote> = Object.fromEntries(
  FEATURED_NOTES.map((note) => [note.slug, note]),
);
