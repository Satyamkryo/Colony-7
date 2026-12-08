// Monday M4: Viewing Deck panorama + rocket cutscene (permanent game code).
// GO at the deck opens the panorama; if a rocket landed recently the
// cutscene plays instead: CSS rocket climb + rumble + Vela line.

import type { ColonySnapshot } from '../../shared/colony';

function modal(): { root: HTMLElement; close: () => void } {
  const overlay = document.createElement('div');
  overlay.className = 'c7';
  overlay.style.cssText =
    'position:fixed;inset:0;z-index:50;display:grid;place-items:center;' +
    'background:rgba(12,22,38,0.55);padding:16px;';
  const panel = document.createElement('div');
  panel.className = 'c7 c7-panel';
  panel.style.cssText = 'width:360px;max-width:94vw;text-align:center;';
  overlay.appendChild(panel);
  document.body.appendChild(overlay);
  return { root: panel, close: () => overlay.remove() };
}

export async function openDeck(
  say: (text: string) => void,
  boom: () => void
): Promise<void> {
  const { root, close } = modal();
  let crates = 0;
  try {
    const res = await fetch('/api/colony');
    if (res.ok) {
      const data = (await res.json()) as {
        type: string;
        colony?: ColonySnapshot;
      };
      const snap = data.type === 'colony' ? data.colony : undefined;
      crates = snap?.crates ?? 0;
      const recent =
        snap?.latestEvent?.includes('Rocket landed') === true;
      if (recent) {
        playCutscene(root, close, say, boom, crates);
        return;
      }
    }
  } catch {
    // Offline: panorama only.
  }
  root.innerHTML =
    `<h2 class="c7-panel__title" style="justify-content:center">Viewing Deck</h2>` +
    `<p style="font-size:15px">Rust to the horizon. The dome holds, the reactors hum, ` +
    `and somewhere out there your crates are gathering dust.</p>` +
    `<p class="c7-muted">Crates at the bay: <b>${crates}</b></p>`;
  const b = document.createElement('button');
  b.className = 'c7 c7-btn';
  b.style.width = '100%';
  b.textContent = 'Back inside';
  b.addEventListener('click', close);
  root.appendChild(b);
}

function playCutscene(
  root: HTMLElement,
  close: () => void,
  say: (text: string) => void,
  boom: () => void,
  crates: number
): void {
  root.innerHTML =
    `<h2 class="c7-panel__title" style="justify-content:center">Incoming!</h2>` +
    `<div data-sky style="position:relative;height:180px;background:linear-gradient(#1e2a3a,#e2725b);` +
    `border:3px solid var(--ink-900);border-radius:12px;overflow:hidden;margin-bottom:12px">` +
    `<div data-rocket style="position:absolute;left:50%;bottom:8px;font-size:44px;` +
    `transform:translateX(-50%);transition:bottom 2.2s ease-in">🚀</div></div>` +
    `<p style="font-size:15px">A lander drops through the dust with <b>${crates} crates</b>. ` +
    `The whole dome feels the thump.</p>`;
  const rocket = root.querySelector('[data-rocket]') as HTMLElement;
  requestAnimationFrame(() => {
    if (rocket) rocket.style.bottom = '130px';
  });
  boom();
  const b = document.createElement('button');
  b.className = 'c7 c7-btn';
  b.style.width = '100%';
  b.textContent = 'Unload the crates';
  b.addEventListener('click', () => {
    close();
    say('Rocket down, crates stacked. Delivery jobs are waiting at the Cargo Bay.');
  });
  root.appendChild(b);
}
