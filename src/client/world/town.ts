// Colony 7 — town layout (DATA ONLY, no scene code).
// Phase 1: hex-dome ground plan. Every number below is final per
// docs/world-layout-spec.md §§0–5. Do not invent positions.
// Units are real metres on the 2D nav plane: x → east, z → south.
//
// Phase 2 fills BUILDINGS (§6) and FRONT_OFFSET; Phase 3 fills
// greenery, lamps and benches (§7).

import { faceCentre, polar } from './layout';

export type SystemId = 'power' | 'oxygen' | 'life' | 'network';

export type BuildingId =
  | 'command-tower'
  | 'power-station'
  | 'oxygen-plant'
  | 'life-support'
  | 'comms-dishes'
  | 'repair-shop'
  | 'cargo-bay'
  | 'greenhouse'
  | 'greenhouse-fields'
  | 'farm-plots'
  | 'shop'
  | 'hab-a'
  | 'hab-b'
  | 'hab-c'
  | 'hab-d'
  | 'hab-e'
  | 'hab-f'
  | 'hab-g'
  | 'cafe'
  | 'med-bay'
  | 'storage'
  | 'landing-pad'
  | 'park-150'
  | 'park-210'
  | 'park-270'
  | 'viewing-deck';

export interface PlacedModel {
  /** Path under public/, e.g. 'models/space-kit/hangar_smallA.glb'. */
  model: string;
  /** Local offset in metres, rotated with the building. */
  offset?: [number, number, number];
  rotationY?: number;
  /**
   * Effective scale for this placement: REPLACES MODEL_SCALE[model], never
   * multiplies it. Omit to use the MODEL_SCALE default.
   */
  scale?: number;
}

export interface CollisionCircle {
  kind: 'circle';
  /** 0 = walkable (no collider). */
  r: number;
}

export interface Blocker {
  /** Local offset in metres, rotated with the building like models. */
  dx: number;
  dz: number;
  r: number;
}

export interface Building {
  id: BuildingId;
  /** Short label used for prompts and the Town Board. */
  name: string;
  /** Repairable system housed here, if any. */
  system?: SystemId;
  /** Footprint centre on the nav plane. */
  pos: [number, number];
  rotationY: number;
  models: PlacedModel[];
  /** Where the player stands to get the prompt: world offset from pos + radius. */
  prompt: { dx: number; dz: number; radius: number };
  collision: CollisionCircle;
  /** Extra solid parts (annexes, dishes, furniture) in local metres. */
  blockers?: Blocker[];
}

export interface Scatter {
  model: string;
  pos: [number, number];
  rotationY: number;
  /** Uniform scale multiplier on top of the model's real size. */
  s?: number;
  /** Trunk/footprint collider radius; omitted = walk-through. */
  solid?: number;
}

export interface LampPost {
  pos: [number, number];
}

export interface Bench {
  pos: [number, number];
  rotationY: number;
}

export interface RobotRoute {
  id: string;
  /** Loop of waypoints; robots walk them in order and wrap. */
  waypoints: [number, number][];
}

// ── Ground constants (§§2–3) ───────────────────────────────────────
/** Dome floor radius. */
export const DOME_R = 100;
/** Plaza paving radius. */
export const PLAZA_R = 18;
/** Plaza centre pad radius. */
export const PLAZA_PAD_R = 8;
/** Spoke width. */
export const ROAD_W = 8;
/** Ring road width. */
export const RING_W = 7;
/** Sidewalk inset: lawns stay this far from every road edge. */
export const SIDEWALK = 2.5;
/** Spokes run from the plaza edge to the perimeter centre-line. */
export const SPOKE_R_IN = 18;
export const SPOKE_R_OUT = 86;
/** The 180° spoke continues onto the Viewing Deck. */
export const SOUTH_EXT_OUT = 92;
export const SPOKE_BEARINGS = [0, 60, 120, 180, 240, 300];
/** Inner ring annulus (centre-line r = 50). */
export const INNER_RING_IN = 46.5;
export const INNER_RING_OUT = 53.5;
/** Perimeter ring annulus (centre-line r = 86). */
export const OUTER_RING_IN = 82.5;
export const OUTER_RING_OUT = 89.5;

// ── Mars exterior (Part C): craters + tyre tracks ────────────────────
export interface MarsCrater {
  x: number;
  z: number;
  r: number;
}

/** 12 shader-only craters, r 3–12 m, placed r 130–500 (fixed list). */
export const MARS_CRATERS: MarsCrater[] = [
  { x: 150, z: -80, r: 6 },
  { x: -190, z: 120, r: 9 },
  { x: 260, z: 200, r: 5 },
  { x: -90, z: -260, r: 12 },
  { x: 320, z: -150, r: 7 },
  { x: 90, z: 330, r: 4 },
  { x: -330, z: -40, r: 10 },
  { x: 210, z: -320, r: 6 },
  { x: -260, z: -210, r: 8 },
  { x: 430, z: 90, r: 11 },
  { x: -140, z: 420, r: 5 },
  { x: 60, z: -440, r: 7 },
];

/**
 * Tyre tracks (Part C6): 5 fixed waypoints per airlock, leaving radially
 * then curving. The 135°/225° pair bends south and merges at (0, 195).
 * Lengths 125–150 m, ends r 195–221. Endpoints move to the landing pad /
 * ice mine when those get placed.
 */
