import { redis } from '@devvit/web/server';
import {
  computeSystem,
  defaultSystem,
  lifeExtraDrain,
  normalizeForecast,
  robotCutFor,
  SYSTEM_IDS,
  type ColonySnapshot,
  type Fault,
  type Forecast,
  type LiveSystem,
  type StoredSystem,
  type StormSeverity,
  type SystemId,
  type VisitorEntry,
} from '../shared/colony';
import { SOL_LENGTH_MS, solPhase } from '../shared/time';
import { loadAssignments } from './tasks';
import {
  CRATES_PER_ROCKET,
  CRATE_TTL_MS,
  FLARE_HIT,
  FORECAST_LEAD_MS,
  MAX_EVENTS,
  MAX_VISITORS,
  RECOVERY_MS,
  ROBOT_COUNT,
  STORM_POWER_HIT,
  STORM_SMALL_HIT,
  TICK_P,
} from '../shared/tuning';

// Server colony engine (permanent game code).
// Lazy evaluation: persisted health + timestamps only; live values computed
// on read. Shared counters move via atomic incr/zadd — never read-modify-write.

const SYS_KEY = (s: SystemId): string => `colony:system:${s}`;
const PLAYER_KEY = (u: string): string => `player:${u}`;
const VISITOR_KEY = (u: string): string => `visitor:${u}`;

function randInt(min: number, max: number): number {
  return min + Math.floor(Math.random() * (max - min + 1));
}

function pick<T>(arr: readonly T[]): T {
  const v = arr[Math.floor(Math.random() * arr.length)];
  if (v === undefined) throw new Error('empty pick');
  return v;
}

export function dayStr(now: number): string {
  return new Date(now).toISOString().slice(0, 10);
}

function parseStored(raw: Record<string, string>, now: number): StoredSystem {
  return {
    health: raw['health'] !== undefined ? parseFloat(raw['health'] ?? '100') : 100,
    lastUpdated: parseInt(raw['lastUpdated'] ?? String(now), 10),
    fault: (raw['fault'] as Fault) ?? 'none',
    recoveryUntil: parseInt(raw['recoveryUntil'] ?? '0', 10),
  };
}

async function loadStored(system: SystemId, now: number): Promise<StoredSystem> {
  const raw = await redis.hGetAll(SYS_KEY(system));
  if (Object.keys(raw).length === 0) return defaultSystem(now);
  return parseStored(raw, now);
}

async function saveStored(
  system: SystemId,
  live: LiveSystem,
  now: number
): Promise<void> {
  await redis.hSet(SYS_KEY(system), {
    health: String(live.computed),
    lastUpdated: String(now),
    fault: live.fault,
    recoveryUntil: String(live.recoveryUntil),
  });
}

export interface RobotState {
  working: boolean;
  system: SystemId | null;
}

export async function loadRobots(): Promise<Record<string, RobotState>> {
  const raw = await redis.hGetAll('colony:robots');
  if (Object.keys(raw).length === 0) {
    const seed: Record<string, RobotState> = {};
    const assignment: SystemId[] = ['power', 'power', 'oxygen', 'oxygen', 'life', 'life'];
    for (let i = 0; i < ROBOT_COUNT; i++) {
      seed[`bot-${i}`] = { working: true, system: assignment[i] ?? null };
    }
    return seed;
  }
  const out: Record<string, RobotState> = {};
  for (const [id, json] of Object.entries(raw)) {
    try {
      out[id] = JSON.parse(json) as RobotState;
    } catch {
      out[id] = { working: true, system: null };
    }
  }
  return out;
}

async function saveRobots(robots: Record<string, RobotState>): Promise<void> {
  const flat: Record<string, string> = {};
  for (const [id, r] of Object.entries(robots)) flat[id] = JSON.stringify(r);
  await redis.hSet('colony:robots', flat);
}

export async function effectiveNow(): Promise<number> {
  const offset = parseInt((await redis.get('colony:clock-offset')) ?? '0', 10);
  return Date.now() + (Number.isFinite(offset) ? offset : 0);
}

async function activePlayersToday(now: number): Promise<number> {
  const n = parseInt((await redis.get(`colony:active:${dayStr(now)}`)) ?? '0', 10);
  return Number.isFinite(n) ? n : 0;
}

