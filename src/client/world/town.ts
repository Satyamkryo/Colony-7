// Colony 7 — town layout (DATA ONLY, no scene code).
// Phase 2 step 1: every building, road, plant, lamp, fence, robot route
// and collision shape lives here. The world builder (step 2) reads this
// file; nothing is hard-coded in scene code.
// Units are metres-ish on the 2D nav plane: x → east, z → south.
// Dome edge (viewing deck, cargo bay) is south at high +z.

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
  | 'cafe'
  | 'med-bay'
  | 'storage'
  | 'viewing-deck';

export interface PlacedModel {
  /** Path under public/, e.g. 'models/space-kit/hangar_smallA.glb'. */
  model: string;
  offset?: [number, number, number];
  rotationY?: number;
}

export interface CollisionCircle {
  kind: 'circle';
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
  /** Where the player stands to get the prompt: offset from pos + radius. */
  prompt: { dx: number; dz: number; radius: number };
  collision: CollisionCircle;
}

export interface RoadPiece {
  model: string;
  pos: [number, number];
  rotationY: number;
}

export interface Scatter {
  model: string;
  pos: [number, number];
  rotationY: number;
  /** Uniform scale multiplier. */
  s?: number;
}

export interface LampPost {
  pos: [number, number];
}

export interface RobotRoute {
  id: string;
  /** Loop of waypoints; robots walk them in order and wrap. */
  waypoints: [number, number][];
}

export const TOWN_HALF_EXTENT = 40;

const M = (model: string, offset?: [number, number, number], rotationY = 0): PlacedModel => {
  const placed: PlacedModel = { model, rotationY };
  if (offset !== undefined) placed.offset = offset;
  return placed;
};

