import * as THREE from 'three';
import { AVATAR_HEIGHT, CAM_OFFSET } from './config';

// Permanent game code (kept for Sunday): avatar billboard card + name tag.
// Clean cut-out (alphaTest), blob shadow, no border/glow. Live players get
// a green dot on the name tag; everyone else gets a plain tag.

// Avatar art at native resolution (capped at 512px tall), transparency kept
// for the alphaTest cut-out. Returns the canvas + whether pixel reads worked
// (false = tainted canvas = CORS failure for WebGL use).
const MAX_HEIGHT = 512;

export function prepareAvatarImage(
  img: HTMLImageElement | HTMLCanvasElement
): { canvas: HTMLCanvasElement; corsOk: boolean } {
  const scale = Math.min(1, MAX_HEIGHT / img.height);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(img.width * scale));
  canvas.height = Math.max(1, Math.round(img.height * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('no 2d context');
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

  let corsOk = true;
  try {
    ctx.getImageData(0, 0, 1, 1);
  } catch {
    corsOk = false;
  }
  return { canvas, corsOk };
}

// The follow camera never rotates: its direction is constant, so one static
// tilt faces the card at the lens. A vertical card is foreshortened to ~0.77x
// at the fixed (0, 18, 15) offset — the "fat" look. Facing the lens shows
// true proportions. Feet stay planted: the card geometry pivots at its base.
const TILT_X = -Math.atan2(CAM_OFFSET.y, CAM_OFFSET.z);
const TILT_COS = Math.cos(TILT_X);
const TILT_SIN = Math.sin(TILT_X);

// Reference follow distance (default zoom): tags read ~1:1 here.
// Farther than this, the tag grows in world units so its screen size
// stays constant; closer keeps scale 1 (proportional to the character).
export const TAG_REF_DIST = Math.hypot(CAM_OFFSET.y, CAM_OFFSET.z);
const TAG_MAX_SCALE = 3.5;
const _tagWorld = new THREE.Vector3();
export function makeNameTag(username: string, isLive: boolean): THREE.Mesh {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 256;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('no 2d context');
  ctx.fillStyle = 'rgba(0, 0, 0, 0.78)';
  if (typeof ctx.roundRect === 'function') {
    ctx.beginPath();
    ctx.roundRect(0, 0, c.width, c.height, 128);
    ctx.fill();
  } else {
    ctx.fillRect(0, 0, c.width, c.height);
  }
  ctx.font = 'bold 104px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 16;
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.9)';
  const label = username;
  const labelX = isLive ? 592 : 512;
  if (isLive) {
    ctx.fillStyle = '#22c55e';
    ctx.beginPath();
    ctx.arc(120, 128, 40, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeText(label, labelX, 136);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(label, labelX, 136);
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const tag = new THREE.Mesh(
    new THREE.PlaneGeometry(8, 2),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true })
  );
  // The tag is UI, not geometry: it never occludes behind buildings.
  // renderOrder + depthTest off keep the colonist findable — same reason
  // the prompt bubble is DOM.
  tag.material.toneMapped = false;
  tag.material.depthTest = false;
  tag.renderOrder = 999;
  return tag;
}

export function makeAvatarCard(
  texture: THREE.CanvasTexture,
  username: string,
  // Live-player wiring arrives with presence (Day 2); pass false until then.
  isLive: boolean
): THREE.Group {
  const group = new THREE.Group();
  const aspect = texture.image.width / texture.image.height;
  const height = 7;
  // Ground-relative layout: pivot at the feet so the camera-facing tilt
  // never floats them; tag rides the tilted up-axis above the head.
  const geo = new THREE.PlaneGeometry(height * aspect, height);
  geo.translate(0, height / 2, 0);
  const card = new THREE.Mesh(
    geo,
    // Clean cut-out: transparency preserved, hard alpha edge, no glow.
    // toneMapped off (see tag): keeps the colonist's colors punchy.
    new THREE.MeshBasicMaterial({ map: texture, alphaTest: 0.5 })
  );
  card.material.toneMapped = false;
  // The card itself stays depth-tested: walking behind a tree or wall must
  // occlude the body correctly, or the colonist reads as climbing assets.
  // (Only the tag floats above everything — that's how you track them.)
  card.material.depthTest = true;
  card.renderOrder = 0;
  card.position.y = 0.2;
  card.rotation.x = TILT_X;
  group.add(card);

  const tag = makeNameTag(username, isLive);
  tag.rotation.x = TILT_X;
  const tagDist = height + 0.9;
  tag.position.set(0, 0.2 + tagDist * TILT_COS, tagDist * TILT_SIN);
  group.add(tag);
  // Tag compensation state: updateTagScale grows tag + lifts it along the
  // tilted up-axis so the bottom edge stays just above the head.
  group.userData.tag = tag;
  group.userData.tagDist = tagDist;
  group.userData.tagBaseY = 0.2;

  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(2.1, 24),
    new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0.35,
    })
  );
  shadow.name = 'avatar-shadow';
  shadow.userData.groundOK = true;
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.05;
  group.add(shadow);

  return group;
}

