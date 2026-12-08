import type { ColonyResponse, ColonySnapshot, SystemId } from '../../shared/colony';
import { EPOCH_MS, SOL_LENGTH_MS } from '../../shared/time';

// Town Board (permanent game code).
// HUD top bar (credits pill + board toggle) plus the board sheet itself:
// system bars, forecast, crew, latest report. Polls /api/colony
// every 10 s; the sheet renders on open and on each poll while open.

const SYS_META: { id: SystemId; name: string; icon: string }[] = [
  { id: 'power', name: 'Power grid', icon: '⚡' },
  { id: 'oxygen', name: 'Oxygen', icon: '💨' },
  { id: 'life', name: 'Life support', icon: '❤️' },
  { id: 'network', name: 'Network', icon: '📡' },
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
}

export function setupBoard(credits: () => number): BoardHandle {
  const hud = document.createElement('div');
  hud.className = 'c7 c7-hud';
  hud.id = 'c7-board-hud';
  const pill = document.createElement('div');
  pill.className = 'c7-hud__pill';
  const spacer = document.createElement('div');
  spacer.className = 'c7-hud__spacer';
  const toggle = document.createElement('button');
  toggle.className = 'c7 c7-hud__btn';
  toggle.textContent = '📋';
  toggle.setAttribute('aria-label', 'Town Board');
  hud.append(pill, spacer, toggle);
  document.body.appendChild(hud);

  const sheet = document.createElement('div');
  sheet.className = 'c7 c7-panel c7-panel--hud';
  sheet.id = 'c7-board-sheet';
  sheet.style.display = 'none';
  document.body.appendChild(sheet);

  let open = false;
  let snap: ColonySnapshot | null = null;

  const render = (): void => {
    pill.innerHTML = `<span>🪙</span><span class="c7-num">${credits()}</span>`;
    if (!open) return;
    if (!snap) {
      sheet.innerHTML = `<h2 class="c7-panel__title">Town Board</h2><p class="c7-muted">loading…</p>`;
      return;
    }
    const bars = SYS_META.map(({ id, name, icon }) => {
      const s = snap?.systems[id];
      if (!s) return '';
      const v = Math.round(s.computed);
      const fill = v < 25 ? 'is-critical' : v < 60 ? 'is-low' : '';
      const chip =
        s.fault === 'none'
          ? `<span class="c7-chip c7-chip--ok">ok</span>`
          : `<span class="c7-chip c7-chip--${s.fault}">${s.fault}</span>`;
      return `<div class="c7-sysbar"><div class="c7-sysbar__name"><span>${icon}</span><span>${name}</span></div>${chip}<div class="c7-sysbar__track"><div class="c7-sysbar__fill ${fill}" style="width:${v}%"></div></div><div class="c7-sysbar__value">${v}</div></div>`;
    }).join('');
    const fc = snap.forecast.severity
      ? `🌩 ${snap.forecast.severity} storm incoming`
      : '🌤 no storm on the scope';
    const crew = snap.crew
      ? `🏆 Yesterday: ${snap.crew.username} (${snap.crew.repairs} repairs)`
      : '🏆 no crew yet — be the first';
    const crewTop =
      snap.crewTop.length > 0
        ? `<div class="c7-result__rows" style="margin:8px 0">` +
          snap.crewTop
            .map(
              (r, i) =>
                `<div class="c7-result__row"><span>${i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `${i + 1}.`} ${r.username}</span>` +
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
  };
}
