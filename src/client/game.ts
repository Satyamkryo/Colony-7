// Colony 7 — game entry. Title screen first; the town builds in the
// background; Start enters play (Part 5: via the dive). Owns the frame loop:
// title scene while titled, town scene once playing.
import * as THREE from 'three';
import { DEV } from './config';
import { runRedisRiskTest } from './risk-redis';
import { setupPerfTest } from './risk-perf';
import { startTown } from './world-test';
import { setupAudio } from './audio/audio';
import { setupTitle } from './title';
import { setupGuide } from './ui/guide';
import { loadSettings, setupSettings, type GraphicsMode } from './ui/settings';
import { startDive, type DiveHandle } from './dive';
import { snapFollowCamera } from './player/camera';

const DIVE_DAY_KEY = 'c7-dive-day';

function utcDay(): string {
  return new Date().toISOString().slice(0, 10);
}
function readDiveDay(): string | null {
  try {
    return window.localStorage.getItem(DIVE_DAY_KEY);
  } catch {
    return null;
  }
}
function writeDiveDay(day: string): void {
  try {
    window.localStorage.setItem(DIVE_DAY_KEY, day);
  } catch {
    // Private mode: dive plays every open.
  }
}

const canvas = document.getElementById('bg') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ antialias: true, canvas });
renderer.setPixelRatio(Math.min(window.devicePixelRatio ?? 1, 1.5));
// Match the town builder so the title doesn't shift grade mid-load.
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.9;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

// Resize handler (town camera; the title camera handles itself).
window.addEventListener('resize', () => {
  const { innerWidth, innerHeight } = window;
  townCamera.aspect = innerWidth / innerHeight;
  townCamera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});
renderer.setSize(window.innerWidth, window.innerHeight);

if (DEV) {
  void runRedisRiskTest();
}

// The town owns its scene + camera; the title owns its own pair.
const townScene = new THREE.Scene();
const townCamera = new THREE.PerspectiveCamera(
  75,
  window.innerWidth / window.innerHeight,
  0.1,
  1000
);

if (DEV) {
  setupPerfTest(townScene, renderer);
}

const audio = setupAudio();

let graphics: GraphicsMode = loadSettings().graphics;
const applyGraphics = (): void => {
  const refs = town.getRefs();
  if (!refs) return;
  if (graphics === 'low') refs.sun.castShadow = false;
  else if (graphics === 'high') refs.sun.castShadow = true;
  // Auto: leave the default (on) + the mobile FPS fallback in place.
};

const settingsUi = setupSettings({
  audio,
  onGraphics: (mode) => {
    graphics = mode;
    applyGraphics();
  },
});
const guideUi = setupGuide();

const { handle: title, onStart } = setupTitle(renderer, {
  onGuide: guideUi.open,
  onSettings: settingsUi.open,
});

let townReady = false;
let marsReady = false;
const maybeEnableStart = (): void => {
  if (!townReady || !marsReady) return;
  // Warm the town's shaders now so the dive swap shows no blank frame.
  renderer.compile(townScene, townCamera);
  title.setLoading(1, true);
  applyGraphics();
};
const town = startTown(townScene, renderer, townCamera, {
  audio,
  onProgress: (p) => title.setLoading(p, townReady && marsReady),
});
void town.ready.then(() => {
  townReady = true;
  maybeEnableStart();
});
void title.whenMars.then(() => {
  marsReady = true;
  // Fade the instant boot loader into the title scene.
  document.getElementById('boot-loader')?.classList.add('c7-boot--hidden');
  window.setTimeout(
    () => document.getElementById('boot-loader')?.remove(),
    500
  );
  maybeEnableStart();
});

let state: 'title' | 'diving' | 'playing' = 'title';
let dive: DiveHandle | null = null;
const enterPlaying = (): void => {
  state = 'playing';
  document.body.classList.add('playing');
  town.setPlaying(true);
  window.setTimeout(() => town.greet(), 450);
};
onStart(() => {
  if (state !== 'title' || !townReady) return;
  void town.ready.then(() => {
    const settings = loadSettings();
    if (settings.motion) {
      // Reduce motion: fade straight into the follow camera, no dive.
      const pp = town.getPlayerPos();
      if (pp) snapFollowCamera(townCamera, pp);
      title.hide();
      title.dispose();
      enterPlaying();
      return;
    }
    const today = utcDay();
    // ?dive=full|short forces a mode (testing); otherwise full once per day.
    const forced = new URLSearchParams(window.location.search).get('dive');
    const mode =
      forced === 'full' || forced === 'short'
        ? forced
        : readDiveDay() === today
          ? 'short'
          : 'full';
    writeDiveDay(today);
    state = 'diving';
    dive = startDive({
      renderer,
      title,
      townScene,
      townCamera,
      town,
      mode,
      onDone: () => {
        enterPlaying();
      },
    });
  });
});

let last = performance.now();
const loop = (): void => {
  const now = performance.now();
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (state === 'title') {
    title.render(dt, now / 1000);
  } else if (state === 'diving' && dive) {
    dive.update(dt, now / 1000);
  } else {
    renderer.render(townScene, townCamera);
  }
  requestAnimationFrame(loop);
};
loop();
