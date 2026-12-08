// Colony 7 intro dive (permanent game code): one continuous eased camera
// sequence from the title Mars to the follow camera. Push-in (1.2 s) →
// atmosphere flash (0.35 s, swap at the peak) → top view (0.6 s, drift) →
// glide (1.6 s, smootherstep) to the exact follow pose. Any tap/click/key
// skips to the end with a short fade. Short mode skips the push-in + flash.
import * as THREE from 'three';
import { CAM_FOV, CAM_OFFSET } from './config';
import { CAM_TARGET_CLAMP_R } from './world/town';
import { getZoom } from './player/camera';
import type { TownHandle } from './world-test';
import type { TitleHandle } from './title';

export type DiveMode = 'full' | 'short';

export interface DiveDeps {
  renderer: THREE.WebGLRenderer;
  title: TitleHandle;
  townScene: THREE.Scene;
  townCamera: THREE.PerspectiveCamera;
  town: TownHandle;
  mode: DiveMode;
  onDone: () => void;
}

export interface DiveHandle {
  update: (dt: number, time: number) => void;
  skip: () => void;
  dispose: () => void;
}

const PUSH_IN = 1.2;
const FLASH = 0.35;
const FADE = 0.4;
const TOP_HOLD = 0.6;
const GLIDE = 1.6;
const SKIP_FADE = 300;

const PUSH_FROM = new THREE.Vector3(0, 0.6, 9);
const PUSH_TO = new THREE.Vector3(0, 0.5, 3.4);
const MARS_CENTER = new THREE.Vector3(0, 0.2, 0);

const smootherstep = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);

function followPose(playerPos: THREE.Vector3): {
  pos: THREE.Vector3;
  tgt: THREE.Vector3;
} {
  const zoom = getZoom();
  const off = {
    x: CAM_OFFSET.x * zoom,
    y: CAM_OFFSET.y * zoom,
    z: CAM_OFFSET.z * zoom,
  };
  let tx = playerPos.x;
  let tz = playerPos.z;
  const d = Math.hypot(tx, tz);
  if (d > CAM_TARGET_CLAMP_R) {
    tx = (tx / d) * CAM_TARGET_CLAMP_R;
    tz = (tz / d) * CAM_TARGET_CLAMP_R;
  }
  return {
    pos: new THREE.Vector3(tx + off.x, off.y, tz + off.z),
    tgt: new THREE.Vector3(tx, 0, tz),
  };
}

export function startDive(deps: DiveDeps): DiveHandle {
  const { renderer, title, townScene, townCamera, town, mode } = deps;
  townCamera.fov = CAM_FOV;
  townCamera.updateProjectionMatrix();

  const flash = document.createElement('div');
  flash.className = 'c7 c7-dive-flash';
  flash.style.opacity = '0';
  document.body.appendChild(flash);

  type Phase = 'push' | 'flash' | 'fade' | 'top' | 'glide' | 'done';
  let phase: Phase = mode === 'full' ? 'push' : 'fade';
  let t = 0;
  let finished = false;

  const titleCam = title.getCamera();
  title.setSpin(false);

  // Glide endpoints, captured at glide start.
  let glideFrom = { pos: new THREE.Vector3(), tgt: new THREE.Vector3() };
  let glideTo = { pos: new THREE.Vector3(), tgt: new THREE.Vector3() };

  const setFlash = (a: number): void => {
    flash.style.transition = 'none';
    flash.style.opacity = String(a);
  };

  let swapped = false;

  const doSwap = (): void => {
    title.hide();
    title.dispose();
    town.enterTopView();
  };

  const beginGlide = (): void => {
    town.exitTopView();
    glideFrom = {
      pos: townCamera.position.clone(),
      tgt: new THREE.Vector3(0, 0, 0),
    };
    const pp = town.getPlayerPos() ?? new THREE.Vector3();
    glideTo = followPose(pp);
  };

  const finish = (): void => {
    if (finished) return;
    finished = true;
    const pp = town.getPlayerPos() ?? new THREE.Vector3();
    const end = followPose(pp);
    townCamera.position.copy(end.pos);
    townCamera.lookAt(end.tgt);
    townCamera.fov = CAM_FOV;
    townCamera.updateProjectionMatrix();
    deps.onDone();
  };

  const skip = (): void => {
    if (finished || phase === 'done') return;
    phase = 'done';
    // Cover the cut, then land exactly on the follow pose.
    flash.style.transition = `opacity ${SKIP_FADE}ms ease`;
    flash.style.opacity = '1';
    if (!swapped) {
      swapped = true;
      doSwap();
    }
    town.exitTopView();
    window.setTimeout(() => {
      flash.style.opacity = '0';
      finish();
    }, SKIP_FADE);
  };

  const onKey = (): void => skip();
  const onPtr = (): void => skip();
  // Attach after this event finishes so the Start tap can't skip instantly.
  const arm = window.setTimeout(() => {
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onPtr);
  }, 0);

  const update = (dt: number, time: number): void => {
    if (finished || phase === 'done') {
      renderer.render(townScene, townCamera);
      return;
    }
    t += dt;
    if (phase === 'push') {
      const k = Math.min(1, t / PUSH_IN);
      const e = k * k * k; // ease-in: accelerating toward Mars
      titleCam.position.lerpVectors(PUSH_FROM, PUSH_TO, e);
      titleCam.lookAt(MARS_CENTER);
      title.setStarFade(1 - 0.85 * k);
      title.render(dt, time);
      if (k >= 1) {
        phase = 'flash';
        t = 0;
      }
      return;
    }
    if (phase === 'flash') {
      const k = Math.min(1, t / FLASH);
      // In for the first half, out for the second; swap at the peak.
      setFlash(k < 0.5 ? k * 2 : (1 - k) * 2);
      title.render(dt, time);
      if (k >= 0.5 && !swapped) {
        // Swap exactly once, at the opaque peak.
        swapped = true;
        doSwap();
      }
      if (k >= 1) {
        phase = 'top';
        t = 0;
        setFlash(0);
      }
      return;
    }
    if (phase === 'fade') {
      // Short mode: quick crossfade from the title straight to the top view.
      const k = Math.min(1, t / FADE);
      setFlash(k < 0.5 ? k * 2 : (1 - k) * 2);
      title.render(dt, time);
      if (k >= 0.5 && !swapped) {
        swapped = true;
        doSwap();
      }
      if (k >= 1) {
        phase = 'top';
        t = 0;
        setFlash(0);
      }
      return;
    }
    if (phase === 'top') {
      town.driftTop(time);
      renderer.render(townScene, townCamera);
      if (t >= TOP_HOLD) {
        phase = 'glide';
        t = 0;
        beginGlide();
      }
      return;
    }
    // Glide: smootherstep from the top pose to the exact follow pose.
    const k = Math.min(1, t / GLIDE);
    const e = smootherstep(k);
    townCamera.position.lerpVectors(glideFrom.pos, glideTo.pos, e);
    _tgt.lerpVectors(glideFrom.tgt, glideTo.tgt, e);
    townCamera.lookAt(_tgt);
    renderer.render(townScene, townCamera);
    if (k >= 1) {
      phase = 'done';
      finish();
    }
  };

  return {
    update,
    skip,
    dispose: () => {
      window.clearTimeout(arm);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onPtr);
      flash.remove();
    },
  };
}

const _tgt = new THREE.Vector3();
