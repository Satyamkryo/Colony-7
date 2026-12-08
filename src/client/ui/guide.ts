// Colony 7 guide (permanent game code): 4 swipeable cards (swipe on touch,
// arrows on desktop, dots). Opened from the title screen and the HUD "?".
import { icon, type IconName } from './icons';

const CARDS: { icon: IconName; text: string }[] = [
  {
    icon: 'star',
    text: 'Colony 7 — a cozy dome on Mars, and the whole subreddit keeps it alive.',
  },
  {
    icon: 'robot',
    text: 'Move with the joystick or WASD. Walk up to anything broken and tap the action button.',
  },
  {
    icon: 'credits',
    text: 'Jobs are short mini-games. Worse faults pay more — bring home credits.',
  },
  {
    icon: 'streak',
    text: 'Come back daily. Storms hit at random, streaks build, top the Crew of the Day.',
  },
];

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
      iconSpan(c.icon) + `<p class="c7-guide__text">${c.text}</p>`;
    return d;
  });

  let index = 0;
  const show = (i: number): void => {
    index = Math.min(CARDS.length - 1, Math.max(0, i));
    panels.forEach((p, k) => {
      p.style.display = k === index ? 'block' : 'none';
    });
    [...dots.children].forEach((dot, k) => {
      if (dot instanceof HTMLElement) {
        dot.classList.toggle('c7-guide__dot--on', k === index);
      }
    });
    prev.style.visibility = index === 0 ? 'hidden' : 'visible';
    next.textContent = index === CARDS.length - 1 ? 'Play' : '›';
  };

  const prev = document.createElement('button');
  prev.type = 'button';
  prev.className = 'c7 c7-hud__btn c7-guide__arrow';
  prev.textContent = '‹';
  prev.setAttribute('aria-label', 'Previous');
  prev.addEventListener('click', () => show(index - 1));

  const next = document.createElement('button');
  next.type = 'button';
  next.className = 'c7 c7-hud__btn c7-guide__arrow';
  next.textContent = '›';
  next.setAttribute('aria-label', 'Next');
  next.addEventListener('click', () => {
    if (index === CARDS.length - 1) {
      overlay.style.display = 'none';
    } else {
      show(index + 1);
    }
  });

  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'c7 c7-hud__btn c7-guide__close';
  close.textContent = '✕';
  close.setAttribute('aria-label', 'Close guide');
  close.addEventListener('click', () => {
    overlay.style.display = 'none';
  });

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
      if (index === CARDS.length - 1) overlay.style.display = 'none';
      else show(index + 1);
    } else if (dx > 40) {
      show(index - 1);
    }
  });

  const help = document.createElement('button');
  help.type = 'button';
  help.className = 'c7 c7-hud__btn c7-corner-btn';
  help.textContent = '?';
  help.setAttribute('aria-label', 'Guide');
  help.addEventListener('click', () => {
    show(0);
    overlay.style.display = 'flex';
  });
  document.body.appendChild(help);

  show(0);

  return {
    open: () => {
      show(0);
      overlay.style.display = 'flex';
    },
    helpButton: help,
  };
}

function iconSpan(name: IconName): string {
  return `<span class="c7-guide__icon">${icon(name, 44)}</span>`;
}