export const TRACK_WPS: [number, number][][] = [
  [
    [71.4, -71.4],
    [95, -95],
    [120, -110],
    [150, -120],
    [180, -128],
  ],
  [
    [71.4, 71.4],
    [64, 105],
    [50, 140],
    [25, 170],
    [0, 195],
  ],
  [
    [-71.4, 71.4],
    [-64, 105],
    [-50, 140],
    [-25, 170],
    [0, 195],
  ],
  [
    [-71.4, -71.4],
    [-95, -95],
    [-122, -108],
    [-152, -118],
    [-182, -126],
  ],
];

/**
 * Landing pad (north, outside the dome): in the spawn camera's view so
 * landings read as a sky event. Kept out of BUILDINGS (no prompt, no
 * collider, no task pool) — pure scenery + the rocket event animation.
 */
export const LANDING_PAD_POS: [number, number] = [0, -130];
export const LANDING_PAD_R = 10;

// ── Lawn lots (§4): 12 lots = 6 sectors × 2 bands ─────────────────
export interface LawnLot {
  rIn: number;
  rOut: number;
  /** Sector span in bearings (degrees). */
  b1: number;
  b2: number;
}

function buildLawnLots(): LawnLot[] {
  const out: LawnLot[] = [];
  for (let k = 0; k < 6; k++) {
    const b1 = 60 * k;
    const b2 = 60 * k + 60;
    out.push({ rIn: 20.5, rOut: 44, b1, b2 });
    out.push({ rIn: 56, rOut: 80, b1, b2 });
  }
  return out;
}

export const LAWN_LOTS: LawnLot[] = buildLawnLots();

// ── Dome ring + airlocks (§5) ──────────────────────────────────────
export const AIRLOCK_BEARINGS = [45, 135, 225, 315];
export const AIRLOCK_R = 101;

// ── Convoy shuttles (reviewer order: vans out and back on the tracks) ───
// One run per airlock track: gate stub → airlock → tyre marks out → back.
// Closed loop — the mover wraps to the stub and goes again. Tints stay
// near-white so the KayKit livery (yellow stripe included) reads as one
// fleet with four slightly different vans.
export interface ConvoyRun {
  /** Index into TRACK_WPS (== index into AIRLOCK_BEARINGS). */
  track: number;
  /** Vehicle model: two far-right vans + two far-left buggies. */
  model: string;
  /** Subtle body tint (hex), multiplied over the stock paint. */
  tint: number;
}

export const CONVOY_RUNS: ConvoyRun[] = [
  { track: 0, model: 'models/kaykit/spacetruck.glb', tint: 0xffffff },
  { track: 1, model: 'models/kaykit/spacetruck.glb', tint: 0xf3ede2 },
  { track: 2, model: 'models/space-kit/rover.glb', tint: 0xe8eef2 },
  { track: 3, model: 'models/space-kit/rover.glb', tint: 0xf5e6d4 },
];

/** Full outer-ring circle first, then the airlock excursion (gate stub →
 * airlock → tyre marks → back) and repeat. Every leg is road asphalt or
 * tyre marks — never through buildings. The ring is dense enough (10°
 * steps) to ride as-is; the track section is densified along its curve by
 * the caller (see world-test). Returns the full loop plus where the raw
 * track section sits in it. */
export function convoyLoop(trackIndex: number): {
  loop: [number, number][];
  trackAt: number;
  trackLen: number;
} {
  const bearing =
    AIRLOCK_BEARINGS[trackIndex % AIRLOCK_BEARINGS.length] ?? 0;
  // Ring circle at the outer-ring centreline, starting just past the
  // airlock bearing so the excursion closes the lap.
  const ringR = (OUTER_RING_IN + OUTER_RING_OUT) / 2;
  const ring: [number, number][] = [];
  for (let k = 0; k < 36; k++) ring.push(polar(ringR, bearing + k * 10));
  // J re-hits the ring centreline: every leg leaving the ring is radial.
  const J: [number, number] = polar(ringR, bearing);
  const track = TRACK_WPS[trackIndex % TRACK_WPS.length] ?? [];
  const t0 = track[0] ?? [0, 0];
  const d0 = Math.hypot(t0[0] ?? 0, t0[1] ?? 0) || 1;
  const stubR = (OUTER_RING_OUT + AIRLOCK_R) / 2;
  const S: [number, number] = [
    ((t0[0] ?? 0) / d0) * stubR,
    ((t0[1] ?? 0) / d0) * stubR,
  ];
  const loop = [...ring, J, S, ...track, S];
  return { loop, trackAt: ring.length + 2, trackLen: track.length };
}

// ── Robot foot patrols (reviewer order: lively dome, inner ring only) ──
// Small Quaternius mechs wander the footpaths: plaza circle, inner-ring
// outer-sidewalk circle, and two spoke sidewalks out and back. Outer ring
// stays vehicle-only. Stock paint (no tints) so each mech reads as itself.
export interface RobotRun {
  model: string;
  /** Stroll speed (m/s) — amblers, not traffic. */
  speed: number;
  /** Closed waypoint loop, all points on paving or sidewalk. */
  loop: [number, number][];
}

function ringStroll(r: number, n: number, reverse = false): [number, number][] {
  const pts: [number, number][] = [];
  for (let k = 0; k < n; k++) pts.push(polar(r, (k * 360) / n));
  return reverse ? pts.reverse() : pts;
}

/** Sidewalk stroll along one spoke (offset to the lamp line), out and back. */
function spokeStroll(
  bearing: number,
  side: 1 | -1,
  r0 = 22,
  r1 = 44,
  step = 4
): [number, number][] {
  const [ox, oz] = polar(1, bearing + 90);
  const OFF = ROAD_W / 2 + 1.2;
  const out: [number, number][] = [];
  for (let r = r0; r <= r1; r += step) {
    const [cx, cz] = polar(r, bearing);
    out.push([cx + ox * OFF * side, cz + oz * OFF * side]);
  }
  return [...out, ...out.slice(0, -1).reverse()];
}

