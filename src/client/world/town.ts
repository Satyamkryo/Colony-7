// Colony 7 — town layout (DATA ONLY, no scene code).
// Every building, road, lawn, plant, lamp, bench, robot route and collision
// shape lives here. The world builder (scene.ts) reads this file.
// Units are real metres on the 2D nav plane: x → east, z → south.
// Model sizes come from models.ts (normalised, 1 unit = 1 m).
//
// Layout (~190 m playable circle):
//   north  utilities: Power Station, Life Support Hub, Oxygen Plant
//   centre plaza: Command Tower + Town Board, Shop, Café
//   west   Robot Repair Shop, Hab Pod C
//   east   Hab Pods A / B / D, Storage Yard
//   south  Greenhouse, Med Bay, Cargo Bay, Viewing Deck at the dome edge
// Two avenues cross at the plaza, a square ring road links the districts,
// short spurs reach each building. A tree belt past the edge hides the end.

export type SystemId = 'power' | 'oxygen' | 'life' | 'network';

export type BuildingId =
  | 'command-tower'
  | 'power-station'
  | 'oxygen-plant'
  | 'life-support'
  | 'repair-shop'
  | 'cargo-bay'
  | 'greenhouse'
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
  | 'viewing-deck';

export interface PlacedModel {
  /** Path under public/, e.g. 'models/space-kit/hangar_smallA.glb'. */
  model: string;
  /** Local offset in metres, rotated with the building. */
  offset?: [number, number, number];
  rotationY?: number;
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

export interface RoadSeg {
  a: [number, number];
  b: [number, number];
  /** Full width in metres. */
  w: number;
  /** Dashed centre line. */
  stripe?: boolean;
}

export interface Disc {
  pos: [number, number];
  r: number;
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

/** Player can walk anywhere within this radius of the plaza centre. */
export const TOWN_RADIUS = 95;
/** Kept for older imports; the town is a circle now. */
export const TOWN_HALF_EXTENT = TOWN_RADIUS;
/** Town floor (cream) disc radius; Mars rust ground beyond, hidden by trees + fog. */
export const FLOOR_RADIUS = 145;
/** Tree belt that walls the town in. */
export const BELT_INNER = 101;
export const BELT_OUTER = 140;

export const PLAZA: Disc = { pos: [0, 0], r: 22 };

const PI = Math.PI;

const M = (
  model: string,
  offset?: [number, number, number],
  rotationY = 0
): PlacedModel => {
  const placed: PlacedModel = { model, rotationY };
  if (offset !== undefined) placed.offset = offset;
  return placed;
};

export const BUILDINGS: Building[] = [
  // ── Centre plaza ───────────────────────────────────────────────
  {
    id: 'command-tower',
    name: 'Command Tower',
    pos: [0, -10],
    rotationY: 0,
    models: [
      M('models/quaternius/Building_L.glb'),
      // Round side-tower + antenna crown so it reads as HQ, not a block.
      M('models/space-kit/hangar_roundB.glb', [8.5, 0, -2]),
      M('models/quaternius/Roof_Antenna.glb', [8.5, 9, -2]),
      M('models/space-kit/hangar_roundGlass.glb', [0, 7.8, -1]),
      // Town Board screen facing the plaza.
      M('models/space-station-kit/display-wall-wide.glb', [0, 0, 9.5]),
      M('models/space-kit/satelliteDish_large.glb', [9.5, 0, 5]),
    ],
    prompt: { dx: 0, dz: 13, radius: 5 },
    collision: { kind: 'circle', r: 8 },
    blockers: [
      { dx: 8.5, dz: -2, r: 4.5 },
      { dx: 9.5, dz: 5, r: 2 },
    ],
  },
  {
    id: 'shop',
    name: 'Shop',
    pos: [20, 16],
    rotationY: -PI / 4,
    models: [M('models/quaternius/House_Open.glb')],
    prompt: { dx: -5, dz: -5, radius: 4 },
    collision: { kind: 'circle', r: 4.5 },
  },
  {
    id: 'cafe',
    name: 'Café',
    pos: [-20, 16],
    rotationY: PI / 4,
    models: [
      M('models/quaternius/House_OpenBack.glb'),
      M('models/space-station-kit/table.glb', [0, 0, 6]),
      M('models/space-station-kit/chair-armrest.glb', [-1.6, 0, 6], PI / 2),
      M('models/space-station-kit/chair-armrest.glb', [1.6, 0, 6], -PI / 2),
    ],
    prompt: { dx: 5, dz: -5, radius: 4 },
    collision: { kind: 'circle', r: 4.5 },
    blockers: [{ dx: 0, dz: 6, r: 2 }],
  },

  // ── North: utilities (storm targets) ───────────────────────────
  {
    id: 'power-station',
    name: 'Power Station',
    system: 'power',
    pos: [-36, -66],
    rotationY: 0,
    models: [
      M('models/quaternius/SolarPanel_Structure.glb', [-4.5, 0, -3]),
      M('models/quaternius/SolarPanel_Structure.glb', [4.5, 0, -3]),
      M('models/space-kit/machine_generatorLarge.glb', [0, 0, 5]),
      M('models/space-kit/pipe_straight.glb', [-4, 0, 5], PI / 2),
      M('models/space-kit/pipe_corner.glb', [4, 0, 5]),
      // Tank farm annex.
      M('models/space-kit/machine_barrelLarge.glb', [-9, 0, 4]),
      M('models/space-kit/machine_barrelLarge.glb', [9, 0, 4]),
      M('models/space-kit/pipe_straight.glb', [0, 0, 9], PI / 2),
    ],
    prompt: { dx: 0, dz: 11, radius: 5 },
    collision: { kind: 'circle', r: 10 },
  },
  {
    id: 'life-support',
    name: 'Life Support Hub',
    system: 'life',
    pos: [0, -68],
    rotationY: PI / 2,
    models: [
      M('models/quaternius/House_Long.glb'),
      M('models/quaternius/Roof_VentL.glb', [-2.4, 5.5, 3.8]),
      M('models/quaternius/Roof_VentR.glb', [2.4, 5.5, 3.8]),
    ],
    prompt: { dx: 0, dz: 10, radius: 5 },
    collision: { kind: 'circle', r: 8 },
  },
  {
    id: 'oxygen-plant',
    name: 'Oxygen Plant',
    system: 'oxygen',
    pos: [36, -66],
    rotationY: 0,
    models: [
      M('models/space-kit/machine_barrelLarge.glb', [-5.5, 0, -2]),
      M('models/space-kit/machine_barrelLarge.glb', [0, 0, -3]),
      M('models/space-kit/machine_barrelLarge.glb', [5.5, 0, -2]),
      M('models/space-kit/machine_wireless.glb', [0, 0, 4.5]),
    ],
    prompt: { dx: 0, dz: 10, radius: 5 },
    collision: { kind: 'circle', r: 8.5 },
  },

  // ── West ──────────────────────────────────────────────────────
  {
    id: 'repair-shop',
    name: 'Robot Repair Shop',
    pos: [-66, -14],
    rotationY: PI / 2,
    models: [
      M('models/space-kit/hangar_smallA.glb'),
      M('models/space-station-kit/table-large.glb', [0, 0, 8]),
      M('models/space-kit/rover.glb', [3, 0, 9], 0.4),
    ],
    prompt: { dx: 10, dz: 0, radius: 5 },
    collision: { kind: 'circle', r: 7.5 },
    blockers: [{ dx: 3, dz: 9, r: 2 }],
  },
  {
    id: 'hab-c',
    name: 'Hab Pod C',
    pos: [-62, 22],
    rotationY: PI / 2,
    models: [
      M('models/quaternius/House_Long.glb'),
      M('models/space-kit/machine_barrel.glb', [-4, 0, 5]),
      M('models/quaternius/Pickup_Crate.glb', [4, 0, 5]),
    ],
    prompt: { dx: 8, dz: 0, radius: 4 },
    collision: { kind: 'circle', r: 6.5 },
  },
  {
    id: 'hab-e',
    name: 'Hab Pod E',
    pos: [-64, 42],
    rotationY: PI / 2,
    models: [
      M('models/quaternius/House_Cylinder.glb'),
      M('models/nature-kit/pot_small.glb', [3.5, 0, 2]),
    ],
    prompt: { dx: 6, dz: 0, radius: 4 },
    collision: { kind: 'circle', r: 4.5 },
  },
  {
    id: 'hab-f',
    name: 'Hab Pod F',
    pos: [-84, -34],
    rotationY: PI / 4,
    models: [
      M('models/quaternius/House_Single.glb'),
      M('models/space-kit/machine_wireless.glb', [4, 0, -3]),
    ],
    prompt: { dx: 4, dz: 4, radius: 4 },
    collision: { kind: 'circle', r: 4.5 },
  },

  // ── East ──────────────────────────────────────────────────────
  {
    id: 'hab-a',
    name: 'Hab Pod A',
    pos: [58, -26],
    rotationY: -PI / 2,
    models: [
      M('models/quaternius/House_Single.glb'),
      M('models/nature-kit/pot_small.glb', [3, 0, 2.5]),
    ],
    prompt: { dx: -6, dz: 0, radius: 4 },
    collision: { kind: 'circle', r: 4.5 },
  },
  {
    id: 'hab-b',
    name: 'Hab Pod B',
    pos: [72, -12],
    rotationY: -PI / 2,
    models: [
      M('models/quaternius/House_Cylinder.glb'),
      M('models/quaternius/Pickup_Crate.glb', [3.5, 0, -2]),
      M('models/space-kit/machine_barrel.glb', [-3, 0, 2.5]),
    ],
    prompt: { dx: 0, dz: 6, radius: 4 },
    collision: { kind: 'circle', r: 4.5 },
  },
  {
    id: 'hab-d',
    name: 'Hab Pod D',
    pos: [60, 20],
    rotationY: -PI / 2,
    models: [
      M('models/quaternius/House_Single.glb'),
      M('models/nature-kit/pot_small.glb', [-3, 0, -2.5]),
      M('models/nature-kit/pot_small.glb', [3, 0, -2.5]),
    ],
    prompt: { dx: -5.5, dz: 0, radius: 4 },
    collision: { kind: 'circle', r: 4.5 },
  },
  {
    id: 'hab-g',
    name: 'Hab Pod G',
    pos: [78, 4],
    rotationY: -PI / 2,
    models: [
      M('models/quaternius/House_Cylinder.glb'),
      M('models/space-kit/pipe_straight.glb', [0, 0, 4], PI / 2),
    ],
    prompt: { dx: -6, dz: 0, radius: 4 },
    collision: { kind: 'circle', r: 4.5 },
  },
  {
    id: 'storage',
    name: 'Storage Yard',
    pos: [66, 44],
    rotationY: 0,
    models: [
      M('models/space-station-kit/container-tall.glb', [-1.6, 0, -1]),
      M('models/space-station-kit/container-tall.glb', [0, 0, -1]),
      M('models/space-station-kit/container-flat.glb', [2, 0, 1.5]),
      M('models/space-station-kit/container-wide.glb', [-1.5, 0, 2]),
    ],
    prompt: { dx: -5, dz: 0, radius: 4 },
    collision: { kind: 'circle', r: 4 },
  },

  // ── South (dome edge) ─────────────────────────────────────────
  {
    id: 'med-bay',
    name: 'Med Bay',
    pos: [-24, 32],
    rotationY: 0,
    models: [
      M('models/quaternius/GeodesicDome.glb'),
      M('models/space-station-kit/bed-single.glb', [5.5, 0, 3]),
      M('models/nature-kit/pot_small.glb', [-5.5, 0, 3]),
    ],
    prompt: { dx: 7, dz: 0, radius: 4 },
    collision: { kind: 'circle', r: 5.5 },
    blockers: [
      { dx: 5.5, dz: 3, r: 2 },
      { dx: -5.5, dz: 3, r: 1 },
    ],
  },
  {
    id: 'greenhouse',
    name: 'Greenhouse',
    pos: [-36, 70],
    rotationY: 0,
    models: [
      M('models/space-kit/hangar_roundGlass.glb'),
      // Crop beds in front, facing the spur road.
      M('models/nature-kit/crops_dirtRow.glb', [-4, 0, -10]),
      M('models/nature-kit/crops_dirtRow.glb', [0, 0, -10]),
      M('models/nature-kit/crops_dirtRow.glb', [4, 0, -10]),
      M('models/nature-kit/crops_cornStageC.glb', [-4.8, 0, -10]),
      M('models/nature-kit/crops_cornStageC.glb', [-3.2, 0, -10]),
      M('models/nature-kit/crops_wheatStageB.glb', [0, 0, -10]),
      M('models/nature-kit/crops_cornStageC.glb', [3.2, 0, -10]),
      M('models/nature-kit/crops_cornStageC.glb', [4.8, 0, -10]),
      // Second glasshouse + wheat rows (food = life-support story).
      M('models/space-kit/hangar_roundGlass.glb', [17, 0, 2]),
      M('models/nature-kit/crops_dirtRow.glb', [13, 0, -10]),
      M('models/nature-kit/crops_dirtRow.glb', [21, 0, -10]),
      M('models/nature-kit/crops_wheatStageB.glb', [13, 0, -10]),
      M('models/nature-kit/crops_wheatStageB.glb', [21, 0, -10]),
    ],
    prompt: { dx: 8, dz: -11, radius: 5 },
    collision: { kind: 'circle', r: 11 },
    blockers: [{ dx: 17, dz: 2, r: 7 }],
  },
  {
    id: 'cargo-bay',
    name: 'Cargo Bay',
    pos: [40, 70],
    rotationY: PI,
    models: [
      M('models/space-kit/hangar_largeA.glb'),
      M('models/quaternius/Pickup_Crate.glb', [-8, 0, 7]),
      M('models/quaternius/Pickup_Crate.glb', [-8, 0, 8.4], PI / 5),
      M('models/quaternius/Pickup_Crate.glb', [-6.6, 0, 7.6], PI / 9),
      M('models/space-station-kit/container-wide.glb', [8, 0, 7]),
      M('models/space-station-kit/container-tall.glb', [9.6, 0, 7]),
      // Overflow stacks for rocket crates.
      M('models/space-station-kit/container-flat.glb', [-9, 0, -6]),
      M('models/space-station-kit/container-wide.glb', [9.5, 0, -6]),
    ],
    prompt: { dx: 0, dz: -12, radius: 5 },
    collision: { kind: 'circle', r: 11 },
  },
  {
    id: 'landing-pad',
    name: 'Landing Pad',
    // Outside the dome, south. Decor only until the rocket cutscene lands:
    // unreachable on foot, so no prompt and no collider.
    pos: [40, 168],
    rotationY: 0,
    models: [
      M('models/space-kit/platform_large.glb'),
      // Parked rocket, stacked parts (offsets are guesses — verify on device).
      M('models/space-kit/rocket_baseA.glb', [0, 0.5, 0]),
      M('models/space-kit/rocket_sidesA.glb', [0, 4, 0]),
      M('models/space-kit/rocket_fuelA.glb', [0, 7.5, 0]),
      M('models/space-kit/rocket_finsA.glb', [0, 2, 0]),
      M('models/space-kit/rocket_topA.glb', [0, 11, 0]),
      M('models/space-kit/satelliteDish_large.glb', [11, 0, 4]),
    ],
    prompt: { dx: 0, dz: 0, radius: 0 },
    collision: { kind: 'circle', r: 0 },
  },
  {
    id: 'viewing-deck',
    name: 'Viewing Deck',
    pos: [0, 89],
    rotationY: 0,
    models: [
      M('models/space-station-kit/balcony-floor-center.glb', [-6, 0, 0]),
      M('models/space-station-kit/balcony-floor-center.glb', [-3, 0, 0]),
      M('models/space-station-kit/balcony-floor-center.glb', [0, 0, 0]),
      M('models/space-station-kit/balcony-floor-center.glb', [3, 0, 0]),
      M('models/space-station-kit/balcony-floor-center.glb', [6, 0, 0]),
      M('models/space-station-kit/balcony-rail-center.glb', [-6, 0, 1.4]),
      M('models/space-station-kit/balcony-rail-center.glb', [-3, 0, 1.4]),
      M('models/space-station-kit/balcony-rail-center.glb', [0, 0, 1.4]),
      M('models/space-station-kit/balcony-rail-center.glb', [3, 0, 1.4]),
      M('models/space-station-kit/balcony-rail-center.glb', [6, 0, 1.4]),
    ],
    prompt: { dx: 0, dz: -3, radius: 5 },
    collision: { kind: 'circle', r: 0 },
  },
];

// ── Roads ───────────────────────────────────────────────────────
const AVENUE_W = 8;
const RING_W = 6;
const SPUR_W = 4.5;
const RING = 48;

export const ROADS: RoadSeg[] = [
  // North–south avenue: life support → plaza → viewing deck → dome edge.
  { a: [0, -59], b: [0, -PLAZA.r + 1], w: AVENUE_W, stripe: true },
  { a: [0, PLAZA.r - 1], b: [0, 87], w: AVENUE_W, stripe: true },
  { a: [0, 87], b: [0, 138], w: AVENUE_W },
  // East–west avenue across the plaza.
  { a: [-80, 0], b: [-PLAZA.r + 1, 0], w: AVENUE_W, stripe: true },
  { a: [PLAZA.r - 1, 0], b: [80, 0], w: AVENUE_W, stripe: true },
  // Square ring road linking the districts.
  { a: [-RING, -RING], b: [RING, -RING], w: RING_W },
  { a: [RING, -RING], b: [RING, RING], w: RING_W },
  { a: [RING, RING], b: [-RING, RING], w: RING_W },
  { a: [-RING, RING], b: [-RING, -RING], w: RING_W },
  // Spurs to each building's door.
  { a: [-36, -RING], b: [-36, -56], w: SPUR_W }, // power
  { a: [36, -RING], b: [36, -57], w: SPUR_W }, // oxygen
  { a: [-RING, -14], b: [-57, -14], w: SPUR_W }, // repair shop
  { a: [-RING, 22], b: [-56, 22], w: SPUR_W }, // hab C
  { a: [RING, -26], b: [53, -26], w: SPUR_W }, // hab A
  { a: [RING, 20], b: [54, 20], w: SPUR_W }, // hab D
  { a: [RING, 44], b: [61, 44], w: SPUR_W }, // storage
  { a: [-36, RING], b: [-36, 58], w: SPUR_W }, // greenhouse
  { a: [40, RING], b: [40, 58], w: SPUR_W }, // cargo bay
  { a: [0, 32], b: [-17, 32], w: SPUR_W }, // med bay
  // Radial spurs from the ring road out to each airlock bay.
  { a: [Math.cos(2.62) * RING, Math.sin(2.62) * RING], b: [Math.cos(2.62) * 128, Math.sin(2.62) * 128], w: SPUR_W },
  { a: [Math.cos(3.58) * RING, Math.sin(3.58) * RING], b: [Math.cos(3.58) * 128, Math.sin(3.58) * 128], w: SPUR_W },
  { a: [Math.cos(4.54) * RING, Math.sin(4.54) * RING], b: [Math.cos(4.54) * 128, Math.sin(4.54) * 128], w: SPUR_W },
  { a: [Math.cos(5.5) * RING, Math.sin(5.5) * RING], b: [Math.cos(5.5) * 128, Math.sin(5.5) * 128], w: SPUR_W },
  { a: [Math.cos(0.17) * RING, Math.sin(0.17) * RING], b: [Math.cos(0.17) * 128, Math.sin(0.17) * 128], w: SPUR_W },
];

// ── Airlock bays (dome edge, viewing-deck pattern, decor only) ──────
// Five bays; the south sector stays open for the rocket landing pad.
export interface Airlock {
  pos: [number, number];
  rotationY: number;
}

function buildAirlocks(): Airlock[] {
  const out: Airlock[] = [];
  // Degrees → radians. South (+z) is 90°; keep 55°–125° clear for rockets.
  for (const deg of [150, 205, 260, 315, 10]) {
    const a = (deg * PI) / 180;
    out.push({
      pos: [Math.cos(a) * 132, Math.sin(a) * 132],
      // Local +z (rails) faces outward, local +x runs tangent to the ring.
      rotationY: PI / 2 - a,
    });
  }
  return out;
}

export const AIRLOCKS: Airlock[] = buildAirlocks();

// ── Lawns (grass patches) ───────────────────────────────────────
export const LAWNS: Disc[] = [
  // Parks between the avenues and the ring.
  { pos: [-25, -30], r: 12 },
  { pos: [-25, 33], r: 13 },
  // Plaza flower beds.
  { pos: [-14, -12], r: 3 },
  { pos: [14, -12], r: 3 },
  // Green strips in the outer districts.
  { pos: [-66, 46], r: 11 },
  { pos: [0, -82], r: 9 },
  { pos: [-14, 70], r: 8 },
  { pos: [16, 72], r: 8 },
];

// ── Deterministic scatter generator ─────────────────────────────
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function distToSeg(px: number, pz: number, s: RoadSeg): number {
  const [ax, az] = s.a;
  const [bx, bz] = s.b;
  const dx = bx - ax;
  const dz = bz - az;
  const len2 = dx * dx + dz * dz || 1;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / len2));
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}

