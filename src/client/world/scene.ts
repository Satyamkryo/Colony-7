import * as THREE from 'three';
import {
  AIRLOCKS,
  BENCHES,
  BUILDINGS,
  FLOOR_RADIUS,
  GREENERY,
  LAMPS,
  PLAZA,
  ROADS,
  promptWorldPos,
  type Building,
} from './town';
import { MODEL_SCALE, blobRadiusFor } from './models';
import { recolorModel } from './recolor';
import { loadModel } from './loader';
import { setRiskSection } from '../risk-panel';
import { FOG_FAR, FOG_NEAR, WORLD_CHUNK } from '../config';

// Phase 2 step 2: builds the town scene from town.ts data.
// Draw-call budget (< ~150) is met by instancing: placements sharing a
// model (or code-built part) collapse into one InstancedMesh per mesh.
// Returns colliders + prompt spots for step 3 (player + interaction).

const SECTION = 'WORLD TEST: town scene';

// Design-system palette (tokens.json).
const C_CREAM_100 = 0xf6ead6; // plaza paving + forecourts
const C_CREAM_500 = 0xc9ad84; // roads, benches
const C_CREAM_50 = 0xfff8ec; // road centre dashes
const C_LEAF_500 = 0x4cbf5a; // lawns + grass base
const C_MARS_RUST = 0xb4532a; // outside the dome
const C_DOME_RING = 0x8a3b1f; // dome base ring, dark copper
const C_INK_600 = 0x5b6473; // lamp poles
const C_SUN_400 = 0xffc93c; // lamp globes
const C_MARS_SKY = 0xf6b8a0; // fog / background (day)

// Ground layer heights (avoid z-fighting).
const Y_FLOOR = 0.01;
const Y_ROAD = 0.03;
const Y_PAD = 0.035;
const Y_PLAZA = 0.04;
const Y_DASH = 0.05;
const Y_BLOB = 0.06;

export interface WorldRefs {
  colliders: { x: number; z: number; r: number }[];
  prompts: { building: Building; x: number; z: number; radius: number }[];
  sun: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  setLampGlow: (v: number) => void;
}

const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3(1, 1, 1);
const _up = new THREE.Vector3(0, 1, 0);

function placementMatrix(
  x: number,
  y: number,
  z: number,
  rotationY: number,
  sx = 1,
  sy = sx,
  sz = sx
): THREE.Matrix4 {
  _pos.set(x, y, z);
  _quat.setFromAxisAngle(_up, rotationY);
  _scale.set(sx, sy, sz);
  return new THREE.Matrix4().compose(_pos, _quat, _scale);
}

// Synthetic keys for code-built parts share the instancing pipeline.
const LAMP_POLE = '__lamp-pole';
const LAMP_GLOBE = '__lamp-globe';
const BENCH_TOP = '__bench-top';
const BENCH_LEG = '__bench-leg';
const BLOB = '__blob';
const ROAD = '__road';
const EDGE = '__edge';
const DASH = '__dash';
const LAWN = '__lawn';
const PAVING = '__paving';

function flatMesh(geo: THREE.BufferGeometry, color: number): THREE.Mesh {
  const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color }));
  m.rotation.x = -Math.PI / 2;
  return m;
}

function syntheticTemplate(key: string): THREE.Group {
  const g = new THREE.Group();
  if (key === LAMP_POLE) {
    g.add(
      new THREE.Mesh(
        new THREE.CylinderGeometry(0.1, 0.14, 4, 8),
        new THREE.MeshLambertMaterial({ color: C_INK_600 })
      )
    );
  } else if (key === LAMP_GLOBE) {
    g.add(
      new THREE.Mesh(
        new THREE.SphereGeometry(0.35, 12, 12),
        new THREE.MeshLambertMaterial({
          color: C_SUN_400,
          emissive: C_SUN_400,
          emissiveIntensity: 0.9,
        })
      )
    );
  } else if (key === BENCH_TOP) {
    g.add(
      new THREE.Mesh(
        new THREE.BoxGeometry(2, 0.12, 0.6),
        new THREE.MeshLambertMaterial({ color: C_CREAM_500 })
      )
    );
  } else if (key === BENCH_LEG) {
    g.add(
      new THREE.Mesh(
        new THREE.BoxGeometry(0.14, 0.45, 0.6),
        new THREE.MeshLambertMaterial({ color: C_INK_600 })
      )
    );
  } else if (key === BLOB) {
    const m = new THREE.Mesh(
      new THREE.CircleGeometry(1, 20),
      new THREE.MeshBasicMaterial({
        color: 0x000000,
        transparent: true,
        opacity: 0.22,
        depthWrite: false,
      })
    );
    m.rotation.x = -Math.PI / 2;
    g.add(m);
  } else if (key === ROAD) {
    // Unit square; instance scale stretches it to length × width.
    g.add(flatMesh(new THREE.PlaneGeometry(1, 1), C_CREAM_500));
  } else if (key === EDGE) {
    // Light border strip flanking the avenues, like the reference.
    g.add(flatMesh(new THREE.PlaneGeometry(1, 1), C_CREAM_100));
  } else if (key === DASH) {
    g.add(flatMesh(new THREE.PlaneGeometry(1, 1), C_CREAM_50));
  } else if (key === LAWN) {
    g.add(flatMesh(new THREE.CircleGeometry(1, 40), C_LEAF_500));
  } else if (key === PAVING) {
    g.add(flatMesh(new THREE.CircleGeometry(1, 64), C_CREAM_100));
  }
  return g;
}

