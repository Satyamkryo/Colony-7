// Colony 7 jobs — shared types + pure reward math (Build Plan §§5–7).
// Server owns storage and validation (src/server/jobs.ts); the client only
// reports finished jobs. Tunables live in ./tuning.

import { DIMINISHING, MIN_JOB_REWARD, STAR_MULT, TASK_REWARD } from './tuning';
import type { Fault, SystemId } from './colony';

export type JobType =
  | 'reroute'
  | 'filterSwap'
  | 'balance'
  | 'reboot'
  | 'delivery';

export const JOB_TYPES: JobType[] = [
  'reroute',
  'filterSwap',
  'balance',
  'reboot',
  'delivery',
];

/** Per-instance task difficulty (Part 2): drives minigame params + reward. */
export type TaskDifficulty = 'easy' | 'medium' | 'hard';

export const TASK_DIFFICULTIES: TaskDifficulty[] = ['easy', 'medium', 'hard'];

export function isTaskDifficulty(d: unknown): d is TaskDifficulty {
  return d === 'easy' || d === 'medium' || d === 'hard';
}

export interface TaskAssignment {
  type: JobType;
  difficulty: TaskDifficulty;
}

/**
 * Every location that can host a task: all buildings except the viewing
 * deck (which keeps its deck cutscene) plus the parks. The server assigns
 * each one a task; the client never picks types.
 */
export const TASK_LOCATION_IDS: string[] = [
  'command-tower',
  'power-station',
  'oxygen-plant',
  'life-support',
  'comms-dishes',
  'repair-shop',
  'cargo-bay',
  'greenhouse',
  'greenhouse-fields',
  'farm-plots',
  'shop',
  'hab-a',
  'hab-b',
  'hab-c',
  'hab-d',
  'hab-e',
  'hab-f',
  'hab-g',
  'cafe',
  'med-bay',
  'storage',
  'landing-pad',
  'park-150',
  'park-210',
  'park-270',
];

/**
 * Repairable system housed at a location, if any: its live fault pushes
 * the assigned difficulty up. Everywhere else is always easy.
 */
export const LOCATION_SYSTEM: Record<string, SystemId | null> = {
  'command-tower': null,
  'power-station': 'power',
  'oxygen-plant': 'oxygen',
  'life-support': 'life',
  'comms-dishes': null,
  'repair-shop': null,
  'cargo-bay': null,
  greenhouse: 'life',
  'greenhouse-fields': null,
  'farm-plots': null,
  shop: null,
  'hab-a': null,
  'hab-b': null,
  'hab-c': null,
  'hab-d': null,
  'hab-e': null,
  'hab-f': null,
  'hab-g': null,
  cafe: null,
  'med-bay': null,
  storage: null,
  'landing-pad': null,
  'park-150': null,
  'park-210': null,
  'park-270': null,
};