export const BUILDINGS: Building[] = [
  {
    id: 'command-tower',
    name: 'Command Tower',
    pos: [0, 0],
    rotationY: 0,
    models: [
      M('models/quaternius/Building_L.gltf'),
      M('models/quaternius/Roof_Radar.gltf', [0, 4.2, 0]),
      M('models/space-station-kit/display-wall-wide.glb', [0, 1.2, 3.4]),
    ],
    prompt: { dx: 0, dz: 5.5, radius: 4 },
    collision: { kind: 'circle', r: 4.5 },
  },
  {
    id: 'power-station',
    name: 'Power Station',
    system: 'power',
    pos: [-18, -10],
    rotationY: Math.PI / 2,
    models: [
      M('models/quaternius/SolarPanel_Structure.gltf'),
      M('models/space-kit/machine_generatorLarge.glb', [3.5, 0, 1]),
      M('models/space-kit/pipe_straight.glb', [3.5, 0, -2.5]),
      M('models/space-kit/pipe_corner.glb', [1.5, 0, -2.5]),
    ],
    prompt: { dx: 3.5, dz: 3.5, radius: 4 },
    collision: { kind: 'circle', r: 4 },
  },
  {
    id: 'oxygen-plant',
    name: 'Oxygen Plant',
    system: 'oxygen',
    pos: [18, -12],
    rotationY: -Math.PI / 2,
    models: [
      M('models/space-kit/machine_barrelLarge.glb', [-1.5, 0, 0]),
      M('models/space-kit/machine_barrelLarge.glb', [1.5, 0, 0]),
      M('models/space-kit/machine_wireless.glb', [0, 0, 2.5]),
    ],
    prompt: { dx: 0, dz: 4, radius: 4 },
    collision: { kind: 'circle', r: 3.5 },
  },
  {
    id: 'life-support',
    name: 'Life Support Hub',
    system: 'life',
    pos: [0, -22],
    rotationY: 0,
    models: [
      M('models/quaternius/House_Long.gltf'),
      M('models/quaternius/Roof_VentL.gltf', [-1, 3.4, 0]),
      M('models/quaternius/Roof_VentR.gltf', [1, 3.4, 0]),
    ],
    prompt: { dx: 0, dz: 4.5, radius: 4 },
    collision: { kind: 'circle', r: 4 },
  },
  {
    id: 'repair-shop',
    name: 'Robot Repair Shop',
    pos: [-20, 10],
    rotationY: Math.PI / 2,
    models: [
      M('models/space-kit/hangar_smallA.glb'),
      M('models/space-station-kit/table-large.glb', [0, 0, 1]),
    ],
    prompt: { dx: 0, dz: 4.5, radius: 4 },
    collision: { kind: 'circle', r: 4.5 },
  },
  {
    id: 'cargo-bay',
    name: 'Cargo Bay',
    pos: [16, 26],
    rotationY: Math.PI,
    models: [
      M('models/space-kit/hangar_largeA.glb'),
      M('models/quaternius/Pickup_Crate.gltf', [-4, 0, 2]),
      M('models/quaternius/Pickup_Crate.gltf', [-2, 0, 3], Math.PI / 4),
      M('models/space-station-kit/container-wide.glb', [4.5, 0, 1.5]),
    ],
    prompt: { dx: -3, dz: 4.5, radius: 4.5 },
    collision: { kind: 'circle', r: 5 },
  },
  {
    id: 'greenhouse',
    name: 'Greenhouse',
    pos: [-14, 24],
    rotationY: 0,
    models: [
      M('models/space-kit/hangar_roundGlass.glb'),
      M('models/nature-kit/crops_dirtRow.glb', [-3, 0, 3]),
      M('models/nature-kit/crops_cornStageC.glb', [-1, 0, 3.5]),
      M('models/nature-kit/crops_wheatStageB.glb', [1.5, 0, 3.5]),
      M('models/nature-kit/flower_redA.glb', [3.5, 0, 2.5]),
      M('models/nature-kit/flower_yellowA.glb', [4.5, 0, 3]),
      M('models/nature-kit/flower_purpleA.glb', [2.5, 0, 3.5]),
    ],
    prompt: { dx: 0, dz: 5, radius: 4 },
    collision: { kind: 'circle', r: 4.5 },
  },
  {
    id: 'shop',
    name: 'Shop',
    pos: [14, 8],
    rotationY: -Math.PI / 2,
    models: [M('models/quaternius/House_Open.gltf')],
    prompt: { dx: 0, dz: 4, radius: 3.5 },
    collision: { kind: 'circle', r: 3.5 },
  },
  {
    id: 'hab-a',
    name: 'Hab Pod A',
    pos: [-8, -8],
    rotationY: Math.PI / 4,
    models: [M('models/quaternius/House_Cylinder.gltf')],
    prompt: { dx: 0, dz: 3.5, radius: 3 },
    collision: { kind: 'circle', r: 3 },
  },
  {
    id: 'hab-b',
    name: 'Hab Pod B',
    pos: [8, -6],
    rotationY: -Math.PI / 4,
    models: [M('models/quaternius/House_Cylinder.gltf')],
    prompt: { dx: 0, dz: 3.5, radius: 3 },
    collision: { kind: 'circle', r: 3 },
  },
  {
    id: 'hab-c',
    name: 'Hab Pod C',
    pos: [-27, -2],
    rotationY: Math.PI / 2,
    models: [M('models/quaternius/House_Cylinder.gltf')],
    prompt: { dx: 2.5, dz: 2.5, radius: 3 },
    collision: { kind: 'circle', r: 3 },
  },
  {
    id: 'hab-d',
    name: 'Hab Pod D',
    pos: [27, 0],
    rotationY: -Math.PI / 2,
    models: [M('models/quaternius/House_Single.gltf')],
    prompt: { dx: -2.5, dz: 2.5, radius: 3 },
    collision: { kind: 'circle', r: 3 },
  },
  {
    id: 'cafe',
    name: 'Café',
    pos: [-6, 14],
    rotationY: Math.PI / 6,
    models: [
      M('models/quaternius/House_OpenBack.gltf'),
      M('models/space-station-kit/table.glb', [3, 0, 2]),
      M('models/space-station-kit/chair-armrest.glb', [4.2, 0, 2], Math.PI),
      M('models/space-station-kit/chair-armrest.glb', [1.8, 0, 2.6], Math.PI / 3),
    ],
    prompt: { dx: 3, dz: 4, radius: 3.5 },
    collision: { kind: 'circle', r: 3.5 },
  },
  {
    id: 'med-bay',
    name: 'Med Bay',
    pos: [8, 18],
    rotationY: 0,
    // Open-air triage corner: no shell model in the approved set.
    models: [
      M('models/space-station-kit/bed-single.glb', [0, 0, 0]),
      M('models/space-station-kit/computer.glb', [2.5, 0, -1]),
      M('models/nature-kit/pot_small.glb', [-2, 0, 1.5]),
    ],
    prompt: { dx: 0, dz: 3.5, radius: 3.5 },
    collision: { kind: 'circle', r: 3 },
  },
  {
    id: 'storage',
    name: 'Storage Yard',
    pos: [25, 21],
    rotationY: 0,
    models: [
      M('models/space-station-kit/container-tall.glb', [0, 0, 0]),
      M('models/space-station-kit/container-flat.glb', [3, 0, 1]),
    ],
    prompt: { dx: 0, dz: 3.5, radius: 3.5 },
    collision: { kind: 'circle', r: 3 },
  },
  {
    id: 'viewing-deck',
    name: 'Viewing Deck',
    pos: [0, 36],
    rotationY: 0,
    models: [
      M('models/space-station-kit/balcony-floor-center.glb'),
      M('models/space-station-kit/balcony-rail-center.glb', [0, 0, 2.5]),
    ],
    prompt: { dx: 0, dz: -2.5, radius: 3.5 },
    collision: { kind: 'circle', r: 2.5 },
  },
];

