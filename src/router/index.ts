import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router';
import type { WorldKey } from '@/config/worlds';
import EarthHomeView from '@/views/EarthHomeView.vue';
import MoonLabView from '@/views/MoonLabView.vue';
import MarsNotesView from '@/views/MarsNotesView.vue';
import SaturnTokensView from '@/views/SaturnTokensView.vue';
import UranusAboutView from '@/views/UranusAboutView.vue';

declare module 'vue-router' {
  interface RouteMeta {
    world: WorldKey;
    title: string;
    detail?: boolean;
    detailPath?: string;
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
    meta: { world: 'moon', title: 'Luna · Lab — Deep Space Observatory' },
  },
  {
    path: '/mars',
    name: 'mars',
    component: MarsNotesView,
    meta: { world: 'mars', title: 'Mars · Notes — Deep Space Observatory' },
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
    meta: { world: 'saturn', title: 'Saturn · Telemetry — Deep Space Observatory' },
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
