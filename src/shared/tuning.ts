// Colony 7 — all game numbers in one place (Build Plan §5, §7).
// Client feel lives in src/client/config.ts; everything economic or
// systemic lives here and is shared by client and server.

/** Base drain: every system empties in ~24h. */
export const BASE_DRAIN_PER_HOUR = 100 / 24;

/** Fault drain multipliers. */
export const FAULT_DRAIN_MULT = { minor: 1.5, major: 2, critical: 3 } as const;

/** Life support extra drain per distinct active player today (cap applies). */
export const LIFE_EXTRA_DRAIN_PER_PLAYER = 0.02;
export const LIFE_EXTRA_DRAIN_CAP = 1.5;

/** Each working robot assigned to a system cuts that system's drain. */
export const ROBOT_DRAIN_CUT = 0.1;

/** Instant repair bump by severity, then a regen window. */
export const REPAIR_INSTANT = { minor: 5, major: 10, critical: 15 } as const;
export const RECOVERY_PER_HOUR = 8;
export const RECOVERY_MS = 3 * 60 * 60 * 1000;

/** Repair bump by task difficulty (easy exists only where nothing is broken). */
export const TASK_HEAL = { easy: 6, medium: 10, hard: 15 } as const;
/** Delivery bonus to the target system. */
export const DELIVERY_BONUS = 5;

/** Credits. */
export const CREDITS = {
  maintenance: 15,
  reboot: 25,
  delivery: 20,
  repairMinor: 30,
  repairMajor: 50,
  repairCritical: 80,
} as const;
export const STAR_MULT = [1, 1, 1.25, 1.5] as const;
/** Diminishing returns: jobs 1–5 / 6–10 / 11+ per day. */
export const DIMINISHING = [1, 0.5, 0.2] as const;

/** Task reward by difficulty (Part 2): flat base, stars + diminishing apply. */
export const TASK_REWARD = { easy: 10, medium: 20, hard: 35 } as const;
/** Task assignments reroll on this cadence and after each completion. */
export const TASK_REROLL_MS = 10 * 60 * 1000;
/** Minigame time limit by difficulty (seconds). */
export const TASK_TIME_S = { easy: 25, medium: 20, hard: 15 } as const;
/**
 * Minigame time limits by game and difficulty (seconds). The classic five
 * share the old flat bands; new games bring their own star economy, so the
 * countdown must match it exactly (runJob and the DEV tester both read this).
 */
export const GAME_TIME_LIMIT: Record<string, { easy: number; medium: number; hard: number }> = {
  reroute: { ...TASK_TIME_S },
  filterSwap: { ...TASK_TIME_S },
  balance: { ...TASK_TIME_S },
  reboot: { ...TASK_TIME_S },
  delivery: { ...TASK_TIME_S },
  dustSweep: { easy: 12, medium: 10, hard: 8 },
  patchCracks: { easy: 35, medium: 32, hard: 30 },
  wireMatch: { easy: 16, medium: 14, hard: 12 },
  tendCrops: { easy: 20, medium: 20, hard: 20 },
  sortSupplies: { easy: 30, medium: 30, hard: 30 },
};
/** Anti-cheat floor: completions faster than this are rejected. Set under
 * the fastest legit play (an easy reboot finishes in ~3 s) so real players
 * never eat a false rejection; sub-second scripts still bounce. */
export const JOB_MIN_MS = 2000;
/** A finished job always pays at least this (see splitReward floor). */
export const MIN_JOB_REWARD = 5;
/** Started-but-unfinished jobs expire (single claim, no hoarding). */
export const JOB_TTL_MS = 15 * 60 * 1000;

/** Event odds per 15-min tick. */
export const TICK_P = {
  storm: 1 / 240,
  flare: 1.5 / 96,
  rocket: 3 / 96,
  outsideRobots: 2 / 96,
  robotBreakdown: 0.005,
} as const;

/** Storm hits. */
export const STORM_POWER_HIT = [25, 45] as const;
export const STORM_SMALL_HIT = [5, 15] as const;
/** Forecast lead time when a storm is scheduled. */
export const FORECAST_LEAD_MS = [6 * 3600e3, 12 * 3600e3] as const;

/** Flare hits. */
export const FLARE_HIT = [5, 10] as const;
export const FLARES_PER_DAY = [0, 3] as const;

/** Rockets and crates. */
export const ROCKETS_PER_DAY = [2, 4] as const;
export const CRATES_PER_ROCKET = 6;
export const CRATE_TTL_MS = 24 * 3600e3;

/** Robots. */
export const ROBOT_COUNT = 6;

/** Recent-visitors window shown in town. */
export const MAX_VISITORS = 20;
export const MAX_EVENTS = 20;

/** Live chat (§10): 120 graphemes max, one emoji = 1. */
export const CHAT_MAX_GRAPHEMES = 120;
/** Rate limits per user: 1 message per 3 s, 10 per 60 s. */
export const CHAT_RL_SHORT_N = 1;
export const CHAT_RL_SHORT_MS = 3000;
export const CHAT_RL_LONG_N = 10;
export const CHAT_RL_LONG_MS = 60000;
/** chat:recent cap + TTL (moderation/reports only, never sent to clients). */
export const CHAT_RECENT_CAP = 100;
export const CHAT_RECENT_TTL_S = 24 * 3600;
/** chat:reports cap. */
export const CHAT_REPORT_CAP = 200;
/** Moderator-list cache TTL (seconds). */
export const CHAT_MOD_CACHE_S = 300;
