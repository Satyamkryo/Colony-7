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
  OUTER_RING_IN,
  OUTER_RING_OUT,
  PLAZA_PAD_R,
  PLAZA_R,
  ROAD_W,
  SIDEWALK,
  SOUTH_EXT_OUT,
  SPOKE_BEARINGS,
  SPOKE_R_IN,
  promptWorldPos,
  type Building,
  type LawnLot,
} from './town';
import { faceCentre, polar } from './layout';
import { setRiskSection } from '../risk-panel';
import { FOG_FAR, FOG_NEAR } from '../config';

// Phase 1: hex-dome ground only (spec §§1–5 + §8).
// No buildings, no greenery. Numbers come from town.ts; colours from §0.

const SECTION = 'WORLD TEST: town scene';

// Design tokens (§0).
const C_CREAM_50 = 0xfff8ec; // dome floor / sidewalks / plaza
const C_CREAM_500 = 0xc9ad84; // ring cap / airlock roofs
const C_INK_600 = 0x5b6473; // asphalt / ring wall
const C_LEAF_500 = 0x4cbf5a; // lawn lots
const C_MARS_RUST = 0xb4532a; // Mars ground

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
  prompts: { building: Building; x: number; z: number; radius: number }[];
  sun: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  setLampGlow: (v: number) => void;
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

function flatMesh(geo: THREE.BufferGeometry, color: number, y: number): THREE.Mesh {
  const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color }));
  m.rotation.x = -Math.PI / 2;
  m.position.y = y;
  return m;
}

export async function buildWorld(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer
): Promise<WorldRefs> {
  setRiskSection(SECTION, ['loading ground…']);
  scene.clear();
  scene.background = new THREE.Color(C_MARS_RUST);
  // Fog doubles as the sky: the Mars outside fades gently (§8.5).
  scene.fog = new THREE.Fog(C_MARS_RUST, FOG_NEAR, FOG_FAR);
  // PBR environment for the model recolor pass (§8.2; ground is Lambert).
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();

  // Day defaults; attachSky drives everything every frame after this.
  const hemi = new THREE.HemisphereLight(0xfff8ec, C_MARS_RUST, 0.5);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffe0b3, 0.7);
  sun.position.set(20, 30, 10);
  scene.add(sun);

  // Mars outside (§2).
  const mars = new THREE.Mesh(
    new THREE.PlaneGeometry(1200, 1200),
    new THREE.MeshLambertMaterial({ color: C_MARS_RUST })
  );
  mars.rotation.x = -Math.PI / 2;
  mars.position.y = Y_MARS;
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
    C_CREAM_50,
    Y_FLOOR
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
  const roads = new THREE.Mesh(
    roadsMerged,
    new THREE.MeshLambertMaterial({ color: C_INK_600 })
  );
  roads.position.y = Y_ROAD;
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
  scene.add(new THREE.Mesh(lotsMerged, new THREE.MeshLambertMaterial({ color: C_LEAF_500 })));

  // Plaza paving + centre pad (§2).
  scene.add(flatMesh(new THREE.CircleGeometry(PLAZA_R, 64), C_CREAM_50, Y_PLAZA));
  scene.add(flatMesh(new THREE.CircleGeometry(PLAZA_PAD_R, 48), C_INK_600, Y_PAD));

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
  const dashes = new THREE.InstancedMesh(
    dashGeo,
    new THREE.MeshLambertMaterial({ color: C_CREAM_50 }),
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
    new THREE.MeshLambertMaterial({ color: C_INK_600, side: THREE.DoubleSide })
  );
  wall.position.y = RING_H / 2; // centre 0.7
  scene.add(wall);
  // Outer skirt (user order: "the wall is wall"). The cap ends at r = 102
  // floating 1.4 m up with only the ankle-high foot below it, leaving a
  // slot that shows Mars. The skirt seals it: solid ink r = 102, ground to
  // cap. Beyond §5's three ring parts — disclosed, not spec'd.
  const skirt = new THREE.Mesh(
    new THREE.CylinderGeometry(CAP_R_OUT, CAP_R_OUT, RING_H, 128, 1, true),
    new THREE.MeshLambertMaterial({ color: C_INK_600, side: THREE.DoubleSide })
  );
  skirt.position.y = RING_H / 2;
  scene.add(skirt);
  scene.add(flatMesh(new THREE.RingGeometry(CAP_R_IN, CAP_R_OUT, 128), C_CREAM_500, RING_H));
  scene.add(flatMesh(new THREE.RingGeometry(FOOT_R_IN, FOOT_R_OUT, 128), C_INK_600, Y_ROAD));

  // 4 airlock pods (§5): ink body + cream roof strip, long side radial.
  const podSpots = AIRLOCK_BEARINGS.map((b) => {
    const [x, z] = polar(AIRLOCK_R, b);
    return { x, z, rot: faceCentre(x, z) };
  });
  const podGeo = new THREE.BoxGeometry(POD_W, POD_H, POD_D);
  const pods = new THREE.InstancedMesh(
    podGeo,
    new THREE.MeshLambertMaterial({ color: C_INK_600 }),
    podSpots.length
  );
  const roofGeo = new THREE.BoxGeometry(POD_W + 0.2, 0.3, POD_D + 0.2);
  const roofs = new THREE.InstancedMesh(
    roofGeo,
    new THREE.MeshLambertMaterial({ color: C_CREAM_500 }),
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

  // Phase 2 slots (§6): empty in Phase 1, pipeline stays.
  const refs: WorldRefs = { colliders: [], prompts: [], sun, hemi, setLampGlow: () => {} };
  for (const b of BUILDINGS) {
    const [px, pz] = promptWorldPos(b);
    refs.prompts.push({ building: b, x: px, z: pz, radius: b.prompt.radius });
  }

  return refs;
}

export function reportWorldStats(renderer: THREE.WebGLRenderer, extra: string[] = []): void {
  const info = renderer.info.render;
  setRiskSection(SECTION, [
    `placed: ${BUILDINGS.length} buildings, ${LAWN_LOTS.length} lots, ${AIRLOCK_BEARINGS.length} airlocks`,
    `draw calls: ${info.calls}, triangles: ${info.triangles}`,
    `pixelRatio: ${renderer.getPixelRatio()} (capped 1.5 in world scene)`,
    ...extra,
    'target: < 150 draw calls, 50-60 fps',
  ]);
}
