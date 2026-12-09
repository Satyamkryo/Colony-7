// Live-player presence client (Step 2).
// Send: ~6 fixes/s while moving (throttled), one stop packet, plus the 3 s
// idle heartbeat. Each fix carries x, z, velocity, facing and a timestamp;
// the server 429s floods (120 ms floor) and the client backs off 5 s.
// Receive: remotes render ~150 ms in the past, interpolating between the
// last two snapshots; short gaps extrapolate with velocity (300 ms max),
// then ease to a stop. Only a > 6 m error snaps (quick fade-teleport).
// Walk bob + mirror flip play when the rendered speed tops 0.2 m/s.
// Own echoes are dropped by userId. Guests never heartbeat and render
// nobody. Cap: 25 remotes.
import * as THREE from 'three';
import type { PresenceWireMessage } from '../shared/chat';
import {
  makeAvatarCard,
  prepareAvatarImage,
  updateTagScale,
  headTopWorldY,
  tagWorldH,
} from './billboard';
import { loadRecoloredColonist } from './colonist';
import { AVATAR_HEIGHT, PLAYER_SPEED } from './config';

export interface PresenceDeps {
  getUserId: () => string | null;
  getPos: () => { x: number; z: number } | null;
  getVel: () => { x: number; z: number } | null;
  getFacing: () => 1 | -1;
  getSnoov: () => string | null;
  isLoggedIn: () => boolean;
  onCount?: (n: number) => void;
}

export interface PresenceHandle {
  /** Feed a realtime broadcast (wired from chat's channel handler). */
  ingest: (m: PresenceWireMessage) => void;
  /** Float a chat/emoji bubble over a live remote player. Panel-only if unknown. */
  showBubble: (userId: string, text: string, emojiOnly: boolean) => void;
  update: (camera: THREE.Camera, dt: number) => void;
  count: () => number;
  dispose: () => void;
}

const HEARTBEAT_MS = 3000;
const FAST_MS = 166;
const STALE_HIDE_MS = 8000;
const STALE_DROP_MS = 30000;
const MAX_REMOTES = 25;
const BUBBLE_MS = 4000;
/** Render this far in the past so there are always two fixes to blend. */
const RENDER_DELAY_MS = 150;
/** Past the newest fix, coast on velocity this long, then ease to a stop. */
const EXTRAPOLATE_MS = 300;
/** Bigger jumps than this are a teleport, never a walk. */
const TELEPORT_M = 6;
const FADE_MS = 120;
const BACKOFF_MS = 5000;

const _pv = new THREE.Vector3();
const _pv2 = new THREE.Vector3();

/** One received fix (wire fields only). */
export interface PresenceFix {
  x: number;
  z: number;
  t: number;
  vx: number;
  vz: number;
}

/**
 * Pure sample: interpolate between the last two fixes at renderT, else
 * extrapolate on velocity (300 ms), else ease to a stop. Unit-tested.
 */
export function sampleRemote(
  prev: PresenceFix | null,
  next: PresenceFix,
  renderT: number
): { x: number; z: number; speed: number } {
  const cruise = Math.hypot(next.vx, next.vz);
  if (!prev || next.t <= prev.t) return { x: next.x, z: next.z, speed: cruise };
  if (renderT <= prev.t) return { x: prev.x, z: prev.z, speed: 0 };
  if (renderT <= next.t) {
    const f = (renderT - prev.t) / (next.t - prev.t);
    const dtS = (next.t - prev.t) / 1000;
    return {
      x: prev.x + (next.x - prev.x) * f,
      z: prev.z + (next.z - prev.z) * f,
      speed: dtS > 0 ? Math.hypot(next.x - prev.x, next.z - prev.z) / dtS : cruise,
    };
  }
  const over = renderT - next.t;
  if (over <= EXTRAPOLATE_MS) {
    return {
      x: next.x + (next.vx * over) / 1000,
      z: next.z + (next.vz * over) / 1000,
      speed: cruise,
    };
  }
  // Ease to a stop: most of the remaining glide happens in the first ~150 ms.
  const extra = 150 * (1 - Math.exp(-(over - EXTRAPOLATE_MS) / 150));
  return {
    x: next.x + (next.vx * (EXTRAPOLATE_MS + extra)) / 1000,
    z: next.z + (next.vz * (EXTRAPOLATE_MS + extra)) / 1000,
    speed: cruise * Math.exp(-(over - EXTRAPOLATE_MS) / 200),
  };
}

interface Remote {
  userId: string;
  group: THREE.Group;
  inner: THREE.Group;
  cardMesh: THREE.Mesh;
  stepT: number;
  prev: PresenceFix;
  next: PresenceFix;
  rx: number;
  rz: number;
  lastSeen: number;
  fadeUntil: number;
  facing: 1 | -1;
}

function toTexture(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  return texture;
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('remote avatar failed'));
    img.src = url;
  });
}

