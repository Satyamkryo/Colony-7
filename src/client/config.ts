// Colony 7 — all tunable client numbers live here. No magic numbers in logic.

export const PLAYER_SPEED = 7;
export const PLAYER_RADIUS = 0.5;

/** Colonist height on screen; avatar cards are scaled to this. */
export const AVATAR_HEIGHT = 2.2;

/** Camera offset from the player: medium-close, ~50° tilt, no rotation. */
export const CAM_OFFSET = { x: 0, y: 18, z: 15 };
/** Follow smoothing (higher = snappier). */
export const CAM_LERP = 5;
/** Follow target stays this far inside the town edge. */
export const CAM_EDGE_MARGIN = 6;
export const CAM_FOV = 50;
export const CAM_NEAR = 0.5;
export const CAM_FAR = 400;

/** Height (m) of the action bubble over the prompt spot (above name tags). */
export const PROMPT_BUBBLE_Y = 4;

/** Fog stands in for the sky: far ground fades into the time-of-day colour. */
export const FOG_NEAR = 55;
export const FOG_FAR = 230;

/** Instanced props are grouped per square cell of this size (m) for culling. */
export const WORLD_CHUNK = 40;
