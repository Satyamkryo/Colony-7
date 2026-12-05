import * as THREE from 'three';
import type { RiskSnoovatarResponse } from '../shared/api';
import { loadRecoloredColonist, suitFor } from './colonist';
import { setRiskSection } from './risk-panel';

// RISK TEST 1 (temporary scaffolding, removed after Day-1 tests pass).
// Fetches the viewer's snoovatar URL, pixelates it, puts it on a billboard
// card next to the planet, and reports the CORS/WebGL verdict on screen.

const PIXEL_HEIGHT = 64;
const UPSCALE = 4;

function report(lines: string[]): void {
  setRiskSection('RISK TEST 1: snoovatar billboard', lines);
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () =>
      reject(new Error('image load failed (network or CORS block)'));
    img.src = url;
  });
}

// Draw the source down to PIXEL_HEIGHT, then scale back up with smoothing
// off for the chunky pixel look. Returns the canvas + whether pixel reads
// worked (false = tainted canvas = CORS failure for WebGL use).
function pixelate(img: HTMLImageElement | HTMLCanvasElement): {
  canvas: HTMLCanvasElement;
  corsOk: boolean;
} {
  const aspect = img.width / img.height;
  const small = document.createElement('canvas');
  small.width = Math.max(1, Math.round(PIXEL_HEIGHT * aspect));
  small.height = PIXEL_HEIGHT;
  const sctx = small.getContext('2d');
  if (!sctx) throw new Error('no 2d context');
  sctx.drawImage(img, 0, 0, small.width, small.height);

  let corsOk = true;
  try {
    sctx.getImageData(0, 0, 1, 1);
  } catch {
    corsOk = false;
  }

  const big = document.createElement('canvas');
  big.width = small.width * UPSCALE;
  big.height = small.height * UPSCALE;
  const bctx = big.getContext('2d');
  if (!bctx) throw new Error('no 2d context');
  bctx.imageSmoothingEnabled = false;
  bctx.drawImage(small, 0, 0, big.width, big.height);
  return { canvas: big, corsOk };
}

// Last-resort card if even the colonist asset fails to load: cream card
// with the user's initial. Same billboard path, different texture source.
function fallbackCard(label: string): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 64 * UPSCALE;
  c.height = 64 * UPSCALE;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('no 2d context');
  ctx.fillStyle = '#fdf6e3';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.fillStyle = '#164e63';
  ctx.font = `bold ${32 * UPSCALE}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label.slice(0, 1).toUpperCase() || '?', c.width / 2, c.height / 2);
  return c;
}

function makeNameTag(username: string, isLive: boolean): THREE.Mesh {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('no 2d context');
  ctx.fillStyle = 'rgba(0, 0, 0, 0.75)';
  if (typeof ctx.roundRect === 'function') {
    ctx.beginPath();
    ctx.roundRect(0, 0, c.width, c.height, 32);
    ctx.fill();
  } else {
    ctx.fillRect(0, 0, c.width, c.height);
  }
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 30px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (isLive) {
    ctx.fillStyle = '#22c55e';
    ctx.beginPath();
    ctx.arc(30, 32, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
  }
  ctx.fillText(username, isLive ? 148 : 128, 34);
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  const tag = new THREE.Mesh(
    new THREE.PlaneGeometry(5, 1.25),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true })
  );
  return tag;
}

function makeBillboard(
  texture: THREE.CanvasTexture,
  username: string,
  // Live-player wiring arrives with presence (Day 2); risk test is solo.
  isLive: boolean
): THREE.Group {
  const group = new THREE.Group();
  const aspect = texture.image.width / texture.image.height;
  const height = 7;
  const card = new THREE.Mesh(
    new THREE.PlaneGeometry(height * aspect, height),
    // Clean cut-out: transparency preserved, hard alpha edge, no glow.
    new THREE.MeshBasicMaterial({ map: texture, alphaTest: 0.5 })
  );
  card.position.y = 1.2;
  group.add(card);

  const tag = makeNameTag(username, isLive);
  tag.position.y = 1.2 + height / 2 + 0.9;
  group.add(tag);

  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(2.1, 24),
    new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0.35,
    })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = -3.4;
  group.add(shadow);

  // Centered in view for the Day-1 shape check (not the final position).
  group.position.set(0, 0.5, 13);
  return group;
}

export async function runSnoovatarRiskTest(scene: THREE.Scene): Promise<void> {
  const lines = ['RISK TEST 1: snoovatar billboard'];
  try {
    const res = await fetch('/api/risk/snoovatar');
    if (!res.ok) throw new Error(`server route HTTP ${res.status}`);
    const data = (await res.json()) as RiskSnoovatarResponse;

    lines.push(`user: ${data.username ?? '(logged out)'}`);
    lines.push(
      `snoovatar url: ${data.snoovatarUrl ? data.snoovatarUrl.slice(0, 60) + '…' : '(none)'}`
    );

    let canvas: HTMLCanvasElement;
    let source: string;
    let corsVerdict: string;
    const handle = data.username ?? '?';
    if (data.snoovatarUrl) {
      try {
        const img = await loadImage(data.snoovatarUrl);
        const { canvas: px, corsOk } = pixelate(img);
        if (!corsOk) throw new Error('canvas tainted');
        canvas = px;
        source = 'snoovatar (pixelated 64px)';
        corsVerdict = 'CORS: PASS (canvas readable)';
      } catch {
        canvas = pixelate(await loadRecoloredColonist(handle)).canvas;
        source = `colonist fallback, CORS failed (${suitFor(handle).name} suit)`;
        corsVerdict = 'CORS: FAIL (tainted)';
      }
    } else {
      try {
        canvas = pixelate(await loadRecoloredColonist(handle)).canvas;
        source = `colonist fallback, no snoovatar (${suitFor(handle).name} suit)`;
        corsVerdict = 'CORS: n/a (same-origin asset)';
      } catch {
        canvas = fallbackCard(handle);
        source = 'letter card (colonist asset missing)';
        corsVerdict = 'CORS: n/a';
      }
    }
    lines.push(`card source: ${source}`);
    lines.push(corsVerdict);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.magFilter = THREE.NearestFilter;
    texture.minFilter = THREE.NearestFilter;
    texture.generateMipmaps = false;
    lines.push('WebGL texture: uploaded OK');

    const card = makeBillboard(texture, data.username ?? '?', false);
    scene.add(card);
    const baseY = card.position.y;
    const start = performance.now();
    const bob = (): void => {
      const t = (performance.now() - start) / 1000;
      card.position.y = baseY + Math.sin(t * 2) * 0.3;
      card.rotation.z = Math.sin(t * 1.3) * 0.04;
      requestAnimationFrame(bob);
    };
    bob();
    lines.push('RESULT: card visible next to planet');
  } catch (err) {
    lines.push(`RESULT: FAIL — ${err instanceof Error ? err.message : String(err)}`);
  }
  report(lines);
}
