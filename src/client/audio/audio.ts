// Monday M4: audio (permanent game code).
// Ambient loop (streamed, low) + tiny Kenney SFX. Starts on first pointer
// contact (autoplay policy); mute persists in localStorage.

export type SfxName = 'tap' | 'good' | 'bad' | 'alarm' | 'rocket';

const FILES: Record<SfxName | 'ambient', string> = {
  ambient: '/audio/ambient.mp3',
  tap: '/audio/tap.ogg',
  good: '/audio/good.ogg',
  bad: '/audio/bad.ogg',
  alarm: '/audio/alarm.ogg',
  rocket: '/audio/rocket.ogg',
};

import { icon } from '../ui/icons';

const MUTE_KEY = 'c7-muted';

export interface AudioApi {
  sfx: (n: SfxName) => void;
  toggle: () => boolean;
  muted: () => boolean;
}

export function setupAudio(): AudioApi {
  let muted = false;
  try {
    muted = window.localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    muted = false;
  }
  const ambient = new Audio(FILES.ambient);
  ambient.loop = true;
  ambient.volume = 0.25;
  let started = false;
  const start = (): void => {
    if (started) return;
    started = true;
    if (!muted) void ambient.play().catch(() => undefined);
  };
  window.addEventListener('pointerdown', start, { once: true });
  window.addEventListener('keydown', start, { once: true });

  const btn = document.createElement('button');
  btn.className = 'c7 c7-hud__btn';
  btn.style.cssText =
    'position:fixed;right:20px;bottom:188px;z-index:10;font-size:22px;' +
    'display:grid;place-items:center;';
  const paint = (): void => {
    btn.innerHTML =
      `<span style="position:relative;display:inline-flex">` +
      icon('sound', 28) +
      (muted
        ? `<span style="position:absolute;left:1px;right:1px;top:50%;height:4px;margin-top:-2px;` +
          `background:var(--fault-critical);border:1px solid var(--ink-900);border-radius:2px;` +
          `transform:rotate(-45deg)"></span>`
        : '') +
      `</span>`;
    btn.style.opacity = muted ? '0.55' : '1';
    btn.setAttribute('aria-label', muted ? 'Unmute' : 'Mute');
  };
  paint();
  const api: AudioApi = {
    sfx: (n) => {
      if (muted) return;
      const a = new Audio(FILES[n]);
      a.volume = 0.5;
      void a.play().catch(() => undefined);
    },
    toggle: () => {
      muted = !muted;
      try {
        window.localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
      } catch {
        // Private mode: session-only mute.
      }
      if (muted) ambient.pause();
      else void ambient.play().catch(() => undefined);
      paint();
      return muted;
    },
    muted: () => muted,
  };
  btn.addEventListener('click', () => api.toggle());
  document.body.appendChild(btn);
  return api;
}
