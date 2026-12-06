import * as THREE from 'three';
import { makeAvatarCard, pixelate } from './billboard';
import { loadColonistBase, recolorColonist, SUITS } from './colonist';
import { setRiskSection } from './risk-panel';
import { setupTouchControls } from './risk-touch';

// RISK TEST 3 (temporary scaffolding, removed after Day-1 tests pass).
// One-way PERF TEST toggle: swaps the planet scene for ~30 boxes + 20
// avatar cards (all 7 suits) and reports FPS + draw calls + triangles.
// Reload the post to get the planet scene back.

const SECTION = 'RISK TEST 3: perf (~30 boxes + 20 cards)';

export function setupPerfTest(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer
): void {
  const btn = document.createElement('button');
  btn.id = 'risk-perf-btn';
  btn.textContent = 'PERF TEST';
  document.body.appendChild(btn);
  btn.addEventListener('click', () => {
    btn.remove();
    void startPerfScene(scene, renderer);
  });
}

function toTexture(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  return texture;
}

async function startPerfScene(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer
): Promise<void> {
  setRiskSection(SECTION, ['building scene…']);
  try {
    scene.clear();
    scene.background = new THREE.Color(0x1a0b2e);
    scene.add(new THREE.AmbientLight(0xffffff, 0.6));
    const sun = new THREE.DirectionalLight(0xffe0b3, 1.2);
    sun.position.set(20, 30, 10);
    scene.add(sun);

    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(140, 140),
      new THREE.MeshLambertMaterial({ color: 0x3a2b20 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -4;
    scene.add(ground);

    // ~30 placeholder buildings in a loose town grid.
    const boxColors = [0xfdf6e3, 0x14b8a6, 0xe2725b, 0x4cbf5a, 0xf5d76e];
    const boxTargets: { x: number; z: number }[] = [];
    const shadowGeo = new THREE.CircleGeometry(2.4, 20);
    const shadowMat = new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0.3,
    });
    for (let i = 0; i < 30; i++) {
      const w = 2 + Math.random() * 3;
      const h = 2 + Math.random() * 4;
      const d = 2 + Math.random() * 3;
      const color = boxColors[i % boxColors.length] ?? 0xffffff;
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(w, h, d),
        new THREE.MeshLambertMaterial({ color })
      );
      const gx = (i % 6) * 7 - 17.5 + (Math.random() * 2 - 1);
      const gz = Math.floor(i / 6) * 7 - 14 + (Math.random() * 2 - 1);
      box.position.set(gx, -4 + h / 2, gz);
      scene.add(box);
      boxTargets.push({ x: gx, z: gz });
      const blob = new THREE.Mesh(shadowGeo, shadowMat);
      blob.rotation.x = -Math.PI / 2;
      blob.position.set(gx, -3.95, gz + d / 2 + 0.6);
      scene.add(blob);
    }

    // 20 avatar cards cycling all 7 suits (base loaded once, recolored x7).
    const base = await loadColonistBase();
    const suitTextures = SUITS.map((suit) =>
      toTexture(pixelate(recolorColonist(base, suit)).canvas)
    );
    for (let i = 0; i < 20; i++) {
      const name = `tester${i}`;
      const texture = suitTextures[i % suitTextures.length];
      if (!texture) throw new Error('missing suit texture');
      const card = makeAvatarCard(texture, name, i === 0);
      const gx = (i % 5) * 9 - 18 + (Math.random() * 2 - 1);
      const gz = Math.floor(i / 5) * 9 - 13 + (Math.random() * 2 - 1);
      card.position.set(gx, -4.2, gz);
      scene.add(card);
    }

    startMeter(renderer);
    setupTouchControls(scene, boxTargets);
  } catch (err) {
    setRiskSection(SECTION, [
      `RESULT: FAIL — ${err instanceof Error ? err.message : String(err)}`,
    ]);
  }
}

function startMeter(renderer: THREE.WebGLRenderer): void {
  let frames = 0;
  let worstFps = Infinity;
  let windowStart = performance.now();
  const dpr = window.devicePixelRatio ?? 1;
  const tick = (): void => {
    frames++;
    const now = performance.now();
    if (now - windowStart >= 3000) {
      const fps = (frames * 1000) / (now - windowStart);
      worstFps = Math.min(worstFps, fps);
      const info = renderer.info.render;
      setRiskSection(SECTION, [
        `fps (3s avg): ${fps.toFixed(0)} — worst window: ${worstFps === Infinity ? 'n/a' : worstFps.toFixed(0)}`,
        `draw calls: ${info.calls}, triangles: ${info.triangles}`,
        `devicePixelRatio: ${dpr} (uncapped in this test)`,
        'target: 50-60 fps on phone',
      ]);
      frames = 0;
      windowStart = now;
    }
    requestAnimationFrame(tick);
  };
  tick();
}