/** Snoovatar wins; anything missing or tainted falls back to a colonist. */
async function textureFor(m: PresenceWireMessage): Promise<THREE.CanvasTexture> {
  if (m.snoov) {
    try {
      const canvas = prepareAvatarImage(await loadImage(m.snoov)).canvas;
      return toTexture(canvas);
    } catch {
      // Fall through to the colonist.
    }
  }
  return toTexture(await loadRecoloredColonist(m.username));
}

export function setupPresence(
  scene: THREE.Scene,
  deps: PresenceDeps
): PresenceHandle {
  const remotes = new Map<string, Remote>();
  const pending = new Set<string>();
  const bubbles = new Map<string, { el: HTMLDivElement; until: number }>();
  let stopped = false;
  let lastCount = -1;

  const emitCount = (): void => {
    const n = remotes.size;
    if (n !== lastCount) {
      lastCount = n;
      deps.onCount?.(n);
    }
  };

  const fixOf = (m: PresenceWireMessage): PresenceFix => ({
    x: m.x,
    z: m.z,
    t: m.t,
    vx: m.vx ?? 0,
    vz: m.vz ?? 0,
  });

  const spawn = (m: PresenceWireMessage): void => {
    if (remotes.has(m.userId) || pending.has(m.userId)) return;
    if (remotes.size >= MAX_REMOTES) return;
    pending.add(m.userId);
    void textureFor(m).then(
      (texture) => {
        pending.delete(m.userId);
        if (stopped || remotes.has(m.userId)) return;
        const card = makeAvatarCard(texture, m.username, true);
        const group = new THREE.Group();
        const inner = card;
        inner.scale.setScalar(AVATAR_HEIGHT / 7);
        group.add(inner);
        group.position.set(m.x, 0, m.z);
        scene.add(group);
        const fix = fixOf(m);
        remotes.set(m.userId, {
          userId: m.userId,
          group,
          inner,
          cardMesh: inner.children[0] as THREE.Mesh,
          stepT: Math.random() * 10,
          prev: fix,
          next: fix,
          rx: m.x,
          rz: m.z,
          lastSeen: Date.now(),
          fadeUntil: 0,
          facing: m.facing === -1 ? -1 : 1,
        });
        emitCount();
      },
      () => {
        pending.delete(m.userId);
      }
    );
  };

  const ingest = (m: PresenceWireMessage): void => {
    if (!m || m.kind !== 'presence') return;
    // Ignore our own echo: userId, never the display name.
    if (m.userId === deps.getUserId()) return;
    const r = remotes.get(m.userId);
    if (r) {
      const fix = fixOf(m);
      // A jump no walk could cover is a teleport, never a slide:
      // blink out, land, blink back in.
      if (Math.hypot(fix.x - r.rx, fix.z - r.rz) > TELEPORT_M) {
        r.group.visible = false;
        r.group.position.set(fix.x, 0, fix.z);
        r.rx = fix.x;
        r.rz = fix.z;
        r.prev = fix;
        r.next = fix;
        r.lastSeen = Date.now();
        r.fadeUntil = Date.now() + FADE_MS;
        return;
      }
      r.prev = r.next;
      r.next = fix;
      r.facing = m.facing === -1 ? -1 : 1;
      r.lastSeen = Date.now();
      if (Date.now() >= r.fadeUntil) r.group.visible = true;
    } else {
      spawn(m);
    }
  };

  let lastSent = { x: 0, z: 0 };
  let lastSendT = 0;
  let wasMoving = false;
  let backoffUntil = 0;

  const send = async (vx: number, vz: number, facing: 1 | -1): Promise<void> => {
    lastSendT = Date.now();
    const pos = deps.getPos();
    try {
      const res = await fetch('/api/presence/heartbeat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          x: pos?.x ?? 0,
          z: pos?.z ?? 0,
          vx,
          vz,
          facing,
          snoov: deps.getSnoov(),
        }),
      });
      if (res.status === 429) {
        backoffUntil = Date.now() + BACKOFF_MS;
        return;
      }
      if (!res.ok) return;
      const data = (await res.json().catch(() => null)) as {
        peers?: PresenceWireMessage[];
      } | null;
      for (const p of data?.peers ?? []) ingest(p);
    } catch {
      // Offline: remotes freeze, then hide on staleness.
    }
  };

  /** ~6 fixes/s, but only while the player actually moves. */
  const fast = (): void => {
    if (stopped || !deps.isLoggedIn() || Date.now() < backoffUntil) return;
    const pos = deps.getPos();
    if (!pos) return;
    const moved = Math.hypot(pos.x - lastSent.x, pos.z - lastSent.z) > 0.05;
    const v = deps.getVel();
    const f = deps.getFacing();
    if (moved) {
      wasMoving = true;
      lastSent = { x: pos.x, z: pos.z };
      void send(v?.x ?? 0, v?.z ?? 0, f);
    } else if (wasMoving) {
      // One stop packet so the echo freezes instead of coasting.
      wasMoving = false;
      lastSent = { x: pos.x, z: pos.z };
      void send(0, 0, f);
    }
  };

  /** Idle heartbeat (3 s): presence even when standing still. */
  const slow = (): void => {
    if (stopped || !deps.isLoggedIn() || Date.now() < backoffUntil) return;
    if (Date.now() - lastSendT < HEARTBEAT_MS) return;
    const pos = deps.getPos();
    const v = deps.getVel();
    lastSent = { x: pos?.x ?? 0, z: pos?.z ?? 0 };
    void send(v?.x ?? 0, v?.z ?? 0, deps.getFacing());
  };

  void slow();
  const fastTimer = window.setInterval(fast, FAST_MS);
  const slowTimer = window.setInterval(slow, 1000);

  return {
    ingest,
    showBubble: (userId, text, emojiOnly) => {
      // Only live, visible remotes get a floating bubble; everyone else
      // is panel-only (same rule as the local player).
      const r = remotes.get(userId);
      if (!r || !r.group.visible) return;
      let b = bubbles.get(userId);
      if (!b) {
        const el = document.createElement('div');
        el.className = 'c7 c7-chat__bubble';
        el.style.display = 'none';
        document.body.appendChild(el);
        b = { el, until: 0 };
        bubbles.set(userId, b);
      }
      b.el.textContent = text;
      b.el.classList.toggle('is-emoji', emojiOnly);
      b.el.style.display = '';
      b.until = Date.now() + BUBBLE_MS;
    },
    update: (camera, dt) => {
      const now = Date.now();
      const renderT = now - RENDER_DELAY_MS;
      for (const [id, r] of remotes) {
        const age = now - r.lastSeen;
        if (age > STALE_DROP_MS) {
          scene.remove(r.group);
          remotes.delete(id);
          emitCount();
          continue;
        }
        if (now < r.fadeUntil) {
          r.group.visible = false;
          continue;
        }
        r.group.visible = age <= STALE_HIDE_MS;
        if (!r.group.visible) continue;
        const s = sampleRemote(r.prev, r.next, renderT);
        r.rx = s.x;
        r.rz = s.z;
        r.group.position.x = s.x;
        r.group.position.z = s.z;
        // Same walk language as the local card: bob + lean + mirror flip
        // past 0.2 m/s, gentle sway at rest.
        const moving = s.speed > 0.2;
        r.stepT += dt * (moving ? 11 : 2.5);
        const m = r.cardMesh;
        if (moving) {
          m.position.y = 0.2 + Math.abs(Math.sin(r.stepT)) * 0.35;
          const lean = Math.min(1, s.speed / PLAYER_SPEED);
          m.rotation.z = -r.facing * lean * 0.06;
        } else {
          m.position.y = 0.2 + Math.sin(r.stepT) * 0.08;
          m.rotation.z = Math.sin(r.stepT) * 0.02;
        }
        m.scale.x = r.facing;
        updateTagScale(r.inner, camera);
      }
      // Remote bubbles ride the same head + tag anchor as the local one.
      for (const [id, b] of bubbles) {
        const r = remotes.get(id);
        const p = r?.group.position;
        if (!r || !p || !r.group.visible || now > b.until) {
          if (b.el.style.display !== 'none') b.el.style.display = 'none';
          continue;
        }
        const dist = camera.position.distanceTo(p);
        const headY = p.y + headTopWorldY();
        _pv.set(p.x, headY, p.z).project(camera);
        if (_pv.z > 1) {
          if (b.el.style.display !== 'none') b.el.style.display = 'none';
          continue;
        }
        _pv2.set(p.x, headY + tagWorldH(dist), p.z).project(camera);
        const hx = (_pv.x * 0.5 + 0.5) * window.innerWidth;
        const hy = (-_pv.y * 0.5 + 0.5) * window.innerHeight;
        const tagHpx = Math.max(
          8,
          Math.abs((-_pv2.y * 0.5 + 0.5) * window.innerHeight - hy)
        );
        b.el.style.display = '';
        const bw = b.el.offsetWidth || 180;
        const x = Math.min(
          Math.max(hx, bw / 2 + 8),
          window.innerWidth - bw / 2 - 8
        );
        const y = Math.min(Math.max(hy - tagHpx - 6, 8), window.innerHeight - 8);
        b.el.style.left = `${x.toFixed(0)}px`;
        b.el.style.top = `${y.toFixed(0)}px`;
      }
    },
    count: () => remotes.size,
    dispose: () => {
      stopped = true;
      window.clearInterval(fastTimer);
      window.clearInterval(slowTimer);
      for (const r of remotes.values()) scene.remove(r.group);
      remotes.clear();
      pending.clear();
      for (const b of bubbles.values()) b.el.remove();
      bubbles.clear();
    },
  };
}
