import * as THREE from 'three';
import { phaseName, solPhase, type SolPhaseName } from '../../shared/time';
import type { WorldRefs } from './scene';

// Colony 7 day/night (permanent game code).
// One shared clock drives sky color, sun (angle, color, intensity),
// hemisphere light and lamp glow. Colors come from design tokens.
// Storm tint + Vela lines arrive with systems (step 5 / Monday).

interface Key {
  t: number;
  sky: number;
  hemiSky: number;
  hemiGround: number;
  hemiI: number;
  sunColor: number;
  sunI: number;
  sunPos: [number, number, number];
  /** RoomEnvironment wash (§8.2): full in day, near-zero at night. */
  env: number;
  lamps: number;
  stars: number;
}

const KEYS: Key[] = [
  {
    t: 0.0,
    sky: 0xf6ead6,
    hemiSky: 0xfdf6e3,
    hemiGround: 0xb4532a,
    hemiI: 0.8,
    sunColor: 0xffd9b0,
    sunI: 1.2,
    sunPos: [35, 12, 8],
    env: 0.5,
    lamps: 0.15,
    stars: 0,
  },
  {
    t: 0.25,
    sky: 0xf6b8a0,
    hemiSky: 0xfff8ec,
    hemiGround: 0xb4532a,
    hemiI: 0.5,
    sunColor: 0xffe0b3,
    sunI: 0.7,
    sunPos: [20, 30, 10],
    env: 0.4,
    lamps: 0.15,
    stars: 0,
  },
  {
    t: 0.5,
    sky: 0xe2725b,
    hemiSky: 0xf6b8a0,
    hemiGround: 0x7a3a22,
    hemiI: 0.6,
    sunColor: 0xfff3d6,
    sunI: 0.9,
    sunPos: [-35, 6, 12],
    env: 0.3,
    lamps: 0.6,
    stars: 0.15,
  },
  {
    t: 0.62,
    sky: 0x0c1626,
    hemiSky: 0x2c4068,
    hemiGround: 0x1a0b2e,
    hemiI: 0.15,
    sunColor: 0x8fa8d8,
    sunI: 0.08,
    sunPos: [-10, 30, -15],
    env: 0.06,
    lamps: 1.2,
    stars: 1,
  },
  {
    t: 0.88,
    sky: 0x0c1626,
    hemiSky: 0x2c4068,
    hemiGround: 0x1a0b2e,
    hemiI: 0.15,
    sunColor: 0x8fa8d8,
    sunI: 0.08,
    sunPos: [10, 30, -15],
    env: 0.06,
    lamps: 1.2,
    stars: 1,
  },
  {
    t: 1.0,
    sky: 0xf6ead6,
    hemiSky: 0xfdf6e3,
    hemiGround: 0xb4532a,
    hemiI: 0.8,
    sunColor: 0xffd9b0,
    sunI: 1.2,
    sunPos: [35, 12, 8],
    env: 0.5,
    lamps: 0.15,
    stars: 0,
  },
];

const _a = new THREE.Color();
const _b = new THREE.Color();

function lerpKey(phase: number): Key {
  let i = 0;
  while (i < KEYS.length - 2 && (KEYS[i + 1]?.t ?? 1) <= phase) i++;
  const k0 = KEYS[i];
  const k1 = KEYS[i + 1];
  if (!k0 || !k1) throw new Error('sky keys missing');
  const span = k1.t - k0.t || 1;
  const f = Math.max(0, Math.min(1, (phase - k0.t) / span));
  return {
    t: phase,
    sky: _a.setHex(k0.sky).lerp(_b.setHex(k1.sky), f).getHex(),
    hemiSky: _a.setHex(k0.hemiSky).lerp(_b.setHex(k1.hemiSky), f).getHex(),
    hemiGround: _a.setHex(k0.hemiGround).lerp(_b.setHex(k1.hemiGround), f).getHex(),
    hemiI: k0.hemiI + (k1.hemiI - k0.hemiI) * f,
    sunColor: _a.setHex(k0.sunColor).lerp(_b.setHex(k1.sunColor), f).getHex(),
    sunI: k0.sunI + (k1.sunI - k0.sunI) * f,
    sunPos: [
      k0.sunPos[0] + (k1.sunPos[0] - k0.sunPos[0]) * f,
      k0.sunPos[1] + (k1.sunPos[1] - k0.sunPos[1]) * f,
      k0.sunPos[2] + (k1.sunPos[2] - k0.sunPos[2]) * f,
    ],
    env: k0.env + (k1.env - k0.env) * f,
    lamps: k0.lamps + (k1.lamps - k0.lamps) * f,
    stars: k0.stars + (k1.stars - k0.stars) * f,
  };
}

// Debug override (§8.4): ?phase=day|sunset|night forces the sky phase.
// Fixed points sit mid-range: day 0.25 (the day key), sunset 0.55, night 0.8.
function debugPhase(): number | null {
  const p = new URLSearchParams(window.location.search).get('phase');
  if (p === 'day') return 0.25;
  if (p === 'sunset') return 0.55;
  if (p === 'night') return 0.8;
  return null;
}

/** WORLD TEST review override (on-screen Day/Night buttons). Null = live. */
let forcedPhase: number | null = null;

export function setForcedPhase(p: number | null): void {
  forcedPhase = p;
}

/** Fixed sky points shared by the URL override and the debug buttons. */
export const PHASE_DAY = 0.25;
export const PHASE_NIGHT = 0.8;
// The follow camera never shows the horizon, so there is no sky dome or
// stars: the time-of-day colour drives the background and the fog, which
// tints the far ground (peach morning, pink day, red sunset, navy night).
export function attachSky(
  scene: THREE.Scene,
  refs: WorldRefs
): (nowMs: number) => SolPhaseName {
  const skyColor = new THREE.Color();
  const forced = debugPhase();
  return (nowMs: number): SolPhaseName => {
    const phase = forcedPhase ?? forced ?? solPhase(nowMs);
    const k = lerpKey(phase);
    skyColor.setHex(k.sky);
    scene.background = skyColor;
    if (scene.fog instanceof THREE.Fog) scene.fog.color.copy(skyColor);
    refs.hemi.color.setHex(k.hemiSky);
    refs.hemi.groundColor.setHex(k.hemiGround);
    refs.hemi.intensity = k.hemiI;
    refs.sun.color.setHex(k.sunColor);
    refs.sun.intensity = k.sunI;
    refs.sun.position.set(k.sunPos[0], k.sunPos[1], k.sunPos[2]);
    scene.environmentIntensity = k.env;
    refs.setLampGlow(k.lamps);
    return phaseName(phase);
  };
}
