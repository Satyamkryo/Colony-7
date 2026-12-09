import * as THREE from 'three';
import { buildWorld, reportWorldStats, updateShadowRig } from './world/scene';
import { windowGlowMats } from './world/loader';
import { attachSky, setForcedPhase, PHASE_DAY, PHASE_NIGHT } from './world/sky';
import { spawnMover, type Mover } from './world/movers';
import { setupRocket, PARKED_MS } from './world/rocket';
import { CONVOY_RUNS, convoyLoop, ROBOT_RUNS, TOWN_RADIUS } from './world/town';
import { CAM_FAR, CAM_FOV, CAM_NEAR, CONVOY_SPEED, DEV, FOG_FAR, FOG_NEAR, PLAYER_RADIUS, PLAYER_SPEED } from './config';
import { setupControls } from './player/controls';
import { spawnPlayer } from './player/avatar';
import { setupPresence } from './presence';
import { suitByIndex, type Suit } from './colonist';
import { adjustZoom, getZoom, snapFollowCamera, updateFollowCamera } from './player/camera';
import { setupPrompts } from './player/prompts';
import { setupChat } from './ui/chat';
import { setupJobs, taskTitle, DIFF_LABEL } from './jobs/jobs';
import { openDevTester } from './jobs/dev-tester';
import { setupDamage } from './world/damage';
import { marsHeight } from './world/terrain';
import type { AudioApi } from './audio/audio';
import { setupVela } from './vela/vela';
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

// The town boots directly (no WORLD TEST button since the template planet
// demo died). Reload the post to restart.

// Set once the town takes over the scene: late-arriving risk-test cards
// (async image loads) must not add themselves to the world.
export let worldActive = false;

// Dive fog driver slot: the sky rewrites fog every tick, so the dive's
// height-driven values are applied from inside the tick (null = off).
const fogSlot: { fn: (() => void) | null } = { fn: null };

export interface TownDeps {
  /** Shared audio (set up at title boot so Start unlocks it). */
  audio: AudioApi;
  /** Boot stage hooks for the loading screen (real milestones, not guesses). */
  onStage: (stage: 'init' | 'build') => void;
  /** Town failed to build: the loading screen must show Retry, never hang. */
  onFatal: (message: string) => void;
}

export interface TownHandle {
  /** Resolves when the town + player are ready to play. */
  ready: Promise<void>;
  /** Player input + follow camera: false on title/dive, true in play. */
  setPlaying: (v: boolean) => void;
  /** Vela's greeting / return report — call after the HUD fades in. */
  greet: () => void;
  /** Live refs (colliders, prompts, sun) for settings + dive. */
  getRefs: () => Awaited<ReturnType<typeof buildWorld>> | null;
  /** Player position for the dive glide target. */
  getPlayerPos: () => THREE.Vector3 | null;
  /** Dive handoff: park the camera over the dome (fog off). */
  enterTopView: () => void;
  /** Slow drift while the top view holds; returns the look target. */
  driftTop: (time: number) => THREE.Vector3;
  /** Restore fog + ranges when leaving the top view (no snap). */
  exitTopView: () => void;
  /** Dive fog driver: called after the sky writes fog each tick (null = off). */
  setFogOverride: (fn: (() => void) | null) => void;
}

export function startTown(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  camera: THREE.PerspectiveCamera,
  deps: TownDeps
): TownHandle {
  let setPlayingFn: (v: boolean) => void = () => {};
  let greetFn: () => void = () => {};
  let refsOut: Awaited<ReturnType<typeof buildWorld>> | null = null;
  let playerPosOut: THREE.Vector3 | null = null;
  const topFns: {
    enter: () => void;
    drift: (t: number) => THREE.Vector3;
    exit: () => void;
  } = {
    enter: () => {},
    drift: (_t) => new THREE.Vector3(0, 0, 0),
    exit: () => {},
  };
  const ready = startWorld(scene, renderer, camera, deps, (fn) => {
    setPlayingFn = fn.setPlaying;
    greetFn = fn.greet;
    refsOut = fn.refs;
    playerPosOut = fn.playerPos;
    topFns.enter = fn.enterTopView;
    topFns.drift = fn.driftTop;
    topFns.exit = fn.exitTopView;
  });
  return {
    ready,
    setPlaying: (v) => setPlayingFn(v),
    greet: () => greetFn(),
    getRefs: () => refsOut,
    getPlayerPos: () => playerPosOut,
    enterTopView: () => topFns.enter(),
    driftTop: (t) => topFns.drift(t),
    exitTopView: () => topFns.exit(),
    setFogOverride: (fn) => {
      fogSlot.fn = fn;
    },
  };
}

