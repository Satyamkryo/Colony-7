import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// Phase 2 step 2: cached glTF loader. Same model file is fetched once and
// cloned per placement. §8.1: every loaded MeshStandardMaterial gets
// metalness 0 / roughness 0.8 (the black-building fix).

const loader = new GLTFLoader();
const cache = new Map<string, THREE.Group>();

function flattenForDome(root: THREE.Object3D): void {
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const mat of mats) {
      if (mat && 'metalness' in mat && 'roughness' in mat) {
        (mat as THREE.MeshStandardMaterial).metalness = 0;
        (mat as THREE.MeshStandardMaterial).roughness = 0.8;
      }
    }
  });
}

export async function loadModel(path: string): Promise<THREE.Group> {
  const url = `/${path}`;
  const cached = cache.get(url);
  if (cached) return cached.clone(true);
  const gltf = await loader.loadAsync(url);
  const group = gltf.scene;
  flattenForDome(group);
  cache.set(url, group);
  return group.clone(true);
}