export const ROBOT_RUNS: RobotRun[] = [
  {
    model: 'models/quaternius/Mech_FinnTheFrog.glb',
    speed: 1.6,
    loop: ringStroll(12, 24),
  },
  {
    model: 'models/quaternius/Mech_FernandoTheFlamingo.glb',
    speed: 2.0,
    loop: ringStroll(55.5, 36, true),
  },
  {
    model: 'models/quaternius/Mech_RaeTheRedPanda.glb',
    speed: 2.2,
    loop: spokeStroll(0, 1),
  },
  {
    model: 'models/quaternius/Enemy_Small.glb',
    speed: 1.8,
    loop: spokeStroll(180, -1),
  },
];

/** Player clamp: walkable circle radius. */
export const TOWN_RADIUS = 96;
/** Kept for older imports; the town is a circle now. */
export const TOWN_HALF_EXTENT = TOWN_RADIUS;
/** Follow-camera target clamp. */
export const CAM_TARGET_CLAMP_R = 90;

// ── Building slots (§6 — positions; §6.1 — pieces/offsets/scales, FINAL) ─
// rotationY = faceCentre(pos) + FRONT_OFFSET[pod]. All KayKit fronts are
// +z (door bulge/verge on +z), so every offset below is 0 — the table stays
// so a screenshot correction is a one-line change, never a re-place.
// Road-facing flips (faceRoadOut = +π): inner-ring buildings sit inside the
// r = 50 ring road, so centre-facing turns their backs to it. Flipped
// buildings use promptOut (prompt on the road side) and their local annexes
// (cafe table, shop crates) swing to the road side with them.

/** Per-model front correction (radians, §0). All KayKit fronts measured +z
 * (door bulge / cab / panel face on +z), so every entry is 0 — the table
 * stays so a screenshot correction is a one-number change. `basemodule_D`
 * is the symmetric one (side tanks make x wider than z); its door reads
 * +z like the family (flush, no stoop protrusion), offset 0 pending the
 * district screenshots. */
export const FRONT_OFFSET: Record<string, number> = {
  'models/kaykit/basemodule_A.glb': 0,
  'models/kaykit/basemodule_B.glb': 0,
  'models/kaykit/basemodule_C.glb': 0,
  'models/kaykit/basemodule_D.glb': 0,
  'models/kaykit/basemodule_E.glb': 0,
  'models/kaykit/basemodule_garage.glb': 0,
  'models/kaykit/solarpanel.glb': 0,
};

/** rotationY that turns a pod's +z front toward the dome centre (§0). */
function facePod(x: number, z: number, pod: string): number {
  return faceCentre(x, z) + (FRONT_OFFSET[pod] ?? 0);
}

const M = (
  model: string,
  offset?: [number, number, number],
  rotationY = 0,
  scale?: number
): PlacedModel => {
  const placed: PlacedModel = { model, rotationY };
  if (offset !== undefined) placed.offset = offset;
  if (scale !== undefined) placed.scale = scale;
  return placed;
};

/** Prompt spot toward the centre at collision.r + 3 (§6). */
function promptFor(
  pos: [number, number],
  collisionR: number
): { dx: number; dz: number; radius: number } {
  const d = Math.hypot(pos[0], pos[1]) || 1;
  const dist = collisionR + 3;
  return {
    dx: (-pos[0] / d) * dist,
    dz: (-pos[1] / d) * dist,
    radius: collisionR >= 5.5 ? 5 : 4,
  };
}

/** Prompt spot on the road side (away from the centre) for flipped buildings. */
function promptOut(pos: [number, number], collisionR: number): { dx: number; dz: number; radius: number } {
  const inward = promptFor(pos, collisionR);
  return { dx: -inward.dx, dz: -inward.dz, radius: inward.radius };
}

/**
 * Phase 3 park template (§7, greenery only — benches/lamps need models we
 * don't have yet). Local frame: +z faces the dome centre (rotationY =
 * faceCentre), so bushes sit on the plaza side. Conservative ring (r7):
 * the spec's edge-hugging ring would spill onto sidewalks at the narrow
 * inner corner; this stays safely on-lot and stays editable live.
 */
