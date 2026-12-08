// Colony 7 boot loader driver — imported FIRST by game.ts, runs the moment
// the bundle evaluates (no inline <script> anywhere: Devvit's webview CSP
// blocks inline scripts, so the old game.html controller never ran and the
// game called window.c7Progress, which was undefined).
//
// Owns every progress update through reportProgress() — nothing in the game
// may crash because the loading UI is missing (all DOM access is null-safe).
// Tips + the 15 s timeout start the moment this module loads.
//
// Also kicks off the after-paint loads: webfonts (fonts.ts) and — via the
// dynamic game-boot import in game.ts — three.js, game.css and the town.
// First paint needs only game.html + the tiny entry chunk.
import { loadAppFonts } from './fonts';

const TIPS = [
  'Tip: harder faults pay more. Obviously.',
  'Tip: top up the grid before a storm hits.',
  'Tip: reboot broken robots before they unionise.',
  'Tip: crates will not carry themselves. Deliver them.',
  'Tip: repair the red stuff first. It is red for a reason.',
  'Tip: come back daily. Mars notices.',
  'Tip: streaks grow. So does the forecast.',
];

const TIMEOUT_MS = 15000;
const MIN_VISIBLE_MS = 600;

const t0 = performance.now();
let target = 0;
let failed = false;
let done = false;

function el(id: string): HTMLElement | null {
  try {
    return document.getElementById(id);
  } catch {
    return null;
  }
}

/** Switch the bar from the CSS-only indeterminate sweep to real progress. */
function goLive(): void {
  try {
    document.getElementById('boot-loader')?.classList.add('c7-boot--live');
  } catch {
    // Loading UI missing: progress stays a safe no-op, never a crash.
  }
}

function paint(): void {
  try {
    const bar = el('boot-bar');
    if (bar) bar.style.width = `${target.toFixed(1)}%`;
    const pct = el('boot-pct');
    if (pct) pct.textContent = `${Math.round(target)}%`;
  } catch {
    // Never throw out of progress updates.
  }
}

function paintLabel(label: string): void {
  try {
    const status = el('boot-status');
    if (status) status.textContent = label;
  } catch {
    // Safe no-op.
  }
}

let tipIdx = 0;
function showTip(): void {
  try {
    const tip = el('boot-tip');
    if (tip) tip.textContent = TIPS[tipIdx % TIPS.length] ?? '';
    tipIdx++;
  } catch {
    // Safe no-op.
  }
}

function failInner(message: string): void {
  if (done || failed) return;
  failed = true;
  window.clearInterval(tipTimer);
  window.clearTimeout(timeoutTimer);
  goLive();
  paintLabel(message);
  try {
    const retry = el('boot-retry');
    if (retry) (retry as HTMLButtonElement).style.display = 'block';
  } catch {
    // Safe no-op.
  }
  console.error(`c7:boot failed — ${message}`);
}

// Tips rotate from the moment the bundle evaluates.
showTip();
const tipTimer = window.setInterval(showTip, 3000);
// Never sit on a black or frozen screen.
const timeoutTimer = window.setTimeout(() => {
  if (!done && !failed) failInner("Couldn't reach the colony");
}, TIMEOUT_MS);

// Retry exists in the static HTML; wire it here (module, not inline).
try {
  el('boot-retry')?.addEventListener('click', () => window.location.reload());
} catch {
  // Safe no-op.
}

// The bundle is running: kill the CSS sweep, start real progress at 0%.
// Webfonts load now (injected <link>, never render-blocking): the loader
// already painted in system fallback and swaps when Fredoka arrives.
loadAppFonts();
goLive();
paint();

/**
 * Single safe progress entry: clamped 0→1, never backwards, never throws.
 * At 1 the loader fades (after the 0.6 s minimum) and removes itself.
 */
export function reportProgress(p01: number, label?: string): void {
  if (done || failed) return;
  try {
    const v = Math.max(0, Math.min(1, p01)) * 100;
    if (v > target) target = v;
    if (label) paintLabel(label);
    paint();
    if (target >= 100) readyLoading();
  } catch (err) {
    console.error('c7:boot progress error', err);
  }
}

/** Town fully built: fade the loading screen into the title. */
export function readyLoading(): void {
  if (done || failed) return;
  done = true;
  window.clearInterval(tipTimer);
  window.clearTimeout(timeoutTimer);
  target = 100;
  paint();
  const wait = Math.max(0, MIN_VISIBLE_MS - (performance.now() - t0));
  window.setTimeout(() => {
    try {
      const loader = el('boot-loader');
      if (loader) loader.classList.add('c7-boot--hidden');
      window.setTimeout(() => {
        try {
          loader?.remove();
        } catch {
          // Safe no-op.
        }
      }, 500);
    } catch (err) {
      console.error('c7:boot ready error', err);
    }
  }, wait);
}

/** Boot failed: show "Couldn't reach the colony" + Retry, log the error. */
export function failLoading(message?: string): void {
  failInner(message || "Couldn't reach the colony");
}
