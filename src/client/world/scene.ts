import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  AIRLOCK_BEARINGS,
  AIRLOCK_R,
  BUILDINGS,
  DOME_R,
  INNER_RING_IN,
  INNER_RING_OUT,
  LAWN_LOTS,
  MARS_CRATERS,
  OUTER_RING_IN,
  OUTER_RING_OUT,
  PLAZA_PAD_R,
  PLAZA_R,
  ROAD_W,
  SIDEWALK,
  SOUTH_EXT_OUT,
  SPOKE_BEARINGS,
  SPOKE_R_IN,
  TRACK_WPS,
  footprintR,
  promptWorldPos,
  scatterSpots,
  type Building,
  type LawnLot,
} from './town';
import { faceCentre, polar } from './layout';
import { MODEL_SCALE } from './models';
import { loadModel } from './loader';
import { applySurfaceDetail, type SurfKind } from './surface-detail';
import { marsHeight, mulberry32 } from './terrain';
import { fogState, selectShadowCaster } from './sky';
import { setRiskSection } from '../risk-panel';
import {
  FOG_FAR,
  FOG_NEAR,
  LAMP_COUNT,
  LAMP_GLOW,
  LAMP_POST_H,
  LAMP_RING_R,
  MOON_COLOR,
  MOON_DIR,
  SHADOW_BOX,
  SHADOW_DIST,
  SHADOW_FAR,
  SHADOW_MAP_DESKTOP,
  SHADOW_MAP_MOBILE,
  SHADOW_NEAR,
  SHADOW_RADIUS_MOON,
  SHADOW_RADIUS_SUN,
  WINDOW_GLOW,
  WINDOW_GLOW_K,
  WORLD_CHUNK,
} from '../config';
import { windowGlowMats } from './loader';

// Phase 1: hex-dome ground only (spec §§1–5 + §8).
// No buildings, no greenery. Numbers come from town.ts; colours from §0.

const SECTION = 'WORLD TEST: town scene';

// Design tokens: design-system/tokens.json `world` group (Part A).
const C_SIDEWALK = 0xd8d2c4; // dome floor / sidewalks
const C_PLAZA = 0xcfc6b4; // plaza paving
const C_ASPHALT = 0x3e4248; // roads / centre pad / ring wall / airlocks
const C_ROAD_PAINT = 0xc9c2b0; // dashes
const C_LAWN = 0x5e8f3e; // lawn lots
const C_MARS_BASE = 0xa0623a; // Mars ground tint (Part C textures it)
const C_RING_TOP = 0x8a8f96; // ring cap / airlock roofs (metal)
const C_RING_WALL = 0x3b4048; // ring wall / skirt / foot

// Ground layer heights (§2).
const Y_MARS = 0;
const Y_FLOOR = 0.02;
const Y_ROAD = 0.03;
const Y_PLAZA = 0.035;
const Y_LOT = 0.04;
const Y_PAD = 0.04;
const Y_DASH = 0.045;

// Ring parts (§5).
const RING_R = 100.5;
const RING_H = 1.4;
const CAP_R_IN = 99.5;
const CAP_R_OUT = 102;
const FOOT_R_IN = 102;
const FOOT_R_OUT = 104;

// Airlock pods (§5): 5 × 3 × 6 m, long side radial.
const POD_W = 5;
const POD_H = 3;
const POD_D = 6;

// Lawn corners (§4.3).
const LOT_CORNER = 4;

export interface WorldRefs {
  colliders: { x: number; z: number; r: number }[];
  prompts: {
    building: Building;
    x: number;
    z: number;
    radius: number;
    y: number;
    /** Footprint radius (m): trigger measures from this edge, any side. */
    footR: number;
    /** World-space scatter spots (far blockers) with their own triggers. */
    farSpots: { x: number; z: number; r: number }[];
  }[];
  sun: THREE.DirectionalLight;
  /** Night moon: weak cool-blue, its own fixed MOON_DIR, same follow rig. */
  moon: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  setLampGlow: (v: number) => void;
  /** Phase-driven sun direction (sky.ts owns it); the rig only applies it. */
  setSunDir: (x: number, y: number, z: number) => void;
  /** Mobile fps kill-switch: set true to drop all real shadows (blobs stay). */
  shadowKilled: boolean;
  /** True while any light casts (drives the blob-shadow fallback). */
  anyShadows: () => boolean;
  /** Which light currently casts ('sun' | 'moon' | null) — debug readout. */
  shadowCaster: () => 'sun' | 'moon' | null;
  /** Night lamp post count (Part 4 readout). */
  lampCount: number;
  /** Damage look (Monday M3): lawn wilt 0–1 + haze 0–1 (fog tighten). */
  setDamage: (wilt: number, haze: number) => void;
  /** Ease damage visuals toward their targets (~2 s fade). Call per frame. */
  tickDamage: (dt: number) => void;
  /** Blob fallback for when real shadows are off (mobile kill-switch). */
  setBlobFallback: (on: boolean) => void;
  /**
   * Dev-editor live move (WORLD TEST only): re-seat one building's
   * instances + colliders + prompt in place. No scene rebuild, so nudges
   * are instant. Structural grouping stays as built; the next reload
   * re-chunks optimally.
   */
  updateBuilding: (b: Building) => void;
}

/** rotationY that points a flat-laid local +z along a bearing. */
function rotForBearing(bearingDeg: number): number {
  return Math.PI - (bearingDeg * Math.PI) / 180;
}

function asinDeg(v: number): number {
  return (Math.asin(v) * 180) / Math.PI;
}

function sub2(a: [number, number], b: [number, number]): [number, number] {
  return [a[0] - b[0], a[1] - b[1]];
}

function norm2(v: [number, number]): [number, number] {
  const d = Math.hypot(v[0], v[1]) || 1;
  return [v[0] / d, v[1] / d];
}

/** Rounded-corner polygon (§4.1–4.3) as a Shape in (x, −z). */
function lotShape(lot: LawnLot): THREE.Shape {
  const d = ROAD_W / 2 + SIDEWALK; // 6.5
  const innerB1 = lot.b1 + asinDeg(d / lot.rIn);
  const innerB2 = lot.b2 - asinDeg(d / lot.rIn);
  const outerB1 = lot.b1 + asinDeg(d / lot.rOut);
  const outerB2 = lot.b2 - asinDeg(d / lot.rOut);
  const pts: [number, number][] = [];
  for (let i = 0; i < 12; i++) {
    const b = innerB1 + ((innerB2 - innerB1) * i) / 11;
    pts.push(polar(lot.rIn, b));
  }
  for (let i = 0; i < 24; i++) {
    const b = outerB2 + ((outerB1 - outerB2) * i) / 23;
    pts.push(polar(lot.rOut, b));
  }
  const n = pts.length;
  const shape = new THREE.Shape();
  for (let i = 0; i < n; i++) {
    const prev = pts[(i - 1 + n) % n];
    const cur = pts[i];
    const next = pts[(i + 1) % n];
    if (!prev || !cur || !next) throw new Error('lot polygon indexing failed');
    // §4.3 wants a 4 m trim, but inner-arc edges are only ~0.75 m: a full
    // 4 m trim overshoots neighbouring vertices, self-intersects, and sprays
    // green spikes (review shots). Clamp the trim so it fits the corner.
    const ePrev = Math.hypot(prev[0] - cur[0], prev[1] - cur[1]);
    const eNext = Math.hypot(next[0] - cur[0], next[1] - cur[1]);
    const trim = Math.min(LOT_CORNER, 0.35 * Math.min(ePrev, eNext));
    const toPrev = norm2(sub2(prev, cur));
    const toNext = norm2(sub2(next, cur));
    const a: [number, number] = [
      cur[0] + toPrev[0] * trim,
      cur[1] + toPrev[1] * trim,
    ];
    const b: [number, number] = [
      cur[0] + toNext[0] * trim,
      cur[1] + toNext[1] * trim,
    ];
    if (i === 0) shape.moveTo(a[0], -a[1]);
    else shape.lineTo(a[0], -a[1]);
    shape.quadraticCurveTo(cur[0], -cur[1], b[0], -b[1]);
  }
  shape.closePath();
  return shape;
}

function std(color: number, roughness: number, metalness = 0): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness });
}

function flatMesh(
  geo: THREE.BufferGeometry,
  color: number,
  y: number,
  roughness: number,
  metalness = 0,
  surf?: SurfKind
): THREE.Mesh {
  const material = std(color, roughness, metalness);
  if (surf) applySurfaceDetail(material, surf);
  const m = new THREE.Mesh(geo, material);
  m.rotation.x = -Math.PI / 2;
  m.position.y = y;
  m.receiveShadow = true;
  return m;
}