async function startWorld(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  camera: THREE.PerspectiveCamera,
  deps: TownDeps,
  onBoot: (handles: {
    setPlaying: (v: boolean) => void;
    greet: () => void;
    refs: Awaited<ReturnType<typeof buildWorld>>;
    playerPos: THREE.Vector3;
    enterTopView: () => void;
    driftTop: (t: number) => THREE.Vector3;
    exitTopView: () => void;
    setFogOverride: (fn: (() => void) | null) => void;
  }) => void
): Promise<void> {
  try {
    renderer.setPixelRatio(Math.min(window.devicePixelRatio ?? 1, 1.5));
    worldActive = true;
    // Server backbone: identity, server-time delta, first colony snapshot.
    let serverDelta = 0;
    let playerName = 'stranger';
    let loggedIn = false;
    let playerSnoov: string | null = null;
    // Guest session (Part 10): logged-out players get a server-dealt
    // Guest-NNN name + colonist suit, kept stable for the session.
    const GUEST_KEY = 'c7-guest';
    let guestToken: string | null = null;
    let guestSuit: Suit | null = null;
    const readGuest = (): { name: string; suit: number; token: string } | null => {
      try {
        const raw = window.sessionStorage.getItem(GUEST_KEY);
        if (!raw) return null;
        const g = JSON.parse(raw) as { name?: unknown; suit?: unknown; token?: unknown };
        if (typeof g.name !== 'string' || typeof g.suit !== 'number') return null;
        if (!/^Guest-\d{3}$/.test(g.name)) return null;
        if (typeof g.token !== 'string' || !/^[A-Za-z0-9-]{1,32}$/.test(g.token)) return null;
        return { name: g.name, suit: g.suit, token: g.token };
      } catch {
        return null;
      }
    };
    const writeGuest = (g: { name: string; suit: number; token: string }): void => {
      try {
        window.sessionStorage.setItem(GUEST_KEY, JSON.stringify(g));
      } catch {
        // Private mode: guest lasts this page load.
      }
    };
    // Authoritative coins: only a server balance newer than the last
    // applied write may land. Polls never carry credits, so they can never
    // roll the pill back over a fresher reward.
    const wallet = { credits: 0, at: 0 };
    const setWallet = (balance: number, balanceAt: number): void => {
      if (balanceAt < wallet.at) return;
      wallet.credits = balance;
      wallet.at = balanceAt;
    };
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
              loggedIn = init.player != null;
              playerSnoov = init.player?.snoovatarUrl ?? null;
              if (!loggedIn && init.guest) {
                const stored = readGuest();
                const session = stored ?? {
                  name: init.guest.name,
                  suit: init.guest.suit,
                  token: `g${Math.random().toString(36).slice(2, 12)}`,
                };
                writeGuest(session);
                playerName = session.name;
                guestToken = session.token;
                guestSuit = suitByIndex(session.suit);
              }
              wallet.credits = init.player?.credits ?? 0;
              wallet.at = init.colony.now;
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
        } finally {
          // Init (or its offline fallback) is done: forecast stage reached.
          deps.onStage('init');
        }
      })();
      const [r] = await Promise.all([
        buildWorld(scene, renderer),
        initPromise,
      ]);
      refs = r;
      // Flat-mesh hunt (DEV or ?flatscan=1): log every mesh whose world
      // box is thin (< 0.2 m tall) and sits within 0.5 m of the ground,
      // unless it is tagged groundOK (roads, plaza, lawns, terrain,
      // dashes, blob shadows). Name + material + creator pin the culprit.
      try {
        const params = new URLSearchParams(window.location.search);
        if (DEV || params.has('flatscan')) {
          const fbox = new THREE.Box3();
          scene.traverse((o) => {
            if (!(o instanceof THREE.Mesh)) return;
            if (o.userData.groundOK) return;
            fbox.setFromObject(o);
            const h = fbox.max.y - fbox.min.y;
            const w = Math.max(fbox.max.x - fbox.min.x, fbox.max.z - fbox.min.z);
            if (h < 0.2 && fbox.min.y < 0.5 && w > 0.05) {
                const mat = o.material as THREE.Material & { color?: THREE.Color };
                const col =
                  mat?.color instanceof THREE.Color
                    ? `#${mat.color.getHexString()}`
                    : '?';
                console.info(
                  `c7:flatmesh name=${o.name || '(anon)'} geo=${o.geometry?.type} ` +
                    `mat=${mat?.type} color=${col} ` +
                    `y=[${fbox.min.y.toFixed(2)},${fbox.max.y.toFixed(2)}] ` +
                    `x=[${fbox.min.x.toFixed(1)},${fbox.max.x.toFixed(1)}] ` +
                    `z=[${fbox.min.z.toFixed(1)},${fbox.max.z.toFixed(1)}] ` +
                    `creator=${String(o.userData.creator ?? 'unknown')}`
                );
              }
          });
        }
      } catch {
        // Scan is diagnostics only; never break the boot.
      }
      // World geometry is on stage: greenhouse stage reached.
      deps.onStage('build');
    }
    const loadMs = Math.round(performance.now() - t0);
    // Medium-close follow camera (the planet demo used a wide 75° lens).
    camera.fov = CAM_FOV;
    camera.near = CAM_NEAR;
    camera.far = CAM_FAR;
    camera.updateProjectionMatrix();

    const player = await spawnPlayer(scene, {
      username: playerName,
      snoovatarUrl: playerSnoov,
      ...(guestSuit ? { suit: guestSuit } : {}),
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
    const topdown =
      DEV && new URLSearchParams(window.location.search).get('topdown') === '1';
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
    // Input stays off until the game enters play (after title/dive).
    controls.enabled = false;
    let playing = false;
    // In the top view the zoom inputs below drive the debug height instead
    // of follow zoom (branch lives in each listener via topping()).
    // Desktop zoom: +/- keys and mouse wheel (touch uses pinch). In the top
    // view the same inputs drive the debug height instead of follow zoom.
    // (topView is declared below; this closure only runs on user input.)
    // Gated: without DEV the top view doesn't exist, so this is always false.
    const topping = (): boolean => DEV && (topdown || topView);
    window.addEventListener('keydown', (e) => {
      if (topping()) {
        if (e.key === '+' || e.key === '=') setTopHeight(topViewState.h / 1.25);
        if (e.key === '-' || e.key === '_') setTopHeight(topViewState.h * 1.25);
        return;
      }
      if (e.key === '+' || e.key === '=') adjustZoom(-0.15);
      if (e.key === '-' || e.key === '_') adjustZoom(0.15);
    });
    // Wheel zoom lives on the canvas, not the window: scrolling inside
    // UI overlays (board sheet, modals, toasts) must not zoom the camera.
    renderer.domElement.addEventListener(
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
    // Convoy shuttles (permanent game code): 4 KayKit vans run the tyre
    // tracks out and back — gate stub → airlock → Mars → base — staggered
    // starts so they read as traffic, not a conga line.
    //
    // The marks are drawn as a CatmullRom through the track points
    // (scene.ts), so the excursion is densified along the same curve:
    // straight chords would cut up to ~1 m inside at bends.
    const expandTrackLoop = (built: {
      loop: [number, number][];
      trackAt: number;
      trackLen: number;
    }): [number, number][] => {
      const { loop, trackAt, trackLen } = built;
      const out = loop.slice(trackAt, trackAt + trackLen);
      const curve = new THREE.CatmullRomCurve3(
        out.map(([x, z]) => new THREE.Vector3(x, 0, z))
      );
      const dense = curve
        .getSpacedPoints(20)
        .map((p): [number, number] => [p.x, p.z]);
      const end = loop[loop.length - 1] ?? ([0, 0] as [number, number]);
      return [
        ...loop.slice(0, trackAt),
        ...dense,
        ...dense.slice(0, -1).reverse(),
        end,
      ];
    };
    const movers: Mover[] = [];
    for (const [i, run] of CONVOY_RUNS.entries()) {
      const loop = expandTrackLoop(convoyLoop(run.track));
      const startIndex = Math.floor((loop.length * i) / CONVOY_RUNS.length);
      movers.push(
        await spawnMover(scene, run.model, loop, CONVOY_SPEED, 2, {
          tint: run.tint,
          startIndex,
          heightAt: marsHeight,
        })
      );
    }
    // Dome robots (permanent game code): 4 small Quaternius mechs patrol
    // the inner-ring footpaths — plaza, ring sidewalk, two spoke sidewalks.
    // Stock paint (no tints), staggered starts, stroll speeds. Outer ring
    // stays vehicle-only.
    for (const [i, run] of ROBOT_RUNS.entries()) {
      const startIndex = Math.floor((run.loop.length * i) / ROBOT_RUNS.length);
      movers.push(
        await spawnMover(scene, run.model, run.loop, run.speed, 0.8, {
          startIndex,
          heightAt: marsHeight,
        })
      );
    }
    // Landing pad rocket (south track end): parks empty, lands on server
    // rocket events, takes off again. ?rocket=1 exposes a test handle.
    const rocketApi = await setupRocket(scene);
    try {
      const qp = new URLSearchParams(window.location.search);
      if (DEV || qp.has('rocket')) {
        (window as unknown as { __c7rocket?: unknown }).__c7rocket = rocketApi;
      }
    } catch {
      // Diagnostics only; never break the boot.
    }
    const board = setupBoard(() => wallet.credits, {
      guest: () => !loggedIn,
    });
    // Phase 1 review controls (WORLD TEST only, debug UI — delete before launch).
    // Phone has no URL bar, so the ?phase= / ?topdown= overrides get buttons.
    // Gated: with DEV = false no debug UI shows.
    let topView = topdown;
    let dbgBar: HTMLDivElement | null = null;
    if (DEV) {
    const bar = document.createElement('div');
    dbgBar = bar;
    bar.style.cssText =
      'position:fixed;left:8px;bottom:8px;z-index:30;display:flex;gap:8px;';
    const mkBtn = (label: string): HTMLButtonElement => {
      const b = document.createElement('button');
      b.textContent = label;
      b.style.cssText = 'padding:10px 14px;font-size:14px;opacity:0.9;';
      bar.appendChild(b);
      return b;
    };
    const dayBtn = mkBtn('Day');
    const nightBtn = mkBtn('Night');
    const liveBtn = mkBtn('Live');
    const topBtn = mkBtn('Top');
    const topInBtn = mkBtn('Top+');
    const topOutBtn = mkBtn('Top−');
    const gamesBtn = mkBtn('Games');
    gamesBtn.addEventListener('click', () => openDevTester());
    if (dbgBar) document.body.appendChild(dbgBar);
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
    } // end DEV debug bar
    const updateSkyRaw = attachSky(scene, refs);
    // Dive fog driver runs after the sky writes fog each tick, so the dive
    // can hold height-driven fog without fighting the sky clock.
    const updateSky = (now: number): string => {
      const phase = updateSkyRaw(now);
      fogSlot.fn?.();
      return phase;
    };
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
    const vela = setupVela();
    // No bubble on the title screen or during the dive: everything queues
    // and the first message shows only after the HUD has faded in.
    vela.setHeld(true);
    // Vela's greeting / return report waits for the HUD fade-in, never the dive.
    const greet = (): void => {
      vela.setHeld(false);
      vela.say(
        velaGreeting(initStreak === 0 && initReport.length === 0, initReport.length)
      );
    };
    // Fault + storm alerts (M4): announce onsets only, never repeats.
    const lastFaults = { power: 'none', oxygen: 'none', life: 'none', network: 'none' };
    let lastStorm: string | null = null;
    let seenRocketAt = -1;
    setupDamage(refs, (snap, faults) => {
      for (const sys of ['power', 'oxygen', 'life', 'network'] as const) {
        if (faults[sys] !== 'none' && lastFaults[sys] === 'none') {
          vela.say(velaFault(sys, faults[sys]));
        }
        lastFaults[sys] = faults[sys];
      }
      const sev = snap.forecast.severity ?? null;
      if (sev !== null && sev !== lastStorm) {
        vela.say(velaStorm(sev));
      }
      lastStorm = sev;
      // Rocket watch: a fresh server landing plays the descent; a recent
      // one at boot is already parked (catch-up, no replay).
      if (typeof snap.lastRocketAt === 'number') {
        if (seenRocketAt < 0) {
          seenRocketAt = snap.lastRocketAt;
          const age = Date.now() - snap.lastRocketAt;
          if (age >= 0 && age < PARKED_MS) rocketApi.setParked(PARKED_MS - age);
        } else if (snap.lastRocketAt !== seenRocketAt) {
          seenRocketAt = snap.lastRocketAt;
          vela.say('Rocket on final. Clear the pad.');
          rocketApi.notifyLanding();
        }
      }
    });
    const { openJob } = setupJobs({
      onCredits: (net, balance, balanceAt) => {
        setWallet(balance, balanceAt);
        board.pulseCredits(balance, net);
      },
      getTasks: () => board.getTasks(),
      isGuest: () => !loggedIn,
      guestId: () => guestToken,
    });
    const goCallback = (b: { id: string; name: string }): void => {
      openJob(b.id, b.name);
    };
    // Prompt bubble shows the live assignment: location line, task line
    // with a coloured difficulty pill, tap GO line.
    const prompts = setupPrompts(refs, goCallback, (b) => {
      const a = board.getTasks()[b.id];
      if (!a) return null;
      return { loc: b.name, task: taskTitle(a.type, b.id), diff: DIFF_LABEL[a.difficulty] };
    });
    // Live presence (Step 2): heartbeat our position, render remote
    // players. Guests never broadcast and see nobody. Velocity + facing
    // ride every fix so remotes interpolate instead of teleporting.
    let pvx = 0;
    let pvz = 0;
    let pface: 1 | -1 = 1;
    let lastPX = player.group.position.x;
    let lastPZ = player.group.position.z;
    const presence = setupPresence(scene, {
      getUserId: () => (loggedIn ? playerName : null),
      getPos: () => player.group.position,
      getVel: () => ({ x: pvx, z: pvz }),
      getFacing: () => pface,
      getSnoov: () => playerSnoov,
      isLoggedIn: () => loggedIn,
      onCount: (n) => setRiskSection('presence', [`live players: ${n}`]),
    });
    // Live chat (Step 1): panel + own-avatar bubbles. Remote positions
    // arrive on the same channel and feed presence (ignoring our echo).
    const chatModCache = (() => {
      let cached: boolean | null = null;
      return async (): Promise<boolean> => {
        if (cached !== null) return cached;
        try {
          const res = await fetch('/api/chat/mod');
          cached =
            res.ok &&
            ((await res.json()) as { mod?: boolean }).mod === true;
        } catch {
          cached = false;
        }
        return cached;
      };
    })();
    const chat = setupChat({
      controls,
      getUsername: () => playerName,
      getSnoov: () => playerSnoov,
      isLoggedIn: () => loggedIn,
      isMod: chatModCache,
      onPresence: (m) => presence.ingest(m),
      onRemoteBubble: (u, t, e) => presence.showBubble(u, t, e),
    });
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
        if (isTouch && !shadowsKilled && refs.anyShadows()) {
          if (fpsEma < 50) lowFpsTime += dt;
          else lowFpsTime = 0;
          if (lowFpsTime > 3) {
            refs.shadowKilled = true;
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
      // Before play (title/dive) the player stands still and the follow
      // camera stays parked: the game drives the camera until handoff.
      if (playing) {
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
      }
      player.update(
        dt,
        playing ? move : { x: 0, y: 0 },
        camera,
        Math.min(1, Math.max(0, (refs.sun.intensity + refs.moon.intensity * 2) / 2.7))
      );
      // Presence velocity: smoothed displacement per second, same facing
      // rule as the local card mirror, so remotes lean and flip with us.
      if (dt > 0) {
        const f = Math.min(1, dt * 8);
        pvx += ((p.x - lastPX) / dt - pvx) * f;
        pvz += ((p.z - lastPZ) / dt - pvz) * f;
        lastPX = p.x;
        lastPZ = p.z;
      }
      if (playing && move.x > 0.05) pface = 1;
      else if (playing && move.x < -0.05) pface = -1;
      refs.tickDamage(dt);
      refs.setBlobFallback(!refs.anyShadows());
      for (const m of movers) m.update(dt);
      rocketApi.update(dt);
      if (playing && !topdown && !topView) updateFollowCamera(camera, p, dt);
      // Shadow rig rides the player (FIX §1–2); skipped in top view
      // (the 260 m ortho shot doesn't need player tracking). Runs even
      // with shadows off so re-enable is seamless.
      if (playing && !topdown && !topView) updateShadowRig(refs, p);
      if (playing) prompts.update(camera, p);
      if (playing) chat.update(camera, p);
      if (playing) presence.update(camera, dt);
      requestAnimationFrame(tick);
    };
    tick();

    onBoot({
      setPlaying: (v) => {
        playing = v;
        controls.enabled = v;
      },
      greet,
      refs,
      playerPos: player.group.position,
      enterTopView: () => {
        topViewState.x = 0;
        topViewState.z = 0;
        scene.fog = null;
        applyTopView();
      },
      driftTop: (time) => {
        topViewState.x = 10 * Math.sin(time * 0.15);
        topViewState.z = 10 * Math.cos(time * 0.13);
        applyTopView();
        return new THREE.Vector3(topViewState.x, 0, topViewState.z);
      },
      exitTopView: () => {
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
      },
      setFogOverride: (fn) => {
        fogSlot.fn = fn;
      },
    });

    // Dev-only transform editor (move / rotate / scale buildings live in
    // the top view, copy the spec snippet back). Same debug bundle as the
    // Top/Day buttons — stripped before launch, never in prod.
    if (DEV && dbgBar) {
      const bar: HTMLDivElement = dbgBar;
      const editor = setupDevEditor(renderer.domElement, scene, bar, {
        isTopActive: topping,
        panPixels,
        groundAt,
        // Live re-seat: no rebuild, no respawn — the building's instances,
        // colliders and prompt move in place, instantly.
        applyLive: (b) => {
          refs.updateBuilding(b);
          editor.resync();
        },
        // Live lamps: posts + globes + glow + colliders rebuilt from LAMPS.
        applyLamps: () => {
          refs.updateLamps();
          editor.resync();
        },
      });
    }

    const nightLine = (): string =>
      `night: ${windowGlowMats.length} window mats, ${refs.lampCount} lamps`;
    reportWorldStats(renderer, [lastPhase, camLine(), `ready in ${loadMs} ms`, nightLine(), `shadows ${refs.anyShadows() ? `on (${refs.shadowCaster() ?? '?'})` : 'off (mobile fps kill)'} · exposure 0.9`]);
    setInterval(() => reportWorldStats(renderer, [lastPhase, camLine(), `ready in ${loadMs} ms`, nightLine(), `shadows ${refs.anyShadows() ? `on (${refs.shadowCaster() ?? '?'})` : 'off (mobile fps kill)'} · exposure 0.9`]), 3000);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    setRiskSection('WORLD TEST: town scene', [
      `RESULT: FAIL — ${msg.slice(0, 200)}`,
    ]);
    // Never sit on a black screen: the loader shows Retry instead.
    deps.onFatal(msg.slice(0, 200));
  }
}
