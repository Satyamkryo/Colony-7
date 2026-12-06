import * as THREE from 'three';
import { CAM_EDGE_MARGIN, CAM_LERP, CAM_OFFSET } from '../config';
import { TOWN_HALF_EXTENT } from '../world/town';

// Fixed tilted follow camera: no rotation, clamped to town bounds.

const desired = new THREE.Vector3();

export function updateFollowCamera(
  camera: THREE.PerspectiveCamera,
  target: THREE.Vector3,
  dt: number
): void {
  const lim = TOWN_HALF_EXTENT - CAM_EDGE_MARGIN;
  const tx = Math.max(-lim, Math.min(lim, target.x));
  const tz = Math.max(-lim, Math.min(lim, target.z));
  desired.set(tx + CAM_OFFSET.x, CAM_OFFSET.y, tz + CAM_OFFSET.z);
  const k = 1 - Math.exp(-CAM_LERP * dt);
  camera.position.lerp(desired, k);
  camera.lookAt(tx, 0, tz);
}
