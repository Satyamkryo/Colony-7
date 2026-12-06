import * as THREE from 'three';
import { loadModel } from './loader';
import { MODEL_SCALE } from './models';
import { recolorModel } from './recolor';

// Ambient movers (permanent game code): one cosmetic cargo rover loops the
// ring road. Waypoint follower with face-along-travel; no player collision,
// no jobs attached. Robots reuse this when they start wandering (Monday).

export interface Mover {
  update: (dt: number) => void;
}

export async function spawnMover(
  scene: THREE.Scene,
  modelKey: string,
  waypoints: [number, number][],
  speed: number,
  blobR = 2
): Promise<Mover> {
  const template = await loadModel(modelKey);
  recolorModel(template);
  const scale = MODEL_SCALE[modelKey] ?? 1;
  const box = new THREE.Box3().setFromObject(template);
  const inner = template;
  inner.position.set(
    ((box.min.x + box.max.x) / -2) * scale,
    -box.min.y * scale,
    ((box.min.z + box.max.z) / -2) * scale
  );
  inner.scale.setScalar(scale);
  const group = new THREE.Group();
  group.add(inner);
  const blob = new THREE.Mesh(
    new THREE.CircleGeometry(blobR, 20),
    new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
    })
  );
  blob.rotation.x = -Math.PI / 2;
  blob.position.y = 0.06;
  group.add(blob);
  const [sx, sz] = waypoints[0] ?? [0, 0];
  group.position.set(sx, 0, sz);
  scene.add(group);

  let leg = 1;
  const update = (dt: number): void => {
    const target = waypoints[leg % waypoints.length];
    if (!target) return;
    const dx = target[0] - group.position.x;
    const dz = target[1] - group.position.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.6) {
      leg++;
      return;
    }
    group.position.x += (dx / d) * speed * dt;
    group.position.z += (dz / d) * speed * dt;
    group.rotation.y = Math.atan2(dx, dz);
  };

  return { update };
}
