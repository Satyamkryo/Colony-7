import {
  BASE_DRAIN_PER_HOUR,
  FAULT_DRAIN_MULT,
  LIFE_EXTRA_DRAIN_CAP,
  LIFE_EXTRA_DRAIN_PER_PLAYER,
  RECOVERY_PER_HOUR,
  ROBOT_DRAIN_CUT,
} from './tuning';
import type { TaskAssignment } from './jobs';

// Shared colony model: types + pure lazy-evaluation math.
// Storage lives server-side (src/server/colony.ts); both sides agree here.

// Systems the colony tracks. Network is shown only, never repairable.
export type SystemId = 'power' | 'oxygen' | 'life' | 'network';
export type Fault = 'none' | 'minor' | 'major' | 'critical';
export type StormSeverity = 'mild' | 'strong' | 'severe';

/** What Redis holds per system; `health` is the last persisted value. */
export interface StoredSystem {
  health: number;
  lastUpdated: number;
  fault: Fault;
  recoveryUntil: number;
}

/** Live value after lazy evaluation. */
export interface LiveSystem extends StoredSystem {
  computed: number;
}

export const SYSTEM_IDS: SystemId[] = ['power', 'oxygen', 'life', 'network'];

export function defaultSystem(now: number): StoredSystem {
  return { health: 100, lastUpdated: now, fault: 'none', recoveryUntil: 0 };
}

/**
 * Lazy evaluation: drain from lastUpdated to now, then regen if a repair
 * recovery window is still open. Extra drain covers life-support crowding;
 * robotCut is the fraction (0–1) shaved off by working robots.
 */
export function computeSystem(
  stored: StoredSystem,
  now: number,
  extraPerHour: number,
  robotCut: number
): LiveSystem {
  const hours = Math.max(0, (now - stored.lastUpdated) / 3600000);
  const mult = stored.fault === 'none' ? 1 : FAULT_DRAIN_MULT[stored.fault];
  let health =
    stored.health -
    (BASE_DRAIN_PER_HOUR * mult + extraPerHour) * (1 - robotCut) * hours;
  if (now < stored.recoveryUntil) {
    health += RECOVERY_PER_HOUR * hours;
  }
  health = Math.max(0, Math.min(100, health));
  return { ...stored, computed: health };
}

export function lifeExtraDrain(activePlayersToday: number): number {
  return Math.min(
    LIFE_EXTRA_DRAIN_CAP,
    activePlayersToday * LIFE_EXTRA_DRAIN_PER_PLAYER
  );
}

/** Working robots assigned to a system cut its drain (cap: no negative). */
export function robotCutFor(workingAssigned: number): number {
  return Math.min(0.9, workingAssigned * ROBOT_DRAIN_CUT);
}

export interface Forecast {
  severity: StormSeverity | null;
  stormAt: number | null;
}

export interface CrewEntry {
  username: string;
  repairs: number;
  day: string;
}

export interface CrewRow {
  username: string;
  repairs: number;
}

/**
 * Normalize a persisted forecast row: Redis stores '' for "no storm"
 * (hSet has no nulls), so '' must read back as null — never as a
 * severity. Without this every fresh colony carries severity '' which
 * is neither null nor a real storm, breaking empty-state copy and
 * firing bogus storm toasts.
 */
export function normalizeForecast(raw: {
  severity?: unknown;
  stormAt?: unknown;
}): Forecast {
  const sev = typeof raw.severity === 'string' && raw.severity ? raw.severity : null;
  const at =
    typeof raw.stormAt === 'number' && Number.isFinite(raw.stormAt)
      ? raw.stormAt
      : typeof raw.stormAt === 'string' && raw.stormAt !== ''
        ? parseInt(raw.stormAt, 10)
        : null;
  return {
    severity: (sev as StormSeverity) ?? null,
    stormAt: typeof at === 'number' && Number.isFinite(at) ? at : null,
  };
}

export interface ColonySnapshot {
  systems: Record<SystemId, LiveSystem>;
  forecast: Forecast;
  robotsWorking: number;
  robotsBroken: number;
  crates: number;
  crew: CrewEntry | null;
  /** Today's top repairers, newest first — the ranked Crew board. */
  crewTop: CrewRow[];
  latestEvent: string | null;
  /** Server timestamp of the last landed rocket (null when none yet). */
  lastRocketAt: number | null;
  now: number;
  solPhase: number;
  /** Server-assigned task per location (Part 2): type + difficulty. */
  tasks: Record<string, TaskAssignment>;
}

export interface VisitorEntry {
  username: string;
  snoovatarUrl: string | null;
  lastLocation: string | null;
}

export interface PlayerProfile {
  username: string;
  snoovatarUrl: string | null;
  credits: number;
  streak: number;
  jobsToday: number;
}

export interface GuestProfile {
  /** Display name (Guest-NNN). The client keeps it stable for the session. */
  name: string;
  /** Colonist suit index (into the client SUITS table). */
  suit: number;
}

export interface InitResponse {
  type: 'colony-init';
  player: PlayerProfile | null;
  /** Present when logged out: guests play but never persist. */
  guest: GuestProfile | null;
  colony: ColonySnapshot;
  /** Newest-first colony events since the player's last visit. */
  report: string[];
  visitors: VisitorEntry[];
}

export interface ColonyResponse {
  type: 'colony';
  colony: ColonySnapshot;
}
