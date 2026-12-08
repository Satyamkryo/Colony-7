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
  promptWorldPos,
  type Building,
  type LawnLot,
} from './town';
import { faceCentre, polar } from './layout';
import { MODEL_SCALE } from './models';
import { loadModel } from './loader';
import { applySurfaceDetail, type SurfKind } from './surface-detail';
import { marsHeight, mulberry32 } from './terrain';
import { fogState } from './sky';
import { setRiskSection } from '../risk-panel';
import { FOG_FAR, FOG_NEAR, WORLD_CHUNK } from '../config';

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
  prompts: { building: Building; x: number; z: number; radius: number; y: number }[];
  sun: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  setLampGlow: (v: number) => void;
  /** Damage look (Monday M3): lawn wilt 0–1 + haze 0–1 (fog tighten). */
  setDamage: (wilt: number, haze: number) => void;
  /** Ease damage visuals toward their targets (~2 s fade). Call per frame. */
  tickDamage: (dt: number) => void;
  /** Blob fallback for when real shadows are off (mobile kill-switch). */
  setBlobFallback: (on: boolean) => void;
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
  renderer: THREE.WebGLRenderer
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
  const shadowRes = window.matchMedia('(pointer: coarse)').matches ? 1024 : 2048;
  sun.shadow.mapSize.set(shadowRes, shadowRes);
  // ±40 m ortho box around the shadow target (the player).
  sun.shadow.camera.left = -40;
  sun.shadow.camera.right = 40;
  sun.shadow.camera.top = 40;
  sun.shadow.camera.bottom = -40;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 250;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.05;
  scene.add(sun);
  scene.add(sun.target);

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
  const FLOOR_TUCK = 1;
  const floor = flatMesh(
    new THREE.CircleGeometry(DOME_R + FLOOR_TUCK, 128),
    C_SIDEWALK,
    Y_FLOOR,
    0.9,
    0,
    'sidewalk'
  );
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
  scene.add(flatMesh(new THREE.CircleGeometry(PLAZA_R, 64), C_PLAZA, Y_PLAZA, 0.85, 0, 'plaza'));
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
  const refs: WorldRefs = {
    colliders: [],
    prompts: [],
    sun,
    hemi,
    setLampGlow: () => {},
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
  const placements = new Map<string, { key: string; s: number; mats: THREE.Matrix4[] }>();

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
    for (const pm of b.models) {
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
      if (entry) entry.mats.push(mtx);
      else placements.set(id, { key: pm.model, s, mats: [mtx] });
    }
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
  const uniqueKeys = [...new Set([...placements.values()].map((p) => p.key))];
  const loaded = await Promise.all(
    uniqueKeys.map(async (key) => {
      const group = await loadModel(key);
      group.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(group);
      return [key, { group, box }] as const;
    })
  );
  const templates = new Map(loaded);

  // Prompts ride above the roofline: bubble height = tallest model top
  // + 1.5 m (min 4), so the bubble never sits inside a tall building.
  for (const b of BUILDINGS) {
    let top = 0;
    for (const pm of b.models) {
      const s = pm.scale ?? MODEL_SCALE[pm.model] ?? 1;
      const t = templates.get(pm.model);
      if (!t) continue;
      const h = (pm.offset?.[1] ?? 0) + (t.box.max.y - t.box.min.y) * s;
      if (h > top) top = h;
    }
    const [px, pz] = promptWorldPos(b);
    refs.prompts.push({
      building: b,
      x: px,
      z: pz,
      radius: b.prompt.radius,
      y: Math.max(4, top + 1.5),
    });
  }

  const _m = new THREE.Matrix4();
  for (const { key, s, mats } of placements.values()) {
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
      const inst = new THREE.InstancedMesh(o.geometry, o.material, mats.length);
      mats.forEach((mtx, i) => {
        _m.copy(mtx).multiply(norm).multiply(o.matrixWorld);
        inst.setMatrixAt(i, _m);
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
  {
    const spots: { x: number; z: number; r: number }[] = [];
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
      if (foot > 0.1) spots.push({ x: bx, z: bz, r: Math.max(0.5, foot * 0.5) });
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
    });
    blobMesh.count = spots.length;
    blobMesh.instanceMatrix.needsUpdate = true;
    blobMesh.renderOrder = 1;
    blobMesh.frustumCulled = false;
    blobMesh.visible = false;
    blobMesh.computeBoundingSphere();
    scene.add(blobMesh);
    blobMeshes.push(blobMesh);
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

  return refs;
}

const _sunDir = new THREE.Vector3();

/**
 * Shadow box follows the player (Part A2): keep the sky-driven light
 * direction, hang the ortho box (±40 m) on the player. Call every frame.
 */
export function updateSunFollow(refs: WorldRefs, playerPos: THREE.Vector3): void {
  _sunDir.copy(refs.sun.position).sub(refs.sun.target.position);
  if (_sunDir.lengthSq() < 0.001) _sunDir.set(25, 30, 15);
  _sunDir.normalize();
  refs.sun.target.position.copy(playerPos);
  refs.sun.position.copy(playerPos).addScaledVector(_sunDir, 80);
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
