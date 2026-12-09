import * as THREE from 'three';
import { loadModel } from './loader';
import { MODEL_SCALE } from './models';

// Ambient movers (permanent game code): cosmetic vehicles follow waypoint
// loops with face-along-travel — the KayKit convoy shuttles run the tyre
// tracks (base → Mars → base), robots reuse this when they start wandering
// (Monday). No player collision, no jobs attached.

export interface Mover {
  update: (dt: number) => void;
}

export interface MoverOpts {
  /**
   * Subtle body tint (hex): meshes share the cached template until this is
   * set, then each mesh gets a cloned material multiplied by the tint.
   * Omit = paint as-is.
   */
  tint?: number;
  /** Waypoint index to start at (stagger convoy departures). */
  startIndex?: number;
  /** Ground height sampler (Mars terrain outside the dome). Flat 0 if omitted. */
  heightAt?: (x: number, z: number) => number;
}

export async function spawnMover(
  scene: THREE.Scene,
  modelKey: string,
  waypoints: [number, number][],
  speed: number,
  blobR = 2,
  opts: MoverOpts = {}
): Promise<Mover> {
  const template = await loadModel(modelKey);
  // Clone: every van needs its own transform (and its own tinted materials).
  const inner = template.clone(true);
  if (opts.tint !== undefined) {
    const tint = new THREE.Color(opts.tint);
    inner.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const mat = o.material as
        | THREE.MeshStandardMaterial
        | THREE.MeshStandardMaterial[];
      if (Array.isArray(mat)) {
        o.material = mat.map((m) => {
          const c = m.clone();
          c.color.multiply(tint);
          return c;
        });
      } else if (mat && 'color' in mat) {
        const c = mat.clone();
        c.color.multiply(tint);
        o.material = c;
      }
    });
  }
  const scale = MODEL_SCALE[modelKey] ?? 1;
  const box = new THREE.Box3().setFromObject(template);
  inner.position.set(
    ((box.min.x + box.max.x) / -2) * scale,
    -box.min.y * scale,
    ((box.min.z + box.max.z) / -2) * scale
  );
  inner.scale.setScalar(scale);
  const group = new THREE.Group();
  group.add(inner);
  const blob = new THREE.Mesh(
    new THREE.CircleGeometry(blobR, 20),
    new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
    })
  );
  blob.rotation.x = -Math.PI / 2;
  blob.position.y = 0.06;
  group.add(blob);
  const heightAt = opts.heightAt ?? ((): number => 0);
  const n = waypoints.length;
  const si = n === 0 ? 0 : (((opts.startIndex ?? 0) % n) + n) % n;
  const [sx, sz] = waypoints[si] ?? [0, 0];
  group.position.set(sx, heightAt(sx, sz), sz);
  scene.add(group);

  let leg = si + 1;
  const update = (dt: number): void => {
    const target = waypoints[leg % waypoints.length];
    if (!target) return;
    const dx = target[0] - group.position.x;
    const dz = target[1] - group.position.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.6) {
      leg++;
      return;
    }
    group.position.x += (dx / d) * speed * dt;
    group.position.z += (dz / d) * speed * dt;
    group.position.y = heightAt(group.position.x, group.position.z);
    group.rotation.y = Math.atan2(dx, dz);
  };

  return { update };
}
