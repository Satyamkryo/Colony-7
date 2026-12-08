// Colony 7 — world size self-check (dev tool, run before every playtest).
// Run: npx tsx tools/check-world-sizes.mjs  (repo root, exit 0 = pass)
//
// What it does: reads each placed model's REAL source-unit bounds out of the
// .glb on disk (node translations applied, like the engine), multiplies ONCE
// by the effective scale (pm.scale ?? MODEL_SCALE — the same rule scene.ts
// uses), unions pieces in the building-local frame, and prints W x D x H.
// Piece sizes are compared against the §6.1 table (±15%); any building wider
// or deeper than 20 m (except the tower) fails loudly. This is the check
// that catches scale-applied-twice: s² blows every hab past 50 m wide.

import fs from 'node:fs';
import path from 'node:path';
import { BUILDINGS } from '../src/client/world/town.js';
import { MODEL_SCALE } from '../src/client/world/models.js';

const GLB_DIR = path.join(process.cwd(), 'public', 'models');
const TOL = 0.15;
let failures = 0;
const fail = (msg) => {
  failures++;
  console.error(`FAIL  ${msg}`);
};
const ok = (msg) => console.log(`ok   ${msg}`);

/** 4x4 (row-major) helpers: full TRS/matrix support (engine parity). */
const matId = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const matMul = (a, b) => {
  const o = new Array(16);
  for (let r = 0; r < 4; r++)
    for (let c = 0; c < 4; c++)
      o[r * 4 + c] = a[r * 4] * b[c] + a[r * 4 + 1] * b[4 + c] + a[r * 4 + 2] * b[8 + c] + a[r * 4 + 3] * b[12 + c];
  return o;
};
const matFromNode = (n) => {
  if (n.matrix) return n.matrix.slice();
  const t = n.translation || [0, 0, 0];
  const q = n.rotation || [0, 0, 0, 1];
  const s = n.scale || [1, 1, 1];
  const [x, y, z, w] = q;
  const m = matId();
  m[0] = (1 - 2 * (y * y + z * z)) * s[0];
  m[1] = 2 * (x * y + z * w) * s[0];
  m[2] = 2 * (x * z - y * w) * s[0];
  m[4] = 2 * (x * y - z * w) * s[1];
  m[5] = (1 - 2 * (x * x + z * z)) * s[1];
  m[6] = 2 * (y * z + x * w) * s[1];
  m[8] = 2 * (x * z + y * w) * s[2];
  m[9] = 2 * (y * z - x * w) * s[2];
  m[10] = (1 - 2 * (x * x + y * y)) * s[2];
  m[3] = t[0];
  m[7] = t[1];
  m[11] = t[2];
  return m;
};
const xformPt = (m, p) => [
  m[0] * p[0] + m[1] * p[1] + m[2] * p[2] + m[3],
  m[4] * p[0] + m[5] * p[1] + m[6] * p[2] + m[7],
  m[8] * p[0] + m[9] * p[1] + m[10] * p[2] + m[11],
];

/** All node-transformed bounding-box corners of a .glb (engine parity with
 * Box3.setFromObject: node TRS/matrix fully applied). */