/** True if (x, z) keeps `pad` metres clear of roads, plaza and buildings. */
export function isClear(x: number, z: number, pad: number): boolean {
  if (Math.hypot(x - PLAZA.pos[0], z - PLAZA.pos[1]) < PLAZA.r + pad) return false;
  for (const r of ROADS) if (distToSeg(x, z, r) < r.w / 2 + pad) return false;
  for (const b of BUILDINGS) {
    const br = Math.max(b.collision.r, 4);
    if (Math.hypot(x - b.pos[0], z - b.pos[1]) < br + pad + 1) return false;
    const px = b.pos[0] + b.prompt.dx;
    const pz = b.pos[1] + b.prompt.dz;
    if (Math.hypot(x - px, z - pz) < b.prompt.radius + pad) return false;
  }
  return true;
}

const TREES = [
  'models/nature-kit/tree_default.glb',
  'models/nature-kit/tree_oak.glb',
  'models/nature-kit/tree_detailed.glb',
];
const FLOWERS = [
  'models/nature-kit/flower_redA.glb',
  'models/nature-kit/flower_yellowA.glb',
  'models/nature-kit/flower_purpleA.glb',
];
const TREE_TRUNK = 0.7;

function pick<T>(rand: () => number, list: T[]): T {
  const v = list[Math.floor(rand() * list.length)];
  if (v === undefined) throw new Error('empty pick list');
  return v;
}

