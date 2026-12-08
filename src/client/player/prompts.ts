import * as THREE from 'three';
import type { WorldRefs } from '../world/scene';
import type { Building } from '../world/town';

// Interaction prompts (permanent game code).
// Nearest prompt in range wins: a c7-prompt bubble floats over the building
// (projected to screen) and a round GO button appears bottom-right.
// Tapping either fires onAction with the building (jobs engine, Monday M2).

export interface PromptHandle {
  update: (camera: THREE.Camera, playerPos: THREE.Vector3) => void;
  dispose: () => void;
}

const _v = new THREE.Vector3();

export function setupPrompts(
  refs: WorldRefs,
  onAction: (building: Building) => void
): PromptHandle {
  const bubble = document.createElement('div');
  bubble.className = 'c7 c7-prompt';
  bubble.style.position = 'fixed';
  bubble.style.zIndex = '10';
  bubble.style.display = 'none';
  bubble.style.transform = 'translate(-50%, -100%)';
  bubble.style.pointerEvents = 'auto';
  bubble.style.cursor = 'pointer';
  bubble.innerHTML = `<span class="c7-prompt__text"><span data-name></span><small>tap GO</small></span>`;
  const nameEl = bubble.querySelector('[data-name]');
  document.body.appendChild(bubble);

  const goBtn = document.createElement('button');
  goBtn.className = 'c7 c7-btn c7-btn--round';
  goBtn.textContent = 'GO';
  goBtn.style.position = 'fixed';
  goBtn.style.right = '20px';
  goBtn.style.bottom = '96px';
  goBtn.style.zIndex = '10';
  goBtn.style.display = 'none';
  document.body.appendChild(goBtn);

  let current = -1;
  const fire = (): void => {
    if (current < 0) return;
    const p = refs.prompts[current];
    if (p) onAction(p.building);
  };
  goBtn.addEventListener('click', fire);
  // Tapping the bubble starts the job too (design-system ActionPrompt).
  bubble.addEventListener('click', fire);
  const onKey = (e: KeyboardEvent): void => {
    if (e.key === 'e' || e.key === 'E' || e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      fire();
    }
  };
  window.addEventListener('keydown', onKey);

  const update = (camera: THREE.Camera, playerPos: THREE.Vector3): void => {
    let best = -1;
    let bestD = Infinity;
    for (let i = 0; i < refs.prompts.length; i++) {
      const p = refs.prompts[i];
      if (!p) continue;
      const d = Math.hypot(playerPos.x - p.x, playerPos.z - p.z);
      if (d < p.radius && d < bestD) {
        bestD = d;
        best = i;
      }
    }
    current = best;
    if (best < 0) {
      bubble.style.display = 'none';
      goBtn.style.display = 'none';
      return;
    }
    const p = refs.prompts[best];
    if (!p) return;
    if (nameEl) nameEl.textContent = p.building.name;
    // Float over the prompt spot (big buildings can be off-screen at this zoom).
    // +2.5 m clears the player's name tag, which rides ~2–3 m up.
    _v.set(p.x, p.y + 2.5, p.z).project(camera);
    if (_v.z > 1) {
      bubble.style.display = 'none';
    } else {
      bubble.style.display = 'inline-flex';
      bubble.style.left = `${((_v.x * 0.5 + 0.5) * window.innerWidth).toFixed(0)}px`;
      bubble.style.top = `${((-_v.y * 0.5 + 0.5) * window.innerHeight - 12).toFixed(0)}px`;
    }
    goBtn.style.display = 'inline-flex';
  };

  return {
    update,
    dispose: () => {
      window.removeEventListener('keydown', onKey);
      bubble.remove();
      goBtn.remove();
    },
  };
}
