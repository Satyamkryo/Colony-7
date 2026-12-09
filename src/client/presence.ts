// Live-player presence client (Step 2).
// Heartbeat POSTs our position every 3 s (even idle); the response peers
// plus realtime broadcasts on the colony channel feed remote avatars.
// Own echoes are dropped by userId. Guests never heartbeat and render
// nobody. Remote cards reuse the billboard (cut-out + tag + blob shadow);
// positions interpolate toward the latest fix, tags scale with distance,
// stale avatars hide, long-gone ones are removed. Cap: 25 remotes.
import * as THREE from 'three';
import { channelName, type PresenceWireMessage } from '../shared/chat';
import {
  makeAvatarCard,
  prepareAvatarImage,
  updateTagScale,
  headTopWorldY,
  tagWorldH,
} from './billboard';
import { loadRecoloredColonist } from './colonist';
import { AVATAR_HEIGHT } from './config';

export interface PresenceDeps {
  getUserId: () => string | null;
  getPos: () => { x: number; z: number } | null;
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
const STALE_HIDE_MS = 8000;
const STALE_DROP_MS = 30000;
const MAX_REMOTES = 25;
const BUBBLE_MS = 4000;

const _pv = new THREE.Vector3();
const _pv2 = new THREE.Vector3();

interface Remote {
  userId: string;
  group: THREE.Group;
  inner: THREE.Group;
  tx: number;
  tz: number;
  lastSeen: number;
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
        remotes.set(m.userId, {
          userId: m.userId,
          group,
          inner,
          tx: m.x,
          tz: m.z,
          lastSeen: Date.now(),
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
      r.tx = m.x;
      r.tz = m.z;
      r.lastSeen = Date.now();
      r.group.visible = true;
    } else {
      spawn(m);
    }
  };

  const beat = async (): Promise<void> => {
    if (stopped || !deps.isLoggedIn()) return;
    const pos = deps.getPos();
    try {
      const res = await fetch('/api/presence/heartbeat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          x: pos?.x ?? 0,
          z: pos?.z ?? 0,
          snoov: deps.getSnoov(),
        }),
      });
      if (!res.ok) return;
      const data = (await res.json().catch(() => null)) as {
        peers?: PresenceWireMessage[];
      } | null;
      for (const p of data?.peers ?? []) ingest(p);
    } catch {
      // Offline: remotes freeze, then hide on staleness.
    }
  };
  void beat();
  const timer = window.setInterval(() => void beat(), HEARTBEAT_MS);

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
      const k = Math.min(1, dt * 4);
      for (const [id, r] of remotes) {
        const age = now - r.lastSeen;
        if (age > STALE_DROP_MS) {
          scene.remove(r.group);
          remotes.delete(id);
          emitCount();
          continue;
        }
        r.group.visible = age <= STALE_HIDE_MS;
        if (r.group.visible) {
          r.group.position.x += (r.tx - r.group.position.x) * k;
          r.group.position.z += (r.tz - r.group.position.z) * k;
          updateTagScale(r.inner, camera);
        }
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
      window.clearInterval(timer);
      for (const r of remotes.values()) scene.remove(r.group);
      remotes.clear();
      pending.clear();
      for (const b of bubbles.values()) b.el.remove();
      bubbles.clear();
    },
  };
}

/** Channel name the presence broadcasts ride (shared with chat). */
export function presenceChannel(): string {
  return channelName();
}