function buildGreenery(): Scatter[] {
  const rand = mulberry32(7);
  const out: Scatter[] = [];
  const placed: { x: number; z: number; r: number }[] = [];
  const free = (x: number, z: number, r: number): boolean =>
    placed.every((p) => Math.hypot(p.x - x, p.z - z) > p.r + r);
  const put = (
    model: string,
    x: number,
    z: number,
    r: number,
    s: number,
    solid?: number
  ): void => {
    const item: Scatter = { model, pos: [x, z], rotationY: rand() * PI * 2, s };
    if (solid !== undefined) item.solid = solid;
    out.push(item);
    placed.push({ x, z, r });
  };
  const tryPlace = (
    cx: number,
    cz: number,
    spread: number,
    tries: number,
    pad: number,
    fn: (x: number, z: number) => void
  ): void => {
    for (let i = 0; i < tries; i++) {
      const a = rand() * PI * 2;
      const d = Math.sqrt(rand()) * spread;
      const x = cx + Math.cos(a) * d;
      const z = cz + Math.sin(a) * d;
      if (Math.hypot(x, z) > TOWN_RADIUS - 2) continue;
      if (!isClear(x, z, pad) || !free(x, z, pad)) continue;
      fn(x, z);
      return;
    }
  };

  // Parks: trees around the edge, bushes + flowers inside.
  for (const lawn of LAWNS) {
    const [cx, cz] = lawn.pos;
    const big = lawn.r >= 8;
    const trees = big ? Math.round(lawn.r / 2.4) : 0;
    for (let i = 0; i < trees; i++) {
      tryPlace(cx, cz, lawn.r - 1, 12, 2.2, (x, z) =>
        put(pick(rand, TREES), x, z, 2.2, 0.85 + rand() * 0.35, TREE_TRUNK)
      );
    }
    const bushes = big ? 5 : 1;
    for (let i = 0; i < bushes; i++) {
      tryPlace(cx, cz, lawn.r - 0.5, 10, 0.9, (x, z) =>
        put(
          rand() < 0.5
            ? 'models/nature-kit/plant_bushLarge.glb'
            : 'models/nature-kit/plant_bushSmall.glb',
          x,
          z,
          0.9,
          0.9 + rand() * 0.4
        )
      );
    }
    const flowers = big ? 10 : 7;
    for (let i = 0; i < flowers; i++) {
      tryPlace(cx, cz, lawn.r - 0.3, 8, 0.25, (x, z) =>
        put(pick(rand, FLOWERS), x, z, 0.25, 0.9 + rand() * 0.5)
      );
    }
  }

  // Street trees along both avenues (outside the lamp line).
  for (let t = -80; t <= 86; t += 16) {
    for (const side of [-1, 1]) {
      const sx = side * 8.5;
      const zs = t + 8;
      if (Math.abs(zs) > PLAZA.r + 4 && isClear(sx, zs, 1.5) && free(sx, zs, 2)) {
        put(pick(rand, TREES), sx, zs, 2, 0.9, TREE_TRUNK);
      }
      const xs = t + 8;
      const sz = side * 8.5;
      if (Math.abs(xs) > PLAZA.r + 4 && Math.abs(xs) < 82 && isClear(xs, sz, 1.5) && free(xs, sz, 2)) {
        put(pick(rand, TREES), xs, sz, 2, 0.9, TREE_TRUNK);
      }
    }
  }

  // Loose grass tufts, rocks and bushes filling open ground in town.
  for (let i = 0; i < 260; i++) {
    const a = rand() * PI * 2;
    const d = Math.sqrt(rand()) * (TOWN_RADIUS - 3);
    const x = Math.cos(a) * d;
    const z = Math.sin(a) * d;
    if (!isClear(x, z, 1) || !free(x, z, 0.6)) continue;
    const roll = rand();
    if (roll < 0.6) put('models/nature-kit/grass_leafs.glb', x, z, 0.4, 0.8 + rand() * 0.6);
    else if (roll < 0.85) put('models/nature-kit/plant_bushSmall.glb', x, z, 0.8, 0.9 + rand() * 0.4);
    else put('models/nature-kit/plant_bushLarge.glb', x, z, 1, 0.9 + rand() * 0.3);
  }

  // Tree belt beyond the walkable edge; gaps for deck view + rocket pad.
  for (let i = 0; i < 420; i++) {
    const a = rand() * PI * 2;
    // Deck looks south (+z): leave its view open.
    const fromSouth = Math.abs(Math.atan2(Math.cos(a), Math.sin(a)));
    if (fromSouth < 0.2) continue;
    const d = BELT_INNER + rand() * (BELT_OUTER - BELT_INNER);
    const x = Math.cos(a) * d;
    const z = Math.sin(a) * d;
    if (!free(x, z, 1.8)) continue;
    if (rand() < 0.8) put(pick(rand, TREES), x, z, 1.8, 0.9 + rand() * 0.5);
    else put('models/nature-kit/plant_bushLarge.glb', x, z, 1, 1.2 + rand() * 0.6);
  }

  // Comms dishes behind the utility row.
  put('models/space-kit/satelliteDish_large.glb', -16, -80, 2.5, 1, 2);
  put('models/space-kit/satelliteDish_large.glb', 16, -80, 2.5, 1, 2);
  // Outside Mars.
  put('models/space-kit/craterLarge.glb', 150, 60, 14, 1);
  put('models/space-kit/crater.glb', -170, -40, 9, 1);
  put('models/space-kit/crater.glb', 90, 205, 9, 1);
  put('models/space-kit/craterLarge.glb', -120, 185, 13, 1);
  put('models/space-kit/crater.glb', 200, -120, 9, 1);
  const OUT_ROCKS = [
    'models/space-kit/rock_largeA.glb',
    'models/space-kit/rock_largeB.glb',
    'models/quaternius/Rock_1.glb',
    'models/quaternius/Rock_2.glb',
  ];
  for (let i = 0; i < 60; i++) {
    const a = rand() * PI * 2;
    const d = 152 + Math.sqrt(rand()) * 90;
    const x = Math.cos(a) * d;
    const z = Math.sin(a) * d;
    if (!free(x, z, 2.5)) continue;
    const m = pick(rand, OUT_ROCKS);
    // Big ejecta blocks near crater rims, pebbles elsewhere.
    const s = rand() < 0.25 ? 1.5 + rand() * 1.5 : 0.5 + rand() * 0.8;
    put(m, x, z, 2, s);
  }

  return out;
}

