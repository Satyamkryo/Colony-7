import * as THREE from 'three';

// Permanent game code (kept for Sunday): avatar billboard card + name tag.
// Clean cut-out (alphaTest), blob shadow, no border/glow. Live players get
// a green dot on the name tag; everyone else gets a plain tag.

// Draw the source down to 64px tall, then scale back up with smoothing off
// for the chunky pixel look. Returns the canvas + whether pixel reads worked
// (false = tainted canvas = CORS failure for WebGL use).
const PIXEL_HEIGHT = 64;
const UPSCALE = 4;

export function pixelate(img: HTMLImageElement | HTMLCanvasElement): {
  canvas: HTMLCanvasElement;
  corsOk: boolean;
} {
  const aspect = img.width / img.height;
  const small = document.createElement('canvas');
  small.width = Math.max(1, Math.round(PIXEL_HEIGHT * aspect));
  small.height = PIXEL_HEIGHT;
  const sctx = small.getContext('2d');
  if (!sctx) throw new Error('no 2d context');
  sctx.drawImage(img, 0, 0, small.width, small.height);

  let corsOk = true;
  try {
    sctx.getImageData(0, 0, 1, 1);
  } catch {
    corsOk = false;
  }

  const big = document.createElement('canvas');
  big.width = small.width * UPSCALE;
  big.height = small.height * UPSCALE;
  const bctx = big.getContext('2d');
  if (!bctx) throw new Error('no 2d context');
  bctx.imageSmoothingEnabled = false;
  bctx.drawImage(small, 0, 0, big.width, big.height);
  return { canvas: big, corsOk };
};
export function makeNameTag(username: string, isLive: boolean): THREE.Mesh {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 256;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('no 2d context');
  ctx.fillStyle = 'rgba(0, 0, 0, 0.78)';
  if (typeof ctx.roundRect === 'function') {
    ctx.beginPath();
    ctx.roundRect(0, 0, c.width, c.height, 128);
    ctx.fill();
  } else {
    ctx.fillRect(0, 0, c.width, c.height);
  }
  ctx.font = 'bold 104px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 16;
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.9)';
  const label = username;
  const labelX = isLive ? 592 : 512;
  if (isLive) {
    ctx.fillStyle = '#22c55e';
    ctx.beginPath();
    ctx.arc(120, 128, 40, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeText(label, labelX, 136);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(label, labelX, 136);
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const tag = new THREE.Mesh(
    new THREE.PlaneGeometry(6.5, 1.625),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true })
  );
  return tag;
}

export function makeAvatarCard(
  texture: THREE.CanvasTexture,
  username: string,
  // Live-player wiring arrives with presence (Day 2); pass false until then.
  isLive: boolean
): THREE.Group {
  const group = new THREE.Group();
  const aspect = texture.image.width / texture.image.height;
  const height = 7;
  // Ground-relative layout: feet rest on y=0, tag floats above the head.
  const card = new THREE.Mesh(
    new THREE.PlaneGeometry(height * aspect, height),
    // Clean cut-out: transparency preserved, hard alpha edge, no glow.
    new THREE.MeshBasicMaterial({ map: texture, alphaTest: 0.5 })
  );
  card.position.y = height / 2 + 0.2;
  group.add(card);

  const tag = makeNameTag(username, isLive);
  tag.position.y = card.position.y + height / 2 + 0.9;
  group.add(tag);

  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(2.1, 24),
    new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0.35,
    })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.05;
  group.add(shadow);

  return group;
}
