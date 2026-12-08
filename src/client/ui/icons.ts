// Game icons (permanent game code): the design-system SVGs inlined so the
// HUD looks identical on every phone and PC (emoji render per-OS).
// Source of truth stays design-system/icons/*.svg — mirror changes here.

function svg(inner: string, size: number): string {
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" ` +
    `width="${size}" height="${size}">${inner}</svg>`
  );
}

const BODIES: Record<string, string> = {
  credits:
    `<circle cx="24" cy="24" r="19" fill="#ffc93c" stroke="#1e2a3a" stroke-width="3"/>` +
    `<circle cx="24" cy="24" r="12" fill="#ffe38a" stroke="#d99a12" stroke-width="3"/>` +
    `<path d="M24 16 L30 24 L24 32 L18 24 Z" fill="#d99a12"/>`,
  power:
    `<path d="M27 4 L10 27 H22 L19 44 L38 19 H26 Z" fill="#ffc93c" stroke="#1e2a3a" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>` +
    `<path d="M24 10 L15 23" stroke="#fff3c4" stroke-width="3" stroke-linecap="round"/>`,
  oxygen:
    `<circle cx="21" cy="27" r="15" fill="#5fc9f3" stroke="#1e2a3a" stroke-width="3"/>` +
    `<circle cx="38" cy="12" r="6" fill="#5fc9f3" stroke="#1e2a3a" stroke-width="3"/>` +
    `<circle cx="36" cy="30" r="3.5" fill="#5fc9f3" stroke="#1e2a3a" stroke-width="3"/>` +
    `<path d="M13 22 a9 9 0 0 1 7 -6" fill="none" stroke="#e6f8ff" stroke-width="3" stroke-linecap="round"/>`,
  life:
    `<path d="M24 42 C10 32 4 24 4 16 a10 10 0 0 1 20 -3 a10 10 0 0 1 20 3 c0 8 -6 16 -20 26 Z" fill="#ff6f91" stroke="#1e2a3a" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>` +
    `<path d="M9 23 H17 L20 17 L25 29 L28 23 H39" fill="none" stroke="#fff" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>`,
  network:
    `<rect x="5" y="30" width="9" height="13" rx="3" fill="#a78bfa" stroke="#1e2a3a" stroke-width="3"/>` +
    `<rect x="19.5" y="20" width="9" height="23" rx="3" fill="#a78bfa" stroke="#1e2a3a" stroke-width="3"/>` +
    `<rect x="34" y="8" width="9" height="35" rx="3" fill="#a78bfa" stroke="#1e2a3a" stroke-width="3"/>`,
  storm:
    `<path d="M24 3 V9 M24 39 V45 M3 24 H9 M39 24 H45 M9 9 L13 13 M35 35 L39 39 M39 9 L35 13 M9 39 L13 35" stroke="#1e2a3a" stroke-width="3" stroke-linecap="round"/>` +
    `<circle cx="24" cy="24" r="12" fill="#ff7a59" stroke="#1e2a3a" stroke-width="3"/>` +
    `<path d="M26 15 L20 25 H26 L22 33" fill="none" stroke="#ffc93c" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>`,
  streak:
    `<path d="M24 44 C13 44 8 36 9 28 C10 20 17 17 17 8 C24 12 27 17 27 22 C30 19 31 16 31 13 C37 18 40 24 39 31 C38 39 32 44 24 44 Z" fill="#ff7a59" stroke="#1e2a3a" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>` +
    `<path d="M24 39 C19 39 17 35 18 31 C19 27 23 26 24 21 C28 25 31 28 30 33 C29 37 27 39 24 39 Z" fill="#ffc93c"/>`,
  repair:
    `<path d="M30 6 a10 10 0 0 0 -9 13 L6 34 a5 5 0 0 0 8 8 L29 27 a10 10 0 0 0 13 -9 L36 22 L30 21 L26 15 L30 6 Z" fill="#c9d4e8" stroke="#1e2a3a" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>` +
    `<circle cx="10" cy="38" r="2.2" fill="#1e2a3a"/>`,
  robot:
    `<path d="M24 5 V11" stroke="#1e2a3a" stroke-width="3" stroke-linecap="round"/>` +
    `<circle cx="24" cy="5" r="3" fill="#ff7a59" stroke="#1e2a3a" stroke-width="3"/>` +
    `<rect x="7" y="11" width="34" height="27" rx="9" fill="#1fb5a8" stroke="#1e2a3a" stroke-width="3"/>` +
    `<circle cx="17" cy="24" r="4.5" fill="#1e2a3a"/><circle cx="31" cy="24" r="4.5" fill="#1e2a3a"/>` +
    `<circle cx="18.5" cy="22.5" r="1.5" fill="#fff"/><circle cx="32.5" cy="22.5" r="1.5" fill="#fff"/>` +
    `<path d="M19 32 H29" stroke="#1e2a3a" stroke-width="3" stroke-linecap="round"/>` +
    `<path d="M7 22 H3 M41 22 H45" stroke="#1e2a3a" stroke-width="3" stroke-linecap="round"/>`,
  sound:
    `<path d="M6 18 H14 L24 9 V39 L14 30 H6 Z" fill="#1fb5a8" stroke="#1e2a3a" stroke-width="3" stroke-linejoin="round"/>` +
    `<path d="M31 17 C34 21 34 27 31 31 M37 11 C43 18 43 30 37 37" fill="none" stroke="#1e2a3a" stroke-width="3" stroke-linecap="round"/>`,
  star:
    `<path d="M24 4 L29.6 16.6 L43 18 L32.8 27.2 L35.8 40.6 L24 33.6 L12.2 40.6 L15.2 27.2 L5 18 L18.4 16.6 Z" fill="#ffc93c" stroke="#1e2a3a" stroke-width="3" stroke-linejoin="round"/>` +
    `<path d="M17 21 L20 20" stroke="#fff3c4" stroke-width="3" stroke-linecap="round"/>`,
  // No board icon ships with the set: plain DNA list glyph, ink strokes.
  board:
    `<rect x="8" y="8" width="32" height="32" rx="7" fill="#152238" stroke="#1e2a3a" stroke-width="3"/>` +
    `<path d="M15 18 H33 M15 24 H33 M15 30 H26" stroke="#f4f7ff" stroke-width="3" stroke-linecap="round"/>`,
  // Mirrors of design-system/icons/comments.svg and emote.svg.
  comments:
    `<path d="M10 7 H38 a6 6 0 0 1 6 6 V29 a6 6 0 0 1 -6 6 H22 L12 43 V35 H10 a6 6 0 0 1 -6 -6 V13 a6 6 0 0 1 6 -6 Z" fill="#fff8ec" stroke="#1e2a3a" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>` +
    `<circle cx="15" cy="21" r="3" fill="#1e2a3a"/><circle cx="24" cy="21" r="3" fill="#1e2a3a"/><circle cx="33" cy="21" r="3" fill="#1e2a3a"/>`,
  emote:
    `<circle cx="24" cy="24" r="19" fill="#ffc93c" stroke="#1e2a3a" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>` +
    `<circle cx="17.5" cy="20" r="3" fill="#1e2a3a"/><circle cx="30.5" cy="20" r="3" fill="#1e2a3a"/>` +
    `<path d="M15 28 C18 34 30 34 33 28" fill="none" stroke="#1e2a3a" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>`,
  // Gear (settings): light-on-navy like the other HUD icons — 8 chunky
  // teeth, steel ring, teal hub. Same 48-grid recipe.
  gear:
    `<path d="M36 24 H42 M24 36 V42 M12 24 H6 M24 12 V6 M32.5 15.5 L36.7 11.3 M32.5 32.5 L36.7 36.7 M15.5 32.5 L11.3 36.7 M15.5 15.5 L11.3 11.3" stroke="#e8e6df" stroke-width="5" stroke-linecap="round" fill="none"/>` +
    `<circle cx="24" cy="24" r="12" fill="none" stroke="#e8e6df" stroke-width="4"/>` +
    `<circle cx="24" cy="24" r="5" fill="#1fb5a8" stroke="#1e2a3a" stroke-width="2.5"/>`,
  // Gear, dark-on-cream variant for cream buttons (title row). Same geometry.
  gearDark:
    `<path d="M36 24 H42 M24 36 V42 M12 24 H6 M24 12 V6 M32.5 15.5 L36.7 11.3 M32.5 32.5 L36.7 36.7 M15.5 32.5 L11.3 36.7 M15.5 15.5 L11.3 11.3" stroke="#1e2a3a" stroke-width="5" stroke-linecap="round" fill="none"/>` +
    `<circle cx="24" cy="24" r="12" fill="none" stroke="#1e2a3a" stroke-width="4"/>` +
    `<circle cx="24" cy="24" r="5" fill="#1fb5a8" stroke="#1e2a3a" stroke-width="2.5"/>`,
};

