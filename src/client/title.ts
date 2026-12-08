// Colony 7 title screen (permanent game code): spinning Mars + starfield
// while the town builds in the background. Start is the first user gesture.
import * as THREE from 'three';
import { loadModel } from './world/loader';
import { licensesIcon } from './ui/credits';
import { icon } from './ui/icons';

export interface TitleDeps {
  onGuide: () => void;
  onSettings: () => void;
  onLicenses: () => void;
}

export interface TitleHandle {
  /** Render one title frame (call every rAF while visible). */
  render: (dt: number, time: number) => void;
  /** Hide the title UI (fade handled in CSS via .c7-title--hidden). */
  hide: () => void;
  /** Free the Mars scene (textures, geometry, materials) after the swap. */
  dispose: () => void;
  /** Dive controls: camera dolly, globe spin rate, starfield fade. */
  getCamera: () => THREE.PerspectiveCamera;
  setSpinRate: (r: number) => void;
  setStarFade: (a: number) => void;
  /** Resolves when the Mars globe is loaded (or failed — never hangs). */
  whenMars: Promise<void>;
}

const STAR_COUNT = 1500;

function makeStars(): THREE.Points {
  const pos = new Float32Array(STAR_COUNT * 3);
  const size = new Float32Array(STAR_COUNT);
  const phase = new Float32Array(STAR_COUNT);
  for (let i = 0; i < STAR_COUNT; i++) {
    // Shell r 30–60 so the globe (r ~1.6) never swallows them.
    const r = 30 + Math.random() * 30;
    const t = Math.random() * Math.PI * 2;
    const p = Math.acos(2 * Math.random() - 1);
    pos[i * 3] = r * Math.sin(p) * Math.cos(t);
    pos[i * 3 + 1] = r * Math.cos(p);
    pos[i * 3 + 2] = r * Math.sin(p) * Math.sin(t);
    size[i] = 0.6 + Math.random() * 1.4;
    phase[i] = Math.random() * Math.PI * 2;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  geo.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uFade: { value: 1 } },
    vertexShader: `
      attribute float aSize;
      attribute float aPhase;
      uniform float uTime;
      varying float vTw;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = aSize * (240.0 / -mv.z);
        vTw = 0.55 + 0.45 * sin(uTime * 1.6 + aPhase);
      }`,
    fragmentShader: `
      varying float vTw;
      uniform float uFade;
      void main() {
        vec2 c = gl_PointCoord - vec2(0.5);
        if (dot(c, c) > 0.25) discard;
        gl_FragColor = vec4(1.0, 0.98, 0.94, vTw * uFade);
      }`,
    transparent: true,
    depthWrite: false,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  return pts;
}

