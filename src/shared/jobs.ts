// Colony 7 jobs — shared types + pure reward math (Build Plan §§5–7).
// Server owns storage and validation (src/server/jobs.ts); the client only
// reports finished jobs. Tunables live in ./tuning.

import { CREDITS, DIMINISHING, MIN_JOB_REWARD, STAR_MULT } from './tuning';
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

/** Base credits before stars and diminishing, from the target's fault. */
export function baseCredits(type: JobType, fault: Fault): number {
  switch (type) {
    case 'reboot':
      return CREDITS.reboot;
    case 'delivery':
      return CREDITS.delivery;
    case 'reroute':
    case 'filterSwap':
    case 'balance':
      if (fault === 'critical') return CREDITS.repairCritical;
      if (fault === 'major') return CREDITS.repairMajor;
      if (fault === 'minor') return CREDITS.repairMinor;
      return CREDITS.maintenance;
  }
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
  type: JobType;
  /** Delivery only: power/oxygen/life. Repair jobs use their fixed system. */
  system?: SystemId;
}

export interface JobStartResponse {
  type: 'job-start';
  jobId: string;
  seed: number;
  difficulty: Fault;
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
  /** Authoritative coin balance right after this reward landed. */
  balance: number;
  /** Server timestamp of the balance write: the client ignores any older
   * balance source (polls must never overwrite a newer balance). */
  balanceAt: number;
}
