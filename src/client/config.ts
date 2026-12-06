// Colony 7 — all tunable client numbers live here. No magic numbers in logic.

export const PLAYER_SPEED = 8;
export const PLAYER_RADIUS = 0.9;

/** Camera offset from the player: high tilt (~50°), no rotation. */
export const CAM_OFFSET = { x: 0, y: 36, z: 30 };
/** Follow smoothing (higher = snappier). */
export const CAM_LERP = 5;
/** Follow target stays this far inside the town edge. */
export const CAM_EDGE_MARGIN = 8;
