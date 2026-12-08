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
        ok.textContent = `STABILIZE (${checks} ${checks === 1 ? 'try' : 'tries'}, off balance)`;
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

function dustSweep(
  stage: HTMLElement,
  rng: () => number,
  lvl: number,
  stop: () => boolean,
  label: string,
  limit: number
): Promise<MiniResult> {
  return new Promise((resolve) => {
    const W = 300;
    const H = 200;
    const BRUSH = 28;
    const frame = document.createElement('div');
    frame.style.cssText =
      'width:100%;background:var(--cream-100);border:3px solid var(--ink-900);' +
      'border-radius:12px;overflow:hidden';
    const cv = document.createElement('canvas');
    cv.width = W;
    cv.height = H;
    cv.style.cssText = 'display:block;width:100%;height:auto;touch-action:none';
    frame.appendChild(cv);
    const cap = document.createElement('div');
    cap.className = 'c7-label';
    cap.style.cssText = 'margin-top:8px;text-align:center';
    cap.textContent = label;
    stage.appendChild(frame);
    stage.appendChild(cap);
    const vis = cv.getContext('2d');
    if (!vis) {
      resolve({ stars: 0 });
      return;
    }
    // Clean panel underneath: pale vents with a shine streak.
    const clean = document.createElement('canvas');
    clean.width = W;
    clean.height = H;
    const cc = clean.getContext('2d');
    if (cc) {
      const g = cc.createLinearGradient(0, 0, W, H);
      g.addColorStop(0, '#dfe7ea');
      g.addColorStop(1, '#aec3cc');
      cc.fillStyle = g;
      cc.fillRect(0, 0, W, H);
      cc.fillStyle = 'rgba(30,42,58,0.55)';
      for (let y = 18; y < H; y += 26) cc.fillRect(14, y, W - 28, 4);
      cc.fillStyle = 'rgba(255,255,255,0.28)';
      cc.beginPath();
      cc.moveTo(40, H);
      cc.lineTo(130, 0);
      cc.lineTo(180, 0);
      cc.lineTo(90, H);
      cc.closePath();
      cc.fill();
    }
    // Dust layer: opaque tan + speckles (+ darker stubborn spots on hard).
    const dust = document.createElement('canvas');
    dust.width = W;
    dust.height = H;
    const dc = dust.getContext('2d', { willReadFrequently: true });
    if (!dc) {
      resolve({ stars: 0 });
      return;
    }
    const paintDust = (alpha: number): void => {
      dc.globalCompositeOperation = 'source-over';
      dc.globalAlpha = alpha;
      dc.fillStyle = '#a08b62';
      dc.fillRect(0, 0, W, H);
      dc.globalAlpha = Math.min(1, alpha + 0.15);
      for (let i = 0; i < 260; i++) {
        const r = 1 + rng() * 2.5;
        dc.fillStyle = rng() > 0.5 ? '#8a744e' : '#b89f73';
        dc.beginPath();
        dc.arc(rng() * W, rng() * H, r, 0, Math.PI * 2);
        dc.fill();
      }
      dc.globalAlpha = 1;
    };
    paintDust(1);
    interface Spot {
      x: number;
      y: number;
      r: number;
      left: number;
    }
    const spots: Spot[] = [];
    if (lvl >= 3) {
      // Hard: 2–4 stubborn spots that need 3 passes each.
      const n = 2 + Math.floor(rng() * 3);
      for (let i = 0; i < n; i++) {
        spots.push({
          x: 40 + rng() * (W - 80),
          y: 40 + rng() * (H - 80),
          r: 26 + rng() * 8,
          left: 3,
        });
      }
      dc.globalCompositeOperation = 'source-over';
      dc.globalAlpha = 0.85;
      dc.fillStyle = '#6f5c3d';
      for (const s of spots) {
        dc.beginPath();
        dc.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        dc.fill();
      }
      dc.globalAlpha = 1;
    }
    const composite = (): void => {
      vis.clearRect(0, 0, W, H);
      vis.drawImage(clean, 0, 0);
      vis.drawImage(dust, 0, 0);
    };
    composite();
    let over = false;
    const t0 = performance.now();
    const finishWin = (): void => {
      if (over) return;
      over = true;
      window.clearInterval(checkId);
      const frac = (limit * 1000 - (performance.now() - t0)) / (limit * 1000);
      resolve({ stars: frac >= 0.5 ? 3 : frac >= 0.25 ? 2 : 1 });
    };
    const dab = (cx: number, cy: number): void => {
      if (over || stop()) return;
      dc.globalCompositeOperation = 'destination-out';
      dc.beginPath();
      dc.arc(cx, cy, BRUSH, 0, Math.PI * 2);
      dc.fill();
      for (const s of spots) {
        if (s.left <= 0) continue;
        if (Math.hypot(cx - s.x, cy - s.y) > BRUSH + s.r) continue;
        s.left -= 1;
        dc.globalCompositeOperation = 'source-over';
        dc.globalAlpha = 0.6;
        dc.fillStyle = '#6f5c3d';
        dc.beginPath();
        dc.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        dc.fill();
        dc.globalAlpha = 1;
      }
      composite();
    };
    const checkId = window.setInterval(() => {
      if (over || stop()) {
        window.clearInterval(checkId);
        return;
      }
      // Coarse alpha grid, not every pixel: 12 px cells.
      const img = dc.getImageData(0, 0, W, H).data;
      let clean = 0;
      let total = 0;
      for (let y = 0; y < H; y += 12) {
        for (let x = 0; x < W; x += 12) {
          total++;
          if ((img[(y * W + x) * 4 + 3] ?? 255) < 128) clean++;
        }
      }
      if (total > 0 && clean / total >= 0.92) finishWin();
    }, 250);
    let last: [number, number] | null = null;
    let down = false;
    const posOf = (e: PointerEvent): [number, number] => {
      const r = cv.getBoundingClientRect();
      return [
        ((e.clientX - r.left) / r.width) * W,
        ((e.clientY - r.top) / r.height) * H,
      ];
    };
    cv.addEventListener('pointerdown', (e) => {
      down = true;
      try {
        cv.setPointerCapture(e.pointerId);
      } catch {
        // Touch without capture support still paints the tap.
      }
      const p = posOf(e);
      last = p;
      dab(p[0] ?? 0, p[1] ?? 0);
    });
    cv.addEventListener('pointermove', (e) => {
      if (!down) return;
      const p = posOf(e);
      const [lx, ly] = last ?? p;
      const dx = (p[0] ?? 0) - lx;
      const dy = (p[1] ?? 0) - ly;
      const dist = Math.hypot(dx, dy);
      const steps = Math.max(1, Math.floor(dist / 8));
      for (let i = 1; i <= steps; i++) {
        dab(lx + (dx * i) / steps, ly + (dy * i) / steps);
      }
      last = p;
    });
    for (const ev of ['pointerup', 'pointercancel']) {
      cv.addEventListener(ev, () => {
        down = false;
        last = null;
      });
    }
  });
}