export async function loadForecast(): Promise<Forecast> {
  const raw = await redis.hGetAll('colony:forecast');
  // '' means "no storm" in Redis (see normalizeForecast): never leak it
  // into the snapshot as a severity.
  return normalizeForecast({ severity: raw['severity'], stormAt: raw['stormAt'] });
}

async function saveForecast(f: Forecast): Promise<void> {
  await redis.hSet('colony:forecast', {
    severity: f.severity ?? '',
    stormAt: f.stormAt !== null ? String(f.stormAt) : '',
  });
}

async function pruneCrates(now: number): Promise<number> {
  const raw = await redis.hGetAll('colony:crates');
  const dead: string[] = [];
  let live = 0;
  for (const [id, json] of Object.entries(raw)) {
    try {
      const c = JSON.parse(json) as { expiresAt: number };
      if (c.expiresAt <= now) dead.push(id);
      else live++;
    } catch {
      dead.push(id);
    }
  }
  if (dead.length > 0) await redis.hDel('colony:crates', dead);
  return live;
}

export async function addEvent(text: string, now: number): Promise<void> {
  const nonce = Math.floor(Math.random() * 1e9);
  await redis.zAdd('colony:events', {
    member: JSON.stringify({ t: now, text, n: nonce }),
    score: now,
  });
  await redis.zRemRangeByRank('colony:events', 0, -(MAX_EVENTS + 1));
}

/** Full lazy snapshot: compute every system to now. Persists nothing. */
export async function loadSnapshot(): Promise<ColonySnapshot> {
  const now = await effectiveNow();
  const [active, robots, forecast] = await Promise.all([
    activePlayersToday(now),
    loadRobots(),
    loadForecast(),
  ]);
  const lastRocketRaw = await redis.get('colony:last-rocket');
  const lastRocketAt =
    lastRocketRaw !== null && lastRocketRaw !== undefined && lastRocketRaw !== ''
      ? parseInt(lastRocketRaw, 10)
      : null;
  const workingBySystem = new Map<SystemId, number>();
  let working = 0;
  let broken = 0;
  for (const r of Object.values(robots)) {
    if (r.working) {
      working++;
      if (r.system) workingBySystem.set(r.system, (workingBySystem.get(r.system) ?? 0) + 1);
    } else broken++;
  }
  const lifeExtra = lifeExtraDrain(active);

  const systems = {} as Record<SystemId, LiveSystem>;
  for (const id of SYSTEM_IDS) {
    const stored = await loadStored(id, now);
    systems[id] = computeSystem(
      stored,
      now,
      id === 'life' ? lifeExtra : 0,
      robotCutFor(workingBySystem.get(id) ?? 0)
    );
  }
  const crates = await pruneCrates(now);
  const faults = {} as Record<SystemId, Fault>;
  for (const id of SYSTEM_IDS) faults[id] = systems[id]?.fault ?? 'none';
  const tasks = await loadAssignments({ faults, robotsBroken: broken, crates, now });
  const crewRaw = await redis.hGetAll('colony:crew:last');
  const topRows = await redis.zRange(`colony:crew:${dayStr(now)}`, 0, 4, {
    reverse: true,
    by: 'rank',
  });
  const crewTop = topRows.map((r) => ({
    username: r.member,
    repairs: typeof r.score === 'number' ? r.score : 0,
  }));
  const latest = await redis.zRange('colony:events', 0, 0, { reverse: true, by: 'rank' });
  let latestEvent: string | null = null;
  const latestRow = latest[0];
  if (latestRow) {
    try {
      latestEvent = (JSON.parse(latestRow.member) as { text: string }).text;
    } catch {
      latestEvent = null;
    }
  }
  return {
    systems,
    forecast: forecast.stormAt !== null && forecast.stormAt <= now
      ? { severity: null, stormAt: null }
      : forecast,
    robotsWorking: working,
    robotsBroken: broken,
    crates,
    crew:
      crewRaw['username'] !== undefined
        ? {
            username: crewRaw['username'] ?? '?',
            repairs: parseInt(crewRaw['repairs'] ?? '0', 10) || 0,
            day: crewRaw['day'] ?? '',
          }
        : null,
    crewTop,
    latestEvent,
    lastRocketAt:
      typeof lastRocketAt === 'number' && Number.isFinite(lastRocketAt)
        ? lastRocketAt
        : null,
    now,
    solPhase: solPhase(now),
    tasks,
  };
}

