// Colony 7 — shared layout helpers (no scene code).
// From docs/world-layout-spec.md §0. Positions are final; do not improvise.

/** [x, z] at radius r and bearing b (degrees: 0 = north, 90 = east). */
export function polar(r: number, bearingDeg: number): [number, number] {
  const a = (bearingDeg * Math.PI) / 180;
  return [r * Math.sin(a), -r * Math.cos(a)]; // [x, z]
}

/** rotationY that turns a model's +z front toward the dome centre. */
export function faceCentre(x: number, z: number): number {
  return Math.atan2(-x, -z);
}
