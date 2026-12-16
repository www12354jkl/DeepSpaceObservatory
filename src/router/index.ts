import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router';
import type { WorldKey } from '@/config/worlds';
import EarthHomeView from '@/views/EarthHomeView.vue';
import MoonLabView from '@/views/MoonLabView.vue';
import MarsNotesView from '@/views/MarsNotesView.vue';
import SaturnTokensView from '@/views/SaturnTokensView.vue';
import UranusAboutView from '@/views/UranusAboutView.vue';
import { MARS_ORBIT_PATH, MARS_README_PATH, MARS_SURFACE_PATH } from '@/data/marsProjects';
import { LUNAR_LAB_PATH } from '@/data/lunarLabs';

declare module 'vue-router' {
  interface RouteMeta {
    world: WorldKey;
    title: string;
    detail?: boolean;
    detailPath?: string;
    marsSurface?: 'landing' | 'readme';
  }
}

const routes: RouteRecordRaw[] = [
  {
    path: '/',
    name: 'earth',
    component: EarthHomeView,
    meta: { world: 'earth', title: 'Deep Space Observatory' },
  },
  {
    path: '/moon',
    name: 'moon',
    component: MoonLabView,
    meta: { world: 'moon', detail: false, detailPath: LUNAR_LAB_PATH, title: 'Luna · Lab — Deep Space Observatory' },
  },
  {
    path: LUNAR_LAB_PATH,
    name: 'moon-lab',
    component: MoonLabView,
    meta: { world: 'moon', detail: true, detailPath: LUNAR_LAB_PATH, title: 'Luna · Lab Chamber — Deep Space Observatory' },
  },
  {
    path: MARS_ORBIT_PATH,
    name: 'mars',
    component: MarsNotesView,
    meta: { world: 'mars', title: 'Mars Orbit — Deep Space Observatory' },
  },
  {
    path: MARS_SURFACE_PATH,
    name: 'mars-surface',
    component: MarsNotesView,
    meta: { world: 'mars', marsSurface: 'landing', title: 'Mars Outpost — Deep Space Observatory' },
  },
  {
    path: MARS_README_PATH,
    name: 'mars-readme',
    component: MarsNotesView,
    meta: { world: 'mars', marsSurface: 'readme', title: 'Mars · Project README — Deep Space Observatory' },
  },
  {
    path: '/mars/orbit',
    redirect: MARS_ORBIT_PATH,
  },
  {
    path: '/mars/:slug',
    name: 'mars-note',
    component: MarsNotesView,
    meta: { world: 'mars', title: 'Mars Note — Deep Space Observatory' },
  },
  {
    path: '/saturn',
    name: 'saturn',
    component: SaturnTokensView,
    meta: { world: 'saturn', detailPath: '/saturn/telemetry', title: 'Saturn · Telemetry — Deep Space Observatory' },
  },
  {
    path: '/saturn/telemetry',
    name: 'saturn-telemetry',
    component: SaturnTokensView,
    meta: { world: 'saturn', detail: true, title: 'Token Telemetry · Saturn — Deep Space Observatory' },
  },
  {
    path: '/uranus',
    name: 'uranus',
    component: UranusAboutView,
    meta: { world: 'uranus', detail: false, detailPath: '/uranus/profile', title: 'Uranus · About' },
  },
  {
    path: '/uranus/profile',
    name: 'uranus-profile',
    component: UranusAboutView,
    meta: { world: 'uranus', detail: true, detailPath: '/uranus/profile', title: 'Uranus · Profile' },
  },
  {
    path: '/:pathMatch(.*)*',
    redirect: '/',
  },
];

export const router = createRouter({
  history: createWebHistory(),
  routes,
});