export async function buildWorld(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  onProgress?: (done: number, total: number) => void
): Promise<WorldRefs> {
  setRiskSection(SECTION, ['loading ground…']);
  scene.clear();
  // Renderer look (Part A1): sRGB, ACES, RoomEnvironment wash 0.6.
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.9;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  scene.background = new THREE.Color(0xc8a47e);
  // Fog doubles as the sky: the Mars outside fades gently (§8.5).
  scene.fog = new THREE.Fog(0xc8a47e, FOG_NEAR, FOG_FAR);
  // PBR environment for the model recolor pass (Part A1; flat 0.6 —
  // sky keys no longer scale it per phase).
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.6;
  pmrem.dispose();

  // Day defaults; attachSky drives everything every frame after this.
  // (Part A2 values; sun shadow box follows the player — see below.)
  const hemi = new THREE.HemisphereLight(0xd9a27a, 0x7a3a22, 0.45);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffe3c2, 2.7);
  sun.position.set(25, 30, 15);
  sun.castShadow = true;
  // Desktop 2048, phones 1024 (Part A2).
  const shadowRes = window.matchMedia('(pointer: coarse)').matches ? SHADOW_MAP_MOBILE : SHADOW_MAP_DESKTOP;
  sun.shadow.mapSize.set(shadowRes, shadowRes);
  // Ortho box rides the player (§FIX): covers the follow-cam frame with
  // margin for tall casters; near/far tightened to the light distance.
  sun.shadow.camera.left = -SHADOW_BOX;
  sun.shadow.camera.right = SHADOW_BOX;
  sun.shadow.camera.top = SHADOW_BOX;
  sun.shadow.camera.bottom = -SHADOW_BOX;
  sun.shadow.camera.near = SHADOW_NEAR;
  sun.shadow.camera.far = SHADOW_FAR;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.05;
  sun.shadow.radius = SHADOW_RADIUS_SUN;
  // Shadow rig (§FIX): the sky owns the light DIRECTION per phase (smooth,
  // player-independent); the rig owns position + target. The old code let
  // the sky slam an ABSOLUTE sun position every frame while the target rode
  // the player — so the direction (position − target) swung with every step.
  // Targets must live in the scene or matrixWorld stays identity.
  scene.add(sun);
  scene.add(sun.target);

  // Moon (night): weak cool-blue, fixed MOON_DIR, same follow + texel-snap
  // rig. Faint soft shadows (low intensity, larger PCF radius). NO point or
  // spot lights anywhere — night pools come from emissive + glow sprites.
  const moon = new THREE.DirectionalLight(MOON_COLOR, 0);
  moon.position.set(MOON_DIR.x, MOON_DIR.y, MOON_DIR.z);
  moon.castShadow = false;
  moon.shadow.mapSize.set(shadowRes, shadowRes);
  moon.shadow.camera.left = -SHADOW_BOX;
  moon.shadow.camera.right = SHADOW_BOX;
  moon.shadow.camera.top = SHADOW_BOX;
  moon.shadow.camera.bottom = -SHADOW_BOX;
  moon.shadow.camera.near = SHADOW_NEAR;
  moon.shadow.camera.far = SHADOW_FAR;
  moon.shadow.bias = -0.0005;
  moon.shadow.normalBias = 0.05;
  moon.shadow.radius = SHADOW_RADIUS_MOON;
  scene.add(moon);
  scene.add(moon.target);

  // Mars exterior (Part C1–C3): displaced terrain, tiled CC0 albedo +
  // normal, shader zones/apron/craters. Inside r = 106 stays exactly flat
  // so the ring foot sits on y = 0 with no gaps.
  const marsGeo = new THREE.PlaneGeometry(1200, 1200, 128, 128);
  marsGeo.rotateX(-Math.PI / 2);
  {
    const pos = marsGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      pos.setY(i, marsHeight(pos.getX(i), pos.getZ(i)));
    }
    pos.needsUpdate = true;
    marsGeo.computeVertexNormals();
  }
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const marsAlbedo = new THREE.TextureLoader().load(
    '/textures/mars/red_earth_03.jpg'
  );
  marsAlbedo.colorSpace = THREE.SRGBColorSpace;
  marsAlbedo.wrapS = marsAlbedo.wrapT = THREE.RepeatWrapping;
  marsAlbedo.repeat.set(120, 120); // one tile per 10 m
  marsAlbedo.anisotropy = Math.min(4, maxAniso);
  const marsNormalMap = new THREE.TextureLoader().load(
    '/textures/mars/red_earth_03_n.png'
  );
  marsNormalMap.wrapS = marsNormalMap.wrapT = THREE.RepeatWrapping;
  marsNormalMap.repeat.set(120, 120);
  const marsMat = new THREE.MeshStandardMaterial({
    color: C_MARS_BASE,
    roughness: 1.0,
    metalness: 0,
    map: marsAlbedo,
    normalMap: marsNormalMap,
  });
  applySurfaceDetail(marsMat, 'mars');
  const mars = new THREE.Mesh(marsGeo, marsMat);
  mars.position.y = Y_MARS;
  mars.receiveShadow = true;
  scene.add(mars);

  // Dome floor (§2): sidewalks show through between asphalt and lawn.
  // FLOOR_TUCK: the disc runs 1 m past DOME_R, under the wall base.
  // Otherwise the 0.5 m ground slot between floor edge (r = 100) and wall
  // (r = 100.5) shows a ring of Mars from any oblique inside view. Same
  // invisible-tuck pattern as the spoke joints: hidden by wall (inside),
  // cap (above) and skirt (outside); no visible layout change.
  // Finish: procedural concrete (same token hue, ~0.86 average) so the
  // floor reads as poured slabs, not flat white. No new colours, no assets.
  const FLOOR_TUCK = 1;
  const h2 = (ix: number, iz: number): number => {
    let h = (ix * 374761393 + iz * 668265263) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return (((h ^ (h >>> 16)) >>> 0) % 1000) / 1000;
  };
  const vn2 = (x: number, y: number, p: number): number => {
    const gx = x / p;
    const gz = y / p;
    const ix = Math.floor(gx);
    const iz = Math.floor(gz);
    const fx = gx - ix;
    const fz = gz - iz;
    const sx = fx * fx * (3 - 2 * fx);
    const sz = fz * fz * (3 - 2 * fz);
    const a = h2(ix, iz);
    const b = h2(ix + 1, iz);
    const c = h2(ix, iz + 1);
    const d = h2(ix + 1, iz + 1);
    return a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz;
  };
  const concreteTexture = (seed: number): THREE.CanvasTexture => {
    const S = 256;
    const cv = document.createElement('canvas');
    cv.width = cv.height = S;
    const ctx = cv.getContext('2d');
    if (!ctx) throw new Error('no 2d context for concrete texture');
    const img = ctx.createImageData(S, S);
    const rnd = mulberry32(seed);
    const specks: [number, number, number][] = [];
    for (let i = 0; i < 260; i++) {
      specks.push([rnd() * S, rnd() * S, 0.5 + rnd() * 1.5]);
    }
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        let v =
          0.86 + (vn2(x, y, 48) - 0.5) * 0.1 + (vn2(x, y, 9) - 0.5) * 0.07;
        for (const [sx, sy, sr] of specks) {
          const dx = Math.min(Math.abs(x - sx), S - Math.abs(x - sx));
          const dy = Math.min(Math.abs(y - sy), S - Math.abs(y - sy));
          const d = Math.hypot(dx, dy);
          if (d < sr) v -= 0.12 * (1 - d / sr);
        }
        const g = Math.max(0, Math.min(1, v));
        const o = (y * S + x) * 4;
        img.data[o] = Math.round(g * 255);
        img.data[o + 1] = Math.round(g * 255);
        img.data[o + 2] = Math.round(g * 255);
        img.data[o + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = Math.min(4, maxAniso);
    return tex;
  };
  const floor = flatMesh(
    new THREE.CircleGeometry(DOME_R + FLOOR_TUCK, 128),
    C_SIDEWALK,
    Y_FLOOR,
    0.9,
    0,
    'sidewalk'
  );
  {
    // One tile ≈ 3.4 m: variation reads at follow zoom, never as pattern.
    const floorMap = concreteTexture(1234);
    floorMap.repeat.set(60, 60);
    const floorMat = floor.material as THREE.MeshStandardMaterial;
    floorMat.map = floorMap;
    floorMat.needsUpdate = true;
  }
  scene.add(floor);

  // Asphalt, merged to one mesh (§§3, 9). Spokes are split at the ring
  // edges (ruling): segments 18→46.5 and 53.5→82.5, plus 89.5→92 on the
  // south spoke only. The rings cover the crossings, so nothing overlaps.
  // "Join them" ruling: each spoke end tucks 0.5 m under the ring band /
  // plaza disc (same asphalt, same y — invisible) so the flat cuts against
  // curved edges don't leave white teeth. No y tie-break.
  const JOIN_TUCK = 0.5;
  const roadGeos: THREE.BufferGeometry[] = [];
  const SPOKE_SEGS: [number, number][] = [
    [SPOKE_R_IN - JOIN_TUCK, INNER_RING_IN + JOIN_TUCK],
    [INNER_RING_OUT - JOIN_TUCK, OUTER_RING_IN + JOIN_TUCK],
  ];
  for (const b of SPOKE_BEARINGS) {
    for (const [r0, r1] of SPOKE_SEGS) {
      const g = new THREE.PlaneGeometry(ROAD_W, r1 - r0);
      g.rotateX(-Math.PI / 2);
      g.rotateY(rotForBearing(b));
      const [cx, cz] = polar((r0 + r1) / 2, b);
      g.translate(cx, 0, cz);
      roadGeos.push(g);
    }
  }
  // South spoke stub past the perimeter ring to the Viewing Deck.
  {
    const g = new THREE.PlaneGeometry(
      ROAD_W,
      SOUTH_EXT_OUT - (OUTER_RING_OUT - JOIN_TUCK)
    );
    g.rotateX(-Math.PI / 2);
    g.rotateY(rotForBearing(180));
    const [cx, cz] = polar((OUTER_RING_OUT - JOIN_TUCK + SOUTH_EXT_OUT) / 2, 180);
    g.translate(cx, 0, cz);
    roadGeos.push(g);
  }
  // Airlock gate stubs (reviewer order: "the way out"): perimeter ring to
  // each airlock pod at 45/135/225/315. Width 6 (pods are 5 wide), tucked
  // under the ring like the spokes; the pod swallows the far end and the
  // ring wall passes through the pod, reading as a gatehouse.
  {
    const STUB_W = 6;
    const STUB_IN = OUTER_RING_OUT - JOIN_TUCK;
    const STUB_OUT = AIRLOCK_R;
    for (const b of AIRLOCK_BEARINGS) {
      const g = new THREE.PlaneGeometry(STUB_W, STUB_OUT - STUB_IN);
      g.rotateX(-Math.PI / 2);
      g.rotateY(rotForBearing(b));
      const [cx, cz] = polar((STUB_IN + STUB_OUT) / 2, b);
      g.translate(cx, 0, cz);
      roadGeos.push(g);
    }
  }
  const innerRing = new THREE.RingGeometry(INNER_RING_IN, INNER_RING_OUT, 128);
  innerRing.rotateX(-Math.PI / 2);
  roadGeos.push(innerRing);
  const outerRing = new THREE.RingGeometry(OUTER_RING_IN, OUTER_RING_OUT, 128);
  outerRing.rotateX(-Math.PI / 2);
  roadGeos.push(outerRing);
  const roadsMerged = mergeGeometries(roadGeos);
  if (!roadsMerged) throw new Error('road merge failed (§3)');
  roadGeos.forEach((g) => g.dispose());
  const roadsMat = std(C_ASPHALT, 0.95);
  applySurfaceDetail(roadsMat, 'asphalt');
  const roads = new THREE.Mesh(roadsMerged, roadsMat);
  roads.position.y = Y_ROAD;
  roads.receiveShadow = true;
  scene.add(roads);

  // Lawn lots merged to one mesh (§§4, 9). Check the first lot lands
  // in sector 0 (north, −z) before trusting the other eleven.
  const first = LAWN_LOTS[0];
  if (!first) throw new Error('no lawn lots (§4)');
  {
    const [fx, fz] = polar((first.rIn + first.rOut) / 2, (first.b1 + first.b2) / 2);
    if (!(fz < 0 && Math.abs(fx) < Math.abs(fz))) {
      throw new Error(`lot 0 lands off-sector (§4): [${fx}, ${fz}]`);
    }
  }
  const lotGeos = LAWN_LOTS.map((lot) => {
    const g = new THREE.ShapeGeometry(lotShape(lot));
    g.rotateX(-Math.PI / 2); // shape-y maps to world −z (§4.4)
    g.translate(0, Y_LOT, 0);
    return g as THREE.BufferGeometry;
  });
  const lotsMerged = mergeGeometries(lotGeos);
  if (!lotsMerged) throw new Error('lot merge failed (§4)');
  lotGeos.forEach((g) => g.dispose());
  const lotsMat = std(C_LAWN, 1.0);
  applySurfaceDetail(lotsMat, 'lawn');
  const lotsMesh = new THREE.Mesh(lotsMerged, lotsMat);
  lotsMesh.receiveShadow = true;
  scene.add(lotsMesh);

  // Plaza paving + centre pad (§2).
  const plazaPaving = flatMesh(new THREE.CircleGeometry(PLAZA_R, 64), C_PLAZA, Y_PLAZA, 0.85, 0, 'plaza');
  {
    const plazaMap = concreteTexture(987);
    plazaMap.repeat.set(12, 12);
    const plazaMat = plazaPaving.material as THREE.MeshStandardMaterial;
    plazaMat.map = plazaMap;
    plazaMat.needsUpdate = true;
  }
  scene.add(plazaPaving);
  scene.add(flatMesh(new THREE.CircleGeometry(PLAZA_PAD_R, 48), C_ASPHALT, Y_PAD, 0.95, 0, 'asphalt'));

  // Dashes on the 6 spokes only (ruling): first centred at r = 21, then
  // every 5 m; skip any dash touching a ring, none past r = 82.5, none on
  // the south stub. 2.2 m long → 1.1 m half-length for the overlap test.
  const dashSpots: { x: number; z: number; rot: number }[] = [];
  const DASH_HALF = 1.1;
  for (const b of SPOKE_BEARINGS) {
    for (let r = 21; r <= OUTER_RING_IN; r += 5) {
      if (r + DASH_HALF >= INNER_RING_IN && r - DASH_HALF <= INNER_RING_OUT) continue;
      if (r + DASH_HALF >= OUTER_RING_IN) continue;
      const [x, z] = polar(r, b);
      dashSpots.push({ x, z, rot: rotForBearing(b) });
    }
  }
  // Ring dashes (Part 5): the same 2.2 m dashes along both ring
  // centrelines every ~5 m, skipping spoke crossings (half dash + 0.5 m
  // clearance either side). No yellow: single-carriageway colony roads
  // use the warm-white centre dash throughout.
  for (const ringR of [
    (INNER_RING_IN + INNER_RING_OUT) / 2,
    (OUTER_RING_IN + OUTER_RING_OUT) / 2,
  ]) {
    const stepDeg = (5 / ringR) * (180 / Math.PI);
    const halfAng = ((DASH_HALF + 0.5) / ringR) * (180 / Math.PI);
    for (let deg = 0; deg < 360; deg += stepDeg) {
      const nearSpoke = SPOKE_BEARINGS.some(
        (sb) => Math.abs((((deg - sb) % 360) + 540) % 360 - 180) < halfAng
      );
      if (nearSpoke) continue;
      const [x, z] = polar(ringR, deg);
      dashSpots.push({ x, z, rot: rotForBearing(deg + 90) });
    }
  }
  const dashGeo = new THREE.PlaneGeometry(0.35, 2.2);
  dashGeo.rotateX(-Math.PI / 2);
  const dashMat = std(C_ROAD_PAINT, 0.8);
  applySurfaceDetail(dashMat, 'dashes');
  const dashes = new THREE.InstancedMesh(
    dashGeo,
    dashMat,
    dashSpots.length
  );
  {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const s = new THREE.Vector3(1, 1, 1);
    dashSpots.forEach((dsp, i) => {
      q.setFromAxisAngle(up, dsp.rot);
      m.compose(new THREE.Vector3(dsp.x, Y_DASH, dsp.z), q, s);
      dashes.setMatrixAt(i, m);
    });
  }
  dashes.instanceMatrix.needsUpdate = true;
  scene.add(dashes);

  // Dome ring (§5): wall + cap + foot. No glass dome mesh.
  const wall = new THREE.Mesh(
    new THREE.CylinderGeometry(RING_R, RING_R, RING_H, 128, 1, true),
    new THREE.MeshStandardMaterial({ color: C_RING_WALL, roughness: 0.6, metalness: 0.3, side: THREE.DoubleSide })
  );
  wall.position.y = RING_H / 2; // centre 0.7
  scene.add(wall);
  // Outer skirt (user order: "the wall is wall"). The cap ends at r = 102
  // floating 1.4 m up with only the ankle-high foot below it, leaving a
  // slot that shows Mars. The skirt seals it: solid ink r = 102, ground to
  // cap. Beyond §5's three ring parts — disclosed, not spec'd.
  const skirt = new THREE.Mesh(
    new THREE.CylinderGeometry(CAP_R_OUT, CAP_R_OUT, RING_H, 128, 1, true),
    new THREE.MeshStandardMaterial({ color: C_RING_WALL, roughness: 0.6, metalness: 0.3, side: THREE.DoubleSide })
  );
  skirt.position.y = RING_H / 2;
  scene.add(skirt);
  scene.add(flatMesh(new THREE.RingGeometry(CAP_R_IN, CAP_R_OUT, 128), C_RING_TOP, RING_H, 0.5, 0.6));
  scene.add(flatMesh(new THREE.RingGeometry(FOOT_R_IN, FOOT_R_OUT, 128), C_RING_WALL, Y_ROAD, 0.6, 0.3));

  // 4 airlock pods (§5): ink body + cream roof strip, long side radial.
  const podSpots = AIRLOCK_BEARINGS.map((b) => {
    const [x, z] = polar(AIRLOCK_R, b);
    return { x, z, rot: faceCentre(x, z) };
  });
  const podGeo = new THREE.BoxGeometry(POD_W, POD_H, POD_D);
  const pods = new THREE.InstancedMesh(
    podGeo,
    std(C_RING_WALL, 0.6, 0.3),
    podSpots.length
  );
  const roofGeo = new THREE.BoxGeometry(POD_W + 0.2, 0.3, POD_D + 0.2);
  const roofs = new THREE.InstancedMesh(
    roofGeo,
    std(C_RING_TOP, 0.5, 0.6),
    podSpots.length
  );
  {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const s = new THREE.Vector3(1, 1, 1);
    podSpots.forEach((p, i) => {
      q.setFromAxisAngle(up, p.rot);
      m.compose(new THREE.Vector3(p.x, POD_H / 2, p.z), q, s);
      pods.setMatrixAt(i, m);
      m.compose(new THREE.Vector3(p.x, POD_H + 0.15, p.z), q, s);
      roofs.setMatrixAt(i, m);
    });
  }
  pods.instanceMatrix.needsUpdate = true;
  roofs.instanceMatrix.needsUpdate = true;
  scene.add(pods);
  scene.add(roofs);

  // Phase 2 slots (§6): chunked instancing (models.ts scale, normalised,
  // recolored): one InstancedMesh per mesh inside each unique model, chunk.
  // (Street lamps removed for v1: no fitting post model in the packs.
  // setLampGlow stays a no-op so the sky clock keeps working.)
  const LAWN_HEALTHY = new THREE.Color(C_LAWN);
  const LAWN_WILTED = new THREE.Color(0x8a6b3a);
  const dmgCur = { wilt: 0, haze: 0 };
  const dmgTgt = { wilt: 0, haze: 0 };
  const blobMeshes: THREE.InstancedMesh[] = [];
  // Live-edit index (dev only): filled as InstancedMeshes are created.
  // Each placed piece maps to its instance slots + the sub-mesh bind pose,
  // so updateBuilding can re-seat one building without a rebuild.
  interface PieceLoc {
    inst: THREE.InstancedMesh;
    id: number;
    meshMatrix: THREE.Matrix4;
  }
  const pieceLocs = new Map<Building, Map<number, PieceLoc[]>>();
  const boxes = new Map<string, THREE.Box3>();
  // Night lamp rig handles (built at the end of buildWorld; null-safe).
  let lampGlobeMat: THREE.MeshStandardMaterial | null = null;
  let lampGlowMat: THREE.PointsMaterial | null = null;
  const refs: WorldRefs = {
    colliders: [],
    prompts: [],
    lampCount: 0,
    sun,
    moon,
    hemi,
    setLampGlow: (v: number) => {
      // Emissive only, never lights: windows + lamp globes glow, glow
      // sprites fade in. v rides the sky lamps factor (0 day → 1.2 night).
      const k = Math.max(0, Math.min(1.2, v));
      for (const m of windowGlowMats) m.emissiveIntensity = k * WINDOW_GLOW_K;
      if (lampGlobeMat) lampGlobeMat.emissiveIntensity = k;
      if (lampGlowMat) lampGlowMat.opacity = Math.min(1, k / 1.2) * 0.85;
    },
    setSunDir: (x: number, y: number, z: number) => {
      rigSunDir.set(x, y, z);
      if (rigSunDir.lengthSq() < 0.001) rigSunDir.set(25, 30, 15);
      rigSunDir.normalize();
    },
    shadowKilled: false,
    anyShadows: () => sun.castShadow || moon.castShadow,
    shadowCaster: () => {
      if (sun.castShadow) return 'sun';
      if (moon.castShadow) return 'moon';
      return null;
    },
    setDamage: (wilt, haze) => {
      // Targets only — tickDamage eases toward them (~2 s fade).
      dmgTgt.wilt = Math.min(1, Math.max(0, wilt));
      dmgTgt.haze = Math.min(1, Math.max(0, haze));
    },
    tickDamage: (dt: number) => {
      const k = 1 - Math.exp(-dt / 0.7);
      dmgCur.wilt += (dmgTgt.wilt - dmgCur.wilt) * k;
      dmgCur.haze += (dmgTgt.haze - dmgCur.haze) * k;
      lotsMat.color.lerpColors(LAWN_HEALTHY, LAWN_WILTED, dmgCur.wilt);
      fogState.near = 1 - 0.5 * dmgCur.haze;
      fogState.far = 1 - 0.25 * dmgCur.haze;
    },
    setBlobFallback: (on: boolean) => {
      for (const m of blobMeshes) m.visible = on;
    },
    updateBuilding: (b: Building) => liveUpdateBuilding(b),
  };
  const _p = new THREE.Vector3();
  const _q = new THREE.Quaternion();
  const _s = new THREE.Vector3(1, 1, 1);
  const _up = new THREE.Vector3(0, 1, 0);

  function placementMatrix(x: number, y: number, z: number, rotationY: number): THREE.Matrix4 {
    _p.set(x, y, z);
    _q.setFromAxisAngle(_up, rotationY);
    _s.set(1, 1, 1);
    return new THREE.Matrix4().compose(_p, _q, _s);
  }

  // Scale lives in exactly one place: the norm matrix below, using the
  // effective scale (pm.scale ?? MODEL_SCALE). The placement matrix above
  // carries position + rotation ONLY — putting scale in both squares it.
  // owners runs parallel to mats: which building/piece each instance
  // belongs to (dev live-edit index; no runtime cost).
  const placements = new Map<
    string,
    {
      key: string;
      s: number;
      mats: THREE.Matrix4[];
      owners: { b: Building; pi: number }[];
    }
  >();

  /**
   * Scale to real size, base on y = 0. Other packs get their footprint
   * centred on the pivot; KayKit pivots are already centred (§6.1 KayKit
   * rules — recentring by bbox shifts pods off their roofs because door
   * bulges skew the box), so KayKit grounds only and keeps pivot x/z.
   */
  function normaliseMatrix(box: THREE.Box3, key: string, s: number): THREE.Matrix4 {
    if (key.startsWith('models/kaykit/')) {
      return new THREE.Matrix4()
        .makeScale(s, s, s)
        .multiply(new THREE.Matrix4().makeTranslation(0, -box.min.y, 0));
    }
    const cx = (box.min.x + box.max.x) / 2;
    const cz = (box.min.z + box.max.z) / 2;
    return new THREE.Matrix4()
      .makeScale(s, s, s)
      .multiply(new THREE.Matrix4().makeTranslation(-cx, -box.min.y, -cz));
  }

  for (const b of BUILDINGS) {
    const [bx, bz] = b.pos;
    const cos = Math.cos(b.rotationY);
    const sin = Math.sin(b.rotationY);
    // Small-footprint buildings share one global cell: same model+scale
    // across buildings merges into ONE InstancedMesh however far apart
    // they stand. Big footprints stay chunked so culling still works.
    let rEff = b.collision.r;
    for (const bl of b.blockers ?? []) {
      rEff = Math.max(rEff, Math.hypot(bl.dx, bl.dz) + bl.r);
    }
    for (const pm of b.models) {
      const [ox, , oz] = pm.offset ?? [0, 0, 0];
      rEff = Math.max(rEff, Math.hypot(ox, oz));
    }
    const tiny = rEff * 2 < 30;
    b.models.forEach((pm, pi) => {
      const [ox, oy, oz] = pm.offset ?? [0, 0, 0];
      const s = pm.scale ?? MODEL_SCALE[pm.model] ?? 1;
      const wx = bx + ox * cos + oz * sin;
      const wz = bz - ox * sin + oz * cos;
      const cell = tiny
        ? 'g'
        : `${Math.floor(wx / WORLD_CHUNK)},${Math.floor(wz / WORLD_CHUNK)}`;
      const id = `${pm.model}@${s}|${cell}`;
      const entry = placements.get(id);
      const mtx = placementMatrix(
        wx,
        oy,
        wz,
        b.rotationY + (pm.rotationY ?? 0)
      );
      if (entry) {
        entry.mats.push(mtx);
        entry.owners.push({ b, pi });
      } else placements.set(id, { key: pm.model, s, mats: [mtx], owners: [{ b, pi }] });
    });
    if (b.collision.r > 0) refs.colliders.push({ x: bx, z: bz, r: b.collision.r });
    for (const bl of b.blockers ?? []) {
      refs.colliders.push({
        x: bx + bl.dx * cos + bl.dz * sin,
        z: bz - bl.dx * sin + bl.dz * cos,
        r: bl.r,
      });
    }
  }

  const templateCache = new Map<string, { group: THREE.Group; norm: THREE.Matrix4 }>();
  // Every unique model loads up front, in parallel. Awaiting one model per
  // chunk inside the loop below made startup pay N sequential fetch+parse
  // round trips; this pays roughly one fetch window plus total parse.
  // onProgress reports preload 0→1 for the title screen (the bulk of load).
  const uniqueKeys = [...new Set([...placements.values()].map((p) => p.key))];
  let loadedCount = 0;
  const loaded = await Promise.all(
    uniqueKeys.map(async (key) => {
      const group = await loadModel(key);
      group.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(group);
      loadedCount++;
      onProgress?.(loadedCount, uniqueKeys.length);
      return [key, { group, box }] as const;
    })
  );
  const templates = new Map(loaded);
  for (const [key, t] of templates) boxes.set(key, t.box);

  // Prompts ride above the roofline: bubble height = tallest model top
  // + 1.5 m (min 4), so the bubble never sits inside a tall building.
  for (const b of BUILDINGS) {
    // No viewing-deck prompt: the deck is walkable scenery only.
    if (b.id === 'viewing-deck') continue;
    let top = 0;
    for (const pm of b.models) {
      const s = pm.scale ?? MODEL_SCALE[pm.model] ?? 1;
      const t = templates.get(pm.model);
      if (!t) continue;
      const h = (pm.offset?.[1] ?? 0) + (t.box.max.y - t.box.min.y) * s;
      if (h > top) top = h;
    }
    const [px, pz] = promptWorldPos(b);
    const oc = Math.cos(b.rotationY);
    const os = Math.sin(b.rotationY);
    refs.prompts.push({
      building: b,
      x: px,
      z: pz,
      radius: b.prompt.radius,
      y: Math.max(4, top + 1.5),
      footR: footprintR(b),
      farSpots: scatterSpots(b).map((s) => ({
        x: b.pos[0] + s.dx * oc + s.dz * os,
        z: b.pos[1] - s.dx * os + s.dz * oc,
        r: s.r,
      })),
    });
  }

  // Night window bands (Part 4): the KayKit hulls share one atlas texture,
  // so their windows are inseparable by material — instead each solid
  // building gets one warm window band on its prompt side, placed just
  // outside its true wall (template boxes, rotated). One InstancedMesh,
  // one shared emissive material driven by setLampGlow like the glass.
  // By day (emissive 0) the band reads as a dark window strip.
  {
    interface BandSpot {
      x: number;
      y: number;
      z: number;
      rotY: number;
      w: number;
    }
    const spots: BandSpot[] = [];
    for (const b of BUILDINGS) {
      if (b.id === 'greenhouse') continue; // its glass already glows
      if (b.collision.r <= 0) continue; // parks/fields/deck: no walls
      const [bx, bz] = b.pos;
      const [px, pz] = promptWorldPos(b);
      let dx = px - bx;
      let dz = pz - bz;
      const dl = Math.hypot(dx, dz) || 1;
      dx /= dl;
      dz /= dl;
      // Wall extent toward the prompt side from the template boxes.
      const oc = Math.cos(b.rotationY);
      const os = Math.sin(b.rotationY);
      let wall = b.collision.r;
      for (const pm of b.models) {
        const t = templates.get(pm.model);
        if (!t) continue;
        const s = pm.scale ?? MODEL_SCALE[pm.model] ?? 1;
        const o = pm.offset ?? [0, 0, 0];
        // Rotated centre + conservative (square) half-extent.
        const cx = (o[0] ?? 0) * oc + (o[2] ?? 0) * os;
        const cz = -(o[0] ?? 0) * os + (o[2] ?? 0) * oc;
        const hx = Math.max(
          (t.box.max.x - t.box.min.x) * s,
          (t.box.max.z - t.box.min.z) * s
        ) / 2;
        wall = Math.max(wall, cx * dx + cz * dz + hx);
      }
      wall = Math.min(wall, b.collision.r + 6);
      spots.push({
        x: bx + dx * (wall + 0.08),
        y: 2.2,
        z: bz + dz * (wall + 0.08),
        rotY: Math.atan2(dx, dz),
        w: Math.min(3.2, Math.max(1.4, wall * 0.45)),
      });
    }
    const bandGeo = new THREE.PlaneGeometry(1, 1);
    const bandMat = new THREE.MeshStandardMaterial({
      color: 0x3a3f47,
      roughness: 0.4,
      metalness: 0.2,
      emissive: new THREE.Color(WINDOW_GLOW),
      emissiveIntensity: 0,
    });
    if (!windowGlowMats.includes(bandMat)) windowGlowMats.push(bandMat);
    const bands = new THREE.InstancedMesh(bandGeo, bandMat, spots.length);
    const bm = new THREE.Matrix4();
    const bq = new THREE.Quaternion();
    const bs = new THREE.Vector3();
    const bp = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    spots.forEach((sp, i) => {
      bq.setFromAxisAngle(up, sp.rotY);
      bp.set(sp.x, sp.y, sp.z);
      bs.set(sp.w, 1.0, 1);
      bm.compose(bp, bq, bs);
      bands.setMatrixAt(i, bm);
    });
    bands.instanceMatrix.needsUpdate = true;
    bands.castShadow = false;
    scene.add(bands);
  }

  // Street trees (reviewer order): outer-arc backdrop + gap trees on every
  // building lot EXCEPT the north utility block (bearings 295–65 stay as
  // placed). §7 rule: on-lot only, 4 m clear of colliders, prompts and
  // crop patches; trunks get r0.7 colliders. Global instances, +~4 calls.
  {
    const rng = mulberry32(20260707);
    const TREE_MODELS = [
      'models/nature-kit/tree_oak.glb',
      'models/nature-kit/tree_detailed.glb',
      'models/nature-kit/tree_default.glb',
    ];
    // Crop patches (r0, no colliders of their own): keep trees out by hand.
    const cropExcl: { x: number; z: number; r: number }[] = [];
    for (const b of BUILDINGS) {
      if (b.id !== 'farm-plots' && b.id !== 'greenhouse-fields') continue;
      const cos = Math.cos(b.rotationY);
      const sin = Math.sin(b.rotationY);
      for (const pm of b.models) {
        const s = pm.scale ?? MODEL_SCALE[pm.model] ?? 1;
        const t = templates.get(pm.model);
        if (!t) continue;
        const [ox, , oz] = pm.offset ?? [0, 0, 0];
        const half =
          (Math.max(
            t.box.max.x - t.box.min.x,
            t.box.max.z - t.box.min.z
          ) *
            s) /
          2;
        cropExcl.push({
          x: b.pos[0] + ox * cos + oz * sin,
          z: b.pos[1] - ox * sin + oz * cos,
          r: half + 3,
        });
      }
    }
    const clearOf = (x: number, z: number): boolean => {
      for (const c of refs.colliders) {
        if (Math.hypot(x - c.x, z - c.z) < c.r + 4) return false;
      }
      for (const p of refs.prompts) {
        if (Math.hypot(x - p.x, z - p.z) < p.radius + 4) return false;
      }
      for (const c of cropExcl) {
        if (Math.hypot(x - c.x, z - c.z) < c.r) return false;
      }
      return true;
    };
    const spots: [number, number][] = [];
    const trySpot = (bearing: number, r: number): void => {
      const b = ((bearing % 360) + 360) % 360;
      if (b < 65 || b > 295) return; // north utility block stays as placed
      const m = b % 60;
      if (m < 6.5 || m > 53.5) return; // sidewalks and road edges: no trees
      const [x, z] = polar(r, b);
      if (clearOf(x, z)) spots.push([x, z]);
    };
    for (let k = 0; k < 48; k++) trySpot((k * 360) / 48, 77);
    // Gap 152 lives in park-270 as a placed piece (tap-editable single tree).
    for (const gap of [0, 30, 58, 81, 99, 124, 180, 209, 231, 248, 262, 276, 300, 330]) {
      trySpot(gap, 68);
    }
    const byModel: { x: number; z: number; rot: number }[][] = TREE_MODELS.map(
      () => []
    );
    spots.forEach(([x, z], i) => {
      const list = byModel[i % byModel.length];
      list?.push({ x, z, rot: rng() * Math.PI * 2 });
    });
    const treeQ = new THREE.Quaternion();
    const treeUp = new THREE.Vector3(0, 1, 0);
    const treeP = new THREE.Vector3();
    const treeS = new THREE.Vector3(1, 1, 1);
    const treeM = new THREE.Matrix4();
    TREE_MODELS.forEach((key, mi) => {
      const list = byModel[mi] ?? [];
      if (list.length === 0) return;
      const t = templates.get(key);
      if (!t) return;
      const s = MODEL_SCALE[key] ?? 1;
      const norm = normaliseMatrix(t.box, key, s);
      t.group.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        const inst = new THREE.InstancedMesh(o.geometry, o.material, list.length);
        list.forEach((sp, i) => {
          treeQ.setFromAxisAngle(treeUp, sp.rot);
          treeP.set(sp.x, 0, sp.z);
          treeM.compose(treeP, treeQ, treeS).multiply(norm).multiply(o.matrixWorld);
          inst.setMatrixAt(i, treeM);
        });
        inst.instanceMatrix.needsUpdate = true;
        inst.castShadow = true;
        inst.receiveShadow = true;
        inst.computeBoundingSphere();
        scene.add(inst);
      });
    });
    for (const [x, z] of spots) refs.colliders.push({ x, z, r: 0.7 });
  }

  const _m = new THREE.Matrix4();
  for (const { key, s, mats, owners } of placements.values()) {
    const t = templates.get(key);
    if (!t) throw new Error(`model missing after preload: ${key}`);
    const tkey = `${key}@${s}`;
    let entry = templateCache.get(tkey);
    if (!entry) {
      entry = { group: t.group, norm: normaliseMatrix(t.box, key, s) };
      templateCache.set(tkey, entry);
    }
    const { group, norm } = entry;
    group.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const meshMatrix = o.matrixWorld.clone();
      const inst = new THREE.InstancedMesh(o.geometry, o.material, mats.length);
      mats.forEach((mtx, i) => {
        _m.copy(mtx).multiply(norm).multiply(meshMatrix);
        inst.setMatrixAt(i, _m);
        const own = owners[i];
        if (own) {
          let byPiece = pieceLocs.get(own.b);
          if (!byPiece) {
            byPiece = new Map<number, PieceLoc[]>();
            pieceLocs.set(own.b, byPiece);
          }
          const list = byPiece.get(own.pi) ?? [];
          list.push({ inst, id: i, meshMatrix });
          byPiece.set(own.pi, list);
        }
      });
      inst.instanceMatrix.needsUpdate = true;
      // Buildings + trees cast; ground receives (Part A2 shadows).
      // Small props skip the shadow pass entirely (no visible loss at
      // this scale, big call saving since shadows render per caster).
      inst.castShadow =
        !/flower_|crops_|fence_simple|grass_|chair-armrest|bed-single|pot_small/.test(
          key
        );
      inst.receiveShadow = true;
      // Bounds cover this chunk's instances only, so culling works per cell.
      inst.computeBoundingSphere();
      scene.add(inst);
    });
  }

  // Blob fallback (shadows-off only): one instanced disc per building,
  // radius = 0.5 × model footprint (never collision radius), 20% opacity.
  // Hidden while the sun casts real shadows; the avatar keeps its own blob.
  // blobIndex maps building → instance id for the live editor.
  const blobIndex = new Map<Building, number>();
  let blobMeshRef: THREE.InstancedMesh | null = null;
  {
    const spots: { x: number; z: number; r: number; b: Building }[] = [];
    for (const b of BUILDINGS) {
      const [bx, bz] = b.pos;
      let foot = 0;
      for (const pm of b.models) {
        const s = pm.scale ?? MODEL_SCALE[pm.model] ?? 1;
        const t = templates.get(pm.model);
        if (!t) continue;
        const dx = (t.box.max.x - t.box.min.x) * s;
        const dz = (t.box.max.z - t.box.min.z) * s;
        const [ox, , oz] = pm.offset ?? [0, 0, 0];
        const r = Math.hypot(ox, oz) + Math.max(dx, dz) / 2;
        if (r > foot) foot = r;
      }
      if (foot > 0.1) spots.push({ x: bx, z: bz, r: Math.max(0.5, foot * 0.5), b });
    }
    const blobGeo = new THREE.CircleGeometry(1, 24);
    blobGeo.rotateX(-Math.PI / 2);
    const blobMat = new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0.2,
      depthWrite: false,
    });
    const blobMesh = new THREE.InstancedMesh(blobGeo, blobMat, Math.max(1, spots.length));
    const bbP = new THREE.Vector3();
    const bbQ = new THREE.Quaternion();
    const bbS = new THREE.Vector3();
    const bbM = new THREE.Matrix4();
    spots.forEach((s, i) => {
      bbP.set(s.x, 0.055, s.z);
      bbS.set(s.r, 1, s.r);
      bbM.compose(bbP, bbQ, bbS);
      blobMesh.setMatrixAt(i, bbM);
      blobIndex.set(s.b, i);
    });
    blobMesh.count = spots.length;
    blobMesh.instanceMatrix.needsUpdate = true;
    blobMesh.renderOrder = 1;
    blobMesh.frustumCulled = false;
    blobMesh.visible = false;
    blobMesh.computeBoundingSphere();
    scene.add(blobMesh);
    blobMeshes.push(blobMesh);
    blobMeshRef = blobMesh;
  }

  function blobFoot(b: Building): number {
    let foot = 0;
    for (const pm of b.models) {
      const s = pm.scale ?? MODEL_SCALE[pm.model] ?? 1;
      const box = boxes.get(pm.model);
      if (!box) continue;
      const dx = (box.max.x - box.min.x) * s;
      const dz = (box.max.z - box.min.z) * s;
      const [ox, , oz] = pm.offset ?? [0, 0, 0];
      const r = Math.hypot(ox, oz) + Math.max(dx, dz) / 2;
      if (r > foot) foot = r;
    }
    return Math.max(0.5, foot * 0.5);
  }

  // Dev live-edit: re-seat one building's instances in place. Scale stays
  // out of the placement matrix (norm carries it), so even rescale is a
  // matrix rewrite on the existing slots — no rebuild, no new meshes.
  // The instance keeps its original chunk slot; the next reload re-chunks
  // optimally. Colliders + prompt ride along; trees stay as placed.
  function liveUpdateBuilding(b: Building): void {
    const cos = Math.cos(b.rotationY);
    const sin = Math.sin(b.rotationY);
    const touched = new Set<THREE.InstancedMesh>();
    const _mtx = new THREE.Matrix4();
    const _p = new THREE.Vector3();
    const _q = new THREE.Quaternion();
    const _up = new THREE.Vector3(0, 1, 0);
    const _one = new THREE.Vector3(1, 1, 1);
    b.models.forEach((pm, pi) => {
      const box = boxes.get(pm.model);
      if (!box) return;
      const s = pm.scale ?? MODEL_SCALE[pm.model] ?? 1;
      const norm = normaliseMatrix(box, pm.model, s);
      const [ox, oy, oz] = pm.offset ?? [0, 0, 0];
      const wx = b.pos[0] + ox * cos + oz * sin;
      const wz = b.pos[1] - ox * sin + oz * cos;
      _q.setFromAxisAngle(_up, b.rotationY + (pm.rotationY ?? 0));
      _p.set(wx, oy, wz);
      _mtx.compose(_p, _q, _one);
      const locs = pieceLocs.get(b)?.get(pi);
      if (!locs) return;
      for (const loc of locs) {
        _m.copy(_mtx).multiply(norm).multiply(loc.meshMatrix);
        loc.inst.setMatrixAt(loc.id, _m);
        loc.inst.instanceMatrix.needsUpdate = true;
        touched.add(loc.inst);
      }
    });
    for (const inst of touched) inst.computeBoundingSphere();
    // Colliders ride along (same math as the build loop; mutate in place
    // so the per-frame tick sees the new walls).
    refs.colliders.length = 0;
    for (const ob of BUILDINGS) {
      const [bx, bz] = ob.pos;
      const oc = Math.cos(ob.rotationY);
      const os = Math.sin(ob.rotationY);
      if (ob.collision.r > 0) refs.colliders.push({ x: bx, z: bz, r: ob.collision.r });
      for (const bl of ob.blockers ?? []) {
        refs.colliders.push({
          x: bx + bl.dx * oc + bl.dz * os,
          z: bz - bl.dx * os + bl.dz * oc,
          r: bl.r,
        });
      }
    }
    // Prompt follows the building; height re-derived from boxes + scale.
    {
      const pr = refs.prompts.find((p) => p.building === b);
      if (pr) {
        const [px, pz] = promptWorldPos(b);
        pr.x = px;
        pr.z = pz;
        pr.footR = footprintR(b);
        const oc = Math.cos(b.rotationY);
        const os = Math.sin(b.rotationY);
        pr.farSpots = scatterSpots(b).map((s) => ({
          x: b.pos[0] + s.dx * oc + s.dz * os,
          z: b.pos[1] - s.dx * os + s.dz * oc,
          r: s.r,
        }));
        let top = 0;
        for (const pm of b.models) {
          const s = pm.scale ?? MODEL_SCALE[pm.model] ?? 1;
          const box = boxes.get(pm.model);
          if (!box) continue;
          const h = (pm.offset?.[1] ?? 0) + (box.max.y - box.min.y) * s;
          if (h > top) top = h;
        }
        pr.y = Math.max(4, top + 1.5);
      }
    }
    // Blob disc follows (visible only when real shadows are off).
    if (blobMeshRef) {
      const id = blobIndex.get(b);
      if (id !== undefined) {
        const r = blobFoot(b);
        const bp = new THREE.Vector3(b.pos[0], 0.055, b.pos[1]);
        const bs = new THREE.Vector3(r, 1, r);
        const bq = new THREE.Quaternion();
        const bm = new THREE.Matrix4().compose(bp, bq, bs);
        blobMeshRef.setMatrixAt(id, bm);
        blobMeshRef.instanceMatrix.needsUpdate = true;
      }
    }
  }

  // Exterior rocks (Part C4): 60 + 6 boulders across 4 models (one
  // InstancedMesh each), fixed seed, r 105–250 denser near crater rims,
  // boulders r 300–550. Coloured marsRock, sunk 30%, no colliders.
  const ROCK_MODELS = [
    'models/space-kit/rock_largeA.glb',
    'models/space-kit/rocks_smallA.glb',
    'models/quaternius/Rock_1.glb',
    'models/quaternius/Rock_2.glb',
  ];
  {
    const rng = mulberry32(1337);
    const ringSpot = (r0: number, r1: number): [number, number] => {
      const r = Math.sqrt(r0 * r0 + rng() * (r1 * r1 - r0 * r0));
      const a = rng() * Math.PI * 2;
      return [Math.cos(a) * r, Math.sin(a) * r];
    };
    const spots: { x: number; z: number; h: number }[][] = ROCK_MODELS.map(
      () => []
    );
    const drop = (x: number, z: number, h: number): void => {
      const list = spots[Math.floor(rng() * spots.length)];
      list?.push({ x, z, h });
    };
    for (let i = 0; i < 60; i++) {
      let x: number;
      let z: number;
      if (rng() < 0.7) {
        const c = MARS_CRATERS[Math.floor(rng() * MARS_CRATERS.length)] ?? {
          x: 0,
          z: 0,
          r: 5,
        };
        const a = rng() * Math.PI * 2;
        const d = c.r * (1 + rng() * 2);
        const cx = c.x + Math.cos(a) * d;
        const cz = c.z + Math.sin(a) * d;
        const cr = Math.hypot(cx, cz);
        if (cr >= 105 && cr <= 250) {
          x = cx;
          z = cz;
        } else {
          [x, z] = ringSpot(105, 250);
        }
      } else {
        [x, z] = ringSpot(105, 250);
      }
      drop(x, z, 0.5 + rng() * 2.5);
    }
    for (let i = 0; i < 6; i++) {
      const [x, z] = ringSpot(300, 550);
      drop(x, z, 4 + rng() * 2);
    }
    const rockTemplates = await Promise.all(
      ROCK_MODELS.map(async (key) => {
        const group = await loadModel(key);
        group.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(group);
        return { key, group, box };
      })
    );
    const rockQ = new THREE.Quaternion();
    const rockUp = new THREE.Vector3(0, 1, 0);
    const rockP = new THREE.Vector3();
    const rockS = new THREE.Vector3();
    const rockM = new THREE.Matrix4();
    const rockN = new THREE.Matrix4();
    rockTemplates.forEach((t, mi) => {
      const list = spots[mi] ?? [];
      if (list.length === 0) return;
      const cx = (t.box.min.x + t.box.max.x) / 2;
      const cz = (t.box.min.z + t.box.max.z) / 2;
      rockN
        .makeScale(1, 1, 1)
        .multiply(new THREE.Matrix4().makeTranslation(-cx, -t.box.min.y, -cz));
      const baseH = Math.max(0.001, t.box.max.y - t.box.min.y);
      t.group.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        const rockMat = new THREE.MeshStandardMaterial({
          color: 0x5a3e2e, // marsRock (Part C4 recolour, replaces A4 pass)
          roughness: 0.95,
          metalness: 0,
        });
        const inst = new THREE.InstancedMesh(o.geometry, rockMat, list.length);
        list.forEach((s, idx) => {
          const sc = s.h / baseH;
          rockQ.setFromAxisAngle(rockUp, rng() * Math.PI * 2);
          rockP.set(s.x, marsHeight(s.x, s.z) - 0.3 * s.h, s.z);
          rockS.set(sc, sc, sc);
          rockM.compose(rockP, rockQ, rockS)
            .multiply(rockN)
            .multiply(o.matrixWorld);
          inst.setMatrixAt(idx, rockM);
        });
        inst.instanceMatrix.needsUpdate = true;
        inst.castShadow = true;
        inst.receiveShadow = true;
        inst.computeBoundingSphere();
        scene.add(inst);
      });
    });
  }

  // Tyre tracks (Part C6): 4 airlock routes merged into ONE mesh.
  // Two 0.45 m strips, 1.9 m apart, riding the terrain +0.03 m.
  {
    const positions: number[] = [];
    const uvs: number[] = [];
    const colors: number[] = [];
    const normals: number[] = [];
    const indices: number[] = [];
    const SAMPLES = 64;
    const tmpV = new THREE.Vector3();
    const sstep = (e0: number, e1: number, x: number): number => {
      const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
      return t * t * (3 - 2 * t);
    };
    const band = (r: number): number =>
      1 - 0.3 * (sstep(104, 107, r) * (1 - sstep(112, 115, r)));
    for (const wps of TRACK_WPS) {
      const curve = new THREE.CatmullRomCurve3(
        wps.map(([x, z]) => new THREE.Vector3(x, 0, z ?? 0))
      );
      const pts = curve.getSpacedPoints(SAMPLES);
      const total = curve.getLength();
      let dist = 0;
      let px = pts[0]?.x ?? 0;
      let pz = pts[0]?.z ?? 0;
      for (let i = 0; i <= SAMPLES; i++) {
        const p = pts[i] ?? tmpV.set(px, 0, pz);
        if (i > 0) dist += Math.hypot(p.x - px, p.z - pz);
        px = p.x;
        pz = p.z;
        const q = pts[Math.min(i + 1, SAMPLES)] ?? p;
        const tx = q.x - p.x;
        const tz = q.z - p.z;
        const tl = Math.hypot(tx, tz) || 1;
        const nx = -tz / tl;
        const nz = tx / tl;
        const r = Math.hypot(p.x, p.z);
        const endFade = Math.min(1, (total - dist) / 30);
        const alpha = 0.45 * endFade * band(r);
        for (const side of [-0.95, 0.95]) {
          const baseIdx = positions.length / 3;
          for (const edge of [-0.225, 0.225]) {
            const ox = p.x + nx * (side + edge);
            const oz = p.z + nz * (side + edge);
            positions.push(ox, marsHeight(ox, oz) + 0.03, oz);
            uvs.push(edge > 0 ? 1 : 0, dist);
            colors.push(1, 1, 1, alpha);
            normals.push(0, 1, 0);
          }
          if (i < SAMPLES) {
            indices.push(
              baseIdx,
              baseIdx + 2,
              baseIdx + 1,
              baseIdx + 1,
              baseIdx + 2,
              baseIdx + 3
            );
          }
        }
      }
    }
    const trackGeo = new THREE.BufferGeometry();
    trackGeo.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(positions, 3)
    );
    trackGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    trackGeo.setAttribute(
      'color',
      new THREE.Float32BufferAttribute(colors, 4)
    );
    trackGeo.setAttribute(
      'normal',
      new THREE.Float32BufferAttribute(normals, 3)
    );
    trackGeo.setIndex(indices);
    trackGeo.computeBoundingSphere();
    const trackMat = new THREE.MeshStandardMaterial({
      color: 0x6e4530, // marsDark
      roughness: 1.0,
      metalness: 0,
      transparent: true,
      depthWrite: false,
      vertexColors: true,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    applySurfaceDetail(trackMat, 'track');
    const tracks = new THREE.Mesh(trackGeo, trackMat);
    tracks.renderOrder = 2;
    scene.add(tracks);
  }

  // Night lamp posts (Part 4): thin dark posts + warm emissive globes line
  // every road — the six spokes, the inner ring and the outer ring — evenly
  // spaced and alternating sides, plus one additive glow sprite each
  // (a single Points draw). Emissive + sprites only — NO shadow-casting
  // point or spot lights.
  {
    const spots: [number, number][] = [];
    // Plaza ring (as before): the lit heart of the town.
    for (let i = 0; i < LAMP_COUNT; i++) {
      spots.push(polar(LAMP_RING_R, 22.5 + (i * 360) / LAMP_COUNT));
    }
    // Spokes: r 26→80 every ~13.5 m, alternating sides of the centreline.
    const SPOKE_OFF = ROAD_W / 2 + 1.2;
    for (const deg of SPOKE_BEARINGS) {
      let side = 1;
      for (let r = 26; r <= 80; r += 13.5) {
        const [cx, cz] = polar(r, deg);
        const [ox, oz] = polar(1, deg + 90);
        spots.push([cx + ox * SPOKE_OFF * side, cz + oz * SPOKE_OFF * side]);
        side = -side;
      }
    }
    // Rings: every 20°, alternating inside/outside the centreline.
    const RING_OFF = 7 / 2 + 1.2;
    for (let deg = 0; deg < 360; deg += 20) {
      const [ix, iz] = polar(50, deg);
      const [irx, irz] = polar(1, deg);
      const s = (deg / 20) % 2 === 0 ? 1 : -1;
      spots.push([ix + irx * RING_OFF * s, iz + irz * RING_OFF * s]);
      const [ex, ez] = polar(86, deg + 10);
      const [erx, erz] = polar(1, deg + 10);
      spots.push([ex + erx * RING_OFF * -s, ez + erz * RING_OFF * -s]);
    }
    // Keep lamps out of buildings, prompts and each other.
    const lampPts: number[] = [];
    for (const [lx, lz] of spots) {
      if (Math.hypot(lx, lz) > DOME_R - 3) continue;
      let clear = true;
      for (const b of BUILDINGS) {
        if (Math.hypot(lx - b.pos[0], lz - b.pos[1]) < footprintR(b) + 1.5) {
          clear = false;
          break;
        }
      }
      if (clear) {
        for (let i = 0; i < lampPts.length; i += 3) {
          if (
            Math.hypot(lx - (lampPts[i] ?? 0), lz - (lampPts[i + 2] ?? 0)) < 4
          ) {
            clear = false;
            break;
          }
        }
      }
      if (clear) {
        lampPts.push(lx, 0, lz);
        refs.colliders.push({ x: lx, z: lz, r: 0.3 });
      }
    }
    const LAMP_N = lampPts.length / 3;
    const postGeo = new THREE.CylinderGeometry(0.12, 0.16, LAMP_POST_H, 8);
    const postMat = new THREE.MeshStandardMaterial({
      color: 0x2b2f36,
      roughness: 0.6,
      metalness: 0.3,
    });
    const posts = new THREE.InstancedMesh(postGeo, postMat, LAMP_N);
    const globeGeo = new THREE.SphereGeometry(0.32, 12, 12);
    lampGlobeMat = new THREE.MeshStandardMaterial({
      color: 0x3b4048,
      roughness: 0.4,
      metalness: 0.1,
      emissive: new THREE.Color(LAMP_GLOW),
      emissiveIntensity: 0,
    });
    const globes = new THREE.InstancedMesh(globeGeo, lampGlobeMat, LAMP_N);
    const lm = new THREE.Matrix4();
    for (let i = 0; i < LAMP_N; i++) {
      const x = lampPts[i * 3] ?? 0;
      const z = lampPts[i * 3 + 2] ?? 0;
      lm.makeTranslation(x, LAMP_POST_H / 2, z);
      posts.setMatrixAt(i, lm);
      lm.makeTranslation(x, LAMP_POST_H + 0.25, z);
      globes.setMatrixAt(i, lm);
    }
    posts.instanceMatrix.needsUpdate = true;
    globes.instanceMatrix.needsUpdate = true;
    posts.castShadow = true;
    // Globes never cast: a glowing globe blocking moonlight looks wrong.
    globes.castShadow = false;
    scene.add(posts);
    scene.add(globes);
    const gc = document.createElement('canvas');
    gc.width = gc.height = 64;
    const g2 = gc.getContext('2d');
    if (g2) {
      const grad = g2.createRadialGradient(32, 32, 0, 32, 32, 32);
      grad.addColorStop(0, 'rgba(255,201,60,1)');
      grad.addColorStop(0.4, 'rgba(255,201,60,0.45)');
      grad.addColorStop(1, 'rgba(255,201,60,0)');
      g2.fillStyle = grad;
      g2.fillRect(0, 0, 64, 64);
    }
    const glowTex = new THREE.CanvasTexture(gc);
    glowTex.colorSpace = THREE.SRGBColorSpace;
    const glowGeo = new THREE.BufferGeometry();
    const gp = new Float32Array(LAMP_N * 3);
    for (let i = 0; i < LAMP_N; i++) {
      gp[i * 3] = lampPts[i * 3] ?? 0;
      gp[i * 3 + 1] = LAMP_POST_H + 0.25;
      gp[i * 3 + 2] = lampPts[i * 3 + 2] ?? 0;
    }
    glowGeo.setAttribute('position', new THREE.BufferAttribute(gp, 3));
    lampGlowMat = new THREE.PointsMaterial({
      size: 5,
      map: glowTex,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      // No fog on additive glows: fogging pulls them toward the fog colour
      // and muddies them out at follow-cam distance.
      fog: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    });
    const glowPts = new THREE.Points(glowGeo, lampGlowMat);
    glowPts.frustumCulled = false;
    scene.add(glowPts);
    refs.lampCount = LAMP_N;
  }

  // Boot diagnostic (Part 4): how many window materials will glow at night.
  // If this is ~0 while buildings clearly have windows, the loader's
  // name rules missed them — add per-model rules in loader.ts.
  console.info(`c7:window-glow mats=${windowGlowMats.length}`);

  return refs;
}

