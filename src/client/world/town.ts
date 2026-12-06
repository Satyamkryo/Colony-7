// Colony 7 — town layout (DATA ONLY, no scene code).
// Phase 1: hex-dome ground plan. Every number below is final per
// docs/world-layout-spec.md §§0–5. Do not invent positions.
// Units are real metres on the 2D nav plane: x → east, z → south.
//
// Phase 2 fills BUILDINGS (§6) and FRONT_OFFSET; Phase 3 fills
// greenery, lamps and benches (§7).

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

/** Player clamp: walkable circle radius. */
export const TOWN_RADIUS = 96;
/** Kept for older imports; the town is a circle now. */
export const TOWN_HALF_EXTENT = TOWN_RADIUS;
/** Follow-camera target clamp. */
export const CAM_TARGET_CLAMP_R = 90;

// ── Building slots (§6 — Phase 2, empty in Phase 1) ───────────────
export const BUILDINGS: Building[] = [];

/** Per-model front correction (radians); filled in Phase 2 by looking. */
export const FRONT_OFFSET: Record<string, number> = {};

// ── Movers (§7 routes arrive with buildings; empty in Phase 1) ────
export const ROBOT_ROUTES: RobotRoute[] = [];

/** Solo cargo rover loop (empty until ring routes exist). */
export const ROVER_LOOP: [number, number][] = [];

export function promptWorldPos(b: Building): [number, number] {
  return [b.pos[0] + b.prompt.dx, b.pos[1] + b.prompt.dz];
}
