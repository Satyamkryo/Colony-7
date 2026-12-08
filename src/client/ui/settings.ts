// Colony 7 settings (permanent game code): Panel with Music, SFX,
// Graphics (Auto/Low/High), Reduce motion, Chat. Persisted in localStorage;
// every read/write is guarded so private mode falls back to defaults.
import type { AudioApi } from '../audio/audio';

export type GraphicsMode = 'auto' | 'low' | 'high';

export interface Settings {
  music: boolean;
  sfx: boolean;
  graphics: GraphicsMode;
  /** Skip the dive: fade straight to the follow camera. */
  motion: boolean;
  /** Stored for the chat task; nothing reads it yet. */
  chat: boolean;
}

const KEYS = {
  music: 'c7-music',
  sfx: 'c7-sfx',
  graphics: 'c7-graphics',
  motion: 'c7-motion',
  chat: 'c7-chat',
} as const;

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Private mode: session-only setting.
  }
}

export function loadSettings(): Settings {
  const g = read(KEYS.graphics);
  return {
    music: read(KEYS.music) !== '0',
    sfx: read(KEYS.sfx) !== '0',
    graphics: g === 'low' || g === 'high' ? g : 'auto',
    motion: read(KEYS.motion) === '1',
    chat: read(KEYS.chat) !== '0',
  };
}

export interface SettingsDeps {
  audio: AudioApi;
  /** Applied at town boot (graphics) and live afterwards. */
  onGraphics: (mode: GraphicsMode) => void;
}

export function setupSettings(deps: SettingsDeps): {
  open: () => void;
  gearButton: HTMLButtonElement;
} {
  let s = loadSettings();

  const panel = document.createElement('div');
  panel.className = 'c7 c7-panel c7-settings';
  panel.style.display = 'none';

  const render = (): void => {
    panel.innerHTML = '';
    const title = document.createElement('h2');
    title.className = 'c7-panel__title';
    title.textContent = 'Settings';
    panel.appendChild(title);

    const row = (
      label: string,
      options: { value: string; label: string; active: boolean }[],
      pick: (value: string) => void
    ): void => {
      const div = document.createElement('div');
      div.className = 'c7-settings__row';
      const lab = document.createElement('span');
      lab.className = 'c7-settings__label';
      lab.textContent = label;
      div.appendChild(lab);
      for (const o of options) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'c7 c7-btn' + (o.active ? ' is-pressed' : '');
        b.textContent = o.label;
        b.setAttribute('aria-pressed', o.active ? 'true' : 'false');
        b.addEventListener('click', () => pick(o.value));
        div.appendChild(b);
      }
      panel.appendChild(div);
    };

    row(
      'Music',
      [
        { value: 'on', label: 'On', active: s.music },
        { value: 'off', label: 'Off', active: !s.music },
      ],
      (v) => {
        s = { ...s, music: v === 'on' };
        write(KEYS.music, s.music ? '1' : '0');
        deps.audio.setMusic(s.music);
        render();
      }
    );
    row(
      'Sound effects',
      [
        { value: 'on', label: 'On', active: s.sfx },
        { value: 'off', label: 'Off', active: !s.sfx },
      ],
      (v) => {
        s = { ...s, sfx: v === 'on' };
        write(KEYS.sfx, s.sfx ? '1' : '0');
        deps.audio.setSfx(s.sfx);
        render();
      }
    );
    row(
      'Graphics',
      (
        ['auto', 'low', 'high'] as const
      ).map((g) => ({
        value: g,
        label: g === 'auto' ? 'Auto' : g === 'low' ? 'Low' : 'High',
        active: s.graphics === g,
      })),
      (v) => {
        s = { ...s, graphics: v as GraphicsMode };
        write(KEYS.graphics, s.graphics);
        deps.onGraphics(s.graphics);
        render();
      }
    );
    row(
      'Reduce motion',
      [
        { value: 'on', label: 'On', active: s.motion },
        { value: 'off', label: 'Off', active: !s.motion },
      ],
      (v) => {
        s = { ...s, motion: v === 'on' };
        write(KEYS.motion, s.motion ? '1' : '0');
        render();
      }
    );
    row(
      'Chat',
      [
        { value: 'on', label: 'On', active: s.chat },
        { value: 'off', label: 'Off', active: !s.chat },
      ],
      (v) => {
        s = { ...s, chat: v === 'on' };
        write(KEYS.chat, s.chat ? '1' : '0');
        render();
      }
    );

    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'c7 c7-btn c7-settings__close';
    close.textContent = 'Done';
    close.addEventListener('click', () => {
      panel.style.display = 'none';
    });
    panel.appendChild(close);
  };
  render();
  document.body.appendChild(panel);

  const gear = document.createElement('button');
  gear.type = 'button';
  gear.className = 'c7 c7-hud__btn c7-corner-btn';
  gear.textContent = '⚙︎';
  gear.setAttribute('aria-label', 'Settings');
  gear.addEventListener('click', () => {
    panel.style.display = panel.style.display === 'none' ? 'block' : 'none';
  });
  document.body.appendChild(gear);

  return {
    open: () => {
      panel.style.display = 'block';
    },
    gearButton: gear,
  };
}
