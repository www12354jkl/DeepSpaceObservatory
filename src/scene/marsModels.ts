import * as THREE from 'three';
import type { MarsTargetId } from '@/data/marsProjects';

/** Three.js station-local Y height of the sintered inner pad deck surface (matches pad() in MarsOutpostScene). */
export const PAD_DECK_Y = 0.082;

/** Station asset IDs expected under public/models/mars/<id>.glb. */
export const MARS_MODEL_IDS: readonly MarsTargetId[] = [
  'terminal',
  'pulseim',
  'onegate',
  'complianceagent',
  'shuttle',
];

const GLB_MAGIC_LE = 0x46546c67; // ASCII "glTF" in little-endian uint32
const GLB_HEADER_BYTES = 12;

export interface MarsModelResources {
  geometries: Set<THREE.BufferGeometry>;
  materials: Set<THREE.Material>;
  textures: Set<THREE.Texture>;
}

type GLTFLoaderLike = import('three/examples/jsm/loaders/GLTFLoader.js').GLTFLoader;

let gltfLoaderPromise: Promise<GLTFLoaderLike> | null = null;

function getGLTFLoader(): Promise<GLTFLoaderLike> {
  if (!gltfLoaderPromise) {
    // Dynamically imported so GLTFLoader never enters the initial Earth-landing bundle.
    gltfLoaderPromise = import('three/examples/jsm/loaders/GLTFLoader.js')
      .then((mod) => new mod.GLTFLoader())
      .catch((error) => {
        gltfLoaderPromise = null;
        throw error;
      });
  }
  return gltfLoaderPromise;
}

/** Returns true when `?marsModels=procedural` is set (or outside a browser environment). */
export function shouldUseProceduralMarsModels(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    return new URLSearchParams(window.location.search).get('marsModels') === 'procedural';
  } catch {
    return false;
  }
}

/** Terrain asset names expected under public/models/mars/<name>.glb. */
export type MarsTerrainModelName = 'mars_cliffs' | 'mars_rocks';

/** Resolves a public GLB path under public/models/mars respecting Vite's configured `base`. */
function resolveMarsModelUrl(filename: string): string {
  const base = import.meta.env.BASE_URL || '/';
  const normalized = base.endsWith('/') ? base : `${base}/`;
  return `${normalized}models/mars/${filename}.glb`;
}

/** Resolves the public asset URL for a station GLB respecting Vite's configured `base`. */
export function getMarsModelUrl(id: MarsTargetId): string {
  return resolveMarsModelUrl(id);
}

/** Resolves the public asset URL for a terrain GLB respecting Vite's configured `base`. */
export function getMarsTerrainModelUrl(name: MarsTerrainModelName): string {
  return resolveMarsModelUrl(name);
}

function isGlbPayload(buffer: ArrayBuffer, contentType: string | null): boolean {
  if (contentType && /text\/html/i.test(contentType)) return false;
  if (buffer.byteLength < GLB_HEADER_BYTES) return false;
  return new DataView(buffer).getUint32(0, true) === GLB_MAGIC_LE;
}

function collectTexturesFromMaterial(material: THREE.Material, out: Set<THREE.Texture>): void {
  const record = material as unknown as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    const value = record[key];
    if (value instanceof THREE.Texture) out.add(value);
  }
}

/** Collects all geometries, materials, and referenced textures under an Object3D subtree. */
export function collectModelResources(root: THREE.Object3D): MarsModelResources {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();

  root.traverse((object) => {
    const geometry = (object as { geometry?: unknown }).geometry;
    if (geometry instanceof THREE.BufferGeometry) geometries.add(geometry);

    const material = (object as { material?: unknown }).material;
    if (Array.isArray(material)) {
      for (const entry of material) {
        if (entry instanceof THREE.Material) {
          materials.add(entry);
          collectTexturesFromMaterial(entry, textures);
        }
      }
    } else if (material instanceof THREE.Material) {
      materials.add(material);
      collectTexturesFromMaterial(material, textures);
    }
  });

  return { geometries, materials, textures };
}

/** Disposes every geometry, material, and texture belonging to a detached GLB scene subtree. */
export function disposeObjectResources(root: THREE.Object3D): void {
  const { geometries, materials, textures } = collectModelResources(root);
  for (const geometry of geometries) geometry.dispose();
  for (const material of materials) material.dispose();
  for (const texture of textures) texture.dispose();
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}

async function loadMarsGlbByUrl(
  label: string,
  url: string,
  options: { signal: AbortSignal },
): Promise<THREE.Group | null> {
  const { signal } = options;
  if (signal.aborted || shouldUseProceduralMarsModels()) return null;

  try {
    const response = await fetch(url, { signal, cache: 'default' });
    if (signal.aborted) return null;
    if (!response.ok) {
      console.warn(`[marsModels] ${label}.glb unavailable (HTTP ${response.status}); keeping procedural fallback.`);
      return null;
    }

    const contentType = response.headers.get('content-type');
    const buffer = await response.arrayBuffer();
    if (signal.aborted) return null;

    if (!isGlbPayload(buffer, contentType)) {
      console.warn(`[marsModels] ${label}.glb did not return a valid GLB payload; keeping procedural fallback.`);
      return null;
    }

    const loader = await getGLTFLoader();
    if (signal.aborted) return null;

    const resourcePath = url.slice(0, url.lastIndexOf('/') + 1);
    const gltf = await loader.parseAsync(buffer, resourcePath);
    if (signal.aborted) {
      disposeObjectResources(gltf.scene);
      return null;
    }

    return gltf.scene;
  } catch (error) {
    if (signal.aborted || isAbortError(error)) return null;
    console.warn(`[marsModels] Failed to load ${label}.glb; keeping procedural fallback.`, error);
    return null;
  }
}

/**
 * Concurrently-safe lazy loader for a single Mars station GLB.
 * - Uses fetch + AbortSignal so Vite SPA HTML fallbacks and 404s never throw into GLTFLoader.
 * - Always disposes parsed GPU resources if aborted mid-flight before returning.
 * - Returns `null` on fallback/failure so callers quietly keep procedural geometry.
 */
export function loadMarsStationModel(
  id: MarsTargetId,
  options: { signal: AbortSignal },
): Promise<THREE.Group | null> {
  return loadMarsGlbByUrl(id, getMarsModelUrl(id), options);
}

/**
 * Concurrently-safe lazy loader for Mars hybrid terrain GLBs (`mars_cliffs` / `mars_rocks`).
 * Shares the same AbortSignal, GLB magic check, `?marsModels=procedural` bypass, and disposal guards.
 */
export function loadMarsTerrainModel(
  name: MarsTerrainModelName,
  options: { signal: AbortSignal },
): Promise<THREE.Group | null> {
  return loadMarsGlbByUrl(name, getMarsTerrainModelUrl(name), options);
}