/**
 * Keep the name tag at a constant screen size: scale it by camera distance
 * relative to the default follow distance, clamped 1–3.5×. The card art
 * itself stays world-locked (proportional to the character up close).
 */
export function updateTagScale(
  cardGroup: THREE.Group,
  camera: THREE.Camera
): void {
  const tag = cardGroup.userData.tag as THREE.Mesh | undefined;
  const tagDist =
    typeof cardGroup.userData.tagDist === 'number'
      ? (cardGroup.userData.tagDist as number)
      : 0;
  if (!tag || !tagDist) return;
  cardGroup.getWorldPosition(_tagWorld);
  const dist = camera.position.distanceTo(_tagWorld);
  const s = Math.min(TAG_MAX_SCALE, Math.max(1, dist / TAG_REF_DIST));
  tag.scale.setScalar(s);
  tag.position.set(0, 0.2 + tagDist * s * TILT_COS, tagDist * s * TILT_SIN);
}

/**
 * World-space height of the name tag's top edge for a viewer at `dist`
 * (same scale law as updateTagScale). DOM bubbles anchor 6 px above this
 * point, so the bubble never covers the tag at any zoom.
 */
export function tagTopWorldY(dist: number): number {
  const s = Math.min(TAG_MAX_SCALE, Math.max(1, dist / TAG_REF_DIST));
  return ((0.2 + (7 + 0.9) * s * TILT_COS + 1.0 * s) * AVATAR_HEIGHT) / 7;
}

/** World height of the avatar's head top (card pivot + art height). */
export function headTopWorldY(): number {
  return ((0.2 + 7) * AVATAR_HEIGHT) / 7;
}

/** Tag scale law shared with updateTagScale (1–3.5× by camera distance). */
export function tagScaleFor(dist: number): number {
  return Math.min(TAG_MAX_SCALE, Math.max(1, dist / TAG_REF_DIST));
}

/** World-space full height of the name tag plane at this zoom. */
export function tagWorldH(dist: number): number {
  return 2 * tagScaleFor(dist) * (AVATAR_HEIGHT / 7);
}

const _anchorDir = new THREE.Vector3();
/**
 * World anchor for DOM bubbles: the tag's top edge pushed toward the
 * viewer along the ground (the tag floats camera-side of the head).
 * Remote avatars use the same helper with their own group position.
 */
export function tagAnchorWorld(
  pos: THREE.Vector3,
  camera: THREE.Camera,
  out: THREE.Vector3
): THREE.Vector3 {
  const dist = camera.position.distanceTo(pos);
  const s = Math.min(TAG_MAX_SCALE, Math.max(1, dist / TAG_REF_DIST));
  const k = AVATAR_HEIGHT / 7;
  _anchorDir.subVectors(pos, camera.position);
  _anchorDir.y = 0;
  if (_anchorDir.lengthSq() > 1e-6) _anchorDir.normalize();
  else _anchorDir.set(0, 0, 1);
  const zoff = (7 + 0.9) * s * TILT_SIN * k;
  out.set(
    pos.x + _anchorDir.x * zoff,
    pos.y + tagTopWorldY(dist),
    pos.z + _anchorDir.z * zoff
  );
  return out;
}