/** fnv-1a: deterministic picks from (location, slot, count). */
export function hashStr(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/**
 * Deterministic per (location, slot, completions): every player sees the
 * same assignment. Rerolls when the slot advances (~10 min) or the location
 * completes a task (count++).
 */
export function assignTaskType(
  locationId: string,
  slot: number,
  count: number,
  allowed: JobType[]
): JobType {
  if (allowed.length === 0) return 'reroute';
  return allowed[hashStr(`${locationId}:${slot}:${count}`) % allowed.length] ?? 'reroute';
}

/**
 * Faults push difficulty up: none → easy, minor → easy/medium,
 * major → medium/hard, critical → hard.
 */
export function assignDifficulty(
  fault: Fault,
  locationId: string,
  slot: number,
  count: number
): TaskDifficulty {
  const pick = hashStr(`d:${locationId}:${slot}:${count}`) % 2 === 0;
  switch (fault) {
    case 'critical':
      return 'hard';
    case 'major':
      return pick ? 'medium' : 'hard';
    case 'minor':
      return pick ? 'easy' : 'medium';
    default:
      return 'easy';
  }
}

export function isJobType(t: unknown): t is JobType {
  return (
    t === 'reroute' ||
    t === 'filterSwap' ||
    t === 'balance' ||
    t === 'reboot' ||
    t === 'delivery'
  );
}

/**
 * System a job heals. Reboot heals a robot instead (null); delivery heals
 * the client-chosen system (power/oxygen/life — never network).
 */
export function jobSystem(type: JobType): SystemId | null {
  switch (type) {
    case 'reroute':
      return 'power';
    case 'filterSwap':
      return 'oxygen';
    case 'balance':
      return 'life';
    case 'reboot':
    case 'delivery':
      return null;
  }
}

/** Base credits before stars and diminishing, from task difficulty. */
export function baseReward(difficulty: TaskDifficulty): number {
  return TASK_REWARD[difficulty] ?? TASK_REWARD.easy ?? 10;
}

/** Diminishing band from today's completed-job count (before this job). */
export function diminishMult(jobsToday: number): number {
  const band = jobsToday < 5 ? 0 : jobsToday < 10 ? 1 : 2;
  return DIMINISHING[band] ?? 0.2;
}

export interface SplitReward {
  gross: number;
  net: number;
}

/**
 * Gross → {gross, net} with no cut: the colony pays the diminished amount
 * in full. Stars are 1–3; a 0-star (failed) job never reaches this.
 * Floor: a finished job always pays at least MIN_JOB_REWARD — never a
 * silent 0. (The lowest natural payout is maintenance × 1★ × 0.2 = 3.)
 */
export function splitReward(
  base: number,
  stars: 1 | 2 | 3,
  jobsToday: number
): SplitReward {
  const gross = Math.max(
    MIN_JOB_REWARD,
    Math.floor(base * (STAR_MULT[stars] ?? 1) * diminishMult(jobsToday))
  );
  return { gross, net: gross };
}

export function isValidStars(s: unknown): s is 0 | 1 | 2 | 3 {
  return s === 0 || s === 1 || s === 2 || s === 3;
}

/** Guest session token: 1–32 alphanumerics/dashes (no ':' — that prefix
 * marks server-side guest owners and must never collide with usernames). */
export function isGuestId(g: unknown): g is string {
  return typeof g === 'string' && /^[A-Za-z0-9-]{1,32}$/.test(g);
}

/**
 * Pure validation for /api/job/complete (also used by the server route).
 * Returns the rejection reason, or null when the completion may proceed.
 * The duration floor blocks scripted sub-second completions but must stay
 * under the fastest legit play (an easy reboot finishes in ~3 s).
 */
export function validateCompleteInput(
  stars: unknown,
  durationMs: unknown,
  minMs: number
): string | null {
  if (!isValidStars(stars)) return 'stars must be 0–3';
  if (
    typeof durationMs !== 'number' ||
    !Number.isFinite(durationMs) ||
    durationMs < minMs
  ) {
    return 'completion too fast to be real';
  }
  return null;
}

/**
 * Streak advance on the day's first completion. Days are YYYY-MM-DD UTC:
 * same day keeps, consecutive day +1, anything else restarts at 1.
 */
export function nextStreak(
  prev: number,
  streakDay: string,
  today: string
): number {
  if (streakDay === today) return prev;
  const dayMs = (s: string): number => Date.parse(`${s}T00:00:00Z`);
  if (
    Number.isFinite(dayMs(streakDay)) &&
    dayMs(today) - dayMs(streakDay) === 86400000
  ) {
    return prev + 1;
  }
  return 1;
}

export interface JobStartRequest {
  /** Task location (building or park id). The server assigns the task. */
  locationId: string;
  /** Delivery only: power/oxygen/life. Ignored for other tasks. */
  system?: SystemId;
}

export interface JobStartResponse {
  type: 'job-start';
  jobId: string;
  seed: number;
  /** Server-assigned task: the token binds it, so it can't be farmed. */
  assigned: TaskAssignment;
  system: SystemId | null;
  /** Client must take at least this long; faster completions are rejected. */
  minMs: number;
}

export interface JobCompleteRequest {
  jobId: string;
  stars: number;
  durationMs: number;
}

export interface JobCompleteResponse {
  type: 'job-complete';
  jobId: string;
  /** True when stars hit 0: no credits, no bump, no counts. */
  failed: boolean;
  stars: number;
  gross: number;
  net: number;
  jobsToday: number;
  streak: number;
  /** Persisted system health after the bump (null for reboot). */
  systemHealth: number | null;
  /** False for guests: the reward is hypothetical, nothing was written. */
  saved: boolean;
  /** Authoritative coin balance right after this reward landed. */
  balance: number;
  /** Server timestamp of the balance write: the client ignores any older
   * balance source (polls must never overwrite a newer balance). */
  balanceAt: number;
}