function patchCracks(
  stage: HTMLElement,
  rng: () => number,
  lvl: number,
  stop: () => boolean
): Promise<MiniResult> {
  return new Promise((resolve) => {
    // Total cracks and pacing by level (index 1–3 like the other games;
    // index 0 mirrors easy so a 0 can never flood or divide by zero).
    const total = [6, 8, 10, 12][lvl] ?? 8;
    const spawnEvery = ([2.4, 2.4, 2.0, 1.6][lvl] ?? 2) * 1000;
    const growMs = [9000, 9000, 7500, 6000][lvl] ?? 9000;
    stage.innerHTML =
      `<div data-wall style="position:relative;width:100%;height:280px;background:var(--cream-100);` +
      `border:3px solid var(--ink-900);border-radius:12px;overflow:hidden;touch-action:none"></div>` +
      `<div data-status class="c7-label" style="margin-top:8px;text-align:center">Seal them all</div>`;
    const wall = stage.querySelector('[data-wall]') as HTMLElement;
    const status = stage.querySelector('[data-status]') as HTMLElement;
    let sealed = 0;
    let misses = 0;
    let spawned = 0;
    let over = false;
    interface Crack {
      el: SVGSVGElement;
      path: SVGPolylineElement;
      hit: SVGPolylineElement;
      pts: [number, number][];
      x: number;
      y: number;
      ang: number;
      len: number;
      maxLen: number;
      dead: boolean;
    }
    const active = new Set<Crack>();
    const paint = (c: Crack): void => {
      const pts = c.pts.slice(0, Math.max(2, Math.round(c.len))).map((p) => p.join(',')).join(' ');
      c.path.setAttribute('points', pts);
      c.hit.setAttribute('points', pts);
    };
    const finish = (m: MiniResult): void => {
      if (over) return;
      over = true;
      window.clearInterval(spawnId);
      window.clearInterval(tickId);
      resolve(m);
    };
    const updateStatus = (): void => {
      status.textContent = `${sealed} sealed · ${misses} missed`;
    };
    const endIfDone = (): void => {
      if (sealed + misses >= total && active.size === 0) {
        finish({ stars: misses === 0 ? 3 : misses === 1 ? 2 : misses === 2 ? 1 : 0 });
      }
    };
    const seal = (c: Crack): void => {
      if (c.dead || over || stop()) return;
      c.dead = true;
      active.delete(c);
      sealed++;
      updateStatus();
      // Teal patch over the crack.
      const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      const r = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      r.setAttribute('x', String(c.x - 34));
      r.setAttribute('y', String(c.y - 14));
      r.setAttribute('width', '68');
      r.setAttribute('height', '28');
      r.setAttribute('rx', '10');
      r.setAttribute('fill', '#1fb5a8');
      r.setAttribute('stroke', '#1e2a3a');
      r.setAttribute('stroke-width', '3');
      r.setAttribute('transform', `rotate(${(c.ang * 180) / Math.PI} ${c.x} ${c.y})`);
      const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      dot.setAttribute('cx', String(c.x - 18));
      dot.setAttribute('cy', String(c.y - 5));
      dot.setAttribute('r', '4');
      dot.setAttribute('fill', '#d3f4ef');
      g.appendChild(r);
      g.appendChild(dot);
      c.el.replaceWith(g);
      window.setTimeout(() => g.remove(), 900);
      endIfDone();
    };
    const miss = (c: Crack): void => {
      if (c.dead || over || stop()) return;
      c.dead = true;
      active.delete(c);
      misses++;
      updateStatus();
      c.path.setAttribute('stroke', '#c92a3e');
      window.setTimeout(() => c.el.remove(), 600);
      endIfDone();
    };
    const spawn = (): void => {
      if (over || stop() || spawned >= total) return;
      spawned++;
      const w = Math.max(200, wall.clientWidth || 280);
      const h = 280;
      const x = 50 + rng() * (w - 100);
      const y = 45 + rng() * (h - 90);
      const ang = rng() * Math.PI;
      // Jagged crack: 8 short segments in a wandering direction.
      const pts: [number, number][] = [];
      let px = x;
      let py = y;
      let a = ang;
      for (let i = 0; i < 8; i++) {
        pts.push([px, py]);
        a += (rng() - 0.5) * 1.1;
        const stepLen = 9 + rng() * 6;
        px += Math.cos(a) * stepLen;
        py += Math.sin(a) * stepLen;
      }
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
      svg.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;touch-action:none';
      const pl = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
      pl.setAttribute('fill', 'none');
      pl.setAttribute('stroke', '#1e2a3a');
      pl.setAttribute('stroke-width', '4');
      pl.setAttribute('stroke-linecap', 'round');
      pl.setAttribute('stroke-linejoin', 'round');
      // Fat invisible twin: taps land anywhere near the crack, but each
      // crack keeps its own target (no full-box overlap stealing taps).
      const hit = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
      hit.setAttribute('fill', 'none');
      hit.setAttribute('stroke', 'rgba(0,0,0,0)');
      hit.setAttribute('stroke-width', '28');
      hit.setAttribute('stroke-linecap', 'round');
      hit.setAttribute('stroke-linejoin', 'round');
      hit.setAttribute('pointer-events', 'stroke');
      svg.appendChild(hit);
      svg.appendChild(pl);
      wall.appendChild(svg);
      const c: Crack = { el: svg, path: pl, hit, pts, x, y, ang, len: 2, maxLen: 8, dead: false };
      paint(c);
      active.add(c);
      svg.addEventListener('pointerdown', (e: PointerEvent) => {
        e.stopPropagation();
        seal(c);
      });
    };
    const tickId = window.setInterval(() => {
      if (over || stop()) {
        window.clearInterval(tickId);
        window.clearInterval(spawnId);
        return;
      }
      for (const c of [...active]) {
        if (c.dead) continue;
        c.len += 8 / (growMs / 100);
        if (c.len >= c.maxLen) miss(c);
        else paint(c);
      }
    }, 100);
    const spawnId = window.setInterval(() => {
      if (over || stop()) {
        window.clearInterval(spawnId);
        return;
      }
      spawn();
      if (spawned >= total) window.clearInterval(spawnId);
    }, spawnEvery);
    // First crack immediately so the panel never sits empty.
    spawn();
    updateStatus();
  });
}

