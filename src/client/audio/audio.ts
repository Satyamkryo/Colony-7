// Monday M4: audio (permanent game code).
// Ambient loop (streamed, low). Starts on first pointer
// contact (autoplay policy); mute persists in localStorage.

const FILE = '/audio/ambient.mp3';

const MUSIC_KEY = 'c7-music';
// Legacy master-mute key (migrated once, then ignored).
const MUTE_KEY = 'c7-muted';

export interface AudioApi {
  setMusic: (on: boolean) => void;
  musicOn: () => boolean;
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
  // One-time migration from the old master mute.
  try {
    if (
      window.localStorage.getItem(MUSIC_KEY) === null &&
      window.localStorage.getItem(MUTE_KEY) === '1'
    ) {
      music = false;
    }
  } catch {
    // Private mode: session-only settings.
  }
  const ambient = new Audio(FILE);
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

  // No HUD button: music is controlled only from Settings
  // (Music row drives setMusic).
  const api: AudioApi = {
    setMusic: (on) => {
      music = on;
      writeFlag(MUSIC_KEY, music);
      if (!music) ambient.pause();
      else void ambient.play().catch(() => undefined);
    },
    musicOn: () => music,
  };
  return api;
}
