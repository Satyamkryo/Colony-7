import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// Phase 2 step 2: cached glTF loader. Same model file is fetched once and
// cloned per placement. §8.1: every loaded MeshStandardMaterial gets
// metalness 0 / roughness 0.8 (the black-building fix).

const loader = new GLTFLoader();
const cache = new Map<string, THREE.Group>();

// §11 setup: every KayKit model samples the same atlas, so one shared
// texture serves all of them — recolours happen by swapping this one PNG.
// Loaded once, sRGB, flipY false as glTF expects. Embedded per-.glb copies
// are disposed after the swap (GPU: 24 atlas uploads → 1).
const ATLAS_URL = '/models/kaykit/colony7_atlas.png';
let atlasPromise: Promise<THREE.Texture> | null = null;

function sharedAtlas(): Promise<THREE.Texture> {
  if (!atlasPromise) {
    atlasPromise = new THREE.TextureLoader().loadAsync(ATLAS_URL).then((tex) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.flipY = false;
      return tex;
    });
  }
  return atlasPromise;
}

// Visual pass Part A4: cheap recolour on load. Defaults metal 0 / rough
// 0.8; name rules (case-insensitive, material or mesh name) snap parts to
// the world tokens. Everything else: HSL saturation x0.6, lightness clamp
// 0.25–0.85; textured materials get their color multiplied by #E6E0D6
// (dulls the atlas without editing it). Transparency/alphaTest/side are
// never clobbered. Do not edit GLB/GLTF files or the atlas PNG.

const BARK = new THREE.Color(0x5a4230);
const FOLIAGE = new THREE.Color(0x3f6b2e);
const FOLIAGE_LIGHT = new THREE.Color(0x6fa24a);
const GLASS = new THREE.Color(0x6e8fa6);
const SOLAR = new THREE.Color(0x1f2b3d);
const BARE_METAL = new THREE.Color(0x8a8f96);
const DULL = new THREE.Color(0xe6e0d6);

const _rc = new THREE.Color();
const _hsl = { h: 0, s: 0, l: 0 };
const _foliageMix = new THREE.Color();

/** Deterministic 0–1 hash for foliage variation (per model + mesh). */
function hash01(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 1000) / 1000;
}

/** Material names that fell through to the HSL rule (logged once each). */
const unmatchedLogged = new Set<string>();

function recolorMaterial(
  modelPath: string,
  meshName: string,
  mat: THREE.MeshStandardMaterial
): void {
  mat.metalness = 0;
  mat.roughness = 0.8;
  const name = `${meshName} ${mat.name}`.toLowerCase();
  if (/wood|trunk|bark|log/.test(name)) {
    mat.color.copy(BARK);
    mat.roughness = 1.0;
    return;
  }
  if (/leaf|leaves|foliage|grass|bush|plant/.test(name)) {
    _foliageMix.copy(FOLIAGE).lerp(FOLIAGE_LIGHT, hash01(`${modelPath}|${name}`));
    mat.color.copy(_foliageMix);
    mat.roughness = 0.9;
    return;
  }
  if (/glass|window/.test(name)) {
    mat.color.copy(GLASS);
    mat.roughness = 0.1;
    mat.metalness = 0.2;
    // Never make glass MORE solid: only open up opaque materials.
    if (!mat.transparent || mat.opacity >= 1) {
      mat.opacity = 0.55;
      mat.transparent = true;
    }
    return;
  }
  if (/solar|panel/.test(name)) {
    mat.color.copy(SOLAR);
    mat.roughness = 0.25;
    mat.metalness = 0.3;
    return;
  }
  if (/metal|pipe|tank|frame/.test(name)) {
    mat.color.copy(BARE_METAL);
    mat.roughness = 0.4;
    mat.metalness = 0.7;
    return;
  }
  if (mat.map) {
    mat.color.multiply(DULL);
    return;
  }
  _rc.copy(mat.color);
  _rc.getHSL(_hsl);
  _rc.setHSL(
    _hsl.h,
    Math.min(1, _hsl.s * 0.6),
    Math.min(0.85, Math.max(0.25, _hsl.l))
  );
  mat.color.copy(_rc);
  const key = `${modelPath} :: ${mat.name || '(unnamed)'}`;
  if (!unmatchedLogged.has(key)) {
    unmatchedLogged.add(key);
    console.info(`c7:unmatched-material ${key}`);
  }
}

function recolorPass(modelPath: string, root: THREE.Object3D): void {
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const mat of mats) {
      if (!mat || !(mat instanceof THREE.MeshStandardMaterial)) continue;
      recolorMaterial(modelPath, o.name, mat);
    }
  });
}

export async function loadModel(path: string): Promise<THREE.Group> {
  const url = `/${path}`;
  const cached = cache.get(url);
  if (cached) return cached.clone(true);
  const gltf = await loader.loadAsync(url);
  const group = gltf.scene;
  recolorPass(path, group);
  if (path.startsWith('models/kaykit/')) {
    const atlas = await sharedAtlas();
    group.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const mat of mats) {
        if (!('map' in mat)) continue;
        const std = mat as THREE.MeshStandardMaterial;
        if (std.map && std.map !== atlas) {
          std.map.dispose();
          std.map = atlas;
        } else if (!std.map) {
          std.map = atlas;
          std.needsUpdate = true;
        }
      }
    });
  }
  cache.set(url, group);
  return group.clone(true);
}