function sortSupplies(
  stage: HTMLElement,
  rng: () => number,
  lvl: number,
  stop: () => boolean
): Promise<MiniResult> {
  return new Promise((resolve) => {
    // 8/10/12 items by level. Each must land in its bin: a wrong drop (or,
    // on hard, hitting the floor) is a mistake and moves to the next item.
    const total = [6, 8, 10, 12][lvl] ?? 8;
    const falling = lvl >= 3;
    const FALL_MS = 6000;
    const AREA_H = 210;
    interface Kind {
      name: string;
      bin: number;
      svg: string;
    }
    const KINDS: Kind[] = [
      {
        name: 'battery',
        bin: 0,
        svg:
          `<rect x="24" y="8" width="16" height="6" rx="2" fill="#1e2a3a"/>` +
          `<rect x="18" y="14" width="28" height="36" rx="5" fill="#ffc93c" stroke="#1e2a3a" stroke-width="3"/>` +
          `<path d="M32 22 L27 32 H31 L29 42 L37 30 H33 L35 22 Z" fill="#1e2a3a"/>`,
      },
      {
        name: 'bottle',
        bin: 1,
        svg:
          `<rect x="27" y="8" width="10" height="10" rx="2" fill="#1e2a3a"/>` +
          `<path d="M27 18 h10 v6 c4 3 5 6 5 10 v14 a6 6 0 0 1 -6 6 h-8 a6 6 0 0 1 -6 -6 v-14 c0 -4 1 -7 5 -10 Z" fill="#5fc9f3" stroke="#1e2a3a" stroke-width="3" stroke-linejoin="round"/>`,
      },
      {
        name: 'seed',
        bin: 2,
        svg:
          `<path d="M20 18 h24 l-3 32 h-18 Z" fill="#4cbf5a" stroke="#1e2a3a" stroke-width="3" stroke-linejoin="round"/>` +
          `<path d="M20 18 l4 -8 h16 l4 8" fill="none" stroke="#1e2a3a" stroke-width="3" stroke-linejoin="round"/>` +
          `<path d="M32 36 v-8 M32 30 l-6 -5 M32 30 l6 -5" stroke="#1e2a3a" stroke-width="2.5" stroke-linecap="round" fill="none"/>`,
      },
      {
        name: 'gear',
        bin: 3,
        svg:
          `<g stroke="#1e2a3a" stroke-width="4" stroke-linecap="round">` +
          `<path d="M32 8 v8 M32 48 v8 M8 32 h8 M48 32 h8 M15 15 l6 6 M43 43 l-6 -6 M49 15 l-6 6 M21 43 l6 -6"/></g>` +
          `<circle cx="32" cy="32" r="11" fill="#c9d4e8" stroke="#1e2a3a" stroke-width="3"/>` +
          `<circle cx="32" cy="32" r="4" fill="#1e2a3a"/>`,
      },
      {
        name: 'tin',
        bin: 1,
        svg:
          `<rect x="20" y="16" width="24" height="30" fill="#c9d4e8" stroke="#1e2a3a" stroke-width="3"/>` +
          `<ellipse cx="32" cy="16" rx="12" ry="4" fill="#e8e6df" stroke="#1e2a3a" stroke-width="3"/>` +
          `<rect x="20" y="26" width="24" height="8" fill="#ff7a59"/>`,
      },
    ];
    const BINS = [
      { label: 'Power', icon: 0 },
      { label: 'Recycle', icon: 1 },
      { label: 'Farm', icon: 2 },
      { label: 'Parts', icon: 3 },
    ];
    stage.innerHTML =
      `<div class="c7-label" style="margin-bottom:8px;text-align:center" data-status></div>` +
      `<div data-area style="position:relative;width:100%;height:${AREA_H}px;touch-action:none"></div>` +
      `<div data-bins style="display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-top:8px"></div>`;
    const area = stage.querySelector('[data-area]') as HTMLElement;
    const binsRow = stage.querySelector('[data-bins]') as HTMLElement;
    const status = stage.querySelector('[data-status]') as HTMLElement;
    const binEls: HTMLElement[] = [];
    BINS.forEach((b) => {
      const d = document.createElement('div');
      d.style.cssText =
        'border:3px solid var(--ink-900);border-radius:12px;background:var(--cream-100);' +
        'padding:6px 2px;text-align:center;min-height:64px;';
      const kind = KINDS[b.icon];
      d.innerHTML =
        `<svg viewBox="0 0 64 64" width="34" height="34" style="pointer-events:none">${kind?.svg ?? ''}</svg>` +
        `<div class="c7-label" style="font-size:11px">${b.label}</div>`;
      binsRow.appendChild(d);
      binEls.push(d);
    });
    let sorted = 0;
    let mistakes = 0;
    let resolved = 0;
    let over = false;
    let item: { kind: number; el: HTMLDivElement; y: number; raf: number } | null = null;
    const updateStatus = (): void => {
      status.textContent = `${sorted} / ${total} sorted · ${mistakes} mistake${mistakes === 1 ? '' : 's'}`;
    };
    const finish = (r: MiniResult): void => {
      if (over) return;
      over = true;
      if (item) {
        cancelAnimationFrame(item.raf);
        item.el.remove();
        item = null;
      }
      resolve(r);
    };
    const endIfDone = (): void => {
      if (resolved >= total) {
        finish({ stars: mistakes === 0 ? 3 : mistakes === 1 ? 2 : mistakes <= 3 ? 1 : 0 });
      } else {
        spawn();
      }
    };
    const spawn = (): void => {
      if (over || stop()) return;
      const kind = Math.floor(rng() * KINDS.length);
      const el = document.createElement('div');
      el.style.cssText =
        'position:absolute;left:50%;top:0;width:72px;height:72px;margin-left:-36px;' +
        'touch-action:none;cursor:grab;';
      const k = KINDS[kind];
      el.innerHTML =
        `<svg viewBox="0 0 64 64" width="72" height="72" style="display:block;pointer-events:none;filter:drop-shadow(0 3px 0 rgba(30,42,58,0.35))">${k?.svg ?? ''}</svg>`;
      el.setAttribute('aria-label', `Sort this item`);
      area.appendChild(el);
      const st = { kind, el, y: 0, raf: 0 };
      item = st;
      let last = performance.now();
      const tick = (now: number): void => {
        if (over || stop() || item !== st) return;
        const dt = (now - last) / 1000;
        last = now;
        if (falling && !dragging) {
          st.y += (AREA_H / (FALL_MS / 1000)) * dt;
          if (st.y >= AREA_H - 72) {
            // Landed unsorted: mistake, move on.
            mistakes++;
            updateStatus();
            resolved++;
            el.remove();
            item = null;
            endIfDone();
            return;
          }
          el.style.transform = `translateY(${st.y.toFixed(1)}px)`;
        }
        st.raf = requestAnimationFrame(tick);
      };
      if (falling) st.raf = requestAnimationFrame(tick);
    };
    let dragging = false;
    const onMove = (e: PointerEvent): void => {
      if (!dragging || !item || over) return;
      const ar = area.getBoundingClientRect();
      const cx = Math.min(Math.max(e.clientX - ar.left, 36), ar.width - 36);
      const cy = Math.min(Math.max(e.clientY - ar.top, 36), ar.height - 36);
      item.el.style.left = `${cx - 36}px`;
      item.el.style.top = `${cy - 36}px`;
      item.el.style.transform = '';
      item.y = cy - 36;
    };
    const onUp = (e: PointerEvent): void => {
      if (!dragging || !item || over || stop()) {
        dragging = false;
        return;
      }
      dragging = false;
      const st = item;
      const hit = binEls.findIndex((b) => {
        const r = b.getBoundingClientRect();
        return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
      });
      const want = KINDS[st.kind]?.bin ?? -1;
      if (hit >= 0 && hit === want) {
        sorted++;
        resolved++;
        updateStatus();
        st.el.remove();
        item = null;
        endIfDone();
      } else if (hit >= 0) {
        mistakes++;
        updateStatus();
        resolved++;
        st.el.remove();
        item = null;
        const bin = binEls[hit];
        if (bin) {
          bin.style.background = 'var(--fault-critical)';
          window.setTimeout(() => {
            bin.style.background = '';
          }, 300);
        }
        endIfDone();
      } else {
        // Dropped nowhere: snap back to the top.
        st.y = 0;
        st.el.style.left = '50%';
        st.el.style.top = '0px';
        st.el.style.transform = '';
      }
    };
    area.addEventListener('pointerdown', (e) => {
      if (over || stop() || !item || dragging) return;
      e.preventDefault();
      dragging = true;
    });
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', () => {
      dragging = false;
    });
    updateStatus();
    spawn();
    // Release window listeners when the game ends or quits.
    const watch = window.setInterval(() => {
      if (over || stop()) {
        window.clearInterval(watch);
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      }
    }, 500);
  });
}

