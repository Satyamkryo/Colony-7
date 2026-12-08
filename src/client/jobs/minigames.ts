// Monday M2: the five job minigames (permanent game code).
// DOM-only, touch-first (≥48px targets), seeded RNG from the server seed.
// Each game resolves {stars} — 0 on timeout, 1–3 on completion. The caller
// measures durationMs and POSTs /api/job/complete.

import type { JobType, TaskDifficulty } from '../../shared/jobs';

export interface MiniOpts {
  difficulty: TaskDifficulty;
  seed: number;
  /** Seconds before the job times out (0 stars). */
  timeLimit?: number;
}

export interface MiniResult {
  stars: 0 | 1 | 2 | 3;
}

function mulberry32(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

/** Task difficulty → 1–3 level driving counts, speeds and zone sizes. */
function level(d: TaskDifficulty): number {
  return d === 'hard' ? 3 : d === 'medium' ? 2 : 1;
}

const BTN =
  'min-height:48px;min-width:48px;font-size:18px;font-weight:700;' +
  'border:3px solid var(--ink-900);border-radius:12px;background:var(--cream-100);' +
  'color:var(--ink-900);padding:10px 14px;cursor:pointer;touch-action:manipulation;';

function header(el: HTMLElement, title: string, hint: string): HTMLElement {
  el.innerHTML =
    `<div class="c7-label" style="margin-bottom:4px">${title}</div>` +
    `<p class="c7-muted" style="margin:0 0 12px">${hint}</p>` +
    `<div class="c7-timer" style="height:10px;background:var(--cream-100);` +
    `border:2px solid var(--ink-900);border-radius:6px;overflow:hidden;margin-bottom:12px">` +
    `<div data-bar style="height:100%;width:100%;background:var(--teal-500)"></div></div>` +
    `<div data-stage style="display:flex;flex-wrap:wrap;gap:10px;justify-content:center"></div>`;
  const stage = el.querySelector('[data-stage]');
  if (!stage) throw new Error('minigame stage missing');
  return stage as HTMLElement;
}

/** Countdown bar; resolves true on timeout (caller resolves 0 stars). */
function runTimer(
  root: HTMLElement,
  seconds: number,
  onTimeout: () => void
): () => void {
  const bar = root.querySelector('[data-bar]');
  const t0 = performance.now();
  let dead = false;
  const id = window.setInterval(() => {
    const left = 1 - (performance.now() - t0) / (seconds * 1000);
    if (bar instanceof HTMLElement) {
      bar.style.width = `${Math.max(0, left * 100).toFixed(1)}%`;
      bar.style.background =
        left < 0.25 ? 'var(--fault-critical)' : 'var(--teal-500)';
    }
    if (left <= 0 && !dead) {
      dead = true;
      window.clearInterval(id);
      onTimeout();
    }
  }, 100);
  return () => window.clearInterval(id);
}

function reroute(
  stage: HTMLElement,
  rng: () => number,
  lvl: number
): Promise<MiniResult> {
  return new Promise((resolve) => {
    const n = 4 + lvl; // 4–7 nodes
    const order = [...Array(n).keys()];
    // Shuffle display positions; labels stay 1..n.
    const pos = [...order].sort(() => rng() - 0.5);
    let next = 0;
    let errors = 0;
    stage.querySelectorAll('button').forEach((b) => b.remove());
    pos.forEach((labelIdx) => {
      const b = document.createElement('button');
      b.textContent = String(labelIdx + 1);
      b.style.cssText = BTN + 'width:56px;height:56px;border-radius:50%;';
      b.addEventListener('click', () => {
        if (labelIdx === next) {
          next++;
          b.style.background = 'var(--teal-500)';
          b.style.color = '#fff';
          if (next >= n) resolve({ stars: (3 - Math.min(2, errors)) as 1 | 2 | 3 });
        } else {
          errors++;
          b.style.background = 'var(--fault-critical)';
          b.style.color = '#fff';
          window.setTimeout(() => {
            b.style.background = 'var(--cream-100)';
            b.style.color = 'var(--ink-900)';
          }, 250);
          if (errors >= 5) resolve({ stars: 0 });
        }
      });
      stage.appendChild(b);
    });
  });
}

function filterSwap(
  stage: HTMLElement,
  rng: () => number,
  lvl: number,
  stop: () => boolean
): Promise<MiniResult> {
  return new Promise((resolve) => {
    const zoneW = [26, 20, 15, 12][lvl] ?? 20;
    const speed = [0.9, 1.2, 1.6, 2.1][lvl] ?? 1.2;
    let round = 0;
    let hits = 0;
    let pos = rng();
    let dir = rng() > 0.5 ? 1 : -1;
    let last = performance.now();
    let raf = 0;
    stage.innerHTML =
      `<div data-track style="position:relative;width:100%;height:56px;background:var(--cream-100);` +
      `border:3px solid var(--ink-900);border-radius:12px;overflow:hidden">` +
      `<div data-zone style="position:absolute;top:0;bottom:0;background:var(--teal-500);opacity:0.55"></div>` +
      `<div data-pin style="position:absolute;top:-4px;bottom:-4px;width:6px;background:var(--ink-900)"></div></div>` +
      `<button data-cap style="${BTN}width:100%;margin-top:10px">CAPTURE</button>`;
    const zone = stage.querySelector('[data-zone]') as HTMLElement;
    const pin = stage.querySelector('[data-pin]') as HTMLElement;
    const cap = stage.querySelector('[data-cap]') as HTMLButtonElement;
    const zoneStart = rng() * (100 - zoneW);
    const target = zoneStart + zoneW / 2;
    const tick = (now: number): void => {
      // Quit abandons the stage: stop driving detached DOM.
      if (stop()) {
        cancelAnimationFrame(raf);
        return;
      }
      const dt = (now - last) / 1000;
      last = now;
      pos += dir * speed * dt * 60 * 0.5;
      if (pos > 100) {
        pos = 100;
        dir = -1;
      }
      if (pos < 0) {
        pos = 0;
        dir = 1;
      }
      zone.style.left = `${zoneStart}%`;
      zone.style.width = `${zoneW}%`;
      pin.style.left = `calc(${pos}% - 3px)`;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    cap.addEventListener('click', () => {
      if (Math.abs(pos - target) <= zoneW / 2) hits++;
      round++;
      if (round >= 3) {
        cancelAnimationFrame(raf);
        resolve({ stars: hits as 0 | 1 | 2 | 3 });
      }
    });
  });
}

function balance(
  stage: HTMLElement,
  rng: () => number,
  lvl: number
): Promise<MiniResult> {
  return new Promise((resolve) => {
    const band = [16, 12, 9, 7][lvl] ?? 12;
    const targets = [rng() * 100, rng() * 100, rng() * 100];
    const vals = [50, 50, 50];
    let checks = 0;
    stage.innerHTML = targets
      .map(
        (_, i) => {
          const t = targets[i] ?? 50;
          const left = Math.max(0, t - band);
          const width = Math.min(100, t + band) - left;
          return (
            `<div style="width:100%;text-align:left"><div class="c7-label" style="margin-bottom:4px">Valve ${i + 1}</div>` +
            `<div data-track="${i}" style="position:relative;height:48px;touch-action:none;cursor:pointer">` +
            `<div style="position:absolute;left:0;right:0;top:20px;height:8px;background:var(--cream-100);` +
            `border:2px solid var(--ink-900);border-radius:6px"></div>` +
            `<div style="position:absolute;left:${left}%;width:${width}%;top:20px;height:8px;` +
            `background:var(--teal-500);opacity:0.55;border-radius:6px"></div>` +
            `<div data-knob="${i}" style="position:absolute;top:6px;width:28px;height:28px;border-radius:50%;` +
            `background:var(--sun-400);border:3px solid var(--ink-900);transform:translateX(-50%)"></div>` +
            `</div></div>`
          );
        }
      )
      .join('') + `<button data-ok style="${BTN}width:100%">STABILIZE</button>`;
    const paint = (i: number): void => {
      const knob = stage.querySelector(`[data-knob="${i}"]`);
      if (knob instanceof HTMLElement) {
        knob.style.left = `${vals[i] ?? 50}%`;
      }
    };
    const setFromEvent = (i: number, clientX: number): void => {
      const track = stage.querySelector(`[data-track="${i}"]`);
      if (!(track instanceof HTMLElement)) return;
      const r = track.getBoundingClientRect();
      vals[i] = Math.min(100, Math.max(0, ((clientX - r.left) / r.width) * 100));
      paint(i);
    };
    targets.forEach((_, i) => {
      const track = stage.querySelector(`[data-track="${i}"]`);
      if (!(track instanceof HTMLElement)) return;
      let dragging = false;
      track.addEventListener('pointerdown', (e) => {
        dragging = true;
        track.setPointerCapture(e.pointerId);
        setFromEvent(i, e.clientX);
      });
      track.addEventListener('pointermove', (e) => {
        if (dragging) setFromEvent(i, e.clientX);
      });
      for (const ev of ['pointerup', 'pointercancel']) {
        track.addEventListener(ev, () => {
          dragging = false;
        });
      }
      paint(i);
    });
    const ok = stage.querySelector('[data-ok]') as HTMLButtonElement;
    ok.addEventListener('click', () => {
      checks++;
      const good = vals.every(
        (v, i) => Math.abs(v - (targets[i] ?? 50)) <= band
      );
      if (good) {
        const stars = checks <= 1 ? 3 : checks <= 3 ? 2 : 1;
        resolve({ stars: stars as 1 | 2 | 3 });
      } else if (checks >= 8) {
        resolve({ stars: 0 });
      } else {
        ok.textContent = `STABILIZE (${checks}, off-balance)`;
      }
    });
  });
}

function reboot(
  stage: HTMLElement,
  rng: () => number,
  lvl: number
): Promise<MiniResult> {
  return new Promise((resolve) => {
    const len = 3 + lvl; // 3–6 steps
    const seq = Array.from({ length: len }, () => Math.floor(rng() * 4));
    let errors = 0;
    let at = 0;
    let accepting = false;
    const pads: HTMLButtonElement[] = [];
    for (let i = 0; i < 4; i++) {
      const b = document.createElement('button');
      b.textContent = ['▲', '●', '■', '◆'][i] ?? '?';
      b.style.cssText = BTN + 'width:60px;height:60px;font-size:24px;';
      b.addEventListener('click', () => {
        if (!accepting) return;
        if (i === seq[at]) {
          b.style.background = 'var(--teal-500)';
          window.setTimeout(() => {
            b.style.background = 'var(--cream-100)';
          }, 200);
          at++;
          if (at >= seq.length) {
            accepting = false;
            resolve({ stars: (3 - Math.min(2, errors)) as 0 | 1 | 2 | 3 });
          }
        } else {
          errors++;
          at = 0;
          if (errors >= 3) {
            accepting = false;
            resolve({ stars: 0 });
            return;
          }
          void playback();
        }
      });
      pads.push(b);
      stage.appendChild(b);
    }
    const playback = async (): Promise<void> => {
      accepting = false;
      await new Promise((r) => window.setTimeout(r, 500));
      for (const s of seq) {
        const b = pads[s];
        if (!b) continue;
        b.style.background = 'var(--sun-400)';
        await new Promise((r) => window.setTimeout(r, 350));
        b.style.background = 'var(--cream-100)';
        await new Promise((r) => window.setTimeout(r, 200));
      }
      at = 0;
      accepting = true;
    };
    void playback();
  });
}

function delivery(
  stage: HTMLElement,
  rng: () => number,
  dest: string,
  stop: () => boolean
): Promise<MiniResult> {
  return new Promise((resolve) => {
    const names = ['Power cells', 'O₂ scrubbers', 'Seed vault'];
    const sysFor = (i: number): string =>
      i === 0 ? 'power' : i === 1 ? 'oxygen' : 'life';
    // Shuffle crate order; one crate matches the destination system.
    const order = [0, 1, 2].sort(() => rng() - 0.5);
    let errors = 0;
    stage.innerHTML =
      `<p style="width:100%;margin:0;font-weight:700">Cargo Bay needs: <b>${dest}</b></p>` +
      order
        .map(
          (ci) =>
            `<button data-c="${ci}" style="${BTN}flex:1;min-width:88px">${names[ci] ?? '?'}</button>`
        )
        .join('') +
      `<button data-load style="${BTN}width:100%;opacity:0.5" disabled>HOLD TO LOAD</button>` +
      `<div data-fill style="width:100%;height:12px;background:var(--cream-100);border:2px solid var(--ink-900);border-radius:6px;overflow:hidden"><div data-fbar style="height:100%;width:0;background:var(--sun-400)"></div></div>`;
    const load = stage.querySelector('[data-load]') as HTMLButtonElement;
    const fbar = stage.querySelector('[data-fbar]') as HTMLElement;
    let holdId = 0;
    let held = 0;
    const finishHold = (done: boolean): void => {
      window.clearInterval(holdId);
      if (done) {
        resolve({ stars: (errors === 0 ? 3 : errors === 1 ? 2 : 1) as 1 | 2 | 3 });
      } else {
        held = 0;
        if (fbar) fbar.style.width = '0';
      }
    };
    stage.querySelectorAll('[data-c]').forEach((el) => {
      (el as HTMLButtonElement).addEventListener('click', () => {
        const ci = parseInt(
          (el as HTMLButtonElement).dataset['c'] ?? '-1',
          10
        );
        if (sysFor(ci) === dest) {
          load.disabled = false;
          load.style.opacity = '1';
          (el as HTMLButtonElement).style.background = 'var(--teal-500)';
        } else {
          errors++;
          if (errors >= 3) {
            resolve({ stars: 0 });
            return;
          }
          (el as HTMLButtonElement).style.background =
            'var(--fault-critical)';
          window.setTimeout(() => {
            (el as HTMLButtonElement).style.background = 'var(--cream-100)';
          }, 300);
        }
      });
    });
    load.addEventListener('pointerdown', () => {
      holdId = window.setInterval(() => {
        // Quit abandons the stage: stop ticking detached DOM.
        if (stop()) {
          window.clearInterval(holdId);
          return;
        }
        held += 100;
        if (fbar) fbar.style.width = `${Math.min(100, (held / 2500) * 100)}%`;
        if (held >= 2500) finishHold(true);
      }, 100);
    });
    for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) {
      load.addEventListener(ev, () => {
        if (held > 0 && held < 2500) finishHold(false);
      });
    }
  });
}

export interface MiniGameOpts extends MiniOpts {
  /** Delivery destination system (power/oxygen/life). */
  dest?: string;
  /** Location-worded title ("Clean the hab windows"); generic per type if omitted. */
  title?: string;
}

/**
 * A running minigame. Quit (✕ / Esc / back gesture) stops its loops and
 * timers and resolves the result to null: the caller must NOT report
 * anything to the server (no fail, no streak, no card).
 */
export interface MiniSession {
  result: Promise<MiniResult | null>;
  quit: () => void;
}

export function playMini(
  type: JobType,
  root: HTMLElement,
  opts: MiniGameOpts
): MiniSession {
  const lvl = level(opts.difficulty);
  const rng = mulberry32(opts.seed >>> 0 || 1);
  const titles: Record<JobType, [string, string]> = {
    reroute: ['Reroute the grid', 'Tap the nodes in order, 1 to N.'],
    filterSwap: ['Swap the filters', 'CAPTURE when the pin is in the green.'],
    balance: ['Balance life support', 'Drag each valve into its band, then STABILIZE.'],
    reboot: ['Reboot the bot', 'Watch the pads, then repeat the sequence.'],
    delivery: ['Run the delivery', 'Pick the right crate, then HOLD TO LOAD.'],
  };
  const [defTitle, hint] = titles[type] ?? ['Job', 'Finish the task.'];
  const stage = header(root, opts.title ?? defTitle, hint);
  const limit = opts.timeLimit ?? 20;
  let resolveOuter!: (r: MiniResult | null) => void;
  const result = new Promise<MiniResult | null>((res) => {
    resolveOuter = res;
  });
  let done = false;
  const finish = (r: MiniResult | null): void => {
    if (done) return;
    done = true;
    stopTimer();
    resolveOuter(r);
  };
  const stopTimer = runTimer(root, limit, () => finish({ stars: 0 }));
  const stop = (): boolean => done;
  const game =
    type === 'reroute'
      ? reroute(stage, rng, lvl)
      : type === 'filterSwap'
        ? filterSwap(stage, rng, lvl, stop)
        : type === 'balance'
          ? balance(stage, rng, lvl)
          : type === 'reboot'
            ? reboot(stage, rng, lvl)
            : delivery(stage, rng, opts.dest ?? 'power', stop);
  void game.then((r) => finish(r));
  // Quit (✕ / Esc / back gesture): loops and timers stop, the result
  // resolves null, and the caller reports nothing to the server.
  return { result, quit: () => finish(null) };
}
