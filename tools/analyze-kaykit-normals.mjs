import fs from 'node:fs';
import path from 'node:path';
const dir = 'assets-source/3d/KayKit_Space_Base_Bits/KayKit_Space_Base_Bits_1.0_FREE/Assets/gltf';
const files = ['cargodepot_A.gltf','cargodepot_B.gltf','cargodepot_C.gltf','basemodule_D.gltf','lander_A.gltf','lander_B.gltf','structure_tall.gltf','lights.gltf','containers_A.gltf','cargo_A.gltf','cargo_B_packed.gltf','landingpad_large.gltf','windturbine_tall.gltf','basemodule_E.gltf'];
for (const f of files) {
  const j = JSON.parse(fs.readFileSync(path.join(dir,f),'utf8'));
  const bin = fs.readFileSync(path.join(dir,f.replace('.gltf','.bin')));
  const counts = {'+x':0,'-x':0,'+z':0,'-z':0,'+y':0,'-y':0};
  let total=0;
  for (const m of j.meshes) for (const p of m.primitives) {
    const ni = p.attributes.NORMAL; if (ni===undefined) continue;
    const acc = j.accessors[ni]; const bv=j.bufferViews[acc.bufferView];
    const off=(bv.byteOffset||0)+(acc.byteOffset||0);
    for(let i=0;i<acc.count;i++){
      const nx=bin.readFloatLE(off+i*12), ny=bin.readFloatLE(off+i*12+4), nz=bin.readFloatLE(off+i*12+8);
      const ax=Math.abs(nx), ay=Math.abs(ny), az=Math.abs(nz);
      total++;
      if(ax>=ay&&ax>=az) counts[nx>0?'+x':'-x']++;
      else if(az>=ax&&az>=ay) counts[nz>0?'+z':'-z']++;
      else counts[ny>0?'+y':'-y']++;
    }
  }
  console.log(`${f} total=${total}`, counts);
}
