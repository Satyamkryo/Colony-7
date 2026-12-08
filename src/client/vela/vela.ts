// Monday M4: Vela toasts (permanent game code).
// Non-blocking queue, bottom-center above the joystick, auto-dismiss.
// Portrait: original Colony 7 art (public/characters/).

const PORTRAIT = '/characters/vela-neutral-256.png';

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
