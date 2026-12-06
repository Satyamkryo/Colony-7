import * as THREE from 'three';
import { buildWorld, reportWorldStats } from './world/scene';
import { setRiskSection } from './risk-panel';

// Phase 2 step 2 (temporary toggle, same pattern as PERF TEST).
// One-way WORLD TEST button: swaps the planet scene for the town built
// from town.ts. Reload the post to go back.

export function setupWorldTest(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  camera: THREE.PerspectiveCamera
): void {
  const btn = document.createElement('button');
  btn.id = 'risk-world-btn';
  btn.textContent = 'WORLD TEST';
  document.body.appendChild(btn);
  btn.addEventListener('click', () => {
    btn.remove();
    document.getElementById('risk-perf-btn')?.remove();
    void startWorld(scene, renderer, camera);
  });
}

async function startWorld(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  camera: THREE.PerspectiveCamera
): Promise<void> {
  try {
    renderer.setPixelRatio(Math.min(window.devicePixelRatio ?? 1, 1.5));
    await buildWorld(scene);
    // Static tilted overview until the follow camera lands in step 3.
    camera.position.set(0, 42, 40);
    camera.lookAt(0, 0, 2);
    reportWorldStats(renderer);
    setInterval(() => reportWorldStats(renderer), 3000);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    setRiskSection('WORLD TEST: town scene', [
      `RESULT: FAIL — ${msg.slice(0, 200)}`,
    ]);
  }
}
