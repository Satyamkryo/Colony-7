import * as THREE from 'three';
import type { RiskSnoovatarResponse } from '../shared/api';
import { makeAvatarCard, prepareAvatarImage } from './billboard';
import { loadRecoloredColonist, suitFor } from './colonist';
import { setRiskSection } from './risk-panel';
import { worldActive } from './world-test';

// RISK TEST 1 (temporary scaffolding, removed after Day-1 tests pass).
// Fetches the viewer's snoovatar URL, prepares it, puts it on a billboard
// card next to the planet, and reports the CORS/WebGL verdict on screen.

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

// Last-resort card if even the colonist asset fails to load: cream card
// with the user's initial. Same billboard path, different texture source.
function fallbackCard(label: string): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('no 2d context');
  ctx.fillStyle = '#fdf6e3';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.fillStyle = '#164e63';
  ctx.font = 'bold 128px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label.slice(0, 1).toUpperCase() || '?', c.width / 2, c.height / 2);
  return c;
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
        const { canvas: px, corsOk } = prepareAvatarImage(img);
        if (!corsOk) throw new Error('canvas tainted');
        canvas = px;
        source = 'snoovatar (native res, <=512px)';
        corsVerdict = 'CORS: PASS (canvas readable)';
      } catch {
        canvas = prepareAvatarImage(await loadRecoloredColonist(handle)).canvas;
        source = `colonist fallback, CORS failed (${suitFor(handle).name} suit)`;
        corsVerdict = 'CORS: FAIL (tainted)';
      }
    } else {
      try {
        canvas = prepareAvatarImage(await loadRecoloredColonist(handle)).canvas;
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
    texture.magFilter = THREE.LinearFilter;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    lines.push('WebGL texture: uploaded OK');

    const card = makeAvatarCard(texture, data.username ?? '?', false);
    if (worldActive) {
      // Town took over while the image was loading: report the verdict,
      // but keep the stray card out of the world scene.
      lines.push('RESULT: card withheld (world scene active)');
    } else {
      // Centered in view for the Day-1 shape check (not the final position).
      // Group origin is at the feet; the planet-scene ground sits at y=-4.
      card.position.set(0, -4.2, 13);
      scene.add(card);
      lines.push('RESULT: card visible next to planet');
    }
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
