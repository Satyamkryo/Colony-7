import type { ColonyResponse, ColonySnapshot, SystemId } from '../../shared/colony';
import type { TaskAssignment } from '../../shared/jobs';
import { EPOCH_MS, SOL_LENGTH_MS } from '../../shared/time';
import { icon, iconSpan, type IconName } from './icons';

// Town Board (permanent game code).
// HUD top bar (credits pill + board toggle) plus the board sheet itself:
// system bars, forecast, crew, latest report. Polls /api/colony
// every 10 s; the sheet renders on open and on each poll while open.

const SYS_META: { id: SystemId; name: string; icon: IconName }[] = [
  { id: 'power', name: 'Power grid', icon: 'power' },
  { id: 'oxygen', name: 'Oxygen', icon: 'oxygen' },
  { id: 'life', name: 'Life support', icon: 'life' },
  { id: 'network', name: 'Network', icon: 'network' },
];

function fmtSol(now: number): string {
  const sol = Math.floor((now - EPOCH_MS) / SOL_LENGTH_MS) + 1;
  const mins = Math.floor((((now - EPOCH_MS) / SOL_LENGTH_MS) % 1 + 1) % 1 * 24 * 60);
  const hh = String(Math.floor(mins / 60)).padStart(2, '0');
  const mm = String(mins % 60).padStart(2, '0');
  return `Sol ${sol} · ${hh}:${mm}`;
}

export interface BoardHandle {
  dispose: () => void;
  /**
   * Roll the coin pill from its current number to `to` over ~0.8 s
   * (ease-out) with a floating +NN and a coin sound. Called the moment a
   * job reward lands — no waiting for the next poll.
   */
  pulseCredits: (to: number, net: number, sfx: () => void) => void;
  /** Latest server task assignments (locationId → task), {} until first poll. */
  getTasks: () => Record<string, TaskAssignment>;
}

/** One-time DNA scrollbar for the sheet (native scrollbars aren't themed). */
let scrollCssOn = false;
function ensureScrollCss(): void {
  if (scrollCssOn) return;
  scrollCssOn = true;
  const st = document.createElement('style');
  st.textContent =
    '#c7-board-sheet{scrollbar-width:thin;scrollbar-color:var(--cream-300) var(--navy-950)}' +
    '#c7-board-sheet::-webkit-scrollbar{width:10px}' +
    '#c7-board-sheet::-webkit-scrollbar-track{background:var(--navy-950);border-radius:6px}' +
    '#c7-board-sheet::-webkit-scrollbar-thumb{background:var(--cream-300);border-radius:6px;' +
    'border:2px solid var(--navy-950)}';
  document.head.appendChild(st);
}

