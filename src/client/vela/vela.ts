// Monday M4: Vela toasts (permanent game code).
// Non-blocking queue, bottom-center above the joystick, auto-dismiss.
// Portrait is an inline SVG placeholder until the cleaned-up AI portrait
// lands — one swap, same frame.

const PORTRAIT =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96">` +
      `<rect width="96" height="96" rx="20" fill="#f6b8a0"/>` +
      `<circle cx="34" cy="30" r="5" fill="#1e2a3a"/>` +
      `<circle cx="62" cy="30" r="5" fill="#1e2a3a"/>` +
      `<rect x="28" y="22" width="40" height="16" rx="8" fill="none" stroke="#1e2a3a" stroke-width="3"/>` +
      `<rect x="44" y="52" width="8" height="14" fill="#1e2a3a"/>` +
      `<path d="M30 74 Q48 62 66 74" stroke="#1e2a3a" stroke-width="4" fill="none" stroke-linecap="round"/>` +
      `<circle cx="48" cy="12" r="4" fill="#1fb5a8"/>` +
      `</svg>`
  );

export interface VelaApi {
  say: (text: string, ms?: number) => void;
  /** Hold messages (title/dive): queued, shown on release, one at a time. */
  setHeld: (v: boolean) => void;
}

export function setupVela(): VelaApi {
  const box = document.createElement('div');
  box.id = 'c7-vela-toast';
  box.style.cssText =
    'position:fixed;left:50%;transform:translateX(-50%);bottom:220px;' +
    'z-index:40;width:340px;max-width:92vw;display:none;';
  box.innerHTML =
    `<div class="c7 c7-vela" style="max-width:none">` +
    `<div class="c7-vela__portrait"><img alt="Vela"></div>` +
    `<div class="c7-vela__box"><div class="c7-vela__name">Vela</div>` +
    `<p class="c7-vela__text"></p></div></div>`;
  const img = box.querySelector('img');
  if (img) img.src = PORTRAIT;
  const text = box.querySelector('.c7-vela__text');
  document.body.appendChild(box);

  const queue: { text: string; ms: number }[] = [];
  let showing = false;
  let held = false;
  const next = (): void => {
    const item = queue.shift();
    if (!item) {
      showing = false;
      box.style.display = 'none';
      return;
    }
    showing = true;
    if (text) text.textContent = item.text;
    box.style.display = 'block';
    window.setTimeout(next, item.ms);
  };
  return {
    say: (t, ms = 4200) => {
      queue.push({ text: t, ms });
      if (!showing && !held) next();
    },
    setHeld: (v) => {
      held = v;
      if (!held && !showing && queue.length > 0) next();
    },
  };
}