export const GREENERY: Scatter[] = buildGreenery();

// ── Lamps ───────────────────────────────────────────────────────
function buildLamps(): LampPost[] {
  const out: LampPost[] = [];
  const push = (x: number, z: number): void => {
    // Never on a road, inside a building, or on a prompt spot.
    if (isClear(x, z, 1.5)) out.push({ pos: [x, z] });
  };
  // Avenues: both sides every 16 m.
  for (let t = -80; t <= 86; t += 16) {
    for (const side of [-1, 1]) {
      const off = side * (AVENUE_W / 2 + 1.2);
      if (Math.abs(t) > PLAZA.r + 2 && t > -58) push(off, t);
      if (Math.abs(t) > PLAZA.r + 2 && Math.abs(t) <= 80) push(t, off);
    }
  }
  // Ring road: inner side every 24 m.
  for (let t = -RING + 12; t <= RING - 12; t += 24) {
    const inset = RING - RING_W / 2 - 1.2;
    push(t, -inset);
    push(t, inset);
    push(-inset, t);
    push(inset, t);
  }
  // Plaza ring.
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * PI * 2 + PI / 8;
    push(Math.cos(a) * (PLAZA.r - 1.5), Math.sin(a) * (PLAZA.r - 1.5));
  }
  return out;
}