export function setupBoard(credits: () => number): BoardHandle {
  ensureScrollCss();
  const hud = document.createElement('div');
  hud.className = 'c7 c7-hud';
  hud.id = 'c7-board-hud';
  hud.style.cssText =
    'position:fixed;z-index:40;' +
    'top:max(8px, env(safe-area-inset-top, 0px));' +
    'left:max(8px, env(safe-area-inset-left, 0px));' +
    'right:max(8px, env(safe-area-inset-right, 0px));';
  const pill = document.createElement('div');
  pill.className = 'c7-hud__pill';
  // Compact per-system chips (icon + %, no labels) share the top row.
  const chips = document.createElement('div');
  chips.className = 'c7-hud__sysrow';
  const spacer = document.createElement('div');
  spacer.className = 'c7-hud__spacer';
  const toggle = document.createElement('button');
  toggle.className = 'c7 c7-hud__btn';
  toggle.innerHTML = iconSpan('board', 28);
  toggle.setAttribute('aria-label', 'Town Board');
  hud.append(pill, chips, spacer, toggle);
  document.body.appendChild(hud);

  const sheet = document.createElement('div');
  sheet.className = 'c7 c7-panel c7-panel--hud';
  sheet.id = 'c7-board-sheet';
  // Floating DNA card: centered, capped width/height, scrolls inside.
  // Without this the panel is a full-width static block (stretched card).
  sheet.style.cssText =
    'position:fixed;left:50%;transform:translateX(-50%);z-index:40;' +
    'top:max(76px, calc(env(safe-area-inset-top, 0px) + 68px));' +
    'width:min(420px,92vw);max-height:66vh;overflow:auto;display:none;';
  document.body.appendChild(sheet);

  let open = false;
  let snap: ColonySnapshot | null = null;
  // Count-up override: while a reward roll is animating, the pill shows
  // the tweened value instead of the wallet. Cleared when the roll ends.
  let displayCredits: number | null = null;

  const render = (): void => {
    const shown = displayCredits ?? credits();
    pill.innerHTML =
      iconSpan('credits', 28) + `<span class="c7-num">${shown}</span>`;
    chips.innerHTML = SYS_META.map(({ id, icon: ic }) => {
      const s = snap?.systems[id];
      const v = s ? Math.round(s.computed) : null;
      const cls = v === null ? '' : v < 25 ? 'is-critical' : v < 60 ? 'is-low' : '';
      return (
        `<span class="c7-hud__sys">${icon(ic, 20)}` +
        `<b class="${cls}">${v === null ? '–' : v}</b></span>`
      );
    }).join('');
    if (!open) return;
    if (!snap) {
      sheet.innerHTML = `<h2 class="c7-panel__title">Town Board</h2><p class="c7-muted">loading…</p>`;
      return;
    }
    const bars = `<div style="display:grid;gap:12px;margin:8px 0">` + SYS_META.map(({ id, name, icon }) => {
      const s = snap?.systems[id];
      if (!s) return '';
      const v = Math.round(s.computed);
      const fill = v < 25 ? 'is-critical' : v < 60 ? 'is-low' : '';
      const chip =
        s.fault === 'none'
          ? `<span class="c7-chip c7-chip--ok">ok</span>`
          : `<span class="c7-chip c7-chip--${s.fault}">${s.fault}</span>`;
      return `<div class="c7-sysbar"><div class="c7-sysbar__name">${iconSpan(icon, 24)}<span>${name}</span></div>${chip}<div class="c7-sysbar__track"><div class="c7-sysbar__fill ${fill}" style="width:${v}%"></div></div><div class="c7-sysbar__value">${v}</div></div>`;
    }).join('') + `</div>`;
    const fc = snap.forecast.severity
      ? `${iconSpan('storm', 24)} ${snap.forecast.severity} storm incoming`
      : 'calm skies — no storm on the scope';
    const crew = snap.crew
      ? `${iconSpan('star', 24)} Yesterday: ${snap.crew.username} (${snap.crew.repairs} repairs)`
      : 'no crew yet — be the first';
    const crewTop =
      snap.crewTop.length > 0
        ? `<div class="c7-result__rows" style="margin:8px 0;color:var(--ink-900)">` +
          snap.crewTop
            .map(
              (r, i) =>
                `<div class="c7-result__row"><span>${i === 0 ? iconSpan('star', 22) : `${i + 1}.`} ${r.username}</span>` +
                `<span class="c7-num">${r.repairs}</span></div>`
            )
            .join('') +
          `</div>`
        : '';
    sheet.innerHTML =
      `<h2 class="c7-panel__title">Town Board</h2>` +
      `<p class="c7-muted">${fmtSol(snap.now)}</p>` +
      bars +
      `<p>${fc}</p>` +
      `<p>${crew}</p>` +
      crewTop +
      `<p class="c7-muted">${snap.latestEvent ?? 'All quiet on Sol 1.'}</p>`;
  };

  toggle.addEventListener('click', () => {
    open = !open;
    sheet.style.display = open ? 'block' : 'none';
    render();
  });

  let stopped = false;
  const poll = async (): Promise<void> => {
    try {
      const res = await fetch('/api/colony');
      if (res.ok) {
        const data = (await res.json()) as ColonyResponse;
        if (data.type === 'colony') snap = data.colony;
      }
    } catch {
      // Offline mode: keep the last snapshot.
    }
    render();
    if (!stopped) setTimeout(() => void poll(), 10000);
  };
  void poll();

  return {
    dispose: () => {
      stopped = true;
      hud.remove();
      sheet.remove();
    },
    getTasks: (): Record<string, TaskAssignment> => snap?.tasks ?? {},
    pulseCredits: (to: number, net: number, sfx: () => void) => {
    const from = displayCredits ?? credits();
    if (net <= 0 || to === from) {
      displayCredits = null;
      render();
      return;
    }
    sfx();
    const fl = document.createElement('span');
    fl.className = 'c7-hud__gain';
    fl.textContent = `+${net}`;
    hud.appendChild(fl);
    window.setTimeout(() => fl.remove(), 1200);
    const t0 = performance.now();
    const step = (now: number): void => {
      const t = Math.min(1, (now - t0) / 800);
      const e = 1 - Math.pow(1 - t, 3);
      displayCredits = Math.round(from + (to - from) * e);
      render();
      if (t < 1) requestAnimationFrame(step);
      else {
        displayCredits = null;
        render();
      }
    };
    requestAnimationFrame(step);
    },
  };
}
