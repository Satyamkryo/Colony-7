// Part A4 audit: predict which GLB materials fall through to the HSL rule.
// Reads the GLB JSON chunk (no three.js needed), evaluates the loader's
// name rules against node + mesh + material names. Approximation: the
// runtime tests `${mesh.name} ${mat.name}` per Mesh; nodes expand to one
// Mesh each, so node names are included here too.
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const MODELS_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'models');

function glbJson(buf) {
  const magic = buf.readUInt32LE(0);
  if (magic !== 0x46546c67) throw new Error('not a glb');
  const jsonLen = buf.readUInt32LE(12);
  return JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
}

function matched(name) {
  const n = name.toLowerCase();
  if (/wood|trunk|bark|log/.test(n)) return 'bark';
  if (/leaf|leaves|foliage|grass|bush|plant/.test(n)) return 'foliage';
  if (/glass|window/.test(n)) return 'glass';
  if (/solar|panel/.test(n)) return 'solar';
  if (/metal|pipe|tank|frame/.test(n)) return 'metal';
  return null;
}

function hasMap(gltf, mi) {
  const mat = gltf.materials?.[mi];
  if (!mat) return false;
  const pbr = mat.pbrMetallicRoughness ?? {};
  return Boolean(pbr.baseColorTexture ?? mat.normalTexture ?? mat.emissiveTexture);
}

// Models referenced by town.ts (kaykit + space-kit + quaternius + nature-kit + station-kit).
const files = [];
for (const pack of ['kaykit', 'space-kit', 'quaternius', 'nature-kit', 'space-station-kit']) {
  let entries = [];
  try {
    entries = readdirSync(join(MODELS_DIR, pack));
  } catch {
    continue;
  }
  for (const f of entries) if (f.endsWith('.glb')) files.push(`${pack}/${f}`);
}

const unmatched = [];
for (const f of files.sort()) {
  const buf = readFileSync(join(MODELS_DIR, f));
  let gltf;
  try {
    gltf = glbJson(buf);
  } catch (e) {
    unmatched.push(`${f} :: (unreadable: ${e.message})`);
    continue;
  }
  const seen = new Set();
  for (const node of gltf.nodes ?? []) {
    if (node.mesh === undefined) continue;
    const mesh = gltf.meshes?.[node.mesh];
    if (!mesh) continue;
    const prims = mesh.primitives ?? [];
    for (const p of prims) {
      const mi = p.material;
      const mat = gltf.materials?.[mi];
      const label = `${node.name ?? ''} ${mesh.name ?? ''} ${mat?.name ?? ''}`.trim();
      if (!matched(label) && !hasMap(gltf, mi)) {
        const key = `${f} :: ${mat?.name || '(unnamed)'}`;
        if (!seen.has(key)) {
          seen.add(key);
          const bcf = mat?.pbrMetallicRoughness?.baseColorFactor;
          const hex = bcf
            ? '#' +
              bcf
                .slice(0, 3)
                .map((v) => Math.round(v * 255).toString(16).padStart(2, '0'))
                .join('')
            : '(no baseColorFactor)';
          unmatched.push(`${key}  base ${hex}`);
        }
      }
    }
  }
}
console.log(`checked ${files.length} models`);
console.log(`unmatched (HSL rule, no map): ${unmatched.length}`);
for (const u of unmatched) console.log(`  ${u}`);
