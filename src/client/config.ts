// Colony 7 — all tunable client numbers live here. No magic numbers in logic.

/**
 * Dev-only tooling switch (WORLD TEST scaffolding: risk panel, PERF TEST,
 * dev editor, top view). Satyam removes the dev branch before launch;
 * with DEV = false no debug UI shows. Server risk routes stay regardless
 * (deleted separately) — this flag is client-side only.
 */
export const DEV = false;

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

/**
 * Portrait framing (the Reddit app never rotates): when width/height drops
 * under PORTRAIT_ASPECT the follow camera pulls back (× CAM_PORTRAIT_PULL)
 * and widens (CAM_FOV_PORTRAIT) so the player still sees the road ahead
 * plus the buildings either side. CAM_LOOK_AHEAD shifts the look target
 * up-screen so the player sits slightly below the screen centre.
 */
export const PORTRAIT_ASPECT = 0.8;
export const CAM_FOV_PORTRAIT = 58;
export const CAM_PORTRAIT_PULL = 1.6;
export const CAM_LOOK_AHEAD = 3.5;

/** Height (m) of the action bubble over the prompt spot (above name tags). */
export const PROMPT_BUBBLE_Y = 4;

/** Fog stands in for the sky: far ground fades into the time-of-day colour. */
export const FOG_NEAR = 80;
export const FOG_FAR = 220;

/** Instanced props are grouped per square cell of this size (m) for culling. */
export const WORLD_CHUNK = 40;

/**
 * Shadow rig (scene.ts): one ortho box rides the player while the light
 * direction stays fixed per time-of-day phase — position and target move
 * together, target snapped to the shadow-map texel grid so shadows never
 * crawl. The box covers the follow-cam frame with margin for tall casters.
 */
export const SHADOW_BOX = 40; // half-extent (m) of the ortho shadow camera
export const SHADOW_DIST = 80; // light distance from the snapped target
export const SHADOW_NEAR = 20; // tightened: nearest caster is ~40 m out
export const SHADOW_FAR = 160; // tightened: farthest caster is ~120 m out
export const SHADOW_MAP_DESKTOP = 2048;
export const SHADOW_MAP_MOBILE = 1024;
export const SHADOW_RADIUS_SUN = 1;
export const SHADOW_RADIUS_MOON = 4; // PCF softens the faint moon shadows

/**
 * Moon (night) light: fixed cool-blue direction, weak. The sky fades the
 * sun to ~0 at dusk, the rig switches the shadow-casting light while both
 * are dark, then fades the moon in — no visible direction jump.
 */
export const MOON_DIR = { x: -25, y: 45, z: -18 };
export const MOON_COLOR = 0x9db8e8;
export const MOON_INTENSITY = 0.6;

/** Night lamp posts: ring around the plaza (bearings dodge spokes/airlocks). */
export const LAMP_COUNT = 8;
export const LAMP_RING_R = 13;
export const LAMP_POST_H = 4.5;
export const LAMP_GLOW = 0xffc93c; // sun-400: warm lamp amber (token)
/** Window glass emissive at night (interior light). Multiplier on lamps 0–1.2. */
export const WINDOW_GLOW = 0xffc93c;
export const WINDOW_GLOW_K = 0.9;

/** Ambient convoy vans: cruise speed on roads and tyre tracks (m/s). */
export const CONVOY_SPEED = 6;

/**
 * Exterior rocks: keep-out margin past the ring foot (scene.ts FOOT_R_OUT =
 * 104). A rock whose bounding edge reaches inside 104 + this is culled, so
 * no rock touches the ring base.
 */
export const ROCK_FOOT_CLEAR = 1;
