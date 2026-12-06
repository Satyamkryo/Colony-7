import * as THREE from 'three';
import { buildWorld, reportWorldStats } from './world/scene';
import { attachSky } from './world/sky';
import { TOWN_HALF_EXTENT } from './world/town';
import { PLAYER_RADIUS, PLAYER_SPEED } from './config';
import { setupControls } from './player/controls';
import { spawnPlayer } from './player/avatar';
import { updateFollowCamera } from './player/camera';
import { setupPrompts } from './player/prompts';
import { setRiskSection } from './risk-panel';
import { EPOCH_MS, SOL_LENGTH_MS } from '../shared/time';

// Phase 2 step 2 (temporary toggle, same pattern as PERF TEST).
// One-way WORLD TEST button: swaps the planet scene for the town built
// from town.ts. Reload the post to go back.

// Set once the town takes over the scene: late-arriving risk-test cards
// (async image loads) must not add themselves to the world.
export let worldActive = false;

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
    worldActive = true;
    // Template DOM overlay (title, counter, footer) belongs to the planet
    // demo; it would cover the town and its links would steal touches.
    document.querySelector('.overlay')?.remove();
    const refs = await buildWorld(scene);
    // Static tilted overview until the follow camera takes over below.
    camera.position.set(0, 42, 40);
    camera.lookAt(0, 0, 2);

    const player = await spawnPlayer(scene);
    const controls = setupControls();
    const updateSky = attachSky(scene, refs);
    const clockLine = (): string => {
      const now = Date.now();
      const phase = updateSky(now);
      const sol = Math.floor((now - EPOCH_MS) / SOL_LENGTH_MS) + 1;
      const mins = Math.floor((((now - EPOCH_MS) / SOL_LENGTH_MS) % 1 + 1) % 1 * 24 * 60);
      const hh = String(Math.floor(mins / 60)).padStart(2, '0');
      const mm = String(mins % 60).padStart(2, '0');
      return `Sol ${sol} · ${hh}:${mm} (${phase}, server time lands step 5)`;
    };
    const prompts = setupPrompts(refs, (name) => {
      setRiskSection('WORLD TEST: action', [
        `GO tapped: ${name} (jobs land Monday)`,
      ]);
    });
    let last = performance.now();
    let lastPhase = '';
    const tick = (): void => {
      const now = performance.now();
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      lastPhase = clockLine();
      const { move } = controls;
      const p = player.group.position;
      p.x += move.x * PLAYER_SPEED * dt;
      p.z += move.y * PLAYER_SPEED * dt;
      const lim = TOWN_HALF_EXTENT - 1;
      p.x = Math.max(-lim, Math.min(lim, p.x));
      p.z = Math.max(-lim, Math.min(lim, p.z));
      for (const c of refs.colliders) {
        const dx = p.x - c.x;
        const dz = p.z - c.z;
        const d = Math.hypot(dx, dz);
        const min = c.r + PLAYER_RADIUS;
        if (d < min && d > 0.0001) {
          p.x = c.x + (dx / d) * min;
          p.z = c.z + (dz / d) * min;
        }
      }
      player.update(dt, move);
      updateFollowCamera(camera, p, dt);
      prompts.update(camera, p);
      requestAnimationFrame(tick);
    };
    tick();

    reportWorldStats(renderer, [lastPhase]);
    setInterval(() => reportWorldStats(renderer, [lastPhase]), 3000);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    setRiskSection('WORLD TEST: town scene', [
      `RESULT: FAIL — ${msg.slice(0, 200)}`,
    ]);
  }
}
