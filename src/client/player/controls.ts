// Colony 7 player controls (permanent game code).
// Touch: virtual joystick (c7-joy) fixed bottom-left, shown only on touch
// devices. Desktop: WASD / arrows. One normalized move vector per frame.

export interface MoveVec {
  x: number;
  y: number;
}

const STICK_RADIUS = 52;

export interface Controls {
  /** Current move input, length <= 1. */
  move: MoveVec;
  dispose: () => void;
}

export function setupControls(): Controls {
  const state: Controls = { move: { x: 0, y: 0 }, dispose: () => {} };
  const stick: MoveVec = { x: 0, y: 0 };
  const keys = { up: false, down: false, left: false, right: false };
  const disposers: (() => void)[] = [];

  // Keyboard.
  const keyMap: Record<string, 'up' | 'down' | 'left' | 'right'> = {
    w: 'up',
    ArrowUp: 'up',
    s: 'down',
    ArrowDown: 'down',
    a: 'left',
    ArrowLeft: 'left',
    d: 'right',
    ArrowRight: 'right',
  };
  const onKey = (down: boolean) => (e: KeyboardEvent): void => {
    const k = keyMap[e.key];
    if (k) keys[k] = down;
  };
  const downFn = onKey(true);
  const upFn = onKey(false);
  window.addEventListener('keydown', downFn);
  window.addEventListener('keyup', upFn);
  disposers.push(() => {
    window.removeEventListener('keydown', downFn);
    window.removeEventListener('keyup', upFn);
  });

  // Joystick, touch devices only.
  if (window.matchMedia('(pointer: coarse)').matches) {
    const joy = document.createElement('div');
    joy.className = 'c7 c7-joy';
    joy.style.position = 'fixed';
    joy.style.left = '20px';
    joy.style.bottom = '20px';
    joy.style.zIndex = '10';
    joy.style.touchAction = 'none';
    const knob = document.createElement('div');
    knob.className = 'c7-joy__knob';
    joy.appendChild(knob);
    document.body.appendChild(joy);

    let stickId: number | null = null;
    const setKnob = (dx: number, dy: number): void => {
      knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
    };
    const moveStick = (clientX: number, clientY: number): void => {
      const rect = joy.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      let dx = clientX - cx;
      let dy = clientY - cy;
      const len = Math.hypot(dx, dy);
      if (len > STICK_RADIUS) {
        dx = (dx / len) * STICK_RADIUS;
        dy = (dy / len) * STICK_RADIUS;
      }
      setKnob(dx, dy);
      stick.x = dx / STICK_RADIUS;
      stick.y = dy / STICK_RADIUS;
    };
    const release = (): void => {
      stickId = null;
      stick.x = 0;
      stick.y = 0;
      setKnob(0, 0);
    };
    const ptrDown = (e: PointerEvent): void => {
      stickId = e.pointerId;
      joy.setPointerCapture(e.pointerId);
      moveStick(e.clientX, e.clientY);
    };
    const ptrMove = (e: PointerEvent): void => {
      if (e.pointerId === stickId) moveStick(e.clientX, e.clientY);
    };
    const up = (e: PointerEvent): void => {
      if (e.pointerId === stickId) release();
    };
    joy.addEventListener('pointerdown', ptrDown);
    joy.addEventListener('pointermove', ptrMove);
    joy.addEventListener('pointerup', up);
    joy.addEventListener('pointercancel', up);
    disposers.push(() => {
      joy.removeEventListener('pointerdown', ptrDown);
      joy.removeEventListener('pointermove', ptrMove);
      joy.removeEventListener('pointerup', up);
      joy.removeEventListener('pointercancel', up);
    });
    disposers.push(() => joy.remove());
  }

  state.dispose = (): void => {
    disposers.forEach((d) => d());
  };

  const update = (): void => {
    let x = stick.x;
    let y = stick.y;
    if (keys.left) x -= 1;
    if (keys.right) x += 1;
    if (keys.up) y -= 1;
    if (keys.down) y += 1;
    const len = Math.hypot(x, y);
    if (len > 1) {
      x /= len;
      y /= len;
    }
    state.move.x = x;
    state.move.y = y;
    requestAnimationFrame(update);
  };
  update();

  return state;
}
