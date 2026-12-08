// Colony 7 Licenses modal (permanent game code): same Panel component as
// Guide/Settings (cream card, dark outline, chunky shadow, display-font
// heading, round close button, dimmed backdrop, Esc + tap-to-close). Content
// renders from src/shared/credits.ts — the single source of truth.
import { CREDIT_GROUPS } from '../../shared/credits';

const DOC_SVG =
  `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" ` +
  `stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">` +
  `<path d="M6 3 H14 L18 7 V21 H6 Z"/><path d="M14 3 V7 H18"/>` +
  `<path d="M9 12 H15 M9 16 H15"/></svg>`;

const CLOSE_SVG =
  `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" ` +
  `stroke="currentColor" stroke-width="2.5" stroke-linecap="round">` +
  `<path d="M6 6 L18 18 M18 6 L6 18"/></svg>`;

export function licensesIcon(): string {
  return DOC_SVG;
}

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function rowHtml(asset: string, author: string, licence: string, href?: string, unverified?: boolean): string {
  const lic = href
    ? `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(licence)}</a>`
    : `<span>${esc(licence)}</span>`;
  const flag = unverified ? ` <span class="c7-credits__flag">unverified</span>` : '';
  return (
    `<div class="c7-credits__row">` +
    `<div class="c7-credits__asset">${esc(asset)}${flag}</div>` +
    `<div class="c7-credits__meta">${esc(author)} · ${lic}</div>` +
    `</div>`
  );
}

export function setupCredits(): {
  open: () => void;
  licensesButton: HTMLButtonElement;
} {
  const overlay = document.createElement('div');
  overlay.className = 'c7 c7-credits';
  overlay.style.display = 'none';

  const card = document.createElement('div');
  card.className = 'c7 c7-panel c7-credits__card';

  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'c7 c7-btn c7-btn--cream c7-credits__close';
  close.innerHTML = CLOSE_SVG;
  close.setAttribute('aria-label', 'Close licenses');
  close.addEventListener('click', closeAll);

  const head = document.createElement('h2');
  head.className = 'c7-panel__title c7-credits__head';
  head.textContent = 'Licenses';

  const brand = document.createElement('div');
  brand.className = 'c7-credits__brand';
  brand.innerHTML =
    `<img class="c7-credits__wordmark" src="/logo/colony7-wordmark-text.svg" width="947" height="197" alt="Colony 7">` +
    `<p class="c7-credits__made">Made by Satyam</p>` +
    `<p class="c7-credits__oss">Open source under the BSD-3-Clause licence.</p>`;

  const body = document.createElement('div');
  body.className = 'c7-credits__body c7-scroll c7-scroll--cream';
  for (const g of CREDIT_GROUPS) {
    const sec = document.createElement('section');
    sec.className = 'c7-credits__group';
    const title = document.createElement('h3');
    title.className = 'c7-credits__grouptitle';
    title.textContent = g.title;
    sec.appendChild(title);
    for (const r of g.rows) {
      const div = document.createElement('div');
      div.innerHTML = rowHtml(r.asset, r.author, r.licence, r.href, r.unverified);
      const row = div.firstChild;
      if (row) sec.appendChild(row);
    }
    body.appendChild(sec);
  }

  card.append(close, head, brand, body);
  overlay.appendChild(card);
  document.body.appendChild(overlay);

  function closeAll(): void {
    overlay.style.display = 'none';
    window.removeEventListener('keydown', onKey);
  }
  function openAll(): void {
    overlay.style.display = 'flex';
    window.removeEventListener('keydown', onKey);
    window.addEventListener('keydown', onKey);
  }
  function onKey(e: KeyboardEvent): void {
    if (e.key === 'Escape') closeAll();
  }
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) closeAll();
  });

  // In-town button: same corner-button slot as the Guide/Settings buttons
  // (HUD-gated by the shared .c7-corner-btn rule, stacked on the right edge).
  const hud = document.createElement('button');
  hud.type = 'button';
  hud.className = 'c7 c7-hud__btn c7-corner-btn';
  hud.innerHTML = DOC_SVG;
  hud.setAttribute('aria-label', 'Licenses');
  hud.addEventListener('click', openAll);
  document.body.appendChild(hud);

  return { open: openAll, licensesButton: hud };
}
