import * as THREE from 'three';
import type { WorldRefs } from '../world/scene';
import { headTopWorldY, tagWorldH } from '../billboard';
import { AIRLOCK_BEARINGS, ROAD_W, SPOKE_BEARINGS, type Building } from '../world/town';

// Interaction prompts (permanent game code).
// Nearest prompt in range wins: a c7-prompt bubble floats over the building
// (projected to screen) and a round GO button appears bottom-right.
// Tapping either fires onAction with the building (jobs engine, Monday M2).

export interface PromptHandle {
  update: (camera: THREE.Camera, playerPos: THREE.Vector3, dt?: number) => void;
  dispose: () => void;
}

/** Prompt bubble content: location line, task line, coloured difficulty. */
export interface PromptLines {
  loc: string;
  task: string;
  diff: 'Easy' | 'Medium' | 'Hard';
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
 * Road test (pure): ring roads, spokes, south stub and airlock stubs.
 * Bearings follow polar(): 0 = north (−z), 90 = east (+x).
 */
export function onRoad(x: number, z: number): boolean {
  const r = Math.hypot(x, z);
  // Ring bands (road paint ± half a player).
  if (r >= 46 && r <= 54) return true;
  if (r >= 82 && r <= 90) return true;
  const bearing = ((Math.atan2(x, -z) * 180) / Math.PI + 360) % 360;
  const halfSpoke = ROAD_W / 2 + 0.5;
  for (const b of SPOKE_BEARINGS) {
    let d = Math.abs(bearing - b) % 360;
    if (d > 180) d = 360 - d;
    const rad = (d * Math.PI) / 180;
    if (Math.abs(r * Math.sin(rad)) > halfSpoke) continue;
    const along = r * Math.cos(rad);
    const maxR = b === 180 ? 92.5 : 83;
    if (along >= 17.5 && along <= maxR) return true;
  }
  const halfStub = 3 + 0.5;
  for (const b of AIRLOCK_BEARINGS) {
    let d = Math.abs(bearing - b) % 360;
    if (d > 180) d = 360 - d;
    const rad = (d * Math.PI) / 180;
    if (Math.abs(r * Math.sin(rad)) > halfStub) continue;
    const along = r * Math.cos(rad);
    if (along >= 88.5 && along <= 101.5) return true;
  }
  return false;
}

/**
 * Any-side pick, pure and unit-tested: distance to the footprint edge
 * (bounding circle), scatter spots on their own, nearest edge wins.
 * Triggers only within 2.5 m of an edge (or inside it), and never while
 * the player stands on a road. Returns the spot index, or -1 when
 * nothing is in range.
 */
export function pickPromptIndex(spots: PromptSpot[], px: number, pz: number): number {
  if (onRoad(px, pz)) return -1;
  let best = -1;
  let bestEdge = Infinity;
  for (let i = 0; i < spots.length; i++) {
    const s = spots[i];
    if (!s) continue;
    const R = Math.min(s.radius, 2.5);
    let edge = Math.hypot(px - s.bx, pz - s.bz) - s.footR;
    for (const f of s.farSpots) {
      const fe = Math.hypot(px - f.x, pz - f.z) - f.r;
      if (fe < edge) edge = fe;
    }
    if (edge >= R || edge >= bestEdge) continue;
    bestEdge = edge;
    best = i;
  }
  return best;
}

const DIFF_BG: Record<PromptLines['diff'], string> = {
  Easy: '#1FB5A8',
  Medium: '#FFC93C',
  Hard: '#FF7A59',
};

/** Coloured difficulty pill (ink text on all three for contrast). */
function diffPill(diff: PromptLines['diff']): HTMLElement {
  const s = document.createElement('span');
  s.className = 'c7-diff';
  s.textContent = diff;
  s.style.background = DIFF_BG[diff];
  return s;
}

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();

export function setupPrompts(
  refs: WorldRefs,
  onAction: (building: Building) => void,
  getPrompt?: (building: Building) => PromptLines | null
): PromptHandle {
  const bubble = document.createElement('div');
  bubble.className = 'c7 c7-prompt';
  bubble.style.position = 'fixed';
  bubble.style.zIndex = '10';
  bubble.style.display = 'none';
  bubble.style.transform = 'translate(-50%, -100%)';
  bubble.style.pointerEvents = 'auto';
  bubble.style.cursor = 'pointer';
  bubble.innerHTML =
    `<span class="c7-prompt__text"><span data-loc class="c7-prompt__loc"></span>` +
    `<span data-task class="c7-prompt__task"></span><span data-go class="c7-go-chip"></span></span>`;
  const locEl = bubble.querySelector('[data-loc]');
  const taskEl = bubble.querySelector('[data-task]');
  const goEl = bubble.querySelector('[data-go]');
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
  // Phone dock: on coarse pointers / portrait screens the floating bubble
  // ends up under the HUD, so it docks as a bottom-centre card above the
  // GO button instead. Same content and style, zero projection.
  let docked =
    window.matchMedia('(pointer: coarse)').matches ||
    window.innerHeight > window.innerWidth;
  const onResize = (): void => {
    docked =
      window.matchMedia('(pointer: coarse)').matches ||
      window.innerHeight > window.innerWidth;
    goLabel = window.matchMedia('(pointer: fine)').matches ? 'E / Space' : 'GO';
    measureHud();
  };
  window.addEventListener('resize', onResize);
  // Desktop HUD clearance: the floating bubble never slides under the
  // top HUD (its bottom + 8 px). Measured live, cached on resize.
  let hudBottom = 76;
  const measureHud = (): void => {
    const hud = document.getElementById('c7-board-hud');
    if (hud) hudBottom = hud.getBoundingClientRect().bottom;
  };
  measureHud();
  // Action chip label follows the pointer: touch gets GO, fine-pointer
  // desktops get the keyboard hint. Part of the render key (widths differ).
  let goLabel = window.matchMedia('(pointer: fine)').matches ? 'E / Space' : 'GO';
  // Render cache: the bubble's DOM (and measured size) only changes when
  // the target building or its assignment does — never per frame, so the
  // shape can never rewraps while the player walks closer. Position alone
  // follows, smoothed toward the projection.
  let renderedKey = '';
  let bw = 200;
  let bh = 60;
  let sx = 0;
  let sy = 0;
  let placed = false;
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

  const update = (
    camera: THREE.Camera,
    playerPos: THREE.Vector3,
    dt = 1 / 60
  ): void => {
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
      // Card hidden (walked away): re-arm GO for the next approach and
      // drop the render cache so the next prompt measures fresh.
      firedFor = -2;
      renderedKey = '';
      placed = false;
      return;
    }
    const p = refs.prompts[current];
    if (!p) return;
    const lines = getPrompt?.(p.building) ?? null;
    const loc = lines?.loc ?? p.building.name;
    const key = `${p.building.id}|${loc}|${lines?.task ?? ''}|${lines?.diff ?? ''}|${goLabel}`;
    if (key !== renderedKey) {
      renderedKey = key;
      if (locEl) locEl.textContent = loc;
      if (taskEl) {
        taskEl.innerHTML = '';
        if (lines) {
          taskEl.append(
            document.createTextNode(lines.task + ' '),
            diffPill(lines.diff)
          );
        }
      }
      if (goEl) goEl.textContent = goLabel;
      // Measure once, right after the render while shown: per-frame
      // measuring is what let the shape breathe while walking.
      bubble.style.display = 'inline-flex';
      bw = bubble.offsetWidth || 200;
      bh = bubble.offsetHeight || 60;
      placed = false;
    }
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
    } else if (docked) {
      // Phone card: no projection, no per-frame measuring — the class
      // pins it above the GO/joystick row with the same content.
      // Fixed width inline (beats every stylesheet): long names wrap
      // instead of escaping the card.
      bubble.classList.add('is-docked');
      bubble.style.transform = '';
      bubble.style.left = '';
      bubble.style.top = '';
      bubble.style.width = 'min(92vw, 340px)';
      bubble.style.display = 'inline-flex';
      placed = false;
    } else {
      bubble.classList.remove('is-docked');
      bubble.style.width = '';
      bubble.style.transform = 'translate(-50%, -100%)';
      bubble.style.display = 'inline-flex';
      // Clamp the cached box fully on-screen: below the HUD
      // (its bottom + 8 px), 12 px everywhere else. Only the position
      // moves per frame, never the shape.
      const topMargin = hudBottom + 8;
      const rawX = (_v.x * 0.5 + 0.5) * window.innerWidth;
      const rawY = (-_v.y * 0.5 + 0.5) * window.innerHeight - 12;
      const x = Math.min(Math.max(rawX, bw / 2 + 12), window.innerWidth - bw / 2 - 12);
      let y = Math.min(Math.max(rawY, topMargin + bh), window.innerHeight - 12);
      // Never cover the player's name tag: if the bubble's box would
      // contain the tag point, lift its bottom edge above the tag.
      const tdist = camera.position.distanceTo(playerPos);
      const theadY = playerPos.y + headTopWorldY();
      _v2.set(playerPos.x, theadY, playerPos.z).project(camera);
      if (_v2.z < 1) {
        const thy = (-_v2.y * 0.5 + 0.5) * window.innerHeight;
        _v2.set(playerPos.x, theadY + tagWorldH(tdist), playerPos.z).project(camera);
        const tagTopY =
          thy - Math.max(8, Math.abs((-_v2.y * 0.5 + 0.5) * window.innerHeight - thy)) - 6;
        if (tagTopY > y - bh && tagTopY < y + 8) y = tagTopY - 8;
      }
      y = Math.min(Math.max(y, 8), window.innerHeight - 8);
      if (!placed) {
        sx = x;
        sy = y;
        placed = true;
      } else {
        const f = Math.min(1, dt * 12);
        sx += (x - sx) * f;
        sy += (y - sy) * f;
      }
      bubble.style.left = `${sx.toFixed(0)}px`;
      bubble.style.top = `${sy.toFixed(0)}px`;
    }
    goBtn.style.display = 'inline-flex';
  };

  return {
    update,
    dispose: () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onResize);
      bubble.remove();
      goBtn.remove();
    },
  };
}