export const LAMPS: LampPost[] = buildLamps();

// ── Benches (code-built, decorative, no collision) ──────────────
function buildBenches(): Bench[] {
  const out: Bench[] = [];
  const push = (x: number, z: number, rotationY: number): void => {
    if (isClear(x, z, 1.2)) out.push({ pos: [x, z], rotationY });
  };
  // Plaza: eight benches facing the centre, off the avenue lines.
  for (const deg of [30, 60, 120, 150, 210, 240, 300, 330]) {
    const a = (deg * PI) / 180;
    const r = PLAZA.r - 6;
    // Seat runs tangent to the circle, facing inward.
    push(Math.cos(a) * r, Math.sin(a) * r, -a + PI / 2);
  }
  // Garden benches.
  push(-25, -21, 0);
  push(25, -21, 0);
  push(25, 22, 0);
  push(-14, 41, PI / 2);
  // Viewing deck benches looking out.
  push(-4, 86, 0);
  push(4, 86, 0);
  return out;
}

export const BENCHES: Bench[] = buildBenches();

// ── Robots (six chore loops along the roads) ────────────────────
export const ROBOT_ROUTES: RobotRoute[] = [
  { id: 'bot-0', waypoints: [[-RING, -RING], [RING, -RING], [RING, RING], [-RING, RING]] },
  { id: 'bot-1', waypoints: [[0, -56], [0, -26], [-36, -RING], [-36, -55]] },
  { id: 'bot-2', waypoints: [[0, -56], [36, -RING], [36, -55], [0, -26]] },
  { id: 'bot-3', waypoints: [[-56, -14], [-RING, -14], [-RING, 22], [-55, 22]] },
  { id: 'bot-4', waypoints: [[40, 57], [40, RING], [RING, 44], [60, 44]] },
  { id: 'bot-5', waypoints: [[-36, 57], [-36, RING], [0, RING], [0, 80]] },
];

/** Solo cargo rover loop: the ring road, cosmetic only (no jobs yet). */
export const ROVER_LOOP: [number, number][] = [
  [-RING, -RING],
  [RING, -RING],
  [RING, RING],
  [-RING, RING],
];

export function promptWorldPos(b: Building): [number, number] {
  return [b.pos[0] + b.prompt.dx, b.pos[1] + b.prompt.dz];
}
