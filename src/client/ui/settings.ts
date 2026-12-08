// Colony 7 settings (permanent game code): Panel with Music, Sound
// effects, Reduce motion, Chat. Persisted in localStorage; every read/write
// is guarded so private mode falls back to defaults.
// Music/SFX state lives in the audio API (single source of truth): the
// panel reads it live on every open, so the HUD mute button and the panel
// can never disagree.
import type { AudioApi } from '../audio/audio';
import { icon } from './icons';

export interface Settings {
  music: boolean;
  sfx: boolean;
  /** Skip the dive: fade straight into the follow camera. */
  motion: boolean;
  /** Stored for the chat task; nothing reads it yet. */
  chat: boolean;
}

const KEYS = {
  music: 'c7-music',
  sfx: 'c7-sfx',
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
  return {
    music: read(KEYS.music) !== '0',
    sfx: read(KEYS.sfx) !== '0',
    motion: read(KEYS.motion) === '1',
    chat: read(KEYS.chat) !== '0',
  };
}

export interface SettingsDeps {
  audio: AudioApi;
}

export function setupSettings(deps: SettingsDeps): {
  open: () => void;
  gearButton: HTMLButtonElement;
} {
  let s = loadSettings();

  /** Reduced motion also drops the HUD buttons' press scale (press-down stays). */
  const applyMotionClass = (on: boolean): void => {
    document.body.classList.toggle('c7-reduced-motion', on);
  };

  const panel = document.createElement('div');
  panel.className = 'c7 c7-panel c7-settings c7-scroll c7-scroll--cream';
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
        // Selected = primary teal (dark text, ✓ tick); unselected = cream
        // secondary (muted text). No is-pressed: resting elevation for both.
        b.className = 'c7 c7-btn' + (o.active ? '' : ' c7-btn--cream');
        if (o.active) {
          const tick = document.createElement('span');
          tick.className = 'c7-settings__tick';
          tick.textContent = '✓';
          tick.setAttribute('aria-hidden', 'true');
          b.appendChild(tick);
          b.append(document.createTextNode(o.label));
        } else {
          b.textContent = o.label;
        }
        b.setAttribute('aria-pressed', o.active ? 'true' : 'false');
        b.addEventListener('click', () => pick(o.value));
        div.appendChild(b);
      }
      panel.appendChild(div);
    };

    row(
      'Music',
      [
        { value: 'on', label: 'On', active: deps.audio.musicOn() },
        { value: 'off', label: 'Off', active: !deps.audio.musicOn() },
      ],
      (v) => {
        // Single source of truth: the audio API persists + repaints the HUD.
        deps.audio.setMusic(v === 'on');
        render();
      }
    );
    row(
      'Sound effects',
      [
        { value: 'on', label: 'On', active: deps.audio.sfxOn() },
        { value: 'off', label: 'Off', active: !deps.audio.sfxOn() },
      ],
      (v) => {
        deps.audio.setSfx(v === 'on');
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
        applyMotionClass(s.motion);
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
        // The chat HUD reacts live (hides button, panel and bubbles).
        window.dispatchEvent(new Event('c7-chat-opt'));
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
  applyMotionClass(s.motion);
  document.body.appendChild(panel);

  // Re-read on every open: Music/SFX live in the audio API (single source
  // of truth) and the panel repaints from it, so Settings and the game
  // can never disagree.
  const openPanel = (): void => {
    s = loadSettings();
    render();
    panel.style.display = 'block';
  };
  const closePanel = (): void => {
    panel.style.display = 'none';
  };

  const gear = document.createElement('button');
  gear.type = 'button';
  gear.className = 'c7 c7-hud__btn c7-corner-btn';
  gear.innerHTML = icon('gear', 28);
  gear.setAttribute('aria-label', 'Settings');
  gear.addEventListener('click', () => {
    if (panel.style.display === 'none') openPanel();
    else closePanel();
  });
  document.body.appendChild(gear);

  return {
    open: openPanel,
    gearButton: gear,
  };
}