export interface VisitResult {
  username: string;
  prevLastSeen: number;
  credits: number;
  streak: number;
  jobsToday: number;
}

/** Record a visit; re-check rule: latest snoovatar URL overwrites stored. */
export async function recordVisit(
  username: string,
  snoovatarUrl: string | null,
  now: number
): Promise<VisitResult> {
  const today = dayStr(now);
  const key = PLAYER_KEY(username);
  const raw = await redis.hGetAll(key);
  const prevLastSeen = parseInt(raw['lastSeen'] ?? '0', 10) || 0;

  let jobsToday = parseInt(raw['jobsToday'] ?? '0', 10) || 0;
  if ((raw['jobsDay'] ?? '') !== today) jobsToday = 0;

  if ((raw['activeDay'] ?? '') !== today) {
    await redis.incrBy(`colony:active:${today}`, 1);
    await redis.expire(`colony:active:${today}`, 3 * 24 * 3600);
  }

  await redis.hSet(key, {
    lastSeen: String(now),
    jobsToday: String(jobsToday),
    jobsDay: today,
    activeDay: today,
    avatarUrl: snoovatarUrl ?? '',
  });
  await redis.zAdd('visitors:recent', { member: username, score: now });
  await redis.hSet(VISITOR_KEY(username), {
    avatarUrl: snoovatarUrl ?? '',
    lastLocation: raw['lastLocation'] ?? '',
  });

  return {
    username,
    prevLastSeen,
    credits: parseInt(raw['credits'] ?? '0', 10) || 0,
    streak: parseInt(raw['streak'] ?? '0', 10) || 0,
    jobsToday,
  };
}

export async function recentVisitors(
  exclude: string | null,
  now: number
): Promise<VisitorEntry[]> {
  const rows = await redis.zRange('visitors:recent', 0, MAX_VISITORS - 1, {
    reverse: true,
    by: 'rank',
  });
  const out: VisitorEntry[] = [];
  for (const r of rows) {
    if (r.member === exclude) continue;
    const v = await redis.hGetAll(VISITOR_KEY(r.member));
    const lastSeen = r.score;
    // Skip visitors gone more than a day; their card would be stale.
    if (now - lastSeen > 24 * 3600e3) continue;
    out.push({
      username: r.member,
      snoovatarUrl: v['avatarUrl'] !== '' ? (v['avatarUrl'] ?? null) : null,
      lastLocation: v['lastLocation'] !== '' ? (v['lastLocation'] ?? null) : null,
    });
    if (out.length >= MAX_VISITORS) break;
  }
  return out;
}

// --- Storms, flares, rockets (shared by scheduler tick + menu actions) ---

function severityFault(sev: StormSeverity): Fault {
  return sev === 'severe' ? 'critical' : sev === 'strong' ? 'major' : 'minor';
}

export async function applyStorm(sev: StormSeverity, now: number): Promise<string> {
  const snap = await loadSnapshot();
  const powerHit = randInt(STORM_POWER_HIT[0], STORM_POWER_HIT[1]);
  const smallHit = randInt(STORM_SMALL_HIT[0], STORM_SMALL_HIT[1]);
  const fault = severityFault(sev);
  const updates: Partial<Record<SystemId, { hit: number; fault: Fault }>> = {
    power: { hit: powerHit, fault },
    oxygen: { hit: smallHit, fault: 'minor' },
    life: { hit: smallHit, fault: 'minor' },
    network: { hit: smallHit, fault: 'minor' },
  };
  for (const id of SYSTEM_IDS) {
    const u = updates[id];
    if (!u) continue;
    const live = snap.systems[id];
    await saveStored(
      id,
      { ...live, computed: Math.max(0, live.computed - u.hit), fault: u.fault, lastUpdated: now },
      now
    );
  }
  await saveForecast({ severity: null, stormAt: null });
  const label = sev === 'mild' ? 'Mild' : sev === 'strong' ? 'Strong' : 'Severe';
  const msg = `${label} solar storm hit. Power −${powerHit}.`;
  await addEvent(msg, now);
  return msg;
}

