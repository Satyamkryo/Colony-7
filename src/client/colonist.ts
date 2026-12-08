// Default colonist fallback avatar (permanent game code, kept for Sunday).
// No-snoovatar players get colonist-teal.png with the jumpsuit recolored to
// their personal suit color (hashed from username, stable per player).
// Snoovatar URLs are never cached beyond the session: the client re-checks
// /api/init on every game open, and the server switches colonist -> snoovatar
// (updating the stored URL for visitors/presence) as soon as one appears.

export type Suit = { name: string; main: string; shade: string };

export const SUITS: Suit[] = [
  { name: 'teal', main: '#1fb5a8', shade: '#0b6e68' },
  { name: 'coral', main: '#ff7a59', shade: '#c9452c' },
  { name: 'sun', main: '#ffc93c', shade: '#d99a12' },
  { name: 'leaf', main: '#4cbf5a', shade: '#2e8a45' },
  { name: 'sky', main: '#5fc9f3', shade: '#2f8fbf' },
  { name: 'rose', main: '#ff6f91', shade: '#c94466' },
  { name: 'violet', main: '#a78bfa', shade: '#6f52c9' },
];

export function suitFor(username: string): Suit {
  let h = 5381;
  for (let i = 0; i < username.length; i++) {
    h = ((h << 5) + h + username.charCodeAt(i)) >>> 0;
  }
  const suit = SUITS[h % SUITS.length];
  if (!suit) throw new Error('suit table is empty');
  return suit;
}

/** Guest look from the server profile (suit index into SUITS). */
export function suitByIndex(i: number): Suit {
  const suit = SUITS[((Math.floor(i) % SUITS.length) + SUITS.length) % SUITS.length];
  if (!suit) throw new Error('suit table is empty');
  return suit;
}

function hex(h: string): [number, number, number] {
  return [
    parseInt(h.slice(1, 3), 16),
    parseInt(h.slice(3, 5), 16),
    parseInt(h.slice(5, 7), 16),
  ];
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255;
  g /= 255;
  b /= 255;
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  const l = (mx + mn) / 2;
  if (mx === mn) return [0, 0, l];
  const d = mx - mn;
  const s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
  let h: number;
  if (mx === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
  else if (mx === g) h = ((b - r) / d + 2) / 6;
  else h = ((r - g) / d + 4) / 6;
  return [h * 360, s, l];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  h = ((h % 360) + 360) % 360;
  h /= 360;
  if (s === 0) {
    const v = Math.round(l * 255);
    return [v, v, v];
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const f = (t: number): number => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  return [
    Math.round(f(h + 1 / 3) * 255),
    Math.round(f(h) * 255),
    Math.round(f(h - 1 / 3) * 255),
  ];
}

const TEAL_MAIN = hex('#1fb5a8');
const TEAL_SHADE = hex('#0b6e68');
const TEAL_HUE = rgbToHsl(...TEAL_MAIN)[0];

function dist(
  r: number,
  g: number,
  b: number,
  t: [number, number, number]
): number {
  return Math.sqrt((r - t[0]) ** 2 + (g - t[1]) ** 2 + (b - t[2]) ** 2);
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`colonist image missing: ${url}`));
    img.src = url;
  });
}

// 256px-wide working copy of the master asset (same-origin, no CORS issue).
export async function loadColonistBase(): Promise<HTMLCanvasElement> {
  const img = await loadImage('colonist-teal.png');
  const scale = 256 / img.width;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = Math.round(img.height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('no 2d context');
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas;
}

export async function loadRecoloredColonist(
  username: string
): Promise<HTMLCanvasElement> {
  return recolorColonist(await loadColonistBase(), suitFor(username));
}

// Recolors the jumpsuit (teal family -> suit hue, shading preserved) and the
// grey gloves (lower band only, -> suit shade, luminance preserved).
// Helmet, visor, belt and boots are untouched.
export function recolorColonist(
  base: HTMLCanvasElement,
  suit: Suit
): HTMLCanvasElement {
  const [tr, tg, tb] = hex(suit.main);
  const [sr, sg, sb] = hex(suit.shade);
  const hueDelta = rgbToHsl(tr, tg, tb)[0] - TEAL_HUE;
  const shadeLum = (0.299 * sr + 0.587 * sg + 0.114 * sb) / 255 || 0.01;

  const canvas = document.createElement('canvas');
  canvas.width = base.width;
  canvas.height = base.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('no 2d context');
  ctx.drawImage(base, 0, 0);
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const px = data.data;
  const gloveTop = canvas.height * 0.6;
  for (let y = 0; y < canvas.height; y++) {
    for (let x = 0; x < canvas.width; x++) {
      const i = (y * canvas.width + x) * 4;
      const a = px[i + 3] ?? 0;
      if (a < 128) continue;
      const r = px[i] ?? 0;
      const g = px[i + 1] ?? 0;
      const b = px[i + 2] ?? 0;
      if (dist(r, g, b, TEAL_MAIN) < 60 || dist(r, g, b, TEAL_SHADE) < 60) {
        const [h, s, l] = rgbToHsl(r, g, b);
        const [nr, ng, nb] = hslToRgb(h + hueDelta, s, l);
        px[i] = nr;
        px[i + 1] = ng;
        px[i + 2] = nb;
      } else if (y > gloveTop) {
        const mx = Math.max(r, g, b);
        const mn = Math.min(r, g, b);
        const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
        if (mx - mn < 18 && lum > 0.16 && lum < 0.78) {
          const f = lum / shadeLum;
          px[i] = Math.min(255, Math.round(sr * f));
          px[i + 1] = Math.min(255, Math.round(sg * f));
          px[i + 2] = Math.round(sb * f);
        }
      }
    }
  }
  ctx.putImageData(data, 0, 0);
  return canvas;
}
