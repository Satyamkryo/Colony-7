import * as THREE from 'three';
import { buildWorld, reportWorldStats, updateSunFollow } from './world/scene';
import { attachSky, setForcedPhase, PHASE_DAY, PHASE_NIGHT } from './world/sky';
import { spawnMover, type Mover } from './world/movers';
import { ROVER_LOOP, TOWN_RADIUS } from './world/town';
import { CAM_FAR, CAM_FOV, CAM_NEAR, FOG_FAR, FOG_NEAR, PLAYER_RADIUS, PLAYER_SPEED } from './config';
import { setupControls } from './player/controls';
import { spawnPlayer } from './player/avatar';
import { adjustZoom, getZoom, snapFollowCamera, updateFollowCamera } from './player/camera';
import { setupPrompts } from './player/prompts';
import { setupJobs } from './jobs/jobs';
import { setupDamage } from './world/damage';
import { setupAudio } from './audio/audio';
import { setupVela } from './vela/vela';
import { openDeck } from './vela/deck';
import {
  velaFault,
  velaGreeting,
  velaStorm,
} from './vela/lines';
import { setupBoard } from './ui/board';
import { setupDevEditor } from './dev-editor';
import { setRiskSection } from './risk-panel';
import { EPOCH_MS, SOL_LENGTH_MS } from '../shared/time';
import type { InitResponse, ColonySnapshot } from '../shared/colony';

function fmtSol(now: number): string {
  const sol = Math.floor((now - EPOCH_MS) / SOL_LENGTH_MS) + 1;
  const mins = Math.floor((((now - EPOCH_MS) / SOL_LENGTH_MS) % 1 + 1) % 1 * 24 * 60);
  const hh = String(Math.floor(mins / 60)).padStart(2, '0');
  const mm = String(mins % 60).padStart(2, '0');
  return `Sol ${sol} · ${hh}:${mm}`;
}

function serverLines(snap: ColonySnapshot): string[] {
  const s = snap.systems;
  const bar = (v: number): string => `${v.toFixed(0)}`;
  return [
    `power ${bar(s.power.computed)} / oxy ${bar(s.oxygen.computed)} / life ${bar(s.life.computed)} / net ${bar(s.network.computed)}`,
    `forecast: ${snap.forecast.severity ?? 'none'}${snap.forecast.stormAt ? ` @ ${new Date(snap.forecast.stormAt).toISOString().slice(11, 16)}` : ''}`,
    `robots ${snap.robotsWorking}w/${snap.robotsBroken}b · crates ${snap.crates}`,
  ];
}

// Phase 2 step 2 (temporary toggle, same pattern as PERF TEST).
// One-way WORLD TEST button: swaps the planet scene for the town built
// from town.ts. Reload the post to go back.

// Set once the town takes over the scene: late-arriving risk-test cards
// (async image loads) must not add themselves to the world.
export let worldActive = false;

export function setupWorldTest(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  camera: THREE.PerspectiveCamera
): void {
  const btn = document.createElement('button');
  btn.id = 'risk-world-btn';
  btn.textContent = 'WORLD TEST';
  document.body.appendChild(btn);
  btn.addEventListener('click', () => {
    btn.remove();
    document.getElementById('risk-perf-btn')?.remove();
    void startWorld(scene, renderer, camera);
  });
}

