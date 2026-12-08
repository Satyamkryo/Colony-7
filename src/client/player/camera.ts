import * as THREE from 'three';
import {
  CAM_FOV,
  CAM_FOV_PORTRAIT,
  CAM_LERP,
  CAM_LOOK_AHEAD,
  CAM_OFFSET,
  CAM_PORTRAIT_PULL,
  PORTRAIT_ASPECT,
} from '../config';
import { CAM_TARGET_CLAMP_R } from '../world/town';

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

/** Portrait phone (the Reddit app never rotates): pull back + widen. */
export function isPortrait(): boolean {
  return window.innerWidth / window.innerHeight < PORTRAIT_ASPECT;
}

export interface FollowLayout {
  off: { x: number; y: number; z: number };
  fov: number;
  /** Look-target shift up-screen (m): player sits below screen centre. */
  lookAhead: number;
}

/**
 * One shared follow framing: the follow camera, its snap, and the dive's
 * end pose all use this, so the dive can never jump on handover.
 */
export function followLayout(): FollowLayout {
  const pull = isPortrait() ? CAM_PORTRAIT_PULL : 1;
  return {
    off: {
      x: CAM_OFFSET.x * zoom * pull,
      y: CAM_OFFSET.y * zoom * pull,
      z: CAM_OFFSET.z * zoom * pull,
    },
    fov: isPortrait() ? CAM_FOV_PORTRAIT : CAM_FOV,
    lookAhead: CAM_LOOK_AHEAD * zoom,
  };
}

export function updateFollowCamera(
  camera: THREE.PerspectiveCamera,
  target: THREE.Vector3,
  dt: number
): void {
  const { off, fov, lookAhead } = followLayout();
  if (camera.fov !== fov) {
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }
  const lim = CAM_TARGET_CLAMP_R;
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
  camera.lookAt(camera.position.x - off.x, 0, camera.position.z - off.z - lookAhead);
}

/** Jump straight to the follow position (spawn, no swoop from far away). */
export function snapFollowCamera(camera: THREE.PerspectiveCamera, target: THREE.Vector3): void {
  const { off, fov, lookAhead } = followLayout();
  if (camera.fov !== fov) {
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }
  camera.position.set(target.x + off.x, off.y, target.z + off.z);
  camera.lookAt(target.x, 0, target.z - lookAhead);
}
