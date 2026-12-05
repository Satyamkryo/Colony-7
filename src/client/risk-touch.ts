import * as THREE from 'three';
import { setRiskSection } from './risk-panel';

// RISK TEST 4 (temporary scaffolding, removed after Day-1 tests pass).
// Touch controls: virtual joystick (bottom-left) drives a player cube on
// the ground plane; a contextual action button (bottom-right, >= 48px)
// appears near boxes and reports taps. WASD/arrows work on desktop.

const SECTION = 'RISK TEST 4: touch controls';
const SPEED = 10;
const BOUND = 26;

type Vec = { x: number; y: number };

export function setupTouchControls(
  scene: THREE.Scene,
  targets: { x: number; z: number }[]
): void {
  const joy = document.createElement('div');
  joy.id = 'risk-joy';
  const knob = document.createElement('div');
  knob.id = 'risk-joy-knob';
  joy.appendChild(knob);
  document.body.appendChild(joy);

  const actionBtn = document.createElement('button');
  actionBtn.id = 'risk-action-btn';
  actionBtn.textContent = 'FIX';
  document.body.appendChild(actionBtn);

  const player = new THREE.Mesh(
    new THREE.BoxGeometry(1.6, 1.6, 1.6),
    new THREE.MeshLambertMaterial({ color: 0xffffff })
  );
  player.position.set(0, -3.2, 6);
  scene.add(player);

  const stick: Vec = { x: 0, y: 0 };
  let stickActive = false;
  const keys = { up: false, down: false, left: false, right: false };

  const setKnob = (dx: number, dy: number): void => {
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
  };

  const handleMove = (clientX: number, clientY: number): void => {
    const rect = joy.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const max = rect.width / 2 - 10;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const len = Math.hypot(dx, dy);
    if (len > max) {
      dx = (dx / len) * max;
      dy = (dy / len) * max;
    }
    setKnob(dx, dy);
    stick.x = dx / max;
    stick.y = dy / max;
  };

  const release = (): void => {
    stickActive = false;
    stick.x = 0;
    stick.y = 0;
    setKnob(0, 0);
  };

  joy.addEventListener(
    'touchstart',
    (e) => {
      e.preventDefault();
      stickActive = true;
      const t = e.changedTouches[0];
      if (t) handleMove(t.clientX, t.clientY);
    },
    { passive: false }
  );
  joy.addEventListener(
    'touchmove',
    (e) => {
      e.preventDefault();
      if (!stickActive) return;
      const t = e.changedTouches[0];
      if (t) handleMove(t.clientX, t.clientY);
    },
    { passive: false }
  );
  joy.addEventListener('touchend', release);
  joy.addEventListener('touchcancel', release);
  joy.addEventListener('mousedown', (e) => {
    stickActive = true;
    handleMove(e.clientX, e.clientY);
  });
  window.addEventListener('mousemove', (e) => {
    if (stickActive) handleMove(e.clientX, e.clientY);
  });
  window.addEventListener('mouseup', release);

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
  window.addEventListener('keydown', (e) => {
    const k = keyMap[e.key];
    if (k) keys[k] = true;
  });
  window.addEventListener('keyup', (e) => {
    const k = keyMap[e.key];
    if (k) keys[k] = false;
  });

  let lastAction = '';
  let lastActionAt = 0;
  actionBtn.addEventListener('click', () => {
    lastAction = `action fired near box (${player.position.x.toFixed(1)}, ${player.position.z.toFixed(1)})`;
    lastActionAt = performance.now();
  });

  setRiskSection(SECTION, ['drive the white cube with the joystick']);
  let last = performance.now();
  let lastPanel = 0;
  let lastText = '';
  const loop = (): void => {
    const now = performance.now();
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    let vx = stick.x;
    let vz = stick.y;
    if (keys.left) vx -= 1;
    if (keys.right) vx += 1;
    if (keys.up) vz -= 1;
    if (keys.down) vz += 1;
    player.position.x = Math.max(
      -BOUND,
      Math.min(BOUND, player.position.x + vx * SPEED * dt)
    );
    player.position.z = Math.max(
      -BOUND,
      Math.min(BOUND, player.position.z + vz * SPEED * dt)
    );

    let near = -1;
    for (let i = 0; i < targets.length; i++) {
      const t = targets[i];
      if (!t) continue;
      const d = Math.hypot(player.position.x - t.x, player.position.z - t.z);
      if (d < 5) {
        near = i;
        break;
      }
    }
    actionBtn.style.display = near >= 0 ? 'block' : 'none';
    if (lastAction && now - lastActionAt > 8000) lastAction = '';
    const text = [
      `cube: (${player.position.x.toFixed(1)}, ${player.position.z.toFixed(1)})`,
      near >= 0 ? `near box ${near}: FIX button visible — tap it` : 'no box in range',
      lastAction,
    ].join('\n');
    if (text !== lastText && now - lastPanel > 250) {
      lastText = text;
      lastPanel = now;
      setRiskSection(SECTION, text.split('\n'));
    }
    requestAnimationFrame(loop);
  };
  loop();
}
