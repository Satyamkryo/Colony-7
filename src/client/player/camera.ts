import * as THREE from 'three';
import { CAM_EDGE_MARGIN, CAM_LERP, CAM_OFFSET } from '../config';
import { TOWN_RADIUS } from '../world/town';

// Fixed tilted follow camera: no rotation, target clamped to the town circle.

const desired = new THREE.Vector3();

/** Dev-only zoom (pinch lands with polish): scales the follow offset. */
let zoom = 1;

export function getZoom(): number {
  return zoom;
}

export function setZoom(v: number): void {
  zoom = Math.max(0.5, Math.min(2.5, v));
}

export function adjustZoom(delta: number): void {
  setZoom(zoom + delta);
}

function scaledOffset(): { x: number; y: number; z: number } {
  return {
    x: CAM_OFFSET.x * zoom,
    y: CAM_OFFSET.y * zoom,
    z: CAM_OFFSET.z * zoom,
  };
}

export function updateFollowCamera(
  camera: THREE.PerspectiveCamera,
  target: THREE.Vector3,
  dt: number
): void {
  const off = scaledOffset();
  const lim = TOWN_RADIUS - CAM_EDGE_MARGIN;
  let tx = target.x;
  let tz = target.z;
  const d = Math.hypot(tx, tz);
  if (d > lim) {
    tx = (tx / d) * lim;
    tz = (tz / d) * lim;
  }
  desired.set(tx + off.x, off.y, tz + off.z);
  const k = 1 - Math.exp(-CAM_LERP * dt);
  camera.position.lerp(desired, k);
  camera.lookAt(camera.position.x - off.x, 0, camera.position.z - off.z);
}

/** Jump straight to the follow position (spawn, no swoop from far away). */
export function snapFollowCamera(camera: THREE.PerspectiveCamera, target: THREE.Vector3): void {
  const off = scaledOffset();
  camera.position.set(target.x + off.x, off.y, target.z + off.z);
  camera.lookAt(target.x, 0, target.z);
}