function parkModels(): PlacedModel[] {
  return [
    // 7 trees, ring r7 (trunks get r0.7 blockers — see parkTrunks).
    M('models/nature-kit/tree_oak.glb', [0, 0, 7], 0.4),
    M('models/nature-kit/tree_detailed.glb', [5.4, 0, 4.4], 2.1),
    M('models/nature-kit/tree_default.glb', [6.8, 0, -1.6], 1.2),
    M('models/nature-kit/tree_oak.glb', [3.1, 0, -6.3], 2.8),
    M('models/nature-kit/tree_detailed.glb', [-3.1, 0, -6.3], 0.9),
    M('models/nature-kit/tree_default.glb', [-6.8, 0, -1.6], 1.9),
    M('models/nature-kit/tree_oak.glb', [-5.4, 0, 4.4], 2.5),
    // 4 flower clusters × 3 at r4.
    M('models/nature-kit/flower_redA.glb', [2.8, 0, 2.8]),
    M('models/nature-kit/flower_yellowA.glb', [3.8, 0, 2.8]),
    M('models/nature-kit/flower_purpleA.glb', [3.2, 0, 3.7]),
    M('models/nature-kit/flower_yellowA.glb', [2.8, 0, -2.8]),
    M('models/nature-kit/flower_purpleA.glb', [3.8, 0, -2.8]),
    M('models/nature-kit/flower_redA.glb', [3.2, 0, -1.9]),
    M('models/nature-kit/flower_purpleA.glb', [-2.8, 0, -2.8]),
    M('models/nature-kit/flower_redA.glb', [-3.8, 0, -2.8]),
    M('models/nature-kit/flower_yellowA.glb', [-3.2, 0, -1.9]),
    M('models/nature-kit/flower_redA.glb', [-2.8, 0, 2.8]),
    M('models/nature-kit/flower_purpleA.glb', [-1.8, 0, 2.8]),
    M('models/nature-kit/flower_yellowA.glb', [-2.4, 0, 3.7]),
    // 4 bushes, plaza side.
    M('models/nature-kit/plant_bushLarge.glb', [-4.5, 0, 9]),
    M('models/nature-kit/plant_bushSmall.glb', [-1.5, 0, 9.5]),
    M('models/nature-kit/plant_bushSmall.glb', [1.5, 0, 9.5]),
    M('models/nature-kit/plant_bushLarge.glb', [4.5, 0, 9]),
  ];
}

/** One r0.7 trunk collider per ring tree (spec §7). Local metres. */
function parkTrunks(): Blocker[] {
  return [
    { dx: 0, dz: 7, r: 0.7 },
    { dx: 5.4, dz: 4.4, r: 0.7 },
    { dx: 6.8, dz: -1.6, r: 0.7 },
    { dx: 3.1, dz: -6.3, r: 0.7 },
    { dx: -3.1, dz: -6.3, r: 0.7 },
    { dx: -6.8, dz: -1.6, r: 0.7 },
    { dx: -5.4, dz: 4.4, r: 0.7 },
  ];
}

