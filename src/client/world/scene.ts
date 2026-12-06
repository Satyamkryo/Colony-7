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
import { setRiskSection } from '../risk-panel';

// Phase 2 step 2: builds the town scene from town.ts data.
// Returns colliders + prompt spots for step 3 (player + interaction).

const SECTION = 'WORLD TEST: town scene';

export interface WorldRefs {
  colliders: { x: number; z: number; r: number }[];
  prompts: { building: Building; x: number; z: number; radius: number }[];
}

const blobGeo = new THREE.CircleGeometry(1, 20);
const blobMat = new THREE.MeshBasicMaterial({
  color: 0x000000,
  transparent: true,
  opacity: 0.28,
  depthWrite: false,
});

function blob(x: number, z: number, r: number, y = 0.02): THREE.Mesh {
  const m = new THREE.Mesh(blobGeo, blobMat);
  m.rotation.x = -Math.PI / 2;
  m.position.set(x, y, z);
  m.scale.set(r, r, 1);
  return m;
}

const lampPoleGeo = new THREE.CylinderGeometry(0.12, 0.16, 3.4, 8);
const lampPoleMat = new THREE.MeshLambertMaterial({ color: 0x5b6473 });
const lampGlobeGeo = new THREE.SphereGeometry(0.45, 12, 12);
const lampGlobeMat = new THREE.MeshLambertMaterial({
  color: 0xffc93c,
  emissive: 0xffc93c,
  emissiveIntensity: 0.9,
});

const benchTopGeo = new THREE.BoxGeometry(2.2, 0.18, 0.7);
const benchLegGeo = new THREE.BoxGeometry(0.18, 0.55, 0.7);
const benchMat = new THREE.MeshLambertMaterial({ color: 0xc9ad84 });

export async function buildWorld(scene: THREE.Scene): Promise<WorldRefs> {
  setRiskSection(SECTION, ['loading models…']);
  scene.clear();
  scene.background = new THREE.Color(0xf6b8a0);

  scene.add(new THREE.HemisphereLight(0xfff8ec, 0xb4532a, 0.85));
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

  const refs: WorldRefs = { colliders: [], prompts: [] };
  let placed = 0;

  for (const b of BUILDINGS) {
    const [bx, bz] = b.pos;
    for (const pm of b.models) {
      const g = await loadModel(pm.model);
      const [ox, oy, oz] = pm.offset ?? [0, 0, 0];
      // Offset rotates with the building; Y stays up.
      const cos = Math.cos(b.rotationY);
      const sin = Math.sin(b.rotationY);
      g.position.set(bx + ox * cos + oz * sin, oy, bz - ox * sin + oz * cos);
      g.rotation.y = b.rotationY + (pm.rotationY ?? 0);
      scene.add(g);
      placed++;
    }
    scene.add(blob(bx, bz, b.collision.r + 0.8));
    refs.colliders.push({ x: bx, z: bz, r: b.collision.r });
    const [px, pz] = promptWorldPos(b);
    refs.prompts.push({ building: b, x: px, z: pz, radius: b.prompt.radius });
  }

  for (const r of ROADS) {
    const g = await loadModel(r.model);
    g.position.set(r.pos[0], 0.01, r.pos[1]);
    g.rotation.y = r.rotationY;
    scene.add(g);
    placed++;
  }

  for (const s of GREENERY) {
    const g = await loadModel(s.model);
    g.position.set(s.pos[0], 0, s.pos[1]);
    g.rotation.y = s.rotationY;
    if (s.s !== undefined) g.scale.setScalar(s.s);
    scene.add(g);
    scene.add(blob(s.pos[0], s.pos[1], 0.9));
    placed++;
  }

  for (const lamp of LAMPS) {
    const pole = new THREE.Mesh(lampPoleGeo, lampPoleMat);
    pole.position.set(lamp.pos[0], 1.7, lamp.pos[1]);
    scene.add(pole);
    const globe = new THREE.Mesh(lampGlobeGeo, lampGlobeMat);
    globe.position.set(lamp.pos[0], 3.6, lamp.pos[1]);
    scene.add(globe);
    scene.add(blob(lamp.pos[0], lamp.pos[1], 0.5));
  }

  for (const [bx, bz] of BENCHES) {
    const top = new THREE.Mesh(benchTopGeo, benchMat);
    top.position.set(bx, 0.62, bz);
    scene.add(top);
    for (const dx of [-0.9, 0.9]) {
      const leg = new THREE.Mesh(benchLegGeo, benchMat);
      leg.position.set(bx + dx, 0.28, bz);
      scene.add(leg);
    }
  }

  return refs;
}

export function reportWorldStats(renderer: THREE.WebGLRenderer): void {
  const info = renderer.info.render;
  setRiskSection(SECTION, [
    `placed: 16 buildings, ${ROADS.length} roads, ${GREENERY.length} scatter, ${LAMPS.length} lamps`,
    `draw calls: ${info.calls}, triangles: ${info.triangles}`,
    `pixelRatio: ${renderer.getPixelRatio()} (capped 1.5 in world scene)`,
    'target: < ~150 draw calls, 50-60 fps',
  ]);
}
