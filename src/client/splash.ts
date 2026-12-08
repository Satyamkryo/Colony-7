// Colony 7 feed splash (inline in the Reddit feed: NO three.js here).
// Wordmark + drifting Mars + tagline, a live colony status line, and the
// Enter button. If /api/colony fails the status simply stays hidden.
//
// Webfonts load after first paint via fonts.ts (never a render-blocking
// @import): splash text renders in system fallback until they arrive.
import { requestExpandedMode } from '@devvit/web/client';
import type { ColonyResponse, SystemId } from '../shared/colony';
import { icon, type IconName } from './ui/icons';
import { loadAppFonts } from './fonts';

loadAppFonts();

const NAMES: Record<SystemId, { name: string; icon: IconName }> = {
  power: { name: 'Power', icon: 'power' },
  oxygen: { name: 'Oxygen', icon: 'oxygen' },
  life: { name: 'Life support', icon: 'life' },
  network: { name: 'Network', icon: 'network' },
};

const SEV_RANK = { critical: 3, major: 2, minor: 1, none: 0 } as const;

const cap = (s: string): string => s.slice(0, 1).toUpperCase() + s.slice(1);

async function showStatus(el: HTMLElement): Promise<void> {
  try {
    const res = await fetch('/api/colony');
    if (!res.ok) return;
    const data = (await res.json()) as ColonyResponse;
    if (data.type !== 'colony') return;
    const snap = data.colony;
    const ids = Object.keys(snap.systems) as SystemId[];
    // Most important fact wins: active fault > storm forecast > lowest system.
    const faults = ids.filter((id) => snap.systems[id]?.fault !== 'none');
    faults.sort(
      (a, b) =>
        (SEV_RANK[snap.systems[b]?.fault ?? 'none'] ?? 0) -
        (SEV_RANK[snap.systems[a]?.fault ?? 'none'] ?? 0)
    );
    const worst = faults[0];
    if (worst) {
      const s = snap.systems[worst];
      if (!s) return;
      const meta = NAMES[worst];
      el.innerHTML =
        `${icon(meta.icon, 22)}<span>${meta.name} ${Math.round(s.computed)}% · ` +
        `${cap(s.fault)} fault</span>`;
    } else if (snap.forecast.severity) {
      el.innerHTML =
        `${icon('storm', 22)}<span>${cap(snap.forecast.severity)} storm incoming</span>`;
    } else {
      let low: SystemId = ids[0] ?? 'power';
      for (const id of ids) {
        if ((snap.systems[id]?.computed ?? 100) < (snap.systems[low]?.computed ?? 100)) {
          low = id;
        }
      }
      const s = snap.systems[low];
      if (!s) return;
      const meta = NAMES[low];
      el.innerHTML =
        `${icon(meta.icon, 22)}<span>${meta.name} ${Math.round(s.computed)}%</span>`;
    }
    el.hidden = false;
  } catch {
    // Never show an error on the splash: the line stays hidden.
  }
}

const enterButton = document.getElementById('enter-button');
enterButton?.addEventListener('click', (e) => {
  requestExpandedMode(e, 'game');
});

const statusEl = document.getElementById('status');
if (statusEl) void showStatus(statusEl);
