import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { WINDOW_GLOW } from '../config';

// Phase 2 step 2: cached glTF loader. Same model file is fetched once and
// cloned per placement. §8.1: every loaded MeshStandardMaterial gets
// metalness 0 / roughness 0.8 (the black-building fix).
//
// All GLB + texture loads share one LoadingManager so the boot screen can
// show real 15–85% progress (Mars + town, weighted by item count).
export const loadingManager = new THREE.LoadingManager();

const loader = new GLTFLoader(loadingManager);
const cache = new Map<string, THREE.Group>();

// §11 setup: every KayKit model samples the same atlas, so one shared
// texture serves all of them — recolours happen by swapping this one PNG.
// Loaded once, sRGB, flipY false as glTF expects. Embedded per-.glb copies
// are disposed after the swap (GPU: 24 atlas uploads → 1).
const ATLAS_URL = '/models/kaykit/colony7_atlas.png';
let atlasPromise: Promise<THREE.Texture> | null = null;

function sharedAtlas(): Promise<THREE.Texture> {
  if (!atlasPromise) {
    atlasPromise = new THREE.TextureLoader(loadingManager)
      .loadAsync(ATLAS_URL)
      .then((tex) => {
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
const GLASS = new THREE.Color(0x9fc3b8);
const DOME_GLASS = new THREE.Color(0xbfd3d6);
const SOLAR = new THREE.Color(0x1f2b3d);
const BARE_METAL = new THREE.Color(0x8a8f96);
const DULL = new THREE.Color(0xe6e0d6);

const _rc = new THREE.Color();
const _hsl = { h: 0, s: 0, l: 0 };
const _foliageMix = new THREE.Color();

/**
 * Glass/window materials (interior light at night). Materials are shared —
 * loadModel clones meshes but not materials — so one registry entry covers
 * every placement and scene.ts setLampGlow updates them all in one pass.
 */
export const windowGlowMats: THREE.MeshStandardMaterial[] = [];

function trackWindowGlow(mat: THREE.MeshStandardMaterial): void {
  if (!windowGlowMats.includes(mat)) windowGlowMats.push(mat);
}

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
  // Mars globe: keep the authored colours, no palette pass.
  if (modelPath.startsWith('models/mars/')) return;
  mat.metalness = 0;
  mat.roughness = 0.8;
  const model = modelPath.toLowerCase();
  // Greenhouse: ONLY the white panes are glass. Every mesh in this model
  // is named "*hangar_roundGlass", which would glassify the frame too —
  // so this model is scoped by MATERIAL, not by name rules.
  if (model.includes('hangar_roundglass')) {
    if (mat.name === '_defaultMat') {
      mat.color.copy(GLASS);
      mat.roughness = 0.1;
      mat.metalness = 0.2;
      mat.opacity = 0.4;
      mat.transparent = true;
      mat.depthWrite = false;
      // Night interior light (scene.ts setLampGlow drives emissive).
      mat.emissive = new THREE.Color(WINDOW_GLOW);
      mat.emissiveIntensity = 0;
      trackWindowGlow(mat);
    } else {
      if (/metal/.test(mat.name.toLowerCase())) {
        mat.color.copy(BARE_METAL);
        mat.roughness = 0.4;
        mat.metalness = 0.7;
      }
      mat.transparent = false;
      mat.opacity = 1;
      mat.depthWrite = true;
    }
    return;
  }
  // Med-bay dome: panels + struts share ONE atlas material, so they are
  // inseparable — greenhouse fallback (tinted 0.7, struts stay present).
  // The dome is a large glass shell, not a window: it never joins the
  // night-glow registry (tinted glass only, no warm interior light).
  if (model.includes('geodesicdome')) {
    mat.color.copy(DOME_GLASS);
    mat.roughness = 0.1;
    mat.metalness = 0.2;
    mat.opacity = 0.7;
    mat.transparent = true;
    mat.depthWrite = false;
    mat.emissive = new THREE.Color(0x000000);
    mat.emissiveIntensity = 0;
    return;
  }
  // Solar panels: cells + frame share ONE dark texture, so they
  // are inseparable — and the map crushes to black under ACES. Lift it
  // with an HDR steel-blue tint instead: cells read deep navy, the frame
  // greyish, grid lines survive. (Values are a lift, not a guess at the
  // texels — the ratio between cells and frame is the texture's own.)
  // Path-matched on purpose: KayKit names carry no signal
  // (Cube.x/spacebits_texture), so the name rules can never catch these.
  // Covers Quaternius ground panels AND the KayKit roof/panel modules.
  if (model.includes('solarpanel')) {
    mat.color.setRGB(1.6, 1.65, 1.9);
    mat.roughness = 0.45;
    mat.metalness = 0.3;
    return;
  }
  // Industrial set (power station): real-life paint, not flat grey.
  // Generator = sandstone enclosure + charcoal base + muted red details
  // (CAT yellow/white, Cummins green/sandstone, black base frames).
  // Barrels = classic blue drums, galvanized lids, charcoal hoops.
  // Pipes stay honest galvanized steel, brightened.
  // mat.name is matched exactly — mesh names carry no signal here.
  const modelBase = model.split('/').pop() ?? '';
  if (
    modelBase === 'machine_generatorlarge.glb' ||
    modelBase === 'machine_barrel.glb' ||
    modelBase === 'machine_barrellarge.glb' ||
    modelBase === 'pipe_straight.glb' ||
    modelBase === 'pipe_corner.glb'
  ) {
    const isBarrel = modelBase.includes('barrel');
    const isPipe = modelBase.includes('pipe');
    if (mat.name === 'metalRed') {
      // Barrel body / genset details / pipe joints.
      mat.color.set(isBarrel ? 0x2b50aa : 0xa63e36);
      mat.roughness = isBarrel ? 0.5 : 0.6;
      mat.metalness = isBarrel ? 0.25 : 0.1;
      return;
    }
    if (mat.name === 'metal') {
      // Genset enclosure / drum lids / pipe bodies.
      if (!isPipe && !isBarrel) mat.color.set(0xcfc6b4);
      else mat.color.set(0xb9bec4);
      mat.roughness = isPipe ? 0.35 : 0.5;
      mat.metalness = isPipe ? 0.6 : isBarrel ? 0.6 : 0.15;
      return;
    }
    if (mat.name === 'metalDark') {
      mat.color.set(0x3b4048);
      mat.roughness = 0.6;
      mat.metalness = 0.3;
      return;
    }
  }
  // Dish antennas are NOT all metal: real ground-station reflectors are
  // white fiberglass on grey steel mounts (tri counts = reflector, mount,
  // base details). Scoped by exact model — other dishes keep generic rules.
  if (modelBase === 'satellitedish_large.glb') {
    if (mat.name === 'metalDark') {
      mat.color.set(0xe8e6df); // off-white reflector
      mat.roughness = 0.5;
      mat.metalness = 0.05;
      return;
    }
    if (mat.name === 'metal') {
      mat.color.set(0x6e747b); // grey steel mount
      mat.roughness = 0.5;
      mat.metalness = 0.4;
      return;
    }
  }
  if (modelBase === 'machine_wireless.glb') {
    if (mat.name === 'metal') {
      mat.color.set(0xddd8cc); // equipment shelter, warm off-white
      mat.roughness = 0.5;
      mat.metalness = 0.1;
      return;
    }
    if (mat.name === 'metalDark') {
      mat.color.set(0x6e747b); // mast, same grey steel as the dish mounts
      mat.roughness = 0.5;
      mat.metalness = 0.4;
      return;
    }
    if (mat.name === 'metalRed') {
      mat.color.set(0xa63e36); // beacon/details, same muted red as pipe joints
      mat.roughness = 0.6;
      mat.metalness = 0.1;
      return;
    }
    if (mat.name === 'dark') {
      mat.color.set(0x2b2f36); // whip antennas, near-black
      mat.roughness = 0.6;
      mat.metalness = 0.3;
      return;
    }
  }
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
    // Greenhouse glass: airy, never a solid block. Only open up opaque
    // materials — never make existing glass more solid.
    if (!mat.transparent || mat.opacity >= 1) {
      mat.opacity = 0.4;
      mat.transparent = true;
      mat.depthWrite = false;
    }
    mat.emissive = new THREE.Color(WINDOW_GLOW);
    mat.emissiveIntensity = 0;
    trackWindowGlow(mat);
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
  // Cargo crates read saturated red even when textured (the 0.9 multiply
  // is invisible on a saturated map): textured crates get a real
  // saturation cut injected into the shader, untextured ones also HSL.
  // KayKit mesh/material names carry no hint (Cube.15110/spacebits_texture),
  // so the model path is part of this test.
  if (/crate|cargo|container/.test(`${model} ${name}`)) {
    mat.color.multiply(DULL);
    if (mat.map) {
      mat.onBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <color_fragment>',
          '#include <color_fragment>\n' +
            '{ float c7l = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));' +
            ' diffuseColor.rgb = mix(vec3(c7l), diffuseColor.rgb, 0.6); }'
        );
      };
      mat.customProgramCacheKey = () => 'c7desat-crate';
    } else {
      _rc.copy(mat.color);
      _rc.getHSL(_hsl);
      _rc.setHSL(
        _hsl.h,
        Math.min(1, _hsl.s * 0.6),
        Math.min(0.85, Math.max(0.25, _hsl.l))
      );
      mat.color.copy(_rc);
    }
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