export const BUILDINGS: Building[] = [
  {
    id: 'command-tower',
    name: 'Command Tower',
    pos: [0, 0],
    rotationY: 6.28, // ≈ 0° — dev-editor live value
    models: [
      M('models/kaykit/basemodule_E.glb', [0, 0, 0], 0, 8.75),
      M('models/space-station-kit/display-wall-wide.glb', [-7, 0, 13], 6.78, 6.25),
    ],
    prompt: { dx: 0, dz: 13, radius: 5 },
    collision: { kind: 'circle', r: 10.5 },
    blockers: [{ dx: -7, dz: 13, r: 2 }],
  },
  {
    id: 'power-station',
    name: 'Power Station',
    system: 'power',
    pos: [21.8, -64.9],
    rotationY: -0.27, // ≈ 345° — dev-editor live value
    models: [
      M('models/quaternius/SolarPanel_Structure.glb', [-4.5, 0, -5], 0.26),
      M('models/quaternius/SolarPanel_Structure.glb', [6.5, 0, -5], -0.26),
      M('models/quaternius/SolarPanel_Structure.glb', [-12.5, 0, -3.5], 0.52),
      M('models/quaternius/SolarPanel_Structure.glb', [14.5, 0, -3.5], -0.52),
      M('models/space-kit/machine_generatorLarge.glb', [0, 0, 5], 0),
      M('models/space-kit/pipe_straight.glb', [-4, 0, 5], 1.57),
      M('models/space-kit/machine_barrelLarge.glb', [-8, 0, 5], 0),
      M('models/space-kit/machine_barrelLarge.glb', [8, 0, 5], 0),
      M('models/space-kit/pipe_straight.glb', [4, 0, 5], 1.57),
    ],
    prompt: promptFor([21.8, -64.9], 9),
    collision: { kind: 'circle', r: 9 },
    blockers: [
      { dx: -4.5, dz: -5, r: 3.5 },
      { dx: 6.5, dz: -5, r: 3.5 },
      { dx: -12.5, dz: -3.5, r: 3.5 },
      { dx: 14.5, dz: -3.5, r: 3.5 },
      { dx: 0, dz: 5, r: 3 },
      { dx: -8, dz: 5, r: 2 },
      { dx: 8, dz: 5, r: 2 },
    ],
  },
  {
    id: 'life-support',
    name: 'Life Support Hub',
    system: 'life',
    pos: [-18.7, -65.4],
    rotationY: 1.88, // ≈ 108° — dev-editor live value
    models: [
      M('models/kaykit/basemodule_D.glb', [0, 0, 0], 1.61, 6.88),
      M('models/kaykit/roofmodule_base.glb', [0, 6.19, 0], 0, 6.88),
    ],
    prompt: promptFor([-18.7, -65.4], 8.5),
    collision: { kind: 'circle', r: 8.5 },
  },
  {
    id: 'oxygen-plant',
    name: 'Oxygen Plant',
    system: 'oxygen',
    pos: [-43.3, -49.4],
    rotationY: 0.76, // ≈ 44° — dev-editor live value
    models: [
      M('models/space-kit/machine_barrelLarge.glb', [-8.5, 0, -2], 0, 11.73),
      M('models/space-kit/machine_barrelLarge.glb', [2, 0, -2], 0, 11.73),
      M('models/space-kit/machine_barrelLarge.glb', [12.5, 0, -2], 0, 11.73),
      M('models/space-kit/machine_wireless.glb', [59, 0, 61.5], 0, 7.81),
    ],
    prompt: promptFor([-43.3, -49.4], 8.5),
    collision: { kind: 'circle', r: 8.5 },
    blockers: [
      { dx: -8.5, dz: -2, r: 4 },
      { dx: 2, dz: -2, r: 4 },
      { dx: 12.5, dz: -2, r: 4 },
      { dx: 59, dz: 61.5, r: 2 },
    ],
  },
  {
    id: 'comms-dishes',
    name: 'Comms Dishes',
    system: 'network',
    pos: [48.6, -50.4],
    rotationY: 2.37, // ≈ 136° — dev-editor live value
    models: [
      M('models/space-kit/satelliteDish_large.glb', [-6, 0, 0], 1.56, 11.73),
      M('models/space-kit/satelliteDish_large.glb', [6, 0, 0], -1.3, 11.73),
    ],
    prompt: promptFor([48.6, -50.4], 0),
    collision: { kind: 'circle', r: 0 },
    blockers: [
      { dx: -6, dz: 0, r: 5 },
      { dx: 6, dz: 0, r: 5 },
    ],
  },
  {
    id: 'hab-a',
    name: 'Hab Pod A',
    pos: [64.7, -18],
    rotationY: -1.24, // ≈ 289° — dev-editor live value
    models: [
      M('models/kaykit/basemodule_B.glb', [0, 0, 0], 0, 5),
      M('models/kaykit/roofmodule_solarpanels.glb', [0, 4.5, 0], 0, 5),
    ],
    prompt: promptFor([64.7, -18], 6),
    collision: { kind: 'circle', r: 6 },
  },
  {
    id: 'hab-b',
    name: 'Hab Pod B',
    pos: [66, 0],
    rotationY: -1.55, // ≈ 271° — dev-editor live value
    models: [
      M('models/kaykit/basemodule_B.glb', [0, 0, 0], 0, 5),
      M('models/kaykit/roofmodule_solarpanels.glb', [0, 4.5, 0], 0, 5),
    ],
    prompt: promptFor([66, 0], 6),
    collision: { kind: 'circle', r: 6 },
  },
  {
    id: 'hab-d',
    name: 'Hab Pod D',
    pos: [65.7, 18],
    rotationY: -1.86, // ≈ 253° — dev-editor live value
    models: [
      M('models/kaykit/basemodule_B.glb', [0, 0, 0], 0, 5),
      M('models/kaykit/roofmodule_solarpanels.glb', [0, 4.5, 0], 0, 5),
    ],
    prompt: promptFor([65.7, 18], 6),
    collision: { kind: 'circle', r: 6 },
  },
  {
    id: 'cargo-bay',
    name: 'Cargo Bay',
    pos: [42, 50.6],
    rotationY: 2.24, // ≈ 128° — dev-editor live value
    models: [
      M('models/kaykit/cargodepot_A.glb', [0, 0, 0], 0, 6),
      M('models/kaykit/cargo_A_stacked.glb', [3, 0, 10], 0, 4),
      M('models/kaykit/cargo_B_packed.glb', [-2.5, 0, 12], 0, 4),
      M('models/kaykit/cargo_B_packed.glb', [-6, 0, 11.2], 0.5, 4),
    ],
    prompt: promptFor([42, 50.6], 9),
    collision: { kind: 'circle', r: 9 },
    blockers: [
      { dx: 3, dz: 10, r: 2.5 },
      { dx: -2.5, dz: 12, r: 1.5 },
      { dx: -6, dz: 11.2, r: 1.5 },
    ],
  },
  {
    id: 'storage',
    name: 'Storage Yard',
    pos: [20.2, 65.4],
    rotationY: 0.26, // ≈ 15° — dev-editor live value
    models: [
      M('models/kaykit/cargodepot_B.glb', [-1, 0, -3], 3.88, 6.25),
      M('models/kaykit/containers_A.glb', [-8, 0, -9], 0, 6.25),
      M('models/kaykit/containers_B.glb', [-9.5, 0, 1.5], 0, 6.25),
      M('models/kaykit/containers_C.glb', [9.5, 0, -1.5], 0, 6.25),
      M('models/kaykit/containers_D.glb', [6, 0, -10], 0, 6.25),
    ],
    prompt: promptFor([20.2, 65.4], 7),
    collision: { kind: 'circle', r: 7 },
    blockers: [
      { dx: -8, dz: -9, r: 2 },
      { dx: -9.5, dz: 1.5, r: 2 },
      { dx: 9.5, dz: -1.5, r: 2 },
      { dx: 6, dz: -10, r: 2 },
    ],
  },
  {
    id: 'greenhouse',
    name: 'Greenhouse',
    pos: [-18.7, 65.4],
    rotationY: 2.86, // ≈ 164° — dev-editor live value
    models: [
      M('models/space-kit/hangar_roundGlass.glb', [-4.49, 0, 3.3], 1.04, 3.5),
      M('models/space-kit/hangar_roundGlass.glb', [9.49, 0, 4.7], -1.3, 3.5),
    ],
    prompt: promptFor([-18.7, 65.4], 8.5),
    collision: { kind: 'circle', r: 8.5 },
    blockers: [
      { dx: -4.49, dz: 3.3, r: 6 },
      { dx: 9.49, dz: 4.7, r: 7.5 },
    ],
  },
  {
    // Split out of greenhouse on reviewer order: the farmland is its own
    // tappable building. Same rotation as the greenhouse so every piece
    // below lands on exactly the same world spot (offsets re-centred on
    // the west patch). Editor field-groups still split west/east patches.
    id: 'greenhouse-fields',
    name: 'Greenhouse Fields',
    pos: [-43, 56.6],
    rotationY: 2.08, // ≈ 119° — dev-editor live value
    models: [
      M('models/nature-kit/crops_dirtRow.glb', [4.99, 0, 0.49], -1.3, 3.75),
      M('models/nature-kit/crops_dirtRow.glb', [5.77, 0, 3.39], -1.3, 3.75),
      M('models/nature-kit/crops_dirtRow.glb', [6.56, 0, 6.28], -1.3, 3.75),
      M('models/nature-kit/crops_dirtRow.glb', [2.1, 0, 1.27], -1.3, 3.75),
      M('models/nature-kit/crops_dirtRow.glb', [2.87, 0, 4.15], -1.3, 3.75),
      M('models/nature-kit/crops_dirtRow.glb', [3.66, 0, 7.05], -1.3, 3.75),
      M('models/nature-kit/crops_dirtRow.glb', [-0.8, 0, 2.04], -1.3, 3.75),
      M('models/nature-kit/crops_dirtRow.glb', [-0.02, 0, 4.94], -1.3, 3.75),
      M('models/nature-kit/crops_dirtRow.glb', [0.75, 0, 7.84], -1.3, 3.75),
      M('models/nature-kit/crops_wheatStageB.glb', [4.99, 0, 0.49], -1.3, 2.25),
      M('models/nature-kit/crops_wheatStageB.glb', [2.87, 0, 4.15], -1.3, 2.25),
      M('models/nature-kit/crops_wheatStageB.glb', [0.75, 0, 7.84], -1.3, 2.25),
      M('models/nature-kit/crops_cornStageC.glb', [5.77, 0, 3.39], -1.3, 2),
      M('models/nature-kit/crops_cornStageC.glb', [-0.8, 0, 2.04], -1.3, 2),
      M('models/nature-kit/fence_simple.glb', [1.58, 0, -0.67], 0.27, 3.75),
      M('models/nature-kit/fence_simple.glb', [4.16, 0, 8.99], 0.27, 3.75),
      M('models/nature-kit/fence_simple.glb', [7.71, 0, 2.86], -1.3, 3.75),
      M('models/nature-kit/fence_simple.glb', [-1.95, 0, 5.45], -1.3, 3.75),
    ],
    prompt: promptFor([-43, 56.6], 0),
    collision: { kind: 'circle', r: 0 },
    blockers: [{ dx: 2.9, dz: 4.2, r: 7.5 }],
  },
  {
    id: 'farm-plots',
    name: 'Farm Plots',
    pos: [-48.2, 43],
    rotationY: 0.59, // ≈ 34° — dev-editor live value
    models: [
      M('models/nature-kit/crops_dirtRow.glb', [-3, 0, -3], 0, 3.75),
      M('models/nature-kit/crops_dirtRow.glb', [0, 0, -3], 0, 3.75),
      M('models/nature-kit/crops_dirtRow.glb', [3, 0, -3], 0, 3.75),
      M('models/nature-kit/crops_dirtRow.glb', [-3, 0, 0], 0, 3.75),
      M('models/nature-kit/crops_dirtRow.glb', [0, 0, 0], 0, 3.75),
      M('models/nature-kit/crops_dirtRow.glb', [3, 0, 0], 0, 3.75),
      M('models/nature-kit/crops_dirtRow.glb', [-3, 0, 3], 0, 3.75),
      M('models/nature-kit/crops_dirtRow.glb', [0, 0, 3], 0, 3.75),
      M('models/nature-kit/crops_dirtRow.glb', [3, 0, 3], 0, 3.75),
      M('models/nature-kit/crops_wheatStageB.glb', [-3, 0, -3], 0, 2.25),
      M('models/nature-kit/crops_wheatStageB.glb', [0, 0, 0], 0, 2.25),
      M('models/nature-kit/crops_wheatStageB.glb', [3, 0, 3], 0, 2.25),
      M('models/nature-kit/crops_cornStageC.glb', [0, 0, -3], 0, 2),
      M('models/nature-kit/crops_cornStageC.glb', [-3, 0, 3], 0, 2),
      M('models/nature-kit/fence_simple.glb', [-5, 0, 0], Math.PI / 2, 3.75),
      M('models/nature-kit/fence_simple.glb', [5, 0, 0], Math.PI / 2, 3.75),
      M('models/nature-kit/fence_simple.glb', [0, 0, -5], 0, 3.75),
      M('models/nature-kit/fence_simple.glb', [0, 0, 5], 0, 3.75),
    ],
    prompt: promptFor([-48.2, 43], 0),
    collision: { kind: 'circle', r: 0 },
  },
  {
    id: 'repair-shop',
    name: 'Robot Repair Shop',
    pos: [-16, -31.5],
    rotationY: 5.73, // ≈ 328° — dev-editor live value
    models: [
      M('models/kaykit/basemodule_garage.glb', [0, 0, 0], 0, 5.5),
      M('models/kaykit/spacetruck.glb', [-6, 0, 10], 0.3, 5),
    ],
    prompt: promptFor([-16, -31.5], 7),
    collision: { kind: 'circle', r: 7 },
    blockers: [{ dx: -6, dz: 10, r: 2.5 }],
  },
  {
    id: 'hab-c',
    name: 'Hab Pod C',
    pos: [-66.0, -16.5],
    rotationY: facePod(-66.0, -16.5, 'models/kaykit/basemodule_B.glb'),
    models: [
      M('models/kaykit/basemodule_B.glb', [0, 0, 0], 0, 5),
      M('models/kaykit/roofmodule_solarpanels.glb', [0, 4.5, 0], 0, 5),
    ],
    prompt: promptFor([-66.0, -16.5], 6),
    collision: { kind: 'circle', r: 6 },
  },
  {
    // West row extension on reviewer order: same kit as hab-c, bearings
    // 256/268 — 14 m+ from hab-c and each other, 19 m off spoke 240.
    id: 'hab-e',
    name: 'Hab Pod E',
    pos: [-66.0, 16.4],
    rotationY: facePod(-66.0, 16.4, 'models/kaykit/basemodule_B.glb'),
    models: [
      M('models/kaykit/basemodule_B.glb', [0, 0, 0], 0, 5),
      M('models/kaykit/roofmodule_solarpanels.glb', [0, 4.5, 0], 0, 5),
    ],
    prompt: promptFor([-66.0, 16.4], 6),
    collision: { kind: 'circle', r: 6 },
  },
  {
    id: 'hab-f',
    name: 'Hab Pod F',
    pos: [-67.9, -0.4],
    rotationY: 1.54, // ≈ 88° — dev-editor live value
    models: [
      M('models/kaykit/basemodule_B.glb', [0, 0, 0], 0, 5),
      M('models/kaykit/roofmodule_solarpanels.glb', [0, 4.5, 0], 0, 5),
    ],
    prompt: promptFor([-67.9, -0.4], 6),
    collision: { kind: 'circle', r: 6 },
  },
  {
    id: 'med-bay',
    name: 'Med Bay',
    pos: [17, -29.4],
    rotationY: 7.04, // ≈ 43° (wrapped) — dev-editor live value
    models: [
      M('models/quaternius/GeodesicDome.glb', undefined, 0, 1.73),
      M('models/space-station-kit/bed-single.glb', [2.5, 0, 1], 0, 3.13),
      M('models/nature-kit/pot_small.glb', [-2.5, 0, 3], 0, 4.38),
    ],
    prompt: promptOut([17.0, -29.4], 8),
    collision: { kind: 'circle', r: 8 },
    blockers: [
      { dx: 2.5, dz: 1, r: 2 },
      { dx: -2.5, dz: 3, r: 1 },
    ],
  },
  {
    id: 'shop',
    name: 'Shop',
    pos: [34.0, 0],
    rotationY: -0.51, // ≈ 331° — dev-editor live value
    models: [
      M('models/kaykit/basemodule_C.glb', [0, 0, 0], 0, 4.5),
      M('models/kaykit/cargo_A.glb', [6, 0, 4], 0.26, 4),
      M('models/kaykit/cargo_A.glb', [4.3, 0, 6.6], 0.4, 4),
    ],
    prompt: promptOut([34.0, 0], 5),
    collision: { kind: 'circle', r: 5 },
    blockers: [
      { dx: 6, dz: 4, r: 1.5 },
      { dx: 4.3, dz: 6.6, r: 1.5 },
    ],
  },
  {
    id: 'cafe',
    name: 'Café',
    pos: [-35, -1.6],
    rotationY: 0.52, // ≈ 30° — dev-editor live value
    models: [
      M('models/kaykit/basemodule_C.glb', [0, 0, 0], 0, 4.5),
      M('models/space-station-kit/table.glb', [0, 0, 9], 0, 2.97),
      M('models/space-station-kit/chair-armrest.glb', [-2.6, 0, 9], 1.57, 2.66),
      M('models/space-station-kit/chair-armrest.glb', [2.6, 0, 9], -1.57, 2.66),
    ],
    prompt: promptOut([-35, -1.6], 4.5),
    collision: { kind: 'circle', r: 4.5 },
    blockers: [{ dx: 0, dz: 9, r: 2 }],
  },
  {
    id: 'park-150',
    name: 'Park SSE',
    pos: [16, 27.7],
    rotationY: faceCentre(16, 27.7),
    models: parkModels(),
    prompt: promptFor([16, 27.7], 0),
    collision: { kind: 'circle', r: 0 },
    blockers: parkTrunks(),
  },
  {
    id: 'park-210',
    name: 'Park SSW',
    pos: [-16, 27.7],
    rotationY: faceCentre(-16, 27.7),
    models: parkModels(),
    prompt: promptFor([-16, 27.7], 0),
    collision: { kind: 'circle', r: 0 },
    blockers: parkTrunks(),
  },
  {
    id: 'park-270',
    name: 'Park West',
    pos: [-32, 0],
    rotationY: 1.57, // ≈ 90° — dev-editor live value
    models: [
      M('models/nature-kit/tree_oak.glb', [11, 0, 71], 0.4),
      M('models/nature-kit/tree_detailed.glb', [41.4, 0, 23.4], 2.1),
      M('models/nature-kit/tree_default.glb', [27.8, 0, 1.4], 1.2),
      M('models/nature-kit/tree_oak.glb', [11.1, 0, -8.3], 2.8),
      M('models/nature-kit/tree_detailed.glb', [28.9, 0, 60.7], 0.9),
      M('models/nature-kit/tree_default.glb', [-10.8, 0, -7.6], 1.9),
      M('models/nature-kit/tree_oak.glb', [40.6, 0, 41.4], 2.5),
      M('models/nature-kit/tree_default.glb', [-11.95, 0, 71.95], 2.09),
      M('models/nature-kit/plant_bushLarge.glb', [18.5, 0, 43], 0),
      M('models/nature-kit/plant_bushSmall.glb', [-0.5, 0, 53.5], 0),
      M('models/nature-kit/plant_bushSmall.glb', [0.5, 0, 10.5], 0),
      M('models/nature-kit/plant_bushLarge.glb', [18.5, 0, 21], 0),
    ],
    prompt: promptFor([-32, 0], 0),
    collision: { kind: 'circle', r: 0 },
    blockers: [
      { dx: 11, dz: 71, r: 0.7 },
      { dx: 41.4, dz: 23.4, r: 0.7 },
      { dx: 27.8, dz: 1.4, r: 0.7 },
      { dx: 11.1, dz: -8.3, r: 0.7 },
      { dx: 28.9, dz: 60.7, r: 0.7 },
      { dx: -10.8, dz: -7.6, r: 0.7 },
      { dx: 40.6, dz: 41.4, r: 0.7 },
      { dx: -11.95, dz: 71.95, r: 0.7 },
    ],
  },
  {
    id: 'viewing-deck',
    name: 'Viewing Deck',
    pos: [0, 92],
    rotationY: faceCentre(0, 92),
    models: [
      M('models/space-station-kit/balcony-floor-center.glb', [-6, 0, 0]),
      M('models/space-station-kit/balcony-floor-center.glb', [-3, 0, 0]),
      M('models/space-station-kit/balcony-floor-center.glb', [0, 0, 0]),
      M('models/space-station-kit/balcony-floor-center.glb', [3, 0, 0]),
      M('models/space-station-kit/balcony-floor-center.glb', [6, 0, 0]),
      M('models/space-station-kit/balcony-rail-center.glb', [-6, 0, -1.4]),
      M('models/space-station-kit/balcony-rail-center.glb', [-3, 0, -1.4]),
      M('models/space-station-kit/balcony-rail-center.glb', [0, 0, -1.4]),
      M('models/space-station-kit/balcony-rail-center.glb', [3, 0, -1.4]),
      M('models/space-station-kit/balcony-rail-center.glb', [6, 0, -1.4]),
    ],
    prompt: promptFor([0, 92], 0),
    collision: { kind: 'circle', r: 0 },
  },
];

