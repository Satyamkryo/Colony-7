// Colony 7 intro dive (permanent game code): one continuous eased camera
// sequence from the title Mars to the follow camera, driven by a SINGLE
// elapsed-time value — no racing timers. Full: push-in (1.2 s) → flash
// (0.35 s, swap at the peak) → top view (0.6 s, drift) → glide (1.6 s,
// smootherstep) to the exact follow pose. Short: quick fade (0.4 s) → top →
// glide. Any tap/click/key skips to the end with a short fade.
import * as THREE from 'three';
import { CAM_FAR, CAM_NEAR } from './config';
import { CAM_TARGET_CLAMP_R } from './world/town';
import { followLayout } from './player/camera';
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
const FLASH = 0.5;
const FLASH_IN = 0.2;
const FADE = 0.4;
const TOP_HOLD = 0.6;
const GLIDE = 1.6;
const SKIP_FADE = 300;

const PUSH_FROM = new THREE.Vector3(0, 0.6, 9);
const PUSH_TO = new THREE.Vector3(0, 0.45, 2.7);
const MARS_CENTER = new THREE.Vector3(0, 0.2, 0);

const smootherstep = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);

function followPose(playerPos: THREE.Vector3): {
  pos: THREE.Vector3;
  tgt: THREE.Vector3;
} {
  // Same framing the follow camera uses (camera.ts followLayout): the glide
  // lands exactly on the live pose, portrait pull-back included — no jump.
  const { off, lookAhead } = followLayout();
  let tx = playerPos.x;
  let tz = playerPos.z;
  const d = Math.hypot(tx, tz);
  if (d > CAM_TARGET_CLAMP_R) {
    tx = (tx / d) * CAM_TARGET_CLAMP_R;
    tz = (tz / d) * CAM_TARGET_CLAMP_R;
  }
  return {
    pos: new THREE.Vector3(tx + off.x, off.y, tz + off.z),
    tgt: new THREE.Vector3(tx, 0, tz - lookAhead),
  };
}

type Phase = 'push' | 'flash' | 'fade' | 'top' | 'glide' | 'done';

