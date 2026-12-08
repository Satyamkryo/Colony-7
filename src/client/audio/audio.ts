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

const MUSIC_KEY = 'c7-music';
const SFX_KEY = 'c7-sfx';
// Legacy master-mute key (migrated once, then ignored).
const MUTE_KEY = 'c7-muted';

export interface AudioApi {
  sfx: (n: SfxName) => void;
  setMusic: (on: boolean) => void;
  setSfx: (on: boolean) => void;
  musicOn: () => boolean;
  sfxOn: () => boolean;
}

function readFlag(key: string, fallback: boolean): boolean {
  try {
    const v = window.localStorage.getItem(key);
    return v === null ? fallback : v === '1';
  } catch {
    return fallback;
  }
}

function writeFlag(key: string, on: boolean): void {
  try {
    window.localStorage.setItem(key, on ? '1' : '0');
  } catch {
    // Private mode: session-only setting.
  }
}

export function setupAudio(): AudioApi {
  let music = readFlag(MUSIC_KEY, true);
  let sfx = readFlag(SFX_KEY, true);
  // One-time migration from the old master mute.
  try {
    if (
      window.localStorage.getItem(MUSIC_KEY) === null &&
      window.localStorage.getItem(SFX_KEY) === null &&
      window.localStorage.getItem(MUTE_KEY) === '1'
    ) {
      music = false;
      sfx = false;
    }
  } catch {
    // Private mode: session-only settings.
  }
  const ambient = new Audio(FILES.ambient);
  ambient.loop = true;
  ambient.volume = 0.25;
  let started = false;
  const start = (): void => {
    if (started) return;
    started = true;
    if (music) void ambient.play().catch(() => undefined);
  };
  window.addEventListener('pointerdown', start, { once: true });
  window.addEventListener('keydown', start, { once: true });

  // No HUD button: music and sound effects are controlled only from
  // Settings (Music / Sound effects rows drive setMusic/setSfx).
  const api: AudioApi = {
    sfx: (n) => {
      if (!sfx) return;
      const a = new Audio(FILES[n]);
      a.volume = 0.5;
      void a.play().catch(() => undefined);
    },
    setMusic: (on) => {
      music = on;
      writeFlag(MUSIC_KEY, music);
      if (!music) ambient.pause();
      else void ambient.play().catch(() => undefined);
    },
    setSfx: (on) => {
      sfx = on;
      writeFlag(SFX_KEY, sfx);
    },
    musicOn: () => music,
    sfxOn: () => sfx,
  };
  return api;
}