/** Rig state (single town): sky-driven sun direction. */
const rigSunDir = new THREE.Vector3(25, 30, 15).normalize();
const _followT = new THREE.Vector3();
const _snapV = new THREE.Vector3();
const _moonDir = new THREE.Vector3(MOON_DIR.x, MOON_DIR.y, MOON_DIR.z).normalize();

/**
 * Park one shadow light on the texel-snapped target (uses the light's REAL
 * shadow-camera matrices, so the snap matches three's lookAt/up exactly).
 * updateMatrixWorld is called explicitly after every move.
 */
function placeShadowLight(
  light: THREE.DirectionalLight,
  dir: THREE.Vector3,
  target: THREE.Vector3
): void {
  const cam = light.shadow.camera;
  // First pass on the raw target so the shadow camera matrices are current.
  light.target.position.copy(target);
  light.position.copy(target).addScaledVector(dir, SHADOW_DIST);
  light.updateMatrixWorld();
  light.target.updateMatrixWorld();
  light.shadow.updateMatrices(light);
  cam.updateMatrixWorld();
  cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
  // Quantize the target in shadow-camera space, then map back to world.
  const texelX = (cam.right - cam.left) / (light.shadow.mapSize.x || 1);
  const texelY = (cam.top - cam.bottom) / (light.shadow.mapSize.y || 1);
  _snapV.copy(target).applyMatrix4(cam.matrixWorldInverse);
  _snapV.x = Math.round(_snapV.x / texelX) * texelX;
  _snapV.y = Math.round(_snapV.y / texelY) * texelY;
  _snapV.applyMatrix4(cam.matrixWorld);
  light.target.position.copy(_snapV);
  light.position.copy(_snapV).addScaledVector(dir, SHADOW_DIST);
  light.target.updateMatrixWorld();
}

