import * as THREE from 'three';

// Recolour pass (permanent game code): mixed CC0 packs look like one colony
// by remapping every model toward the design-system tokens. Grays become
// cream (light) or navy (dark roofs); saturated hues snap to the nearest
// accent: coral, sun, leaf, teal, oxygen blue, network lavender.
// Avatar cards and lamp globes never pass through here.

const CREAM_LIGHT = new THREE.Color(0xfff8ec);
const CREAM_MID = new THREE.Color(0xe6d2b3);
const NAVY_ROOF = new THREE.Color(0x1f3050);
const CORAL = new THREE.Color(0xff7a59);
const SUN = new THREE.Color(0xffc93c);
const LEAF = new THREE.Color(0x4cbf5a);
const TEAL = new THREE.Color(0x1fb5a8);
const OXY_BLUE = new THREE.Color(0x5fc9f3);
const LAVENDER = new THREE.Color(0xa78bfa);

const _c = new THREE.Color();

// eslint-disable-next-line complexity
function remap(c: THREE.Color): THREE.Color {
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  if (hsl.s < 0.22) {
    if (hsl.l < 0.3) return NAVY_ROOF.clone();
    if (hsl.l < 0.62) return CREAM_MID.clone();
    return CREAM_LIGHT.clone();
  }
  const h = hsl.h;
  if (h < 0.07 || h > 0.93) return CORAL.clone();
  if (h < 0.19) return SUN.clone();
  if (h < 0.42) return LEAF.clone();
  if (h < 0.58) return TEAL.clone();
  if (h < 0.75) return OXY_BLUE.clone();
  return LAVENDER.clone();
}

export function recolorModel(root: THREE.Object3D): void {
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const mat = o.material as THREE.MeshLambertMaterial;
    if (!mat || !('color' in mat) || !mat.color) return;
    _c.copy(mat.color);
    mat.color.copy(remap(_c));
  });
}