export async function applyFlare(now: number): Promise<string> {
  const snap = await loadSnapshot();
  const id = pick(['power', 'oxygen', 'life', 'network'] as const);
  const hit = randInt(FLARE_HIT[0], FLARE_HIT[1]);
  const live = snap.systems[id];
  await saveStored(
    id,
    { ...live, computed: Math.max(0, live.computed - hit), fault: 'minor', lastUpdated: now },
    now
  );
  const msg = `Solar flare grazed ${id}. −${hit}.`;
  await addEvent(msg, now);
  return msg;
}

const CRATE_DESTS = ['oxygen', 'power', 'seeds', 'oxygen', 'power', 'seeds'] as const;

export async function landRocket(now: number): Promise<string> {
  const flat: Record<string, string> = {};
  for (let i = 0; i < CRATES_PER_ROCKET; i++) {
    flat[`crate-${now}-${i}`] = JSON.stringify({
      dest: CRATE_DESTS[i % CRATE_DESTS.length],
      expiresAt: now + CRATE_TTL_MS,
    });
  }
  await redis.hSet('colony:crates', flat);
  await redis.set('colony:last-rocket', String(now));
  const msg = `Rocket landed. ${CRATES_PER_ROCKET} crates at the Cargo Bay.`;
  await addEvent(msg, now);
  return msg;
}

/** Live crate count (prunes expired first). Delivery jobs need this > 0. */
export async function crateCount(now: number): Promise<number> {
  return pruneCrates(now);
}

/** Consume one live crate for a delivery. False when the bay is empty. */
export async function takeCrate(now: number): Promise<boolean> {
  const raw = await redis.hGetAll('colony:crates');
  for (const [id, json] of Object.entries(raw)) {
    try {
      const c = JSON.parse(json) as { expiresAt: number };
      if (c.expiresAt > now) {
        await redis.hDel('colony:crates', [id]);
        return true;
      }
    } catch {
      // Malformed rows die in the next prune.
    }
  }
  await pruneCrates(now);
  return false;
}

/**
 * Apply a repair bump and persist it (jobs engine). Returns the persisted
 * health plus the points actually gained (0 when already full) for the
 * result card. clearFault retires the fault; recovery opens the regen window.
 */
export async function repairSystem(
  id: SystemId,
  instant: number,
  now: number,
  opts: { clearFault?: boolean; recovery?: boolean } = {}
): Promise<{ health: number; gained: number }> {
  const snap = await loadSnapshot();
  const live = snap.systems[id];
  const before = Math.max(0, Math.min(100, live.computed));
  const computed = Math.max(0, Math.min(100, live.computed + instant));
  await saveStored(
    id,
    {
      ...live,
      computed,
      fault: opts.clearFault === true ? 'none' : live.fault,
      recoveryUntil:
        opts.recovery === true ? now + RECOVERY_MS : live.recoveryUntil,
      lastUpdated: now,
    },
    now
  );
  return { health: computed, gained: Math.max(0, Math.round(computed - before)) };
}

/** Bring one broken robot back online. False when the fleet is healthy. */
export async function fixOneRobot(): Promise<boolean> {
  const robots = await loadRobots();
  const id = Object.keys(robots).find((k) => robots[k]?.working === false);
  if (!id) return false;
  const r = robots[id];
  robots[id] = { working: true, system: r?.system ?? 'power' };
  await saveRobots(robots);
  return true;
}

function scheduleSeverity(): StormSeverity {
  const r = Math.random();
  return r < 0.5 ? 'mild' : r < 0.85 ? 'strong' : 'severe';
}

