import * as THREE from 'three';
import {
  BENCHES,
  BUILDINGS,
  GREENERY,
  LAMPS,
  ROADS,
  TOWN_HALF_EXTENT,
  promptWorldPos,
  type Building,
} from './town';
import { loadModel } from './loader';
import { MODEL_SCALE } from './models';
import { setRiskSection } from '../risk-panel';
import { WORLD_CHUNK } from '../config';

// Phase 2 step 2: builds the town scene from town.ts data.
// Draw-call budget (< ~150) is met by instancing: placements sharing a
// model (or code-built part) collapse into one InstancedMesh per mesh.
// Returns colliders + prompt spots for step 3 (player + interaction).

const SECTION = 'WORLD TEST: town scene';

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
  s = 1
): THREE.Matrix4 {
  _pos.set(x, y, z);
  _quat.setFromAxisAngle(_up, rotationY);
  _scale.set(s, s, s);
  return new THREE.Matrix4().compose(_pos, _quat, _scale);
}

// Synthetic keys for code-built parts share the instancing pipeline.
const LAMP_POLE = '__lamp-pole';
const LAMP_GLOBE = '__lamp-globe';
const BENCH_TOP = '__bench-top';
const BENCH_LEG = '__bench-leg';
const BLOB = '__blob';

function syntheticTemplate(key: string): THREE.Group {
  const g = new THREE.Group();
  if (key === LAMP_POLE) {
    g.add(
      new THREE.Mesh(
        new THREE.CylinderGeometry(0.12, 0.16, 3.4, 8),
        new THREE.MeshLambertMaterial({ color: 0x5b6473 })
      )
    );
  } else if (key === LAMP_GLOBE) {
    g.add(
      new THREE.Mesh(
        new THREE.SphereGeometry(0.45, 12, 12),
        new THREE.MeshLambertMaterial({
          color: 0xffc93c,
          emissive: 0xffc93c,
          emissiveIntensity: 0.9,
        })
      )
    );
  } else if (key === BENCH_TOP) {
    g.add(
      new THREE.Mesh(
        new THREE.BoxGeometry(2.2, 0.18, 0.7),
        new THREE.MeshLambertMaterial({ color: 0xc9ad84 })
      )
    );
  } else if (key === BENCH_LEG) {
    g.add(
      new THREE.Mesh(
        new THREE.BoxGeometry(0.18, 0.55, 0.7),
        new THREE.MeshLambertMaterial({ color: 0xc9ad84 })
      )
    );
  } else if (key === BLOB) {
    const m = new THREE.Mesh(
      new THREE.CircleGeometry(1, 20),
      new THREE.MeshBasicMaterial({
        color: 0x000000,
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
      })
    );
    m.rotation.x = -Math.PI / 2;
    g.add(m);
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
  scene.background = new THREE.Color(0xf6b8a0);

  const hemi = new THREE.HemisphereLight(0xfff8ec, 0xb4532a, 0.85);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffe0b3, 1.6);
  sun.position.set(20, 30, 10);
  scene.add(sun);

  const groundSize = TOWN_HALF_EXTENT * 2 + 30;
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(groundSize, groundSize),
    new THREE.MeshLambertMaterial({ color: 0xc98a5a })
  );
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);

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
    add(BLOB, placementMatrix(bx, 0.02, bz, 0, b.collision.r + 0.8));
    refs.colliders.push({ x: bx, z: bz, r: b.collision.r });
    const [px, pz] = promptWorldPos(b);
    refs.prompts.push({ building: b, x: px, z: pz, radius: b.prompt.radius });
  }

  for (const r of ROADS) {
    add(r.model, placementMatrix(r.pos[0], 0.01, r.pos[1], r.rotationY));
  }

  for (const s of GREENERY) {
    add(
      s.model,
      placementMatrix(s.pos[0], 0, s.pos[1], s.rotationY, s.s ?? 1)
    );
    add(BLOB, placementMatrix(s.pos[0], 0.02, s.pos[1], 0, 0.9));
  }

  for (const lamp of LAMPS) {
    add(LAMP_POLE, placementMatrix(lamp.pos[0], 1.7, lamp.pos[1], 0));
    add(LAMP_GLOBE, placementMatrix(lamp.pos[0], 3.6, lamp.pos[1], 0));
    add(BLOB, placementMatrix(lamp.pos[0], 0.02, lamp.pos[1], 0, 0.5));
  }

  for (const [bx, bz] of BENCHES) {
    add(BENCH_TOP, placementMatrix(bx, 0.62, bz, 0));
    add(BENCH_LEG, placementMatrix(bx - 0.9, 0.28, bz, 0));
    add(BENCH_LEG, placementMatrix(bx + 0.9, 0.28, bz, 0));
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
    `placed: 16 buildings, ${ROADS.length} roads, ${GREENERY.length} scatter, ${LAMPS.length} lamps`,
    `draw calls: ${info.calls}, triangles: ${info.triangles}`,
    `pixelRatio: ${renderer.getPixelRatio()} (capped 1.5 in world scene)`,
    ...extra,
    'target: < ~150 draw calls, 50-60 fps',
  ]);
}