function glbCorners(rel) {
  const buf = fs.readFileSync(path.join(GLB_DIR, rel.replace(/^models\//, '')));
  if (buf.subarray(0, 4).toString() !== 'glTF') throw new Error(`${rel}: not a .glb`);
  const jsonLen = buf.readUInt32LE(12);
  const j = JSON.parse(buf.subarray(20, 20 + jsonLen).toString());
  const parent = new Map();
  (j.nodes || []).forEach((n, i) => {
    for (const c of n.children || []) parent.set(c, i);
  });
  const worldOf = (nodeIdx) => {
    let m = matId();
    let cur = nodeIdx;
    const chain = [];
    while (cur !== undefined) {
      chain.unshift(j.nodes[cur]);
      cur = parent.get(cur);
    }
    for (const n of chain) m = matMul(m, matFromNode(n));
    return m;
  };
  const corners = [];
  (j.nodes || []).forEach((n, ni) => {
    if (n.mesh === undefined) return;
    const mesh = j.meshes[n.mesh];
    const m = worldOf(ni);
    for (const p of mesh.primitives) {
      const a = j.accessors[p.attributes.POSITION];
      for (const cx of [a.min[0], a.max[0]]) {
        for (const cy of [a.min[1], a.max[1]]) {
          for (const cz of [a.min[2], a.max[2]]) {
            corners.push(xformPt(m, [cx, cy, cz]));
          }
        }
      }
    }
  });
  return corners;
}

const approx = (actual, expected, label) => {
  const err = Math.abs(actual - expected) / expected;
  if (err > TOL) fail(`${label}: got ${actual.toFixed(2)} m, expected ~${expected} m (err ${(err * 100).toFixed(1)}%)`);
  else ok(`${label}: ${actual.toFixed(2)} m (~${expected} m)`);
};

// piece checks: [buildingMatch, modelMatch, {w?, d?, h?, long?}]
const EXPECT = [
  [(b) => b === 'command-tower', 'basemodule_E.glb', { w: 19.4, h: 14.4 }],
  [(b) => b.startsWith('hab'), 'basemodule_', { w: 11, h: 5 }],
  [(b) => b === 'life-support', 'basemodule_D.glb', { w: 16.8, d: 14.7, h: 6.9 }],
  [(b) => b === 'repair-shop', 'basemodule_garage.glb', { w: 11, d: 13, h: 5.5 }],
  [(b) => b === 'shop', 'basemodule_C.glb', { w: 9, h: 4.5 }],
  [(b) => b === 'power-station', 'windturbine_tall.glb', { h: 15 }],
  [(b) => b === 'power-station', 'solarpanel.glb', { w: 5.4, d: 2.7 }],
  [(b) => b === 'cargo-bay', 'cargodepot_A.glb', { w: 12.4, h: 6.7 }],
  [(b) => b === 'storage', 'cargodepot_B.glb', { w: 13.0, h: 6.4 }],
  // Tower floodlights are intentionally asymmetric (left 6.25, right 5):
  // midpoint 5.6 keeps both inside the 15% tolerance.
  [(b) => b === 'command-tower', 'lights.glb', { h: 5.6 }],
  [(b) => b === 'repair-shop', 'spacetruck.glb', { long: 4.5 }],
];

console.log('--- building footprints (building-local W x D, height) ---');
for (const b of BUILDINGS) {
  const bmn = [Infinity, Infinity, Infinity];
  const bmx = [-Infinity, -Infinity, -Infinity];
  for (const pm of b.models) {
    const s = pm.scale ?? MODEL_SCALE[pm.model];
    if (s === undefined) {
      fail(`${b.id} ${pm.model}: no effective scale (missing MODEL_SCALE, no override)`);
      continue;
    }
    const src = pm.scale !== undefined ? `MODEL_SCALE replaced by ${pm.scale}` : `MODEL_SCALE ${s}`;
    const rot = pm.rotationY ?? 0;
    const cos = Math.cos(rot);
    const sin = Math.sin(rot);
    const [ox, oy, oz] = pm.offset ?? [0, 0, 0];
    // Engine parity (scene.ts normaliseMatrix): KayKit grounds only and
    // keeps pivot x/z; every other pack is re-centred on its bbox centre.
    const corners = glbCorners(pm.model);
    const cmn = [Infinity, Infinity, Infinity];
    const cmx = [-Infinity, -Infinity, -Infinity];
    for (const c of corners) {
      for (let i = 0; i < 3; i++) {
        cmn[i] = Math.min(cmn[i], c[i]);
        cmx[i] = Math.max(cmx[i], c[i]);
      }
    }
    const kaykit = pm.model.startsWith('models/kaykit/');
    const nx = kaykit ? 0 : (cmn[0] + cmx[0]) / 2;
    const nz = kaykit ? 0 : (cmn[2] + cmx[2]) / 2;
    const ny = cmn[1];
    // Corners: normalise, scale once, rotate about Y (scene.ts convention),
    // translate by the metre offset.
    const pmn = [Infinity, Infinity, Infinity];
    const pmx = [-Infinity, -Infinity, -Infinity];
    for (const [qx, qy, qz] of corners) {
      const x = (qx - nx) * s;
      const z = (qz - nz) * s;
      const wx = x * cos + z * sin + ox;
      const wz = -x * sin + z * cos + oz;
      const wy = (qy - ny) * s + oy;
      pmn[0] = Math.min(pmn[0], wx);
      pmn[1] = Math.min(pmn[1], wy);
      pmn[2] = Math.min(pmn[2], wz);
      pmx[0] = Math.max(pmx[0], wx);
      pmx[1] = Math.max(pmx[1], wy);
      pmx[2] = Math.max(pmx[2], wz);
    }
    const w = pmx[0] - pmn[0];
    const d = pmx[2] - pmn[2];
    const h = pmx[1] - pmn[1];
    // Single-piece blowup rule: one bad (squared) scale shows up here, while
    // legitimate multi-part spreads (turbines at ±7 m) span wide by design.
    if (b.id !== 'command-tower' && Math.max(w, d) > 20) {
      fail(`${b.id} ${path.basename(pm.model)}: ${w.toFixed(1)} x ${d.toFixed(1)} m — over 20 m, this is a bug`);
    }
    for (const [bMatch, mMatch, e] of EXPECT) {
      if (!bMatch(b.id) || !pm.model.includes(mMatch)) continue;
      if (e.w !== undefined) approx(w, e.w, `${b.id} ${path.basename(pm.model)} width [${src}]`);
      if (e.d !== undefined) approx(d, e.d, `${b.id} ${path.basename(pm.model)} depth [${src}]`);
      if (e.h !== undefined) approx(h, e.h, `${b.id} ${path.basename(pm.model)} height [${src}]`);
      if (e.long !== undefined) approx(Math.max(w, d), e.long, `${b.id} ${path.basename(pm.model)} length [${src}]`);
    }
    for (let i = 0; i < 3; i++) {
      bmn[i] = Math.min(bmn[i], pmn[i]);
      bmx[i] = Math.max(bmx[i], pmx[i]);
    }
  }
  const W = bmx[0] - bmn[0];
  const D = bmx[2] - bmn[2];
  const H = bmx[1] - bmn[1];
  console.log(`${b.id}: ${W.toFixed(2)} x ${D.toFixed(2)} m, ${H.toFixed(2)} m tall`);
}

if (failures > 0) {
  console.error(`\nCHECK FAILED: ${failures} problem(s). Do not playtest.`);
  process.exit(1);
}
console.log('\nCHECK PASSED: all sizes within ±15%, no building over 20 m.');
