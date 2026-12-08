// Part C: Mars exterior height field (TS side: geometry + placement).
// Deterministic 2-octave value noise; amplitude by radius: 0 at r <= 106,
// ramping to 1.5 m at r = 140, 4 m at r = 300, 12 m at r = 600 (clamped).
// Crater rims are shader-only: the 9.4 m terrain grid cannot resolve 3–12 m
// rims, so no geometric rim is added (spec §C3 allows skipping it).

import { MARS_CRATERS } from './town';

function hash2(ix: number, iz: number): number {
  let h = (ix * 374761393 + iz * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (((h ^ (h >>> 16)) >>> 0) % 10000) / 10000;
}

function vnoise(x: number, z: number, period: number): number {
  const gx = x / period;
  const gz = z / period;
  const ix = Math.floor(gx);
  const iz = Math.floor(gz);
  const fx = gx - ix;
  const fz = gz - iz;
  const sx = fx * fx * (3 - 2 * fx);
  const sz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return (a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz) * 2 - 1;
}

export function marsAmplitude(r: number): number {
  if (r <= 106) return 0;
  if (r <= 140) return ((r - 106) / 34) * 1.5;
  if (r <= 300) return 1.5 + ((r - 140) / 160) * 2.5;
  if (r <= 600) return 4 + ((r - 300) / 300) * 8;
  return 12;
}

export function marsHeight(x: number, z: number): number {
  const a = marsAmplitude(Math.hypot(x, z));
  if (a <= 0) return 0;
  return a * (vnoise(x, z, 120) * 0.65 + vnoise(x, z, 37) * 0.35);
}

/** Are these world coords inside a mapped crater disc? (Placement use.) */
export function craterAt(x: number, z: number): number {
  let best = -1;
  let bestD = Infinity;
  MARS_CRATERS.forEach((c, i) => {
    const d = Math.hypot(x - c.x, z - c.z);
    if (d < c.r && d < bestD) {
      bestD = d;
      best = i;
    }
  });
  return best;
}

/** Deterministic RNG for rock / track placement. */
export function mulberry32(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}