function tendCrops(
  stage: HTMLElement,
  rng: () => number,
  lvl: number,
  stop: () => void
): Promise<MiniResult> {
  return new Promise((resolve) => {
    // 3x3 beds (easy/medium), 4x3 on hard. Pots call out for water (dry)
    // or harvest (ripe); tapping a content pot is a mistake.
    const cols = lvl >= 3 ? 4 : 3;
    const rows = 3;
    const total = cols * rows;
    const needed = [0, 10, 12, 14][lvl] ?? 10;
    const spawnMs = [0, 1100, 850, 650][lvl] ?? 1000;
    stage.innerHTML =
      `<div class="c7-label" style="margin-bottom:8px;text-align:center" data-status>0 / ${needed} tended</div>` +
      `<div data-beds style="display:grid;gap:8px;touch-action:none"></div>`;
    const beds = stage.querySelector('[data-beds]') as HTMLElement;
    const status = stage.querySelector('[data-status]') as HTMLElement;
    beds.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;
    type CellState = 'ok' | 'dry' | 'ripe';
    interface Cell {
      btn: HTMLButtonElement;
      state: CellState;
    }
    const cells: Cell[] = [];
    let correct = 0;
    let mistakes = 0;
    let over = false;
    const paint = (c: Cell, i: number): void => {
      const sprout =
        c.state === 'dry'
          ? `<path d="M32 44 C30 34 28 30 22 28" stroke="#8a744e" stroke-width="3" fill="none" stroke-linecap="round"/>` +
            `<path d="M46 16 C46 10 42 6 38 6 C34 6 31 10 31 16 C31 22 38 26 38 26 C38 26 46 22 46 16 Z" fill="#5fc9f3" stroke="#1e2a3a" stroke-width="2"/>`
          : c.state === 'ripe'
            ? `<circle cx="32" cy="24" r="12" fill="#ffc93c" opacity="0.35"/>` +
              `<ellipse cx="32" cy="26" rx="6" ry="9" fill="#ffc93c" stroke="#1e2a3a" stroke-width="2"/>` +
              `<path d="M32 35 L32 46 M32 38 L26 34 M32 38 L38 34" stroke="#1e2a3a" stroke-width="2" stroke-linecap="round"/>`
            : `<path d="M32 46 L32 34 M32 38 L25 32 M32 38 L39 32" stroke="#4cbf5a" stroke-width="3" stroke-linecap="round" fill="none"/>`;
      c.btn.innerHTML =
        `<svg viewBox="0 0 64 64" width="100%" height="100%" style="display:block;pointer-events:none">` +
        `<path d="M16 40 H48 L44 58 H20 Z" fill="#b4532a" stroke="#1e2a3a" stroke-width="3" stroke-linejoin="round"/>` +
        `<ellipse cx="32" cy="40" rx="14" ry="4" fill="${c.state === 'dry' ? '#3f2f26' : '#5a4230'}"/>` +
        sprout +
        `</svg>`;
      c.btn.setAttribute('aria-label', `Pot ${i + 1}: ${c.state === 'ok' ? 'content' : c.state === 'dry' ? 'thirsty, water it' : 'ripe, harvest it'}`);
    };
    const updateStatus = (): void => {
      status.textContent = `${correct} / ${needed} tended · ${mistakes} mistake${mistakes === 1 ? '' : 's'}`;
    };
    const finish = (r: MiniResult): void => {
      if (over) return;
      over = true;
      window.clearInterval(spawnId);
      resolve(r);
    };
    for (let i = 0; i < total; i++) {
      const b = document.createElement('button');
      b.type = 'button';
      b.style.cssText =
        'aspect-ratio:1;border:3px solid var(--ink-900);border-radius:12px;' +
        'background:var(--cream-100);padding:4px;cursor:pointer;';
      const c: Cell = { btn: b, state: 'ok' };
      paint(c, i);
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        if (over || stop()) return;
        if (c.state === 'ok') {
          mistakes++;
          b.style.background = 'var(--fault-critical)';
          window.setTimeout(() => {
            b.style.background = '';
          }, 250);
        } else {
          correct++;
          c.state = 'ok';
          paint(c, i);
          b.style.background = 'var(--teal-100)';
          window.setTimeout(() => {
            b.style.background = '';
          }, 250);
        }
        updateStatus();
        if (correct >= needed) {
          finish({ stars: mistakes === 0 ? 3 : mistakes <= 2 ? 2 : mistakes <= 4 ? 1 : 0 });
        } else if (mistakes >= 5) {
          finish({ stars: 0 });
        }
      });
      beds.appendChild(b);
      cells.push(c);
    }
    const seedNeed = (): void => {
      const calm = cells.filter((c) => c.state === 'ok');
      if (calm.length === 0) return;
      const c = calm[Math.floor(rng() * calm.length)];
      if (!c) return;
      c.state = rng() < 0.5 ? 'dry' : 'ripe';
      paint(c, cells.indexOf(c));
    };
    seedNeed();
    seedNeed();
    const spawnId = window.setInterval(() => {
      if (over || stop()) {
        window.clearInterval(spawnId);
        return;
      }
      seedNeed();
    }, spawnMs);
    updateStatus();
  });
}

