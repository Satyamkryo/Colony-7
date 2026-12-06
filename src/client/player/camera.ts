import * as THREE from 'three';
import { CAM_EDGE_MARGIN, CAM_LERP, CAM_OFFSET } from '../config';
import { TOWN_RADIUS } from '../world/town';

// Fixed tilted follow camera: no rotation, target clamped to the town circle.

const desired = new THREE.Vector3();

export function updateFollowCamera(
  camera: THREE.PerspectiveCamera,
  target: THREE.Vector3,
  dt: number
): void {
  const lim = TOWN_RADIUS - CAM_EDGE_MARGIN;
  let tx = target.x;
  let tz = target.z;
  const d = Math.hypot(tx, tz);
  if (d > lim) {
    tx = (tx / d) * lim;
    tz = (tz / d) * lim;
  }
  desired.set(tx + CAM_OFFSET.x, CAM_OFFSET.y, tz + CAM_OFFSET.z);
  const k = 1 - Math.exp(-CAM_LERP * dt);
  camera.position.lerp(desired, k);
  camera.lookAt(camera.position.x - CAM_OFFSET.x, 0, camera.position.z - CAM_OFFSET.z);
}

/** Jump straight to the follow position (spawn, no swoop from far away). */
export function snapFollowCamera(camera: THREE.PerspectiveCamera, target: THREE.Vector3): void {
  camera.position.set(target.x + CAM_OFFSET.x, CAM_OFFSET.y, target.z + CAM_OFFSET.z);
  camera.lookAt(target.x, 0, target.z);
}