/** Centre the model's footprint on its pivot, base on y = 0, real-size scale. */
function normaliseMatrix(template: THREE.Object3D, key: string): THREE.Matrix4 {
  const s = MODEL_SCALE[key] ?? 1;
  const box = new THREE.Box3().setFromObject(template);
  const cx = (box.min.x + box.max.x) / 2;
  const cz = (box.min.z + box.max.z) / 2;
  return new THREE.Matrix4()
    .makeScale(s, s, s)
    .multiply(new THREE.Matrix4().makeTranslation(-cx, -box.min.y, -cz));
}

export async function buildWorld(scene: THREE.Scene): Promise<WorldRefs> {
  setRiskSection(SECTION, ['loading models…']);
  scene.clear();
  scene.background = new THREE.Color(C_MARS_SKY);
  // Fog doubles as the sky: fades the far ground so the edge never shows.
  scene.fog = new THREE.Fog(C_MARS_SKY, FOG_NEAR, FOG_FAR);

  const hemi = new THREE.HemisphereLight(0xfff8ec, C_MARS_RUST, 0.85);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffe0b3, 1.6);
  sun.position.set(20, 30, 10);
  scene.add(sun);

  // Mars outside (rust), then living grass inside the dome.
  const outside = new THREE.Mesh(
    new THREE.PlaneGeometry(FLOOR_RADIUS * 8, FLOOR_RADIUS * 8),
    new THREE.MeshLambertMaterial({ color: C_MARS_RUST })
  );
  outside.rotation.x = -Math.PI / 2;
  scene.add(outside);
  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(FLOOR_RADIUS, 96),
    new THREE.MeshLambertMaterial({ color: C_LEAF_500 })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = Y_FLOOR;
  scene.add(floor);
  // Dome base ring: the glass sits in this copper curb.
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(FLOOR_RADIUS - 2, FLOOR_RADIUS + 1.5, 128),
    new THREE.MeshLambertMaterial({ color: C_DOME_RING })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = Y_FLOOR + 0.005;
  scene.add(ring);

  const refs: WorldRefs = {
    colliders: [],
    prompts: [],
    sun,
    hemi,
    setLampGlow: () => {},
  };
  // (model key, chunk) -> placement matrices.
  const placements = new Map<string, { key: string; mats: THREE.Matrix4[] }>();
  const add = (key: string, m: THREE.Matrix4): void => {
    const x = m.elements[12] ?? 0;
    const z = m.elements[14] ?? 0;
    const cell = `${Math.floor(x / WORLD_CHUNK)},${Math.floor(z / WORLD_CHUNK)}`;
    const id = `${key}|${cell}`;
    const entry = placements.get(id);
    if (entry) entry.mats.push(m);
    else placements.set(id, { key, mats: [m] });
  };

  // Ground layers.
  add(PAVING, placementMatrix(PLAZA.pos[0], Y_PLAZA, PLAZA.pos[1], 0, PLAZA.r));
  for (const r of ROADS) {
    const [ax, az] = r.a;
    const [bx, bz] = r.b;
    const len = Math.hypot(bx - ax, bz - az);
    const rot = Math.atan2(bx - ax, bz - az);
    // Extend by half the width so joins and corners close up.
    add(
      ROAD,
      placementMatrix((ax + bx) / 2, Y_ROAD, (az + bz) / 2, rot, r.w, 1, len + r.w)
    );
    if (r.stripe) {
      const dirX = (bx - ax) / len;
      const dirZ = (bz - az) / len;
      // Light borders both sides + dashes down the middle.
      const nx = -dirZ;
      const nz = dirX;
      for (const side of [-1, 1]) {
        add(
          EDGE,
          placementMatrix(
            (ax + bx) / 2 + nx * side * (r.w / 2 + 0.5),
            Y_ROAD,
            (az + bz) / 2 + nz * side * (r.w / 2 + 0.5),
            rot,
            0.7,
            1,
            len + r.w
          )
        );
      }
      for (let d = 2; d < len - 2; d += 5) {
        add(
          DASH,
          placementMatrix(ax + dirX * d, Y_DASH, az + dirZ * d, rot, 0.35, 1, 2.2)
        );
      }
    }
  }

  // Airlock bays on the dome edge (decor only — outside walk range).
  for (const bay of AIRLOCKS) {
    const [ax, az] = bay.pos;
    const cos = Math.cos(bay.rotationY);
    const sin = Math.sin(bay.rotationY);
    const at = (lx: number, lz: number): [number, number] => [
      ax + lx * cos + lz * sin,
      az - lx * sin + lz * cos,
    ];
    for (const lx of [-3, 0, 3]) {
      const [fx, fz] = at(lx, 0);
      add(
        'models/space-station-kit/balcony-floor-center.glb',
        placementMatrix(fx, 0, fz, bay.rotationY)
      );
      const [rx, rz] = at(lx, 1.4);
      add(
        'models/space-station-kit/balcony-rail-center.glb',
        placementMatrix(rx, 0, rz, bay.rotationY)
      );
    }
  }

  for (const b of BUILDINGS) {
    const [bx, bz] = b.pos;
    const cos = Math.cos(b.rotationY);
    const sin = Math.sin(b.rotationY);
    for (const pm of b.models) {
      const [ox, oy, oz] = pm.offset ?? [0, 0, 0];
      add(
        pm.model,
        placementMatrix(
          bx + ox * cos + oz * sin,
          oy,
          bz - ox * sin + oz * cos,
          b.rotationY + (pm.rotationY ?? 0)
        )
      );
    }
    // Buildings sit flat on the ground: no blob (big dark discs read as holes).
    if (b.collision.r > 0) {
      refs.colliders.push({ x: bx, z: bz, r: b.collision.r });
      // Cream forecourt pad under each building.
      add(PAVING, placementMatrix(bx, Y_PAD, bz, 0, b.collision.r + 2.5));
    }
    for (const bl of b.blockers ?? []) {
      refs.colliders.push({
        x: bx + bl.dx * cos + bl.dz * sin,
        z: bz - bl.dx * sin + bl.dz * cos,
        r: bl.r,
      });
    }
    const [px, pz] = promptWorldPos(b);
    refs.prompts.push({ building: b, x: px, z: pz, radius: b.prompt.radius });
  }

  for (const s of GREENERY) {
    const scale = s.s ?? 1;
    add(s.model, placementMatrix(s.pos[0], 0, s.pos[1], s.rotationY, scale));
    const blob = blobRadiusFor(s.model) * scale;
    if (blob > 0) add(BLOB, placementMatrix(s.pos[0], Y_BLOB, s.pos[1], 0, blob));
    if (s.solid !== undefined) refs.colliders.push({ x: s.pos[0], z: s.pos[1], r: s.solid });
  }

  for (const lamp of LAMPS) {
    add(LAMP_POLE, placementMatrix(lamp.pos[0], 2, lamp.pos[1], 0));
    add(LAMP_GLOBE, placementMatrix(lamp.pos[0], 4.2, lamp.pos[1], 0));
    add(BLOB, placementMatrix(lamp.pos[0], Y_BLOB, lamp.pos[1], 0, 0.5));
  }

  for (const bench of BENCHES) {
    const [bx, bz] = bench.pos;
    const c = Math.cos(bench.rotationY);
    const s = Math.sin(bench.rotationY);
    add(BENCH_TOP, placementMatrix(bx, 0.5, bz, bench.rotationY));
    for (const lx of [-0.8, 0.8]) {
      add(BENCH_LEG, placementMatrix(bx + lx * c, 0.22, bz - lx * s, bench.rotationY));
    }
  }

  // One InstancedMesh per mesh inside each unique model, per chunk.
  const templateCache = new Map<string, { group: THREE.Group; norm: THREE.Matrix4 }>();
  const lampMats: THREE.MeshLambertMaterial[] = [];
  const _m = new THREE.Matrix4();
  for (const { key, mats } of placements.values()) {
    let t = templateCache.get(key);
    if (!t) {
      const synthetic = key.startsWith('__');
      const group = synthetic ? syntheticTemplate(key) : await loadModel(key);
      group.updateMatrixWorld(true);
      if (!synthetic) recolorModel(group);
      const norm = synthetic
        ? new THREE.Matrix4()
        : normaliseMatrix(group, key);
      t = { group, norm };
      templateCache.set(key, t);
    }
    const { group, norm } = t;
    group.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      if (key === LAMP_GLOBE) lampMats.push(o.material as THREE.MeshLambertMaterial);
      const inst = new THREE.InstancedMesh(
        o.geometry,
        o.material,
        mats.length
      );
      mats.forEach((m, i) => {
        _m.copy(m).multiply(norm).multiply(o.matrixWorld);
        inst.setMatrixAt(i, _m);
      });
      inst.instanceMatrix.needsUpdate = true;
      // Bounds cover this chunk's instances only, so culling works per cell.
      inst.computeBoundingSphere();
      scene.add(inst);
    });
  }

  refs.setLampGlow = (v: number): void => {
    for (const m of lampMats) m.emissiveIntensity = v;
  };

  return refs;
}

export function reportWorldStats(renderer: THREE.WebGLRenderer, extra: string[] = []): void {
  const info = renderer.info.render;
  setRiskSection(SECTION, [
    `placed: ${BUILDINGS.length} buildings, ${ROADS.length} roads, ${GREENERY.length} scatter, ${LAMPS.length} lamps`,
    `draw calls: ${info.calls}, triangles: ${info.triangles}`,
    `pixelRatio: ${renderer.getPixelRatio()} (capped 1.5 in world scene)`,
    ...extra,
    'target: < ~150 draw calls, 50-60 fps',
  ]);
}
