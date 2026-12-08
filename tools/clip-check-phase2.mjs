import fs from 'node:fs';
// Static clip check: part footprint circles vs roads / vs other parts.
// Conservative: part radius = half max horizontal extent (square approx * 0.7).
const faceCentre = (x, z) => Math.atan2(-x, -z);
const B = (id, x, z, rot, parts) => ({ id, x, z, rot, parts });
// [model, ox, oz, halfExtent]
const K = {
  E7: 7.97, lights5: 1.7, D55: 6.72, A5: 5.62, B5: 5.79, C5: 5.52, C45: 4.96,
  garage55: 6.53, truck5: 2.55, cargoA4: 1.04, panel6: 2.7, turb5: 1.7,
  depotA6: 6.25, stacked4: 2.04, packed4: 1.06, depotB5: 5.45, cont5: 1.25,
};
const PI = Math.PI;
const buildings = [
  B('command-tower', 0, 0, PI, [['E', 0, 0, K.E7], ['lights', -9, 6, K.lights5], ['lights', 9, 6, K.lights5], ['board', 0, 10, 2]]),
  B('power-station', -47.2, -48.9, faceCentre(-47.2, -48.9), [['panel', -3.2, -5, K.panel6], ['panel', 3.2, -5, K.panel6], ['panel', -3.2, -1.5, K.panel6], ['panel', 3.2, -1.5, K.panel6], ['turb', -7, 5, K.turb5], ['turb', 7, 5, K.turb5]]),
  B('life-support', -18.7, -65.4, faceCentre(-18.7, -65.4), [['D', 0, 0, K.D55]]),
  B('hab-a', 64.7, -21.0, faceCentre(64.7, -21.0), [['A', 0, 0, K.A5]]),
  B('hab-b', 68.0, 0, faceCentre(68, 0), [['B', 0, 0, K.B5]]),
  B('hab-d', 64.7, 21.0, faceCentre(64.7, 21.0), [['A', 0, 0, K.A5]]),
  B('cargo-bay', 45.0, 53.6, faceCentre(45, 53.6), [['depotA', 0, 0, K.depotA6], ['stacked', 8, 5, K.stacked4], ['packed', -7.5, 6, K.packed4], ['packed', -6, 7.2, K.packed4]]),
  B('storage', 18.2, 63.4, faceCentre(18.2, 63.4), [['depotB', 0, 0, K.depotB5], ['cA', -4, 6, K.cont5], ['cB', -1.5, 6.5, K.cont5], ['cC', 1.5, 6.5, K.cont5], ['cD', 4, 6, K.cont5]]),
  B('repair-shop', -66.0, 16.5, faceCentre(-66, 16.5), [['garage', 0, 0, K.garage55], ['truck', 4, 9, K.truck5]]),
  B('hab-c', -66.0, -16.5, faceCentre(-66, -16.5), [['C', 0, 0, K.C5]]),
  B('shop', 34.0, 0, faceCentre(34, 0), [['C', 0, 0, K.C45], ['cargo', 3, 6, K.cargoA4], ['cargo', 4.3, 6.6, K.cargoA4]]),
];
// world parts
const parts = [];
for (const b of buildings) {
  const cos = Math.cos(b.rot), sin = Math.sin(b.rot);
  for (const [name, ox, oz, r] of b.parts) {
    parts.push({ b: b.id, name, x: b.x + ox * cos + oz * sin, z: b.z - ox * sin + oz * cos, r });
  }
}
// roads
const spokes = [0, 60, 120, 180, 240, 300];
function distToSpoke(px, pz, bearing, r0, r1) {
  const a = bearing * PI / 180;
  const dx = Math.sin(a), dz = -Math.cos(a);
  const t = px * dx + pz * dz;
  const tc = Math.max(r0, Math.min(r1, t));
  const cx = dx * tc, cz = dz * tc;
  return Math.hypot(px - cx, pz - cz);
}
console.log('--- ROAD CLIPS (margin = dist-to-road-edge minus 0.7*partR; negative = clip) ---');
for (const p of parts) {
  const dSec = Math.hypot(p.x, p.z);
  let best = Infinity, what = '';
  for (const b of spokes) {
    const r1 = b === 180 ? 92 : 86;
    const d = distToSpoke(p.x, p.z, b, 18, r1);
    const m = d - 4;
    if (m < best) { best = m; what = `spoke${b}`; }
  }
  let m = Math.abs(dSec - 50) - 3.5; if (m < best) { best = m; what = 'innerRing'; }
  m = Math.abs(dSec - 86) - 3.5; if (m < best) { best = m; what = 'outerRing'; }
  const margin = best - p.r * 0.7;
  if (margin < 2) console.log(`${p.b}:${p.name} at [${p.x.toFixed(1)},${p.z.toFixed(1)}] r=${p.r} vs ${what}: margin ${margin.toFixed(2)}${margin < 0 ? '  <<< CLIP' : '  (watch)'}`);
}
console.log('--- PART vs PART across buildings (negative = overlap) ---');
for (let i = 0; i < parts.length; i++) for (let j = i + 1; j < parts.length; j++) {
  const a = parts[i], b = parts[j];
  if (a.b === b.b) continue;
  const d = Math.hypot(a.x - b.x, a.z - b.z) - (a.r * 0.7 + b.r * 0.7);
  if (d < 1.5) console.log(`${a.b}:${a.name} vs ${b.b}:${b.name}: gap ${d.toFixed(2)}${d < 0 ? '  <<< OVERLAP' : '  (close)'}`);
}
console.log('--- done ---');
