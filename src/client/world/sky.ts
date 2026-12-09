import * as THREE from 'three';
import { phaseName, solPhase, type SolPhaseName } from '../../shared/time';
import type { WorldRefs } from './scene';
import { DEV, MOON_COLOR, MOON_INTENSITY } from '../config';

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
  /** Moon (night) light: fixed MOON_DIR, fades in only when the sun is ~0. */
  moonColor: number;
  moonI: number;
  /** RoomEnvironment wash (Part A1 as tuned: full in day, ~gone at night). */
  env: number;
  /** Fog near/far for this phase — Mars nights close in. */
  fog: [number, number];
  lamps: number;
  stars: number;
}

/** Damage-haze multiplier (M3): 1 = clear, <1 = fog closes in. */
export const fogState = { near: 1, far: 1 };

const KEYS: Key[] = [
  {
    t: 0.0,
    sky: 0xc8a47e,
    hemiSky: 0xd9a27a,
    hemiGround: 0x7a3a22,
    hemiI: 0.45,
    sunColor: 0xffe3c2,
    sunI: 2.7,
    sunPos: [25, 30, 15],
    moonColor: MOON_COLOR,
    moonI: 0,
    env: 0.6,
    fog: [80, 220],
    lamps: 0,
    stars: 0,
  },
  {
    t: 0.25,
    sky: 0xc8a47e,
    hemiSky: 0xd9a27a,
    hemiGround: 0x7a3a22,
    hemiI: 0.45,
    sunColor: 0xffe3c2,
    sunI: 2.7,
    sunPos: [25, 30, 15],
    moonColor: MOON_COLOR,
    moonI: 0,
    env: 0.6,
    fog: [80, 220],
    lamps: 0,
    stars: 0,
  },
  {
    t: 0.5,
    sky: 0x8c6a55,
    hemiSky: 0xb08a78,
    hemiGround: 0x5a3226,
    hemiI: 0.4,
    sunColor: 0xffb98a,
    sunI: 1.6,
    sunPos: [-40, 10, 12],
    moonColor: MOON_COLOR,
    moonI: 0,
    env: 0.25,
    fog: [50, 140],
    lamps: 0.5,
    stars: 0.1,
  },
  {
    // Dusk handover gap: both lights ~dark, so the shadow-caster switch
    // (sun → moon) has no visible direction jump.
    t: 0.56,
    sky: 0x4a3430,
    hemiSky: 0x5a4a52,
    hemiGround: 0x3a2a33,
    hemiI: 0.3,
    sunColor: 0xffb98a,
    sunI: 0.05,
    sunPos: [-40, 10, 12],
    moonColor: MOON_COLOR,
    moonI: 0.08,
    env: 0.12,
    fog: [42, 125],
    lamps: 0.9,
    stars: 0.5,
  },
  {
    t: 0.62,
    sky: 0x1a1614,
    hemiSky: 0x2a2a3a,
    hemiGround: 0x3a2a4a,
    hemiI: 0.22,
    sunColor: 0x8fa8d8,
    sunI: 0,
    sunPos: [10, 30, -15],
    moonColor: MOON_COLOR,
    moonI: 0.45,
    env: 0.06,
    fog: [35, 110],
    lamps: 1.2,
    stars: 1,
  },
  {
    t: 0.88,
    sky: 0x1a1614,
    hemiSky: 0x2a2a3a,
    hemiGround: 0x3a2a4a,
    hemiI: 0.22,
    sunColor: 0x8fa8d8,
    sunI: 0,
    sunPos: [10, 30, -15],
    moonColor: MOON_COLOR,
    moonI: MOON_INTENSITY,
    env: 0.06,
    fog: [35, 110],
    lamps: 1.2,
    stars: 1,
  },
  {
    // Dawn handover gap: mirror of dusk — switch back (moon → sun) in the dark.
    t: 0.94,
    sky: 0x4a3430,
    hemiSky: 0x5a4a52,
    hemiGround: 0x3a2a33,
    hemiI: 0.3,
    sunColor: 0xffb98a,
    sunI: 0.05,
    sunPos: [25, 30, 15],
    moonColor: MOON_COLOR,
    moonI: 0.08,
    env: 0.12,
    fog: [42, 125],
    lamps: 0.9,
    stars: 0.5,
  },
  {
    t: 1.0,
    sky: 0xc8a47e,
    hemiSky: 0xd9a27a,
    hemiGround: 0x7a3a22,
    hemiI: 0.45,
    sunColor: 0xffe3c2,
    sunI: 2.7,
    sunPos: [25, 30, 15],
    moonColor: MOON_COLOR,
    moonI: 0,
    env: 0.6,
    fog: [80, 220],
    lamps: 0,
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
    moonColor: _a.setHex(k0.moonColor).lerp(_b.setHex(k1.moonColor), f).getHex(),
    moonI: k0.moonI + (k1.moonI - k0.moonI) * f,
    fog: [
      k0.fog[0] + ((k1.fog[0] ?? k0.fog[0]) - k0.fog[0]) * f,
      k0.fog[1] + ((k1.fog[1] ?? k0.fog[1]) - k0.fog[1]) * f,
    ],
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
// DEV-gated: shipped players always see the shared colony clock.
function debugPhase(): number | null {
  if (!DEV) return null;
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

/**
 * Shadow-caster handover (pure logic, unit-tested): whichever light is
 * brighter casts. The dusk/dawn gap keys hold both near ~0, so the switch
 * happens while neither contributes — no visible direction jump. Intensities
 * cross exactly once per transition, so the choice never flaps.
 */
export function selectShadowCaster(sunI: number, moonI: number): 'sun' | 'moon' {
  return moonI > sunI ? 'moon' : 'sun';
}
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
    if (scene.fog instanceof THREE.Fog) {
      scene.fog.color.copy(skyColor);
      scene.fog.near = k.fog[0] * fogState.near;
      scene.fog.far = k.fog[1] * fogState.far;
    }
    refs.hemi.color.setHex(k.hemiSky);
    refs.hemi.groundColor.setHex(k.hemiGround);
    refs.hemi.intensity = k.hemiI;
    refs.sun.color.setHex(k.sunColor);
    refs.sun.intensity = k.sunI;
    refs.moon.color.setHex(k.moonColor);
    refs.moon.intensity = k.moonI;
    // The sky owns the light DIRECTION only (per phase, smooth). Positions
    // belong to the shadow rig (scene.ts): sun.position is never set here,
    // so following the player can't bend the direction.
    refs.setSunDir(k.sunPos[0] ?? 25, k.sunPos[1] ?? 30, k.sunPos[2] ?? 15);
    scene.environmentIntensity = k.env;
    refs.setLampGlow(k.lamps);
    return phaseName(phase);
  };
}
