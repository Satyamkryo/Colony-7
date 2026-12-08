import * as THREE from 'three';
import { loadColonistBase, recolorColonist, suitFor, type Suit } from '../colonist';
import { makeAvatarCard, prepareAvatarImage, updateTagScale } from '../billboard';
import type { MoveVec } from './controls';
import { AVATAR_HEIGHT } from '../config';

// Colony 7 player avatar (permanent game code).
// Identity resolves at spawn: snoovatar URL (re-checked every game open by
// /api/init) wins; anything missing or tainted falls back to the colonist
// in the player's suit color. Walk = slide + step bob + slight lean, idle =
// gentle sway. Moving left mirrors the card with a quick ~150ms paper-flip
// through zero width.

// Colony 7 player avatar (permanent game code).
// Snoovatar wiring arrives with the server backbone (step 5); until then
// the player spawns as the default teal colonist. Walk = slide + step bob
// + slight lean, idle = gentle sway. Moving left mirrors the card with a
// quick ~150ms paper-flip through zero width.

const CARD_ART_HEIGHT = 7;
const CARD_BASE_Y = 0.2; // feet pivot: the card tilts to face the camera
const FLIP_MS = 150;

function toTexture(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  return texture;
}

export interface PlayerAvatar {
  group: THREE.Group;
  update: (dt: number, move: MoveVec, camera?: THREE.Camera, daylight?: number) => void;
}

export interface SpawnOptions {
  username: string;
  snoovatarUrl: string | null;
  /** Guest look override: server-assigned suit instead of the name hash. */
  suit?: Suit;
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('avatar image load failed'));
    img.src = url;
  });
}

export async function spawnPlayer(
  scene: THREE.Scene,
  opts: SpawnOptions
): Promise<PlayerAvatar> {
  let canvas: HTMLCanvasElement;
  const suit = opts.suit ?? suitFor(opts.username);
  if (opts.snoovatarUrl) {
    try {
      canvas = prepareAvatarImage(await loadImage(opts.snoovatarUrl)).canvas;
    } catch {
      const base = await loadColonistBase();
      canvas = prepareAvatarImage(recolorColonist(base, suit)).canvas;
    }
  } else {
    const base = await loadColonistBase();
    canvas = prepareAvatarImage(recolorColonist(base, suit)).canvas;
  }
  const card = makeAvatarCard(toTexture(canvas), opts.username, true);
  // Player blob shadow travels with the card (not part of town instancing).
  const group = new THREE.Group();
  const inner = card;
  // Card art is built 7 units tall; scale the whole card + tag to real size.
  inner.scale.setScalar(AVATAR_HEIGHT / CARD_ART_HEIGHT);
  group.add(inner);
  // Spawn on open plaza ground, a few metres south of the tower door
  // (door face z ≈ 10.6, collider r 10.5): open ground, facing the camera.
  group.position.set(0, 0, 16);
  scene.add(group);

  const cardMesh = inner.children[0] as THREE.Mesh;
  // Unlit card + tag (MeshBasic) would glow at night: dim them with the
  // shared daylight factor (1 day → 0.3 deep night). Hue is preserved —
  // the multiplier is gray.
  const dimMats = inner.children
    .slice(0, 2)
    .map((o) => (o as THREE.Mesh).material as THREE.MeshBasicMaterial);
  let facing: 1 | -1 = 1;
  let flipT = 0;
  let flipFrom: 1 | -1 = 1;
  let stepT = 0;

  const update = (
    dt: number,
    move: MoveVec,
    camera?: THREE.Camera,
    daylight = 1
  ): void => {
    if (camera) updateTagScale(inner, camera);
    const f = Math.min(1, Math.max(0.3, daylight));
    for (const m of dimMats) m.color.setScalar(f);
    const moving = Math.hypot(move.x, move.y) > 0.05;
    if (move.x > 0.05 && facing !== 1) {
      flipFrom = facing;
      facing = 1;
      flipT = FLIP_MS / 1000;
    } else if (move.x < -0.05 && facing !== -1) {
      flipFrom = facing;
      facing = -1;
      flipT = FLIP_MS / 1000;
    }
    if (flipT > 0) {
      flipT = Math.max(0, flipT - dt);
      const p = 1 - flipT / (FLIP_MS / 1000);
      // Mirror the card art only — the name tag stays readable.
      cardMesh.scale.x = flipFrom * Math.cos(p * Math.PI);
    } else {
      cardMesh.scale.x = facing;
    }

    stepT += dt * (moving ? 11 : 2.5);
    if (moving) {
      cardMesh.position.y = CARD_BASE_Y + Math.abs(Math.sin(stepT)) * 0.35;
      cardMesh.rotation.z = -move.x * 0.06;
    } else {
      cardMesh.position.y = CARD_BASE_Y + Math.sin(stepT) * 0.08;
      cardMesh.rotation.z = Math.sin(stepT) * 0.02;
    }
  };

  return { group, update };
}
