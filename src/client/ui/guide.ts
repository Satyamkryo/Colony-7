// Colony 7 guide (permanent game code): 4 cards with headings (swipe on
// touch, arrows + Esc on desktop, dots, overlay tap to close). Opened from
// the title screen and the HUD "?". All button icons are inline SVG with
// stroke=currentColor on cream fills — they can never fail to load or
// vanish dark-on-dark.
import { icon, type IconName } from './icons';

const CLOSE_SVG =
  `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" ` +
  `stroke="currentColor" stroke-width="2.5" stroke-linecap="round">` +
  `<path d="M6 6 L18 18 M18 6 L6 18"/></svg>`;
const BACK_SVG =
  `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" ` +
  `stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">` +
  `<path d="M14 6 L8 12 L14 18"/></svg>`;
const NEXT_SVG =
  `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" ` +
  `stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">` +
  `<path d="M10 6 L16 12 L10 18"/></svg>`;

const CARDS: { icon: IconName; head: string; text: string }[] = [
  {
    icon: 'star',
    head: 'Colony 7',
    text: 'A cozy dome on Mars — the whole subreddit keeps it alive.',
  },
  {
    icon: 'robot',
    head: 'Move',
    text: 'Move with the joystick or WASD, then tap the action button.',
  },
  {
    icon: 'credits',
    head: 'Jobs',
    text: 'Short mini-games — worse faults pay more credits.',
  },
  {
    icon: 'streak',
    head: 'Come back daily',
    text: 'Random storms, daily streaks — top the Crew of the Day.',
  },
];

const LAST = CARDS.length - 1;

export function setupGuide(): {
  open: () => void;
  helpButton: HTMLButtonElement;
} {
  const overlay = document.createElement('div');
  overlay.className = 'c7 c7-guide';
  overlay.style.display = 'none';

  const card = document.createElement('div');
  card.className = 'c7 c7-panel c7-guide__card';

  const dots = document.createElement('div');
  dots.className = 'c7-guide__dots';

  const panels: HTMLDivElement[] = CARDS.map((c) => {
    const d = document.createElement('div');
    d.className = 'c7-guide__page';
    d.innerHTML =
      `<span class="c7-guide__icon">${icon(c.icon, 56)}</span>` +
      `<h2 class="c7-guide__head">${c.head}</h2>` +
      `<p class="c7-guide__text">${c.text}</p>`;
    return d;
  });

  let index = 0;
  const show = (i: number): void => {
    index = Math.min(LAST, Math.max(0, i));
    panels.forEach((p, k) => {
      p.style.display = k === index ? 'block' : 'none';
    });
    [...dots.children].forEach((dot, k) => {
      if (dot instanceof HTMLElement) {
        dot.classList.toggle('c7-guide__dot--on', k === index);
      }
    });
    prev.style.visibility = index === 0 ? 'hidden' : 'visible';
    if (index === LAST) {
      next.className = 'c7 c7-btn c7-guide__gotit';
      next.textContent = 'Got it';
      next.setAttribute('aria-label', 'Close guide');
    } else {
      next.className = 'c7 c7-btn c7-btn--cream c7-title__round';
      next.innerHTML = NEXT_SVG;
      next.setAttribute('aria-label', 'Next');
    }
  };

  const closeAll = (): void => {
    overlay.style.display = 'none';
    window.removeEventListener('keydown', onKey);
  };
  const openAll = (): void => {
    show(0);
    overlay.style.display = 'flex';
    window.addEventListener('keydown', onKey);
  };
  const onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') closeAll();
    else if (e.key === 'ArrowRight') {
      if (index === LAST) closeAll();
      else show(index + 1);
    } else if (e.key === 'ArrowLeft') show(index - 1);
  };

  const prev = document.createElement('button');
  prev.type = 'button';
  prev.className = 'c7 c7-btn c7-btn--cream c7-title__round';
  prev.innerHTML = BACK_SVG;
  prev.setAttribute('aria-label', 'Previous');
  prev.addEventListener('click', () => show(index - 1));

  const next = document.createElement('button');
  next.type = 'button';
  next.className = 'c7 c7-btn c7-btn--cream c7-title__round';
  next.innerHTML = NEXT_SVG;
  next.setAttribute('aria-label', 'Next');
  next.addEventListener('click', () => {
    if (index === LAST) closeAll();
    else show(index + 1);
  });

  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'c7 c7-btn c7-btn--cream c7-guide__close';
  close.innerHTML = CLOSE_SVG;
  close.setAttribute('aria-label', 'Close guide');
  close.addEventListener('click', closeAll);

  const row = document.createElement('div');
  row.className = 'c7-guide__row';
  row.append(prev, dots, next);

  CARDS.forEach((_, k) => {
    const dot = document.createElement('span');
    dot.className = 'c7-guide__dot';
    dot.addEventListener('click', () => show(k));
    dots.appendChild(dot);
  });

  card.append(close, ...panels, row);
  overlay.appendChild(card);
  document.body.appendChild(overlay);

  // Tap the dimmed backdrop (not the card) to close. A swipe that ends off
  // the card also fires click — suppress that one close.
  let suppressTap = false;
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay && !suppressTap) closeAll();
    suppressTap = false;
  });

  // Swipe between cards on touch.
  let startX: number | null = null;
  card.addEventListener('touchstart', (e) => {
    startX = e.touches[0]?.clientX ?? null;
  });
  card.addEventListener('touchend', (e) => {
    if (startX === null) return;
    const dx = (e.changedTouches[0]?.clientX ?? startX) - startX;
    startX = null;
    if (dx < -40) {
      suppressTap = true;
      if (index === LAST) closeAll();
      else show(index + 1);
    } else if (dx > 40) {
      suppressTap = true;
      show(index - 1);
    }
  });

  const help = document.createElement('button');
  help.type = 'button';
  help.className = 'c7 c7-hud__btn c7-corner-btn';
  help.textContent = '?';
  help.setAttribute('aria-label', 'Guide');
  help.addEventListener('click', openAll);
  document.body.appendChild(help);

  show(0);

  return {
    open: openAll,
    helpButton: help,
  };
}