// ── Movers (§7 routes arrive with buildings; empty in Phase 1) ────
export const ROBOT_ROUTES: RobotRoute[] = [];

/** Solo cargo rover loop (empty until ring routes exist). */
export const ROVER_LOOP: [number, number][] = [];

export function promptWorldPos(b: Building): [number, number] {
  return [b.pos[0] + b.prompt.dx, b.pos[1] + b.prompt.dz];
}

/**
 * Prompt footprint radius (local metres): the solid mass plus adjacent
 * annexes and lawn pieces. Anything farther than collision.r + 12 is
 * scatter (e.g. park-270's far trees), not footprint — those get their own
 * per-spot triggers instead. Rotation-invariant: only distances are used.
 */
export function footprintR(b: Building): number {
  const adj = b.collision.r + 12;
  let r = b.collision.r;
  for (const bl of b.blockers ?? []) {
    const d = Math.hypot(bl.dx, bl.dz);
    if (d <= adj) r = Math.max(r, d + bl.r);
  }
  for (const pm of b.models) {
    const o = pm.offset;
    if (!o) continue;
    const d = Math.hypot(o[0] ?? 0, o[2] ?? 0);
    if (d <= adj) r = Math.max(r, d + 2);
  }
  return r;
}

/**
 * Scatter spots (world metres): blocker circles beyond the footprint —
 * walk-up triggers so e.g. any park-270 tree raises the park prompt.
 * Pure (rotation applied by the caller building the world).
 */
