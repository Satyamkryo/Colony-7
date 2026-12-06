import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// Phase 2 step 2: cached glTF loader. Same model file is fetched once and
// cloned per placement. No recolor pass yet — that lands after placement
// is verified on-device.

const loader = new GLTFLoader();
const cache = new Map<string, THREE.Group>();

export async function loadModel(path: string): Promise<THREE.Group> {
  const url = `/${path}`;
  const cached = cache.get(url);
  if (cached) return cached.clone(true);
  const gltf = await loader.loadAsync(url);
  const group = gltf.scene;
  cache.set(url, group);
  return group.clone(true);
}
