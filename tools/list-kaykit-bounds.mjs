import fs from 'node:fs';
import path from 'node:path';

const dir = 'assets-source/3d/KayKit_Space_Base_Bits/KayKit_Space_Base_Bits_1.0_FREE/Assets/gltf';
const files = fs.readdirSync(dir).filter(f => f.endsWith('.gltf')).sort();

function fmt(n) { return (Math.round(n * 1000) / 1000).toFixed(3); }

for (const f of files) {
  const j = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  const acc = j.accessors || [];
  // collect POSITION accessor indices
  const posIdx = new Set();
  for (const m of (j.meshes || [])) {
    for (const p of (m.primitives || [])) {
      if (p.attributes && p.attributes.POSITION !== undefined) posIdx.add(p.attributes.POSITION);
    }
  }
  let gmin = [Infinity, Infinity, Infinity], gmax = [-Infinity, -Infinity, -Infinity];
  const perMesh = [];
  for (const m of (j.meshes || [])) {
    let mmin = [Infinity, Infinity, Infinity], mmax = [-Infinity, -Infinity, -Infinity];
    for (const p of (m.primitives || [])) {
      const a = acc[p.attributes.POSITION];
      if (!a || !a.min || !a.max) continue;
      for (let i = 0; i < 3; i++) {
        mmin[i] = Math.min(mmin[i], a.min[i]);
        mmax[i] = Math.max(mmax[i], a.max[i]);
        gmin[i] = Math.min(gmin[i], a.min[i]);
        gmax[i] = Math.max(gmax[i], a.max[i]);
      }
    }
    perMesh.push({ name: m.name, min: mmin, max: mmax });
  }
  // node transforms present?
  const xforms = (j.nodes || []).filter(n => n.translation || n.rotation || n.scale || n.matrix).map(n => n.name);
  const size = [gmax[0]-gmin[0], gmax[1]-gmin[1], gmax[2]-gmin[2]];
  console.log(`=== ${f} ===`);
  console.log(`overall min [${gmin.map(fmt).join(', ')}] max [${gmax.map(fmt).join(', ')}] size ${size.map(fmt).join(' x ')}`);
  if (xforms.length) console.log(`transforms on nodes: ${xforms.join(', ')}`);
  for (const pm of perMesh) {
    console.log(`  mesh ${pm.name}: min [${pm.min.map(fmt).join(', ')}] max [${pm.max.map(fmt).join(', ')}]`);
  }
}
