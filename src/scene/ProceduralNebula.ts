import * as THREE from 'three';
import {
  PROCEDURAL_NEBULA_FRAGMENT,
  PROCEDURAL_NEBULA_VERTEX,
} from './shaders/proceduralNebula';

export type NebulaWorldPresetKey = 'earth' | 'mars' | 'moon' | 'saturn' | 'uranus';

export interface NebulaWorldPreset {
  key: NebulaWorldPresetKey;
  label: string;
  subtitle: string;
  tint: [number, number, number, number]; // [mars, uranus, moon, saturn]
  pan: number;
  accent: string;
}

export const NEBULA_PRESETS: readonly NebulaWorldPreset[] = [
  {
    key: 'earth',
    label: 'Earth',
    subtitle: 'Sapphire Ionized Rift',
    tint: [0, 0, 0, 0],
    pan: 0,
    accent: '#74ceff',
  },
  {
    key: 'mars',
    label: 'Mars',
    subtitle: 'Ochre-Amber Dust Ridges',
    tint: [1, 0, 0, 0],
    pan: 1,
    accent: '#ff967b',
  },
  {
    key: 'moon',
    label: 'Moon',
    subtitle: 'Moonlit Silver-Slate Mist',
    tint: [0, 0, 1, 0],
    pan: -0.18,
    accent: '#d9e4f2',
  },
  {
    key: 'saturn',
    label: 'Saturn',
    subtitle: 'Obsidian & Champagne Gold',
    tint: [0, 0, 0, 1],
    pan: 1.8,
    accent: '#eed59b',
  },
  {
    key: 'uranus',
    label: 'Uranus',
    subtitle: 'Glacial Aquamarine Filaments',
    tint: [0, 1, 0, 0],
    pan: -0.72,
    accent: '#9cd8db',
  },
] as const;

export interface ProceduralNebulaOptions {
  standalone?: boolean;
  turbulence?: number; // default 1.0
  dust?: number;       // default 1.0
  rim?: number;        // default 1.0
  flowSpeed?: number;  // default 1.0
  exposure?: number;   // default 1.0
  detail?: number;     // 0..1 (1 = full octaves, 0.5 = lighter mobile), default 1.0
}

/**
 * Pure-code real-time GLSL procedural cosmic nebula sky plane.
 * Drop-in compatible with `createNebulaSky` inside `SolarEngine` and usable standalone in Nebula Lab.
 */
export function createProceduralNebulaSky(
  earth: THREE.Vector3,
  options: ProceduralNebulaOptions = {},
): THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> {
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      clock: { value: 0 },
      aspect: { value: 1 },
      pan: { value: 0 },
      surge: { value: 0 },
      cursor: { value: new THREE.Vector2() },
      tint: { value: new THREE.Vector4() },
      earth: { value: earth.clone() },
      uStandalone: { value: options.standalone ? 1.0 : 0.0 },
      uTurbulence: { value: options.turbulence ?? 1.0 },
      uDust: { value: options.dust ?? 1.0 },
      uRim: { value: options.rim ?? 1.0 },
      uFlowSpeed: { value: options.flowSpeed ?? 1.0 },
      uExposure: { value: options.exposure ?? 1.0 },
      uDetail: { value: options.detail ?? 1.0 },
    },
    vertexShader: PROCEDURAL_NEBULA_VERTEX,
    fragmentShader: PROCEDURAL_NEBULA_FRAGMENT,
  });

  const sky = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  sky.frustumCulled = false;
  sky.renderOrder = -100;
  return sky;
}
