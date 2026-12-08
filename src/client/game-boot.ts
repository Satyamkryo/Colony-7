// Colony 7 — heavy boot chunk, loaded via dynamic import() AFTER first paint
// (see game.ts). Owns the frame loop: title scene while titled, town scene
// once playing.
//
// game.css is imported here (not linked in game.html): Vite emits it with this
// chunk and auto-loads it when the chunk evaluates — after first paint, so
// the render-blocking stylesheet link is gone. Critical loader CSS stays
// inline in game.html; webfonts load via loading.ts → fonts.ts.
import './game.css';
import './loading';
import { failLoading, readyLoading, reportProgress } from './loading';
import * as THREE from 'three';
import { DEV } from './config';
import { runRedisRiskTest } from './risk-redis';
import { setupPerfTest } from './risk-perf';
import { startTown } from './world-test';
import { loadingManager } from './world/loader';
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

try {
  const canvas = document.getElementById('bg') as HTMLCanvasElement;
  const renderer = new THREE.WebGLRenderer({ antialias: true, canvas });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio ?? 1, 1.5));
  // Match the town builder so the title doesn't shift grade mid-load.
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.9;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  // The town owns its scene + camera; the title owns its own pair.
  const townScene = new THREE.Scene();
  const townCamera = new THREE.PerspectiveCamera(
    75,
    window.innerWidth / window.innerHeight,
    0.1,
    1000
  );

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

  if (DEV) {
    setupPerfTest(townScene, renderer);
  }

  const audio = setupAudio();

  let graphics: GraphicsMode = loadSettings().graphics;
  // applyGraphics needs the town refs: defined after the town starts.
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

  // Boot progress → loading.ts (the single safe progress entry).
  // 15–85% model/texture loads, 85–95% /api/init, 95–100% buildWorld.
  let mgrDone = 0;
  let mgrTotal = 1;
  let initDone = false;
  let buildDone = false;
  let shownMax = 0;
  const pushProgress = (): void => {
    const mgr = mgrTotal > 0 ? mgrDone / mgrTotal : 0;
    let pct = 15 + 70 * Math.min(1, mgr);
    if (initDone) pct = Math.max(pct, 88);
    if (buildDone) pct = Math.max(pct, 97);
    pct = Math.max(shownMax, Math.min(100, pct));
    shownMax = pct;
    const label =
      pct >= 95
        ? 'Watering the greenhouse…'
        : pct >= 85
          ? 'Checking the storm forecast…'
          : pct >= 50
            ? 'Waking up the robots…'
            : pct >= 15
              ? 'Pressurising the dome…'
              : 'Booting the colony…';
    reportProgress(pct / 100, label);
  };
  loadingManager.onProgress = (_url, loaded, total) => {
    mgrDone = loaded;
    mgrTotal = Math.max(1, total);
    pushProgress();
  };

  let townReady = false;
  let bootFailed = false;
  const town = startTown(townScene, renderer, townCamera, {
    audio,
    onStage: (stage) => {
      if (stage === 'init') initDone = true;
      if (stage === 'build') buildDone = true;
      pushProgress();
    },
    onFatal: (message) => {
      bootFailed = true;
      failLoading(message || "Couldn't reach the colony");
    },
  });
  void town.ready.then(
    () => {
      if (bootFailed) return;
      townReady = true;
      // Warm the town's shaders now so the dive swap shows no blank frame.
      renderer.compile(townScene, townCamera);
      applyGraphics();
      // The town is fully built: fade the loading screen into the title.
      reportProgress(1, 'Watering the greenhouse…');
      readyLoading();
    },
    (err: unknown) => {
      bootFailed = true;
      console.error('c7:boot town error', err);
      failLoading("Couldn't reach the colony");
    }
  );
  pushProgress();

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
    try {
      if (state === 'title') {
        title.render(dt, now / 1000);
      } else if (state === 'diving' && dive) {
        dive.update(dt, now / 1000);
      } else {
        renderer.render(townScene, townCamera);
      }
    } catch (err) {
      console.error('c7:frame error', err);
    }
    requestAnimationFrame(loop);
  };
  loop();
} catch (err) {
  // Boot never hangs on black: show Retry and log the exact error so the
  // iframe console names the CSP (or other) culprit.
  console.error('c7:boot error', err);
  failLoading(err instanceof Error && err.message ? err.message : "Couldn't reach the colony");
}