function wireMatch(
  stage: HTMLElement,
  rng: () => number,
  lvl: number,
  stop: () => boolean
): Promise<MiniResult> {
  return new Promise((resolve) => {
    // 4/5/6 wires by level; each pair is a unique colour + symbol so the
    // game never depends on colour vision alone.
    const count = [4, 4, 5, 6][lvl] ?? 4;
    const palette = [
      { c: '#c92a3e', s: '▲' },
      { c: '#ffc93c', s: '●' },
      { c: '#1fb5a8', s: '■' },
      { c: '#a78bfa', s: '★' },
      { c: '#5fc9f3', s: '✚' },
      { c: '#4cbf5a', s: '◆' },
    ].slice(0, count);
    const order = palette.map((_, i) => i).sort(() => rng() - 0.5);
    stage.innerHTML =
      `<div data-board style="position:relative;width:100%;touch-action:none">` +
      `<div style="display:flex;justify-content:space-between;gap:8px;position:relative;z-index:1">` +
      `<div data-left style="display:flex;flex-direction:column;gap:10px"></div>` +
      `<div data-right style="display:flex;flex-direction:column;gap:10px"></div>` +
      `</div>` +
      `<svg data-wires style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none"></svg>` +
      `</div><div data-status class="c7-label" style="margin-top:8px;text-align:center"></div>`;
    const board = stage.querySelector('[data-board]') as HTMLElement;
    const leftCol = stage.querySelector('[data-left]') as HTMLElement;
    const rightCol = stage.querySelector('[data-right]') as HTMLElement;
    const svg = stage.querySelector('[data-wires]') as unknown as SVGSVGElement;
    const status = stage.querySelector('[data-status]') as HTMLElement;
    let over = false;
    let mistakes = 0;
    let done = 0;
    const leftBtns: HTMLButtonElement[] = [];
    const rightBtns: { el: HTMLButtonElement; wire: number; linked: boolean }[] = [];
    const BTNW =
      'width:56px;height:56px;border-radius:14px;border:3px solid var(--ink-900);' +
      'font-size:24px;font-weight:800;cursor:pointer;touch-action:none;';
    palette.forEach((w, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.style.cssText = BTNW + `background:${w.c};color:#1e2a3a;`;
      b.textContent = w.s;
      b.setAttribute('aria-label', `Wire ${w.s}`);
      leftCol.appendChild(b);
      leftBtns.push(b);
      void i;
    });
    order.forEach((wi) => {
      const w = palette[wi];
      if (!w) return;
      const b = document.createElement('button');
      b.type = 'button';
      b.style.cssText = BTNW + 'background:var(--cream-100);color:var(--ink-600);';
      b.textContent = w.s;
      b.setAttribute('aria-label', `Socket ${w.s}`);
      rightCol.appendChild(b);
      rightBtns.push({ el: b, wire: wi, linked: false });
    });
    const svgPoint = (clientX: number, clientY: number): [number, number] => {
      const r = board.getBoundingClientRect();
      return [clientX - r.left, clientY - r.top];
    };
    const sizeSvg = (): void => {
      const r = board.getBoundingClientRect();
      svg.setAttribute('viewBox', `0 0 ${Math.max(1, r.width)} ${Math.max(1, r.height)}`);
    };
    sizeSvg();
    const centerOf = (el: Element): [number, number] => {
      const br = board.getBoundingClientRect();
      const r = el.getBoundingClientRect();
      return [r.left + r.width / 2 - br.left, r.top + r.height / 2 - br.top];
    };
    const drawLine = (a: [number, number], b: [number, number], color: string, tmp: boolean): SVGLineElement => {
      const ln = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      ln.setAttribute('x1', String(a[0]));
      ln.setAttribute('y1', String(a[1]));
      ln.setAttribute('x2', String(b[0]));
      ln.setAttribute('y2', String(b[1]));
      ln.setAttribute('stroke', color);
      ln.setAttribute('stroke-width', tmp ? '5' : '7');
      ln.setAttribute('stroke-linecap', 'round');
      if (tmp) ln.setAttribute('opacity', '0.75');
      svg.appendChild(ln);
      return ln;
    };
    const updateStatus = (): void => {
      status.textContent = `${count - done} left · ${mistakes} mistake${mistakes === 1 ? '' : 's'}`;
    };
    updateStatus();
    const finish = (r: MiniResult): void => {
      if (over) return;
      over = true;
      resolve(r);
    };
    let dragWire = -1;
    let temp: SVGLineElement | null = null;
    const clearTemp = (): void => {
      temp?.remove();
      temp = null;
    };
    leftBtns.forEach((b, i) => {
      b.addEventListener('pointerdown', (e) => {
        if (over || stop() || b.disabled) return;
        e.preventDefault();
        sizeSvg();
        dragWire = i;
        const p = centerOf(b);
        temp = drawLine(p, p, palette[i]?.c ?? '#fff', true);
      });
    });
    board.addEventListener('pointermove', (e) => {
      if (dragWire < 0 || over) return;
      const lb = leftBtns[dragWire];
      if (!lb) return;
      clearTemp();
      temp = drawLine(centerOf(lb), svgPoint(e.clientX, e.clientY), palette[dragWire]?.c ?? '#fff', true);
    });
    const endDrag = (e: PointerEvent): void => {
      if (dragWire < 0) return;
      const wi = dragWire;
      dragWire = -1;
      clearTemp();
      if (over || stop()) return;
      const hit = rightBtns.find(
        (s) =>
          !s.linked &&
          (() => {
            const r = s.el.getBoundingClientRect();
            return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
          })()
      );
      if (!hit) return;
      if (hit.wire === wi) {
        hit.linked = true;
        done++;
        const lb = leftBtns[wi];
        if (lb) {
          lb.disabled = true;
          lb.style.opacity = '0.45';
        }
        hit.el.style.background = palette[wi]?.c ?? '#fff';
        hit.el.style.color = '#1e2a3a';
        drawLine(centerOf(leftBtns[wi] as HTMLElement), centerOf(hit.el), palette[wi]?.c ?? '#fff', false);
        updateStatus();
        if (done >= count) {
          finish({ stars: mistakes === 0 ? 3 : mistakes <= 2 ? 2 : 1 });
        }
      } else {
        mistakes++;
        updateStatus();
        hit.el.style.background = '#c92a3e';
        window.setTimeout(() => {
          hit.el.style.background = 'var(--cream-100)';
        }, 300);
      }
    };
    board.addEventListener('pointerup', endDrag);
    board.addEventListener('pointercancel', () => {
      dragWire = -1;
      clearTemp();
    });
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
    const destName =
      dest === 'power' ? 'Power Station' : dest === 'oxygen' ? 'Oxygen Plant' : 'Life Support Hub';
    const wantCrate =
      dest === 'power' ? names[0] : dest === 'oxygen' ? names[1] : names[2];
    // Shuffle crate order; one crate matches the destination system.
    const order = [0, 1, 2].sort(() => rng() - 0.5);
    let errors = 0;
    stage.innerHTML =
      `<p style="width:100%;margin:0;font-weight:700">${destName} needs: <b>${wantCrate ?? 'supplies'}</b></p>` +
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
    dustSweep: ['Dust Sweep', 'Swipe to wipe the dust clean.'],
    patchCracks: ['Seal the Cracks', 'Tap each crack before it spreads.'],
    wireMatch: ['Reconnect the Wires', 'Drag each wire to its matching socket.'],
    tendCrops: ['Tend the Crops', 'Water the thirsty pots, harvest the ripe ones.'],
    sortSupplies: ['Sort Supplies', 'Drag each item into its bin.'],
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
            : type === 'delivery'
              ? delivery(stage, rng, opts.dest ?? 'power', stop)
              : type === 'dustSweep'
                ? dustSweep(stage, rng, lvl, stop, opts.title ?? 'Dust Sweep', limit)
                : type === 'patchCracks'
                  ? patchCracks(stage, rng, lvl, stop)
                  : type === 'wireMatch'
                    ? wireMatch(stage, rng, lvl, stop)
                    : type === 'tendCrops'
                      ? tendCrops(stage, rng, lvl, stop)
                      : sortSupplies(stage, rng, lvl, stop);
  void game.then((r) => finish(r));
  // Quit (✕ / Esc / back gesture): loops and timers stop, the result
  // resolves null, and the caller reports nothing to the server.
  return { result, quit: () => finish(null) };
}