export function scatterSpots(b: Building): { dx: number; dz: number; r: number }[] {
  const adj = b.collision.r + 12;
  const out: { dx: number; dz: number; r: number }[] = [];
  for (const bl of b.blockers ?? []) {
    if (Math.hypot(bl.dx, bl.dz) > adj) out.push({ dx: bl.dx, dz: bl.dz, r: bl.r });
  }
  return out;
}

// ── Lamp posts (§7 — EDITABLE placement data) ─────────────────────────
// The night rig (scene.ts) builds one post + globe + glow sprite per entry
// with an r0.3 collider each. Values below are the dev-editor placement
// (36 posts). Move / add / delete freely in the dev editor (top view, Edit
// mode) and paste its "Copy lamps" snippet back here.
export const LAMPS: LampPost[] = [
  { pos: [10, -17] },
  { pos: [5.2, -54] },
  { pos: [-5.2, -79.5] },
  { pos: [5.2, -80] },
  { pos: [19.52, -0.5] },
  { pos: [35.61, -27.25] },
  { pos: [49.5, -23] },
  { pos: [66.99, -44.75] },
  { pos: [71.88, -35.5] },
  { pos: [9.81, 17.05] },
  { pos: [71.99, 35.95] },
  { pos: [66.68, 44.5] },
  { pos: [5.2, 44.5] },
  { pos: [-5.2, 80] },
  { pos: [-9.61, 17.25] },
  { pos: [-49.9, 22.6] },
  { pos: [4.41, 89.75] },
  { pos: [-71.88, 35.5] },
  { pos: [-19.81, -0.25] },
  { pos: [-44.7, -32] },
  { pos: [-66.68, -44.5] },
  { pos: [-10, -16.7] },
  { pos: [-5.51, -44.57] },
  { pos: [60.75, -67.35] },
  { pos: [49.37, 22.35] },
  { pos: [66.28, 61.26] },
  { pos: [36.72, 27.1] },
  { pos: [-5.65, 54.55] },
  { pos: [5.12, 80.06] },
  { pos: [-4.35, 89.72] },
  { pos: [-36.32, 27.1] },
  { pos: [-61.28, 66.5] },
  { pos: [-66.81, 44.87] },
  { pos: [-72.4, -34.81] },
  { pos: [-41.63, -17.65] },
  { pos: [-66.48, -61.1] },
];