// Main crossroads through the plaza + spurs to the dome edge.
// Piece size ≈ 6 units; rotations are multiples of 90°.
const STRAIGHT = 'models/space-kit/terrain_roadStraight.glb';
const CORNER = 'models/space-kit/terrain_roadCorner.glb';
const CROSS = 'models/space-kit/terrain_roadCross.glb';
const SPLIT = 'models/space-kit/terrain_roadSplit.glb';
const END = 'models/space-kit/terrain_roadEnd.glb';

function road(model: string, x: number, z: number, rotationY = 0): RoadPiece {
  return { model, pos: [x, z], rotationY };
}

export const ROADS: RoadPiece[] = [
  // East–west main street (z = 4).
  road(END, -33, 4, Math.PI / 2),
  road(STRAIGHT, -27, 4, Math.PI / 2),
  road(STRAIGHT, -21, 4, Math.PI / 2),
  road(STRAIGHT, -15, 4, Math.PI / 2),
  road(STRAIGHT, -9, 4, Math.PI / 2),
  road(CROSS, 0, 4),
  road(STRAIGHT, 9, 4, Math.PI / 2),
  road(STRAIGHT, 15, 4, Math.PI / 2),
  road(STRAIGHT, 21, 4, Math.PI / 2),
  road(STRAIGHT, 27, 4, Math.PI / 2),
  road(END, 33, 4, -Math.PI / 2),
  // North–south spine (x = 0): tower plaza to life support.
  road(SPLIT, 0, -2, Math.PI),
  road(STRAIGHT, 0, -8),
  road(STRAIGHT, 0, -14),
  road(END, 0, -19, Math.PI),
  // South spur: plaza to greenhouse, cargo, deck.
  road(CROSS, 0, 10),
  road(STRAIGHT, 0, 16),
  road(SPLIT, 0, 22, 0),
  road(STRAIGHT, -7, 22, Math.PI / 2),
  road(CORNER, -13, 22, 0),
  road(END, -13, 27, 0),
  road(STRAIGHT, 7, 22, Math.PI / 2),
  road(CORNER, 13, 22, Math.PI / 2),
  road(END, 13, 27, 0),
  road(STRAIGHT, 0, 28),
  road(END, 0, 33, 0),
  // East spur to the shop.
  road(STRAIGHT, 6, 4, Math.PI / 2),
];

// Trees, bushes, rocks, pots and fences dressing the town edges.
export function scatter(
  model: string,
  x: number,
  z: number,
  rotationY = 0,
  s?: number
): Scatter {
  const out: Scatter = { model, pos: [x, z], rotationY };
  if (s !== undefined) out.s = s;
  return out;
}

