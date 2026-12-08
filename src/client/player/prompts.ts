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

/** Pure trigger geometry for one prompt: footprint centre + ring. */
export interface PromptSpot {
  bx: number;
  bz: number;
  footR: number;
  radius: number;
  farSpots: { x: number; z: number; r: number }[];
}

/**
 * Any-side pick, pure and unit-tested: distance to the footprint edge
 * (bounding circle), scatter spots on their own, nearest edge wins.
 * Returns the spot index, or -1 when nothing is in range.
 */
export function pickPromptIndex(spots: PromptSpot[], px: number, pz: number): number {
  let best = -1;
  let bestEdge = Infinity;
  for (let i = 0; i < spots.length; i++) {
    const s = spots[i];
    if (!s) continue;
    let edge = Math.hypot(px - s.bx, pz - s.bz) - s.footR;
    for (const f of s.farSpots) {
      const fe = Math.hypot(px - f.x, pz - f.z) - f.r;
      if (fe < edge) edge = fe;
    }
    if (edge >= s.radius || edge >= bestEdge) continue;
    bestEdge = edge;
    best = i;
  }
  return best;
}

const _v = new THREE.Vector3();

export function setupPrompts(
  refs: WorldRefs,
  onAction: (building: Building) => void,
  getTaskLabel?: (building: Building) => string | null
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
  goBtn.style.right = 'max(20px, env(safe-area-inset-right, 0px))';
  goBtn.style.bottom = 'max(96px, calc(env(safe-area-inset-bottom, 0px) + 76px))';
  goBtn.style.zIndex = '10';
  goBtn.style.display = 'none';
  document.body.appendChild(goBtn);

  let current = -1;
  // One GO per showing: firing disarms until the bubble hides (walk
  // away) or a different prompt takes over. Button, bubble and keyboard
  // all share this gate, so spam-clicking can't stack modals.
  let firedFor = -2;
  const fire = (): void => {
    if (current < 0 || current === firedFor) return;
    firedFor = current;
    const p = refs.prompts[current];
    if (p) onAction(p.building);
  };
  goBtn.addEventListener('click', fire);
  // Tapping the bubble starts the job too (design-system ActionPrompt).
  bubble.addEventListener('click', fire);
  const onKey = (e: KeyboardEvent): void => {
    // Typing in the chat (or any input) must never fire GO.
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    if (e.key === 'e' || e.key === 'E' || e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      fire();
    }
  };
  window.addEventListener('keydown', onKey);

  const update = (camera: THREE.Camera, playerPos: THREE.Vector3): void => {
    // Any-side rule: distance to the footprint edge (bounding circle from
    // collision + adjacent annexes/lawn), not to the door point. Scatter
    // spots (far park trees) trigger on their own. Nearest edge wins, so
    // overlapping locations resolve to the closer one. No front-door cone.
    const spots: PromptSpot[] = refs.prompts.map((p) => ({
      bx: p?.building.pos[0] ?? 0,
      bz: p?.building.pos[1] ?? 0,
      footR: p?.footR ?? 0,
      radius: p?.radius ?? 0,
      farSpots: p?.farSpots ?? [],
    }));
    current = pickPromptIndex(spots, playerPos.x, playerPos.z);
    if (current < 0) {
      bubble.style.display = 'none';
      goBtn.style.display = 'none';
      // Card hidden (walked away): re-arm GO for the next approach.
      firedFor = -2;
      return;
    }
    const p = refs.prompts[current];
    if (!p) return;
    if (nameEl) nameEl.textContent = getTaskLabel?.(p.building) ?? p.building.name;
    // Float over the player's side: footprint edge toward the player at
    // roofline height (big buildings can be off-screen at this zoom).
    // +2.5 m clears the player's name tag, which rides ~2–3 m up.
    const [bx, bz] = p.building.pos;
    let ex = playerPos.x - bx;
    let ez = playerPos.z - bz;
    const el = Math.hypot(ex, ez);
    if (el > 0.001) {
      const k = Math.min(p.footR, el) / el;
      ex *= k;
      ez *= k;
    } else {
      ex = 0;
      ez = 0;
    }
    _v.set(bx + ex, p.y + 2.5, bz + ez).project(camera);
    if (_v.z > 1) {
      bubble.style.display = 'none';
    } else {
      bubble.style.display = 'inline-flex';
      // Phones run narrow viewports: clamp the bubble on-screen so the
      // name never sits where the camera can't show it.
      const rawX = (_v.x * 0.5 + 0.5) * window.innerWidth;
      const rawY = (-_v.y * 0.5 + 0.5) * window.innerHeight - 12;
      const x = Math.min(Math.max(rawX, 90), window.innerWidth - 90);
      const y = Math.min(Math.max(rawY, 90), window.innerHeight - 40);
      bubble.style.left = `${x.toFixed(0)}px`;
      bubble.style.top = `${y.toFixed(0)}px`;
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