async function startWorld(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  camera: THREE.PerspectiveCamera
): Promise<void> {
  try {
    renderer.setPixelRatio(Math.min(window.devicePixelRatio ?? 1, 1.5));
    worldActive = true;
    // Template DOM overlay (title, counter, footer) belongs to the planet
    // demo; it would cover the town and its links would steal touches.
    document.querySelector('.overlay')?.remove();
    // Server backbone: identity, server-time delta, first colony snapshot.
    let serverDelta = 0;
    let playerName = 'stranger';
    let playerSnoov: string | null = null;
    const wallet = { credits: 0 };
    let initReport: string[] = [];
    let initStreak = 0;
    // Startup overlap: the world build (model fetch+parse) and the server
    // round trip run concurrently instead of back-to-back.
    const t0 = performance.now();
    let refs: Awaited<ReturnType<typeof buildWorld>>;
    {
      const initPromise = (async (): Promise<void> => {
        try {
          const res = await fetch('/api/init');
          if (res.ok) {
            const init = (await res.json()) as InitResponse;
            if (init.type === 'colony-init') {
              serverDelta = init.colony.now - Date.now();
              playerName = init.player?.username ?? 'stranger';
              playerSnoov = init.player?.snoovatarUrl ?? null;
              wallet.credits = init.player?.credits ?? 0;
              initReport = init.report;
              initStreak = init.player?.streak ?? 0;
              const sys = serverLines(init.colony);
              setRiskSection('WORLD TEST: server', [
                `you: ${playerName} · credits ${init.player?.credits ?? 0} · streak ${init.player?.streak ?? 0}`,
                ...sys,
                init.report.length > 0 ? `since last visit: ${init.report[0]}` : 'first visit (no report)',
                `visitors: ${init.visitors.length}`,
              ]);
              return;
            }
          }
          throw new Error(`HTTP error! status: ${res.status}`);
        } catch {
          setRiskSection('WORLD TEST: server', ['init fetch failed (offline mode)']);
        }
      })();
      const [r] = await Promise.all([buildWorld(scene, renderer), initPromise]);
      refs = r;
    }
    const loadMs = Math.round(performance.now() - t0);
    // Medium-close follow camera (the planet demo used a wide 75° lens).
    camera.fov = CAM_FOV;
    camera.near = CAM_NEAR;
    camera.far = CAM_FAR;
    camera.updateProjectionMatrix();

    let player = await spawnPlayer(scene, {
      username: playerName,
      snoovatarUrl: playerSnoov,
    });
    // Dev-only top-view state: height + ground target. The target lets the
    // top camera pan (click-hold-drag) so the whole dome is reachable.
    // Height 60–400 m; far follows height (CAM_FAR=400 would clip the far
    // field at top-view range — corners sit ~375 m out already at 260 m).
    const topViewState = { h: 260, x: 0, z: 0 };
    function applyTopView(): void {
      topViewState.h = Math.min(400, Math.max(60, topViewState.h));
      const cl = Math.hypot(topViewState.x, topViewState.z);
      if (cl > 90) {
        topViewState.x *= 90 / cl;
        topViewState.z *= 90 / cl;
      }
      camera.position.set(topViewState.x, topViewState.h, topViewState.z + 0.01);
      camera.near = topViewState.h > 150 ? 50 : CAM_NEAR;
      camera.far = Math.max(CAM_FAR, topViewState.h * 3);
      camera.updateProjectionMatrix();
      camera.lookAt(topViewState.x, 0, topViewState.z);
      renderer.domElement.style.cursor = 'grab';
    }
    function setTopHeight(h: number): void {
      topViewState.h = h;
      applyTopView();
    }
    /** Screen-pixel drag → ground pan (grab-the-world), top view only. */
    function panPixels(dx: number, dy: number): void {
      const m = camera.matrixWorld.elements;
      const rl = Math.hypot(m[0] ?? 0, m[2] ?? 0) || 1;
      const ul = Math.hypot(m[4] ?? 0, m[6] ?? 0) || 1;
      const rx = (m[0] ?? 0) / rl;
      const rz = (m[2] ?? 0) / rl;
      const ux = (m[4] ?? 0) / ul;
      const uz = (m[6] ?? 0) / ul;
      const wpp =
        (2 * topViewState.h * Math.tan((camera.fov * Math.PI) / 360)) /
        (renderer.domElement.clientHeight || 1);
      topViewState.x += (-rx * dx + ux * dy) * wpp;
      topViewState.z += (-rz * dx + uz * dy) * wpp;
      applyTopView();
    }
    /** Canvas point → ground plane point (for tap-to-select). */
    function groundAt(clientX: number, clientY: number): [number, number] | null {
      const r = renderer.domElement.getBoundingClientRect();
      const nx = ((clientX - r.left) / r.width) * 2 - 1;
      const ny = -((clientY - r.top) / r.height) * 2 + 1;
      const v = new THREE.Vector3(nx, ny, 0.5).unproject(camera);
      const d = v.sub(camera.position).normalize();
      if (d.y > -0.001) return null;
      const t = -camera.position.y / d.y;
      return [camera.position.x + d.x * t, camera.position.z + d.z * t];
    }
    const topdown = new URLSearchParams(window.location.search).get('topdown') === '1';
    if (topdown) {
      // Phase 1 review aid: ?topdown=1 parks a straight-down debug camera
      // for the layout screenshot. Fog is killed in this mode only — at
      // 260 m up everything would otherwise be fog colour.
      scene.fog = null;
      setTopHeight(260);
    } else {
      snapFollowCamera(camera, player.group.position);
    }
    const controls = setupControls(renderer.domElement);
    // In the top view the zoom inputs below drive the debug height instead
    // of follow zoom (branch lives in each listener via topping()).
    // Desktop zoom: +/- keys and mouse wheel (touch uses pinch). In the top
    // view the same inputs drive the debug height instead of follow zoom.
    // (topView is declared below; this closure only runs on user input.)
    const topping = (): boolean => topdown || topView;
    window.addEventListener('keydown', (e) => {
      if (topping()) {
        if (e.key === '+' || e.key === '=') setTopHeight(topViewState.h / 1.25);
        if (e.key === '-' || e.key === '_') setTopHeight(topViewState.h * 1.25);
        return;
      }
      if (e.key === '+' || e.key === '=') adjustZoom(-0.15);
      if (e.key === '-' || e.key === '_') adjustZoom(0.15);
    });
    window.addEventListener(
      'wheel',
      (e) => {
        if (topping()) {
          setTopHeight(topViewState.h * (1 + e.deltaY * 0.001));
          return;
        }
        adjustZoom(e.deltaY > 0 ? 0.15 : -0.15);
      },
      { passive: true }
    );
    // Phase 1: ground only — ROVER_LOOP is empty until routes exist.
    let rover: Mover | null = null;
    if (ROVER_LOOP.length > 0) {
      rover = await spawnMover(scene, 'models/space-kit/rover.glb', ROVER_LOOP, 6);
    }
    setupBoard(() => wallet.credits);
    // Phase 1 review controls (WORLD TEST only, debug UI — delete before launch).
    // Phone has no URL bar, so the ?phase= / ?topdown= overrides get buttons.
    let topView = topdown;
    const dbgBar = document.createElement('div');
    dbgBar.style.cssText =
      'position:fixed;left:8px;bottom:8px;z-index:30;display:flex;gap:8px;';
    const mkBtn = (label: string): HTMLButtonElement => {
      const b = document.createElement('button');
      b.textContent = label;
      b.style.cssText = 'padding:10px 14px;font-size:14px;opacity:0.9;';
      dbgBar.appendChild(b);
      return b;
    };
    const dayBtn = mkBtn('Day');
    const nightBtn = mkBtn('Night');
    const liveBtn = mkBtn('Live');
    const topBtn = mkBtn('Top');
    const topInBtn = mkBtn('Top+');
    const topOutBtn = mkBtn('Top−');
    document.body.appendChild(dbgBar);
    // Active-mode highlight: the tapped phase button goes full opacity +
    // bold, the others dim. Otherwise Day-vs-Live-vs-Night is guesswork.
    const phaseBtns = [dayBtn, nightBtn, liveBtn];
    const markActive = (active: HTMLButtonElement): void => {
      for (const b of phaseBtns) {
        b.style.opacity = b === active ? '1' : '0.55';
        b.style.fontWeight = b === active ? '700' : '400';
      }
    };
    dayBtn.addEventListener('click', () => {
      setForcedPhase(PHASE_DAY);
      markActive(dayBtn);
    });
    nightBtn.addEventListener('click', () => {
      setForcedPhase(PHASE_NIGHT);
      markActive(nightBtn);
    });
    liveBtn.addEventListener('click', () => {
      setForcedPhase(null);
      markActive(liveBtn);
    });
    markActive(liveBtn); // default = live server time
    // Dev-only top-view zoom buttons (phone has no keys/wheel): step the
    // straight-down height in/out. No-ops in follow-cam mode.
    topInBtn.addEventListener('click', () => {
      if (topping()) setTopHeight(topViewState.h / 1.25);
    });
    topOutBtn.addEventListener('click', () => {
      if (topping()) setTopHeight(topViewState.h * 1.25);
    });
    topBtn.addEventListener('click', () => {
      topView = !topView;
      if (topView) {
        scene.fog = null; // debug only: fog would white out a 260 m shot
        setTopHeight(topViewState.h);
      } else {
        const bg = scene.background;
        scene.fog = new THREE.Fog(
          bg instanceof THREE.Color ? bg.getHex() : 0xf6b8a0,
          FOG_NEAR,
          FOG_FAR
        );
        camera.near = CAM_NEAR;
        camera.far = CAM_FAR;
        camera.updateProjectionMatrix();
        renderer.domElement.style.cursor = '';
        snapFollowCamera(camera, player.group.position);
      }
    });
    let updateSky = attachSky(scene, refs);
    const clockLine = (): string => {
      const now = Date.now() + serverDelta;
      const phase = updateSky(now);
      return `${fmtSol(now)} (${phase}, server time) · Δ${serverDelta}ms`;
    };
    // Debug readout that diagnoses framing issues: which camera is live,
    // its height/range, and whether fog is on. Read this off any screenshot.
    const camLine = (): string =>
      topping()
        ? `cam: top H=${topViewState.h.toFixed(0)} @[${topViewState.x.toFixed(0)},${topViewState.z.toFixed(0)}] far=${camera.far.toFixed(0)} near=${camera.near} fog=${scene.fog ? 'on' : 'off'}`
        : `cam: follow zoom=${getZoom().toFixed(2)} far=${camera.far.toFixed(0)} fog=${scene.fog ? 'on' : 'off'}`;
    const audio = setupAudio();
    const vela = setupVela();
    vela.say(
      velaGreeting(initStreak === 0 && initReport.length === 0, initReport.length)
    );
    // Fault + storm alerts (M4): announce onsets only, never repeats.
    const lastFaults = { power: 'none', oxygen: 'none', life: 'none', network: 'none' };
    let lastStorm: string | null = null;
    setupDamage(refs, (snap, faults) => {
      for (const sys of ['power', 'oxygen', 'life', 'network'] as const) {
        if (faults[sys] !== 'none' && lastFaults[sys] === 'none') {
          vela.say(velaFault(sys, faults[sys]));
          audio.sfx('alarm');
        }
        lastFaults[sys] = faults[sys];
      }
      const sev = snap.forecast.severity ?? null;
      if (sev !== null && sev !== lastStorm) {
        vela.say(velaStorm(sev));
        audio.sfx('alarm');
      }
      lastStorm = sev;
    });
    const { openJob } = setupJobs({
      onCredits: (net) => {
        wallet.credits += net;
      },
      sfx: (n) => audio.sfx(n),
      onDeck: () => {
        void openDeck(
          (t) => vela.say(t),
          () => audio.sfx('rocket')
        );
      },
    });
    const goCallback = (b: { id: string; name: string }): void => {
      openJob(b.id, b.name);
    };
    let prompts = setupPrompts(refs, goCallback);
    // Dev-editor live apply: rebuild the world from the (mutated) town data,
    // respawn the player where they stood, rewire sky + prompts. Nothing
    // else in the session is disturbed (controls, board, debug bar persist).
    async function rebuildWorld(): Promise<void> {
      const px = player.group.position.clone();
      refs = await buildWorld(scene, renderer);
      updateSky = attachSky(scene, refs);
      player = await spawnPlayer(scene, {
        username: playerName,
        snoovatarUrl: playerSnoov,
      });
      player.group.position.copy(px);
      // The old handle owns DOM (bubble + GO button) and a key listener:
      // dispose it or every rebuild leaves a frozen duplicate on screen.
      prompts.dispose();
      prompts = setupPrompts(refs, goCallback);
      if (topping()) applyTopView();
      else snapFollowCamera(camera, player.group.position);
      reportWorldStats(renderer, [lastPhase, camLine()]);
    }
    let last = performance.now();
    let lastPhase = '';
    // Mobile shadow kill-switch (Part A2): touch device holding under
    // 50 fps for 3 s loses real shadows (blob shadows stay).
    const isTouch = window.matchMedia('(pointer: coarse)').matches;
    let fpsEma = 60;
    let lowFpsTime = 0;
    let shadowsKilled = false;
    const tick = (): void => {
      const now = performance.now();
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (dt > 0) {
        fpsEma += (1 / dt - fpsEma) * 0.05;
        if (isTouch && !shadowsKilled && refs.sun.castShadow) {
          if (fpsEma < 50) lowFpsTime += dt;
          else lowFpsTime = 0;
          if (lowFpsTime > 3) {
            refs.sun.castShadow = false;
            shadowsKilled = true;
            setRiskSection('WORLD TEST: town scene', [
              'shadows OFF (mobile fps < 50 for 3 s)',
            ]);
          }
        }
      }
      lastPhase = clockLine();
      const { move } = controls;
      const p = player.group.position;
      p.x += move.x * PLAYER_SPEED * dt;
      p.z += move.y * PLAYER_SPEED * dt;
      // Walkable area is a circle around the plaza.
      const fromCentre = Math.hypot(p.x, p.z);
      if (fromCentre > TOWN_RADIUS) {
        p.x = (p.x / fromCentre) * TOWN_RADIUS;
        p.z = (p.z / fromCentre) * TOWN_RADIUS;
      }
      for (const c of refs.colliders) {
        const dx = p.x - c.x;
        const dz = p.z - c.z;
        const d = Math.hypot(dx, dz);
        const min = c.r + PLAYER_RADIUS;
        if (d < min && d > 0.0001) {
          p.x = c.x + (dx / d) * min;
          p.z = c.z + (dz / d) * min;
        }
      }
      player.update(
        dt,
        move,
        camera,
        Math.min(1, Math.max(0, refs.sun.intensity / 2.7))
      );
      refs.tickDamage(dt);
      refs.setBlobFallback(!refs.sun.castShadow);
      rover?.update(dt);
      if (!topdown && !topView) updateFollowCamera(camera, p, dt);
      // Shadow box rides the player (Part A2); skipped in top view
      // (the 260 m ortho shot doesn't need player tracking).
      if (!topdown && !topView && refs.sun.castShadow) updateSunFollow(refs, p);
      prompts.update(camera, p);
      requestAnimationFrame(tick);
    };
    tick();

    // Dev-only transform editor (move / rotate / scale buildings live in
    // the top view, copy the spec snippet back). Same debug bundle as the
    // Top/Day buttons — stripped before launch, never in prod.
    const editor = setupDevEditor(renderer.domElement, scene, dbgBar, {
      isTopActive: topping,
      panPixels,
      groundAt,
      apply: async () => {
        await rebuildWorld();
        editor.resync();
      },
    });

    reportWorldStats(renderer, [lastPhase, camLine(), `ready in ${loadMs} ms`, `shadows ${refs.sun.castShadow ? 'on' : 'off (mobile fps kill)'} · exposure 0.9`]);
    setInterval(() => reportWorldStats(renderer, [lastPhase, camLine(), `ready in ${loadMs} ms`, `shadows ${refs.sun.castShadow ? 'on' : 'off (mobile fps kill)'} · exposure 0.9`]), 3000);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    setRiskSection('WORLD TEST: town scene', [
      `RESULT: FAIL — ${msg.slice(0, 200)}`,
    ]);
  }
}
