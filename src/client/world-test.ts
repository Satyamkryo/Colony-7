import * as THREE from 'three';
import { buildWorld, reportWorldStats } from './world/scene';
import { attachSky, setForcedPhase, PHASE_DAY, PHASE_NIGHT } from './world/sky';
import { spawnMover, type Mover } from './world/movers';
import { ROVER_LOOP, TOWN_RADIUS } from './world/town';
import { CAM_FAR, CAM_FOV, CAM_NEAR, FOG_FAR, FOG_NEAR, PLAYER_RADIUS, PLAYER_SPEED } from './config';
import { setupControls } from './player/controls';
import { spawnPlayer } from './player/avatar';
import { adjustZoom, snapFollowCamera, updateFollowCamera } from './player/camera';
import { setupPrompts } from './player/prompts';
import { setupBoard } from './ui/board';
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
    `treasury ${snap.treasury} · robots ${snap.robotsWorking}w/${snap.robotsBroken}b · crates ${snap.crates}`,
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
    const refs = await buildWorld(scene, renderer);
    // Medium-close follow camera (the planet demo used a wide 75° lens).
    camera.fov = CAM_FOV;
    camera.near = CAM_NEAR;
    camera.far = CAM_FAR;
    camera.updateProjectionMatrix();

    // Server backbone: identity, server-time delta, first colony snapshot.
    let serverDelta = 0;
    let playerName = 'stranger';
    let playerSnoov: string | null = null;
    const wallet = { credits: 0 };
    try {
      const res = await fetch('/api/init');
      if (res.ok) {
        const init = (await res.json()) as InitResponse;
        if (init.type === 'colony-init') {
          serverDelta = init.colony.now - Date.now();
          playerName = init.player?.username ?? 'stranger';
          playerSnoov = init.player?.snoovatarUrl ?? null;
          wallet.credits = init.player?.credits ?? 0;
          const sys = serverLines(init.colony);
          setRiskSection('WORLD TEST: server', [
            `you: ${playerName} · credits ${init.player?.credits ?? 0} · streak ${init.player?.streak ?? 0}`,
            ...sys,
            init.report.length > 0 ? `since last visit: ${init.report[0]}` : 'first visit (no report)',
            `visitors: ${init.visitors.length}`,
          ]);
        }
      }
    } catch {
      setRiskSection('WORLD TEST: server', ['init fetch failed (offline mode)']);
    }

    const player = await spawnPlayer(scene, {
      username: playerName,
      snoovatarUrl: playerSnoov,
    });
    const topdown = new URLSearchParams(window.location.search).get('topdown') === '1';
    if (topdown) {
      // Phase 1 review aid: ?topdown=1 parks a straight-down debug camera
      // (y = 260) for the layout screenshot. Fog is killed in this mode
      // only — at 260 m up everything would otherwise be fog colour.
      // near = 50: ~0.08 mm depth precision at 260 m, so the 5–15 mm ground
      // layers stop z-fighting (near = 0.5 gives ~8 mm — white bars).
      scene.fog = null;
      camera.position.set(0, 260, 0.01);
      camera.near = 50;
      camera.updateProjectionMatrix();
      camera.lookAt(0, 0, 0);
    } else {
      snapFollowCamera(camera, player.group.position);
    }
    const controls = setupControls(renderer.domElement);
    // Desktop zoom: +/- keys and mouse wheel (touch uses pinch).
    window.addEventListener('keydown', (e) => {
      if (e.key === '+' || e.key === '=') adjustZoom(-0.15);
      if (e.key === '-' || e.key === '_') adjustZoom(0.15);
    });
    window.addEventListener('wheel', (e) => adjustZoom(e.deltaY > 0 ? 0.15 : -0.15), {
      passive: true,
    });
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
    topBtn.addEventListener('click', () => {
      topView = !topView;
      if (topView) {
        scene.fog = null; // debug only: fog would white out a 260 m shot
        camera.position.set(0, 260, 0.01);
        // near = 50: ~0.08 mm precision at 260 m, so the 5–15 mm ground
        // layers stop z-fighting (near = 0.5 gives ~8 mm — white bars).
        camera.near = 50;
        camera.updateProjectionMatrix();
        camera.lookAt(0, 0, 0);
      } else {
        const bg = scene.background;
        scene.fog = new THREE.Fog(
          bg instanceof THREE.Color ? bg.getHex() : 0xf6b8a0,
          FOG_NEAR,
          FOG_FAR
        );
        camera.near = CAM_NEAR;
        camera.updateProjectionMatrix();
        snapFollowCamera(camera, player.group.position);
      }
    });
    const updateSky = attachSky(scene, refs);
    const clockLine = (): string => {
      const now = Date.now() + serverDelta;
      const phase = updateSky(now);
      return `${fmtSol(now)} (${phase}, server time) · Δ${serverDelta}ms`;
    };
    const prompts = setupPrompts(refs, (name) => {
      const nameEl = document.querySelector('[data-name]');
      const size = nameEl
        ? window.getComputedStyle(nameEl).fontSize
        : 'unknown';
      setRiskSection('WORLD TEST: action', [
        `GO tapped: ${name} (jobs land Monday)`,
        `bubble name computed size: ${size}`,
      ]);
    });
    let last = performance.now();
    let lastPhase = '';
    const tick = (): void => {
      const now = performance.now();
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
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
      player.update(dt, move);
      rover?.update(dt);
      if (!topdown && !topView) updateFollowCamera(camera, p, dt);
      prompts.update(camera, p);
      requestAnimationFrame(tick);
    };
    tick();

    reportWorldStats(renderer, [lastPhase]);
    setInterval(() => reportWorldStats(renderer, [lastPhase]), 3000);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    setRiskSection('WORLD TEST: town scene', [
      `RESULT: FAIL — ${msg.slice(0, 200)}`,
    ]);
  }
}
