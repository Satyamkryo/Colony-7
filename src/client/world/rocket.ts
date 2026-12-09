// Landing pad rocket (permanent game code).
// Pad disc south of the dome at the convoy track end; the Kenney rocket
// assembles from its 5 parts, stacked by measured bounding boxes and scaled
// to ~16 m. The server stamps every landed rocket (colony:last-rocket →
// snapshot.lastRocketAt); the client watches it and plays the sequence:
// descend from the sky with engine glow, touchdown dust, park, take off.
// Between visits the pad stands empty.
import * as THREE from 'three';
import { loadModel } from './loader';
import { marsHeight } from './terrain';
import { LANDING_PAD_POS, LANDING_PAD_R } from './town';

export const PARKED_MS = 4 * 60 * 1000;

const SKY_Y = 350;
const DESCEND_MS = 14000;
const ASCEND_MS = 10000;
const ROCKET_H = 16;

const BODY_PARTS = [
  'models/space-kit/rocket_baseA.glb',
  'models/space-kit/rocket_fuelA.glb',
  'models/space-kit/rocket_sidesA.glb',
  'models/space-kit/rocket_topA.glb',
];
const FINS_PART = 'models/space-kit/rocket_finsA.glb';

export interface RocketApi {
  /** A server rocket event: land now (or extend the parking). */
  notifyLanding: () => void;
  /** Park the rocket with this much parking time left (boot catch-up). */
  setParked: (remainingMs: number) => void;
  update: (dt: number) => void;
  /** Test introspection (state + height). */
  debug: () => { state: string; y: number };
}

function glowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('no 2d context');
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,240,200,1)');
  g.addColorStop(0.35, 'rgba(255,180,90,0.85)');
  g.addColorStop(1, 'rgba(255,140,60,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export async function setupRocket(scene: THREE.Scene): Promise<RocketApi> {
  const [px, pz] = LANDING_PAD_POS;
  // Seat the disc on averaged ground (Mars noise rolls ±1 m out here)
  // sunk slightly so no edge floats.
  const padY =
    (marsHeight(px, pz) +
      marsHeight(px - LANDING_PAD_R, pz) +
      marsHeight(px + LANDING_PAD_R, pz) +
      marsHeight(px, pz - LANDING_PAD_R) +
      marsHeight(px, pz + LANDING_PAD_R)) /
      5 -
    0.35;

  // Pad: dark disc sunk into the dirt + a cream landing ring.
  const padMat = new THREE.MeshStandardMaterial({ color: 0x3a3f47, roughness: 0.9 });
  const pad = new THREE.Mesh(new THREE.CircleGeometry(LANDING_PAD_R, 48), padMat);
  pad.rotation.x = -Math.PI / 2;
  pad.position.set(px, padY, pz);
  pad.receiveShadow = true;
  scene.add(pad);
  const ringMat = new THREE.MeshStandardMaterial({
    color: 0xe8e6df,
    roughness: 0.8,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
  });
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(LANDING_PAD_R - 2, LANDING_PAD_R - 0.6, 64),
    ringMat
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(px, padY + 0.03, pz);
  scene.add(ring);

  // Rocket: stack the body parts by measured height, fins hugging the base,
  // then scale the whole stack to reading height.
  const rocket = new THREE.Group();
  const loaded = await Promise.all(BODY_PARTS.map((m) => loadModel(m)));
  const fins = await loadModel(FINS_PART);
  {
    const box = new THREE.Box3();
    let cursor = 0;
    for (const part of loaded) {
      box.setFromObject(part);
      const size = new THREE.Vector3();
      box.getSize(size);
      const center = new THREE.Vector3();
      box.getCenter(center);
      part.position.x -= center.x;
      part.position.z -= center.z;
      part.position.y += cursor - box.min.y;
      cursor += size.y;
      rocket.add(part);
    }
    box.setFromObject(fins);
    const fcenter = new THREE.Vector3();
    box.getCenter(fcenter);
    fins.position.x -= fcenter.x;
    fins.position.z -= fcenter.z;
    fins.position.y -= box.min.y;
    rocket.add(fins);
    const total = cursor;
    rocket.scale.setScalar(total > 0 ? ROCKET_H / total : 1);
  }
  rocket.position.set(px, padY, pz);
  rocket.visible = false;
  scene.add(rocket);

  // Engine glow (rides the rocket's tail) + touchdown dust ring on the pad.
  const glowMat = new THREE.SpriteMaterial({
    map: glowTexture(),
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const glow = new THREE.Sprite(glowMat);
  glow.scale.set(6, 6, 1);
  glow.position.y = 1;
  rocket.add(glow);
  const dustMat = new THREE.MeshBasicMaterial({
    color: 0xc8a47e,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const dust = new THREE.Mesh(new THREE.RingGeometry(2, 3.2, 48), dustMat);
  dust.rotation.x = -Math.PI / 2;
  dust.position.set(px, padY + 0.1, pz);
  dust.visible = false;
  scene.add(dust);

  type State = 'away' | 'landing' | 'parked' | 'takeoff';
  let state: State = 'away';
  let stateT = 0;
  let parkT = 0;
  let dustT = Infinity;

  const api: RocketApi = {
    debug: () => ({
      state,
      y: Math.round(rocket.position.y * 10) / 10,
    }),
    notifyLanding: () => {
      if (state === 'away') {
        state = 'landing';
        stateT = 0;
        rocket.position.set(px, SKY_Y, pz);
        rocket.visible = true;
      } else if (state === 'parked') {
        parkT = 0;
      }
      // Landing/takeoff in progress: let the current move finish.
    },
    setParked: (remainingMs) => {
      if (state !== 'away') return;
      state = 'parked';
      parkT = Math.max(0, PARKED_MS - remainingMs);
      rocket.position.set(px, padY, pz);
      rocket.visible = true;
      glowMat.opacity = 0.15;
    },
    update: (dt) => {
      const dtMs = Math.max(0, dt * 1000);
      if (dustT < 1500) {
        dustT += dtMs;
        const f = Math.min(1, dustT / 1500);
        dust.visible = f < 1;
        dust.scale.setScalar(1 + f * 2.2);
        dustMat.opacity = 0.7 * (1 - f);
      } else if (dust.visible) {
        dust.visible = false;
      }
      if (state === 'away') return;
      if (state === 'landing') {
        stateT += dtMs;
        const f = Math.min(1, stateT / DESCEND_MS);
        // Braking burn: fast drop, soft touchdown.
        const e = 1 - (1 - f) * (1 - f);
        rocket.position.y = SKY_Y + (padY - SKY_Y) * e;
        glowMat.opacity = 0.25 + 0.65 * f;
        if (f >= 1) {
          state = 'parked';
          parkT = 0;
          dustT = 0;
          dust.visible = true;
        }
      } else if (state === 'parked') {
        parkT += dtMs;
        glowMat.opacity = Math.max(0.12, glowMat.opacity - dtMs * 0.001);
        if (parkT >= PARKED_MS) {
          state = 'takeoff';
          stateT = 0;
          dustT = 0;
          dust.visible = true;
        }
      } else {
        stateT += dtMs;
        const f = Math.min(1, stateT / ASCEND_MS);
        // Throttle up: slow lift, then gone.
        rocket.position.y = padY + (SKY_Y - padY) * f * f;
        glowMat.opacity = 0.3 + 0.6 * f;
        if (f >= 1) {
          state = 'away';
          rocket.visible = false;
          glowMat.opacity = 0;
        }
      }
    },
  };
  return api;
}