export type IconName =
  | 'credits'
  | 'power'
  | 'oxygen'
  | 'life'
  | 'network'
  | 'storm'
  | 'streak'
  | 'repair'
  | 'robot'
  | 'sound'
  | 'star'
  | 'board'
  | 'comments'
  | 'emote'
  | 'gear'
  | 'gearDark';

export function icon(name: IconName, size = 28): string {
  return svg(BODIES[name] ?? '', size);
}

/** Inline-flex span wrapper so icons align with neighbouring text. */
export function iconSpan(name: IconName, size = 28): string {
  return `<span style="display:inline-flex;vertical-align:middle">${icon(name, size)}</span>`;
}

/** Shared 18 px cross (stroke 3, round caps) for the one ✕ button. */
export const X_SVG =
  `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" ` +
  `stroke="currentColor" stroke-width="3" stroke-linecap="round">` +
  `<path d="M6 6 L18 18 M18 6 L6 18"/></svg>`;

/** Shared close-button HTML: round 44 px cream ✕, aria-labelled. */
export function xBtnHtml(label: string, extraAttrs = ''): string {
  const safe = label.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
  return (
    `<button type="button" class="c7 c7-xbtn"${extraAttrs ? ' ' + extraAttrs : ''} ` +
    `aria-label="${safe}">${X_SVG}</button>`
  );
}