export const GREENERY: Scatter[] = [
  scatter('models/nature-kit/tree_default.glb', -33, -14, 0.4),
  scatter('models/nature-kit/tree_oak.glb', 33, -16, 2.1),
  scatter('models/nature-kit/tree_detailed.glb', -35, 18, 1.2),
  scatter('models/nature-kit/tree_default.glb', 34, 14, 2.8),
  scatter('models/nature-kit/tree_oak.glb', -24, -20, 0.9),
  scatter('models/nature-kit/tree_default.glb', 24, -22, 1.7),
  scatter('models/nature-kit/tree_detailed.glb', -11, -16, 2.4),
  scatter('models/nature-kit/tree_default.glb', 11, -18, 0.2),
  scatter('models/nature-kit/plant_bushLarge.glb', -4, -4, 0),
  scatter('models/nature-kit/plant_bushLarge.glb', 5, -3, 1.1),
  scatter('models/nature-kit/plant_bushSmall.glb', -3, 7, 2.2),
  scatter('models/nature-kit/plant_bushSmall.glb', 4, 7, 0.5),
  scatter('models/nature-kit/plant_bushLarge.glb', -17, 18, 1.9),
  scatter('models/nature-kit/plant_bushSmall.glb', 11, 13, 2.7),
  scatter('models/nature-kit/pot_small.glb', -2.5, 3, 0),
  scatter('models/nature-kit/pot_small.glb', 2.5, 3, 1.3),
  scatter('models/nature-kit/grass_leafs.glb', -6, -12, 0.7),
  scatter('models/nature-kit/grass_leafs.glb', 7, -14, 1.9),
  scatter('models/nature-kit/grass_leafs.glb', -22, 4, 0.3),
  scatter('models/nature-kit/grass_leafs.glb', 22, 12, 2.5),
  scatter('models/space-kit/rocks_smallA.glb', -30, 28, 0.8),
  scatter('models/quaternius/Rock_1.gltf', 30, 30, 1.5),
  scatter('models/quaternius/Rock_2.gltf', -32, -26, 2.2),
  scatter('models/space-kit/rocks_smallA.glb', 28, -28, 0.1),
  // Greenhouse fence run.
  scatter('models/nature-kit/fence_simple.glb', -19, 24, Math.PI / 2),
  scatter('models/nature-kit/fence_simple.glb', -19, 29, Math.PI / 2),
  scatter('models/nature-kit/fence_corner.glb', -19, 31, 0),
  scatter('models/nature-kit/fence_simple.glb', -14, 31, 0),
  scatter('models/nature-kit/fence_simple.glb', -9, 31, 0),
];

// Lamp posts (code-built pole + sun-400 globe) lighting the main routes.
export const LAMPS: LampPost[] = [
  { pos: [-12, 1] },
  { pos: [12, 1] },
  { pos: [-12, 7] },
  { pos: [12, 7] },
  { pos: [-3, -6] },
  { pos: [3, -6] },
  { pos: [-3, 19] },
  { pos: [3, 19] },
  { pos: [-16, 22] },
  { pos: [16, 22] },
];

// Bench spots (code-built); purely decorative, no collision.
export const BENCHES: [number, number][] = [
  [-5, 6.5],
  [5, 6.5],
  [-3.5, 25],
];

// Six robots on looping chore routes between work sites.
export const ROBOT_ROUTES: RobotRoute[] = [
  { id: 'bot-0', waypoints: [[-18, -4], [-10, -4], [-10, 4], [-18, 4]] },
  { id: 'bot-1', waypoints: [[18, -6], [10, -6], [10, 4], [18, 4]] },
  { id: 'bot-2', waypoints: [[-6, -22], [-6, -14], [6, -14], [6, -22]] },
  { id: 'bot-3', waypoints: [[-20, 16], [-12, 16], [-12, 24], [-20, 24]] },
  { id: 'bot-4', waypoints: [[10, 26], [10, 18], [20, 18], [20, 26]] },
  { id: 'bot-5', waypoints: [[-6, 0], [6, 0], [6, 10], [-6, 10]] },
];

export function promptWorldPos(b: Building): [number, number] {
  return [b.pos[0] + b.prompt.dx, b.pos[1] + b.prompt.dz];
}