/**
 * Shadow rig (FIX): one ortho box rides the player while the sun direction
 * comes from the sky phase (never from player position) and the moon uses
 * fixed MOON_DIR. Both lights park on the snapped target every frame; the
 * brighter one casts (the dusk/dawn handover crosses while both are dark,
 * so the direction never visibly jumps). Call every frame while playing.
 */
export function updateShadowRig(refs: WorldRefs, playerPos: THREE.Vector3): void {
  _followT.set(playerPos.x, 0, playerPos.z);
  placeShadowLight(refs.sun, rigSunDir, _followT);
  placeShadowLight(refs.moon, _moonDir, _followT);
  const caster = selectShadowCaster(refs.sun.intensity, refs.moon.intensity);
  // shadowKilled latches true (mobile fps fallback) and nothing here ever
  // clears it — once the rig drops shadows they stay off.
  const killed = refs.shadowKilled;
  refs.sun.castShadow = !killed && caster === 'sun';
  refs.moon.castShadow = !killed && caster === 'moon';
}

export function reportWorldStats(renderer: THREE.WebGLRenderer, extra: string[] = []): void {
  const info = renderer.info.render;
  setRiskSection(SECTION, [
    `placed: ${BUILDINGS.length} buildings, ${LAWN_LOTS.length} lots, ${AIRLOCK_BEARINGS.length} airlocks`,
    `draw calls: ${info.calls}, triangles: ${info.triangles}`,
    `textures: ${renderer.info.memory.textures}`,
    `pixelRatio: ${renderer.getPixelRatio()} (capped 1.5 in world scene)`,
    ...extra,
    'target: < 150 draw calls, 50-60 fps',
  ]);
}
