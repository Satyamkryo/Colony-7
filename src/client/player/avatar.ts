import * as THREE from 'three';
import { loadColonistBase, recolorColonist, SUITS } from '../colonist';
import { makeAvatarCard, pixelate } from '../billboard';
import type { MoveVec } from './controls';

// Colony 7 player avatar (permanent game code).
// Snoovatar wiring arrives with the server backbone (step 5); until then
// the player spawns as the default teal colonist. Walk = slide + step bob
// + slight lean, idle = gentle sway. Moving left mirrors the card with a
// quick ~150ms paper-flip through zero width.

const CARD_BASE_Y = 1.2;
const FLIP_MS = 150;

function toTexture(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  return texture;
}

export interface PlayerAvatar {
  group: THREE.Group;
  update: (dt: number, move: MoveVec) => void;
}

export async function spawnPlayer(scene: THREE.Scene): Promise<PlayerAvatar> {
  const base = await loadColonistBase();
  const suit = SUITS[0];
  if (!suit) throw new Error('no suits defined');
  const { canvas } = pixelate(recolorColonist(base, suit));
  const card = makeAvatarCard(toTexture(canvas), 'YOU', true);
  // Player blob shadow travels with the card (not part of town instancing).
  const group = new THREE.Group();
  const inner = card;
  group.add(inner);
  group.position.set(0, 0, 10);
  scene.add(group);

  const cardMesh = inner.children[0] as THREE.Mesh;
  let facing: 1 | -1 = 1;
  let flipT = 0;
  let flipFrom: 1 | -1 = 1;
  let stepT = 0;

  const update = (dt: number, move: MoveVec): void => {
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
      group.scale.x = flipFrom * Math.cos(p * Math.PI);
    } else {
      group.scale.x = facing;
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