export function setupTitle(
  renderer: THREE.WebGLRenderer,
  deps: TitleDeps
): { handle: TitleHandle; onStart: (cb: () => void) => void } {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0c1626);

  const camera = new THREE.PerspectiveCamera(
    50,
    window.innerWidth / window.innerHeight,
    0.1,
    200
  );
  camera.position.set(0, 0.6, 9);
  camera.lookAt(0, 0, 0);

  const warm = new THREE.DirectionalLight(0xffe3c2, 2.2);
  warm.position.set(-5, 3, 6); // upper left: visible day/night terminator
  scene.add(warm);
  scene.add(new THREE.AmbientLight(0x8a9bb5, 0.25));

  const stars = makeStars();
  scene.add(stars);

  let mars: THREE.Group | null = null;
  let resolveMars: () => void = () => {};
  const whenMars = new Promise<void>((resolve) => {
    resolveMars = resolve;
  });
  const maxAniso = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  void loadModel('models/mars/mars.glb').then(
    (group) => {
      // Fit the globe to r ≈ 1.6 regardless of source units.
      group.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(group);
      const size = new THREE.Vector3();
      box.getSize(size);
      const longest = Math.max(size.x, size.y, size.z) || 1;
      const s = 3.2 / longest;
      group.scale.setScalar(s);
      const center = new THREE.Vector3();
      box.getCenter(center);
      group.position.sub(center.multiplyScalar(s));
      group.position.y += 0.2;
      // Texture discipline: sRGB colour, full anisotropy, mipmaps on.
      group.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          for (const mm of mats) {
            const std = mm as THREE.MeshStandardMaterial;
            if (std.map) {
              std.map.colorSpace = THREE.SRGBColorSpace;
              std.map.anisotropy = maxAniso;
              std.map.generateMipmaps = true;
              std.map.needsUpdate = true;
            }
          }
        }
      });
      // Thin atmosphere rim: slightly larger back-side shell, additive
      // orange-pink fresnel so the limb glows against the dark.
      const rim = new THREE.Mesh(
        new THREE.SphereGeometry(1.66, 48, 48),
        new THREE.ShaderMaterial({
          uniforms: {},
          vertexShader: `
            varying vec3 vN;
            varying vec3 vV;
            void main() {
              vec4 mv = modelViewMatrix * vec4(position, 1.0);
              vN = normalize(normalMatrix * normal);
              vV = normalize(-mv.xyz);
              gl_Position = projectionMatrix * mv;
            }`,
          fragmentShader: `
            varying vec3 vN;
            varying vec3 vV;
            void main() {
              float rim = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.5);
              gl_FragColor = vec4(1.0, 0.55, 0.35, rim * 0.85);
            }`,
          side: THREE.BackSide,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        })
      );
      rim.position.copy(group.position);
      scene.add(rim);
      mars = group;
      scene.add(group);
      resolveMars();
    },
    () => {
      // Mars failed: title still works (stars only), never hang Start.
      resolveMars();
    }
  );

  // DOM overlay (design system; hidden with the title, not the HUD gate).
  // Footer keeps Start dead-centred on every screen: Start gets its own
  // centred row, the three round buttons share a second centred row. The
  // text wordmark rides across Mars's middle like a band (laid out every
  // frame from the globe's projected centre/radius); Mars rotates behind it.
  const root = document.createElement('div');
  root.className = 'c7 c7-title';
  root.innerHTML =
    `<img class="c7-title__marsword" src="/logo/colony7-wordmark-text.svg" width="947" height="197" alt="Colony 7">` +
    `<div class="c7-title__row">` +
    `<button type="button" class="c7 c7-btn c7-title__start" data-act="start">Start</button>` +
    `</div>` +
    `<div class="c7-title__row">` +
    `<button type="button" class="c7 c7-btn c7-btn--cream c7-title__round" data-act="guide" aria-label="Guide">?</button>` +
    `<button type="button" class="c7 c7-btn c7-btn--cream c7-title__round" data-act="settings" aria-label="Settings">${icon('gearDark', 28)}</button>` +
    `<button type="button" class="c7 c7-btn c7-btn--cream c7-title__round" data-act="licenses" aria-label="Licenses">${licensesIcon()}</button>` +
    `</div>`;
  document.body.appendChild(root);

  const startBtn = root.querySelector('[data-act="start"]') as HTMLButtonElement;
  const guideBtn = root.querySelector('[data-act="guide"]') as HTMLButtonElement;
  const settingsBtn = root.querySelector(
    '[data-act="settings"]'
  ) as HTMLButtonElement;
  guideBtn.addEventListener('click', deps.onGuide);
  settingsBtn.addEventListener('click', deps.onSettings);
  const licensesBtn = root.querySelector(
    '[data-act="licenses"]'
  ) as HTMLButtonElement;
  licensesBtn.addEventListener('click', deps.onLicenses);

  let startCb: (() => void) | null = null;
  startBtn.addEventListener('click', () => startCb?.());
  let spinRate = 0.12;

  // Wordmark layout from the globe's projected screen geometry: centre the
  // text on Mars's middle at 1.6x its on-screen diameter (90% viewport cap
  // on phones). The camera is fixed while titled; during the dive push-in
  // the wordmark is already fading, but tracking it costs nothing.
  const marsword = root.querySelector(
    '.c7-title__marsword'
  ) as HTMLImageElement;
  const MARS_MID = new THREE.Vector3(0, 0.2, 0);
  const MARS_R = 1.6;
  const WORD_ASPECT = 947 / 197;
  const _c = new THREE.Vector3();
  const _e = new THREE.Vector3();
  const layoutMarsWord = (): void => {
    if (!marsword.isConnected) return;
    _c.copy(MARS_MID).project(camera);
    _e.set(MARS_R, 0.2, 0).project(camera);
    const w = window.innerWidth;
    const h = window.innerHeight;
    const cx = (_c.x * 0.5 + 0.5) * w;
    const cy = (-_c.y * 0.5 + 0.5) * h;
    const ex = (_e.x * 0.5 + 0.5) * w;
    const radiusPx = Math.abs(ex - cx);
    const width = Math.min(1.6 * radiusPx * 2, w * 0.9);
    marsword.style.width = `${width.toFixed(1)}px`;
    marsword.style.left = `${(cx - width / 2).toFixed(1)}px`;
    marsword.style.top = `${(cy - width / (2 * WORD_ASPECT)).toFixed(1)}px`;
  };

  const handle: TitleHandle = {
    render: (dt, time) => {
      if (mars) mars.rotation.y += dt * spinRate;
      const mat = stars.material;
      if (mat instanceof THREE.ShaderMaterial) {
        mat.uniforms['uTime']!.value = time;
      }
      layoutMarsWord();
      renderer.render(scene, camera);
    },
    hide: () => {
      root.classList.add('c7-title--hidden');
      window.setTimeout(() => root.remove(), 400);
    },
    getCamera: () => camera,
    setSpinRate: (r) => {
      spinRate = Math.max(0, r);
    },
    setStarFade: (a) => {
      const m = stars.material;
      if (m instanceof THREE.ShaderMaterial) {
        m.uniforms['uFade']!.value = Math.min(1, Math.max(0, a));
      }
    },
    dispose: () => {
      scene.traverse((o) => {
        if (o instanceof THREE.Mesh || o instanceof THREE.Points) {
          o.geometry.dispose();
          const m = o.material;
          const mats = Array.isArray(m) ? m : [m];
          for (const mm of mats) {
            const std = mm as THREE.MeshStandardMaterial;
            if (std.map) std.map.dispose();
            mm.dispose();
          }
        }
      });
    },
    whenMars,
  };

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
  });

  return { handle, onStart: (cb) => { startCb = cb; } };
}