export function startDive(deps: DiveDeps): DiveHandle {
  const { renderer, title, townScene, townCamera, town, mode } = deps;
  townCamera.fov = followLayout().fov;
  townCamera.updateProjectionMatrix();

  const flash = document.createElement('div');
  flash.className = 'c7 c7-dive-flash';
  flash.style.opacity = '0';
  document.body.appendChild(flash);

  // Phase boundaries on ONE elapsed clock (seconds since dive start).
  const T_PUSH_END = mode === 'full' ? PUSH_IN : 0;
  const T_POST_END = T_PUSH_END + (mode === 'full' ? FLASH : FADE);
  const T_TOP_END = T_POST_END + TOP_HOLD;
  const T_GLIDE_END = T_TOP_END + GLIDE;

  let elapsed = 0;
  let finished = false;
  let swapped = false;
  let glideBegun = false;
  let loggedPhase: Phase | '' = '';

  // Fog during top + glide is driven from camera height so the town stays
  // fully clear at any height; play values land exactly on the last frame.
  // (The sky rewrites fog every tick, so this runs as a fog override.)
  let playFogNear = 80;
  let playFogFar = 220;
  let glideFogFrom = { near: 0, far: 0, camNear: 0, camFar: 0 };
  let glideE = 0;
  const heightFog = (h: number): { near: number; far: number } => ({
    near: h * 1.2 + 50,
    far: h * 2.5 + 100,
  });

  const titleCam = title.getCamera();
  // Title UI clears in the first beat of the dive (spec: first 0.3 s).
  title.hide();
  // Short mode has no push-in: the globe is already still.
  if (mode === 'short') title.setSpinRate(0);

  let glideFrom = { pos: new THREE.Vector3(), tgt: new THREE.Vector3() };
  let glideTo = { pos: new THREE.Vector3(), tgt: new THREE.Vector3() };
  let driftTgt = new THREE.Vector3(0, 0, 0);

  const fogColor = (): number => {
    const bg = townScene.background;
    return bg instanceof THREE.Color ? bg.getHex() : 0xc8a47e;
  };

  const setFlash = (a: number): void => {
    flash.style.transition = 'none';
    flash.style.opacity = String(Math.min(1, Math.max(0, a)));
  };

  const log = (phase: Phase): void => {
    if (loggedPhase !== phase) {
      loggedPhase = phase;
      console.info(
        `c7:dive ${phase} at ${(elapsed * 1000).toFixed(0)} ms (mode ${mode})`
      );
    }
  };

  const doSwap = (): void => {
    swapped = true;
    // Capture the sky's play fog values before the top view clears them.
    const fog = townScene.fog;
    if (fog instanceof THREE.Fog) {
      playFogNear = fog.near;
      playFogFar = fog.far;
    }
    title.hide();
    title.dispose();
    town.enterTopView();
    // Height-driven fog from here on (sky keeps writing colour underneath).
    town.setFogOverride(() => {
      const f = townScene.fog;
      if (f instanceof THREE.Fog) {
        const hf = heightFog(townCamera.position.y);
        f.near = hf.near;
        f.far = hf.far;
      }
    });
    const hf = heightFog(townCamera.position.y);
    townScene.fog = new THREE.Fog(fogColor(), hf.near, hf.far);
  };

  const beginGlide = (): void => {
    // Capture the height-driven start values BEFORE exitTopView resets them.
    const f0 = townScene.fog;
    const startNear = f0 instanceof THREE.Fog ? f0.near : 50;
    const startFar = f0 instanceof THREE.Fog ? f0.far : 780;
    glideFogFrom = {
      near: startNear,
      far: startFar,
      camNear: townCamera.near,
      camFar: townCamera.far,
    };
    town.exitTopView();
    glideFrom = {
      pos: townCamera.position.clone(),
      tgt: driftTgt.clone(),
    };
    glideTo = followPose(town.getPlayerPos() ?? new THREE.Vector3());
    // During the glide, lerp fog + clip planes to the play values.
    glideE = 0;
    town.setFogOverride(() => {
      const f = townScene.fog;
      if (f instanceof THREE.Fog) {
        const e = smootherstep(Math.min(1, glideE));
        f.near = startNear + (playFogNear - startNear) * e;
        f.far = startFar + (playFogFar - startFar) * e;
      }
    });
  };

  const finish = (): void => {
    if (finished) return;
    finished = true;
    // Sky resumes full control; the last glide frame already equals play.
    town.setFogOverride(null);
    const end = followPose(town.getPlayerPos() ?? new THREE.Vector3());
    townCamera.position.copy(end.pos);
    townCamera.lookAt(end.tgt);
    townCamera.fov = followLayout().fov;
    townCamera.near = CAM_NEAR;
    townCamera.far = CAM_FAR;
    townCamera.updateProjectionMatrix();
    deps.onDone();
  };

  const skip = (): void => {
    if (finished) return;
    // Cover the cut, land exactly on the follow pose after a short fade.
    flash.style.transition = `opacity ${SKIP_FADE}ms ease`;
    flash.style.opacity = '1';
    if (!swapped) doSwap();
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

  const phaseAt = (t: number): Phase => {
    if (t < T_PUSH_END) return 'push';
    if (t < T_POST_END) return mode === 'full' ? 'flash' : 'fade';
    if (t < T_TOP_END) return 'top';
    if (t < T_GLIDE_END) return 'glide';
    return 'done';
  };

  const update = (dt: number, time: number): void => {
    if (finished) {
      renderer.render(townScene, townCamera);
      return;
    }
    elapsed += dt;
    const phase = phaseAt(elapsed);
    log(phase);

    if (phase === 'push') {
      const k = Math.min(1, elapsed / PUSH_IN);
      const e = k * k * k; // ease-in: accelerating toward Mars
      titleCam.position.lerpVectors(PUSH_FROM, PUSH_TO, e);
      titleCam.lookAt(MARS_CENTER);
      // Globe fills ~120% of the screen and its spin eases to 0.
      title.setSpinRate(0.12 * (1 - k));
      title.setStarFade(1 - 0.85 * k);
      title.render(dt, time);
      return;
    }
    if (phase === 'flash' || phase === 'fade') {
      const dur = mode === 'full' ? FLASH : FADE;
      const local = elapsed - T_PUSH_END;
      const k = Math.min(1, local / dur);
      // Asymmetric pulse: 0→1 over 0.2 s, 1→0 over 0.3 s. Opaque for exactly
      // the peak frame; the town renders (and compiles) behind the overlay
      // from the swap on, so no blank frame ever shows.
      const peak = mode === 'full' ? FLASH_IN / FLASH : 0.5;
      setFlash(k < peak ? k / peak : (1 - k) / (1 - peak));
      if (!swapped && k >= peak) {
        // Swap exactly once, at the opaque peak.
        doSwap();
      }
      if (!swapped) title.render(dt, time);
      else renderer.render(townScene, townCamera);
      if (k >= 1) setFlash(0);
      return;
    }
    if (phase === 'top') {
      driftTgt = town.driftTop(time);
      renderer.render(townScene, townCamera);
      return;
    }
    if (phase === 'glide') {
      if (!glideBegun) {
        glideBegun = true;
        beginGlide();
      }
      const k = Math.min(1, (elapsed - T_TOP_END) / GLIDE);
      const e = smootherstep(k);
      glideE = k;
      townCamera.position.lerpVectors(glideFrom.pos, glideTo.pos, e);
      _tgt.lerpVectors(glideFrom.tgt, glideTo.tgt, e);
      townCamera.lookAt(_tgt);
      // Fog + clip planes travel with the camera: clear at any height,
      // exactly play values on the last frame. No fog-out, no clipping.
      townCamera.near =
        glideFogFrom.camNear + (CAM_NEAR - glideFogFrom.camNear) * e;
      townCamera.far = glideFogFrom.camFar + (CAM_FAR - glideFogFrom.camFar) * e;
      townCamera.updateProjectionMatrix();
      renderer.render(townScene, townCamera);
      if (k >= 1) finish();
      return;
    }
    renderer.render(townScene, townCamera);
    finish();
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
