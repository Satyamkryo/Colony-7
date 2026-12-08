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
const town = startTown(townScene, renderer, townCamera, {
  audio,
  onProgress: (p) => title.setLoading(p, townReady),
});
void town.ready.then(() => {
  townReady = true;
  title.setLoading(1, true);
  applyGraphics();
});

let state: 'title' | 'playing' = 'title';
onStart(() => {
  if (state !== 'title' || !townReady) return;
  void town.ready.then(() => {
    state = 'playing';
    // Part 5 replaces this instant handoff with the dive. Reduce-motion
    // players keep this fade (settings.motion skips the dive entirely).
    title.hide();
    title.dispose();
    document.body.classList.add('playing');
    town.setPlaying(true);
    window.setTimeout(() => town.greet(), 450);
  });
});

let last = performance.now();
const loop = (): void => {
  const now = performance.now();
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (state === 'title') {
    title.render(dt, now / 1000);
  } else {
    renderer.render(townScene, townCamera);
  }
  requestAnimationFrame(loop);
};
loop();
