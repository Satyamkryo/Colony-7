import fs from 'node:fs';
import path from 'node:path';

const dir = 'assets-source/3d/KayKit_Space_Base_Bits/KayKit_Space_Base_Bits_1.0_FREE/Assets/gltf';
const files = ['cargodepot_A.gltf','cargodepot_B.gltf','basemodule_A.gltf','basemodule_B.gltf','basemodule_C.gltf','basemodule_D.gltf','basemodule_E.gltf','basemodule_garage.gltf','solarpanel.gltf','roofmodule_solarpanels.gltf','roofmodule_cargo_A.gltf','roofmodule_cargo_B.gltf','roofmodule_cargo_C.gltf','spacetruck.gltf','lander_A.gltf','structure_tall.gltf','lights.gltf','cargodepot_C.gltf'];

function readPositions(gltfFile) {
  const j = JSON.parse(fs.readFileSync(path.join(dir, gltfFile), 'utf8'));
  const bin = fs.readFileSync(path.join(dir, gltfFile.replace('.gltf','.bin')));
  const pts = [];
  for (const m of (j.meshes||[])) {
    for (const p of (m.primitives||[])) {
      const ai = p.attributes.POSITION;
      const acc = j.accessors[ai];
      const bv = j.bufferViews[acc.bufferView];
      const off = (bv.byteOffset||0) + (acc.byteOffset||0);
      const count = acc.count;
      for (let i=0;i<count;i++) {
        const x = bin.readFloatLE(off+i*12);
        const y = bin.readFloatLE(off+i*12+4);
        const z = bin.readFloatLE(off+i*12+8);
        pts.push([x,y,z]);
      }
    }
  }
  return { j, pts };
}

for (const f of files) {
  const { j, pts } = readPositions(f);
  // node translations
  const xforms = (j.nodes||[]).filter(n=>n.translation).map(n=>`${n.name} t=[${n.translation}]`);
  let mn=[1e9,1e9,1e9], mx=[-1e9,-1e9,-1e9];
  for (const p of pts) for(let i=0;i<3;i++){mn[i]=Math.min(mn[i],p[i]);mx[i]=Math.max(mx[i],p[i]);}
  // height of vertices in each z-half and x-half (to find cab/door protrusion)
  const halves = {
    '+z': pts.filter(p=>p[2]>0), '-z': pts.filter(p=>p[2]<0),
    '+x': pts.filter(p=>p[0]>0), '-x': pts.filter(p=>p[0]<0),
  };
  const stat = {};
  for (const [k,v] of Object.entries(halves)) {
    let my=-1e9, mean=0;
    for (const p of v){my=Math.max(my,p[1]);mean+=p[1];}
    mean/=Math.max(1,v.length);
    stat[k]=`n=${v.length} maxY=${my.toFixed(3)} meanY=${mean.toFixed(3)}`;
  }
  // for tilt: mean normal? skip; instead mean y of +z third vs -z third for panels
  const zPlus = pts.filter(p=>p[2]>mx[2]*0.33), zMinus = pts.filter(p=>p[2]<mn[2]*0.33);
  const meanY = (a)=>a.reduce((s,p)=>s+p[1],0)/Math.max(1,a.length);
  console.log(`=== ${f} ===`);
  console.log(`verts=${pts.length} rawMin=[${mn.map(v=>v.toFixed(3))}] rawMax=[${mx.map(v=>v.toFixed(3))}]`);
  if (xforms.length) console.log(`xforms: ${xforms.join(' | ')}`);
  console.log(stat);
  console.log(`edgeMeanY +zThird=${meanY(zPlus).toFixed(3)} (n=${zPlus.length}) -zThird=${meanY(zMinus).toFixed(3)} (n=${zMinus.length})`);
}