/** The ~15 min scheduler tick: rolls events, persists drained systems. */
export async function colonyTick(): Promise<string[]> {
  const now = await effectiveNow();
  const done: string[] = [];
  const snap = await loadSnapshot();
  for (const id of SYSTEM_IDS) {
    await saveStored(id, snap.systems[id], now);
  }

  if (snap.forecast.stormAt !== null && now >= snap.forecast.stormAt) {
    done.push(await applyStorm(snap.forecast.severity ?? 'strong', now));
  } else if (snap.forecast.stormAt === null && Math.random() < TICK_P.storm) {
    const sev = scheduleSeverity();
    const lead = FORECAST_LEAD_MS[0] + Math.random() * (FORECAST_LEAD_MS[1] - FORECAST_LEAD_MS[0]);
    await saveForecast({ severity: sev, stormAt: Math.floor(now + lead) });
    const label = sev === 'mild' ? 'Mild' : sev === 'strong' ? 'Strong' : 'Severe';
    await addEvent(`${label} storm forecast: impact in a few hours.`, now);
    done.push(`forecast ${sev}`);
  }

  if (Math.random() < TICK_P.flare) done.push(await applyFlare(now));
  if (Math.random() < TICK_P.rocket) done.push(await landRocket(now));

  const robots = await loadRobots();
  let broke = 0;
  const ids = Object.keys(robots);
  if (Math.random() < TICK_P.outsideRobots) {
    const n = randInt(1, 2);
    for (let i = 0; i < n; i++) {
      const id = pick(ids);
      const r = robots[id];
      if (r && r.working) {
        r.working = false;
        broke++;
      }
    }
    if (broke > 0) {
      await addEvent(`Rover crew dragged in ${broke} broken bot${broke > 1 ? 's' : ''}.`, now);
      done.push(`${broke} bots brought in`);
    }
  }
  for (const id of ids) {
    const r = robots[id];
    if (r && r.working && Math.random() < TICK_P.robotBreakdown) {
      r.working = false;
      broke++;
    }
  }
  if (broke > 0) {
    await saveRobots(robots);
    await addEvent(`${broke} robot${broke > 1 ? 's' : ''} broke down.`, now);
    done.push(`${broke} breakdowns`);
  }
  return done;
}

/** Moderator demo seeding: faults, crates, broken bots, forecast. No tax in v1. */
export async function seedDemo(now: number): Promise<string> {
  const setup: { id: SystemId; health: number; fault: Fault }[] = [
    { id: 'power', health: 62, fault: 'major' },
    { id: 'oxygen', health: 78, fault: 'minor' },
    { id: 'life', health: 85, fault: 'none' },
    { id: 'network', health: 90, fault: 'none' },
  ];
  for (const s of setup) {
    await redis.hSet(SYS_KEY(s.id), {
      health: String(s.health),
      lastUpdated: String(now),
      fault: s.fault,
      recoveryUntil: '0',
    });
  }
  const robots = await loadRobots();
  robots['bot-0'] = { working: false, system: 'power' };
  robots['bot-3'] = { working: false, system: 'oxygen' };
  await saveRobots(robots);
  await landRocket(now);
  await saveForecast({ severity: 'strong', stormAt: now + 8 * 3600e3 });
  await addEvent('Strong storm forecast: impact in a few hours.', now);
  return 'demo seeded: faults, crates, 2 broken bots, forecast';
}

/** Full reset for the demo post. Clock offset goes too. */
export async function resetColony(now: number): Promise<string> {
  for (const id of SYSTEM_IDS) {
    await redis.hSet(SYS_KEY(id), {
      health: '100',
      lastUpdated: String(now),
      fault: 'none',
      recoveryUntil: '0',
    });
  }
  await saveForecast({ severity: null, stormAt: null });
  await redis.hSet('colony:robots', {});
  const crates = await redis.hGetAll('colony:crates');
  const ids = Object.keys(crates);
  if (ids.length > 0) await redis.hDel('colony:crates', ids);
  await redis.set('colony:clock-offset', '0');
  await redis.zRemRangeByRank('colony:events', 0, -1);
  await addEvent('Colony reset by moderator.', now);
  return 'colony reset to 100/100';
}

/** Jump the shared sky to a phase (demo recording). Returns the offset set. */
export async function jumpToPhase(
  phase: 'morning' | 'day' | 'sunset' | 'night'
): Promise<string> {
  const targets = { morning: 0.1, day: 0.3, sunset: 0.52, night: 0.75 } as const;
  const target = targets[phase];
  const wallPhase = solPhase(Date.now());
  const forward = (((target - wallPhase) % 1) + 1) % 1;
  await redis.set('colony:clock-offset', String(Math.floor(forward * SOL_LENGTH_MS)));
  return `sky jumped to ${phase}`;
}
