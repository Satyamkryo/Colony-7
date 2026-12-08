// Server jobs engine (permanent game code, Build Plan §§5–7).
// Authoritative: issues jobs, validates completions (owner, expiry, timing),
// applies rewards atomically-ish per key (hIncrBy/zIncrBy/incrBy — never
// read-modify-write shared counters), bumps systems, fixes robots,
// consumes crates, advances streaks, feeds the Crew sorted set.

import { redis } from '@devvit/web/server';
import {
  baseReward,
  isJobType,
  isTaskDifficulty,
  jobSystem,
  LOCATION_POOLS,
  LOCATION_SYSTEM,
  nextStreak,
  splitReward,
  validateCompleteInput,
  type JobCompleteResponse,
  type JobStartResponse,
  type JobType,
  type TaskDifficulty,
} from '../shared/jobs';
import type { Fault, SystemId } from '../shared/colony';
import {
  DELIVERY_BONUS,
  JOB_MIN_MS,
  JOB_TTL_MS,
  TASK_HEAL,
} from '../shared/tuning';
import {
  dayStr,
  fixOneRobot,
  repairSystem,
  takeCrate,
} from './colony';
import { bumpTaskCount, currentAssignment } from './tasks';

const JOB_KEY = (jobId: string): string => `job:${jobId}`;
const CREW_KEY = (day: string): string => `colony:crew:${day}`;
const PLAYER_KEY = (u: string): string => `player:${u}`;

const DELIVERY_SYSTEMS: SystemId[] = ['power', 'oxygen', 'life'];

function randId(now: number): string {
  return `${now.toString(36)}${Math.floor(Math.random() * 0xffffff).toString(36)}`;
}

interface StoredJob {
  userId: string;
  locationId: string;
  type: JobType;
  system: SystemId | '';
  difficulty: TaskDifficulty;
  startedAt: number;
}

async function readJob(jobId: string): Promise<StoredJob | null> {
  const raw = await redis.hGetAll(JOB_KEY(jobId));
  if (Object.keys(raw).length === 0) return null;
  if (!isJobType(raw['type'])) return null;
  if (!isTaskDifficulty(raw['difficulty'])) return null;
  return {
    userId: raw['userId'] ?? '',
    locationId: raw['locationId'] ?? '',
    type: raw['type'],
    system: (raw['system'] ?? '') as SystemId | '',
    difficulty: raw['difficulty'],
    startedAt: parseInt(raw['startedAt'] ?? '0', 10) || 0,
  };
}

/** Issue a job for a location. The task comes from the server assignment —
 * the client only names the location (plus delivery destination). Throws on
 * unknown locations, missing prerequisites. */
export async function startJob(
  username: string,
  locationId: unknown,
  system: unknown,
  faults: Record<SystemId, Fault>,
  robotsBroken: number,
  crates: number,
  now: number
): Promise<JobStartResponse> {
  if (typeof locationId !== 'string' || !LOCATION_POOLS[locationId]) {
    throw new Error('unknown task location');
  }
  const assigned = await currentAssignment(locationId, {
    faults,
    robotsBroken,
    crates,
    now,
  });
  if (!assigned) throw new Error('no task here right now');
  const type = assigned.type;
  // Healing follows the location first (dust on the power station helps
  // power), falling back to the type's fixed system. Reboot/delivery keep
  // their own branches.
  let sys: SystemId | null = LOCATION_SYSTEM[locationId] ?? jobSystem(type);
  if (type === 'delivery') {
    if (
      system !== 'power' &&
      system !== 'oxygen' &&
      system !== 'life'
    ) {
      throw new Error('delivery needs a power/oxygen/life target');
    }
    sys = system;
    if (crates < 1) throw new Error('no crates at the Cargo Bay');
  }
  if (type === 'reboot') {
    if (robotsBroken < 1) throw new Error('no broken robots to reboot');
  }

  const jobId = randId(now);
  await redis.hSet(JOB_KEY(jobId), {
    userId: username,
    locationId,
    type,
    system: sys ?? '',
    difficulty: assigned.difficulty,
    startedAt: String(now),
  });
  await redis.expire(JOB_KEY(jobId), Math.ceil(JOB_TTL_MS / 1000));
  return {
    type: 'job-start',
    jobId,
    seed: Math.floor(Math.random() * 0xffffffff),
    assigned,
    system: sys,
    minMs: JOB_MIN_MS,
  };
}

const FAILED_BASE = {
  type: 'job-complete',
  failed: true,
  stars: 0,
  gross: 0,
  net: 0,
  jobsToday: 0,
  streak: 0,
  systemHealth: null,
  system: null,
  systemGain: null,
  saved: true,
} as const;

/** Server-side owner key. Guests have no userId: their token binds
 * `guest:{sessionToken}`, and completions never persist anything. */
export function isGuestOwner(owner: string): boolean {
  return owner.startsWith('guest:');
}

/** Complete a job. Throws on unknown/foreign/expired jobs and bad timing. */
export async function completeJob(
  username: string,
  jobId: string,
  stars: unknown,
  durationMs: unknown,
  now: number
): Promise<JobCompleteResponse> {
  const job = await readJob(jobId);
  if (!job) {
    console.log(`c7:job user=${username} job=${jobId} rejected=unknown-or-expired`);
    throw new Error('unknown or expired job');
  }
  if (job.userId !== username) {
    console.log(`c7:job user=${username} job=${jobId} rejected=foreign-owner`);
    throw new Error('job belongs to someone else');
  }
  const invalid = validateCompleteInput(stars, durationMs, JOB_MIN_MS);
  if (invalid) {
    console.log(`c7:job user=${username} job=${jobId} rejected=${invalid}`);
    throw new Error(invalid);
  }
  const today = dayStr(now);
  const guest = isGuestOwner(job.userId);

  // 0 stars = failed run: consume the job, pay and count nothing.
  if (stars === 0) {
    await redis.del(JOB_KEY(jobId));
    if (guest) {
      console.log(`c7:job guest=${job.userId} job=${jobId} failed stars=0 saved=false`);
      return { ...FAILED_BASE, jobId, saved: false, balance: 0, balanceAt: now };
    }
    const pkey = PLAYER_KEY(username);
    const praw = await redis.hGetAll(pkey);
    const balance = parseInt(praw['credits'] ?? '0', 10) || 0;
    console.log(`c7:job user=${username} job=${jobId} failed stars=0 balance=${balance}`);
    return { ...FAILED_BASE, jobId, balance, balanceAt: now };
  }

  // Guests practice for real but persist nothing: no credits, no streak,
  // no crew, no heals, no reroll. The card shows what they WOULD have earned.
  if (guest) {
    const { gross, net } = splitReward(
      baseReward(job.difficulty),
      stars as 1 | 2 | 3,
      0
    );
    console.log(
      `c7:job guest=${job.userId} job=${jobId} loc=${job.locationId} type=${job.type} ` +
        `diff=${job.difficulty} stars=${stars} gross=${gross} net=${net} saved=false`
    );
    await redis.del(JOB_KEY(jobId));
    return {
      type: 'job-complete',
      jobId,
      failed: false,
      stars: stars as number,
      gross,
      net,
      jobsToday: 0,
      streak: 0,
      systemHealth: null,
      system: null,
      systemGain: null,
      saved: false,
      balance: 0,
      balanceAt: now,
    };
  }

  // Day rollover mirrors recordVisit: a new day starts counts at zero.
  const pkey = PLAYER_KEY(username);
  const praw = await redis.hGetAll(pkey);
  let jobsBefore: number;
  if ((praw['jobsDay'] ?? '') !== today) {
    jobsBefore = 0;
  } else {
    jobsBefore = parseInt(praw['jobsToday'] ?? '0', 10) || 0;
  }

  const base = baseReward(job.difficulty);
  const { gross, net } = splitReward(base, stars as 1 | 2 | 3, jobsBefore);
  const streak = nextStreak(
    parseInt(praw['streak'] ?? '0', 10) || 0,
    praw['streakDay'] ?? '',
    today
  );

  const sys: SystemId | null =
    job.system !== '' && DELIVERY_SYSTEMS.includes(job.system as SystemId)
      ? (job.system as SystemId)
      : jobSystem(job.type);

  // Single claim first; the TTL is a backstop.
  await redis.del(JOB_KEY(jobId));

  // Atomic increments: concurrent completions can never eat each other.
  // (The old read-modify-write hSet could silently drop one reward.)
  const [balance, jobsToday] = await Promise.all([
    redis.hIncrBy(pkey, 'credits', net),
    (praw['jobsDay'] ?? '') !== today
      ? redis.hSet(pkey, { jobsToday: '1' }).then(() => 1)
      : redis.hIncrBy(pkey, 'jobsToday', 1),
  ]);
  await redis.hSet(pkey, {
    jobsDay: today,
    streak: String(streak),
    streakDay: today,
    lastSeen: String(now),
  });
  console.log(
    `c7:job user=${username} job=${jobId} loc=${job.locationId} type=${job.type} ` +
      `diff=${job.difficulty} stars=${stars} gross=${gross} net=${net} balance=${balance} jobsToday=${jobsToday}`
  );
  // This location rerolls its task now (count++ changes the assignment).
  await bumpTaskCount(job.locationId);
  // Every counted repair feeds Crew of the Day (archived at 00:00 UTC).
  const crewKey = CREW_KEY(today);
  await redis.zIncrBy(crewKey, username, 1);
  await redis.expire(crewKey, 3 * 24 * 3600);

  let systemHealth: number | null = null;
  let systemGain: number | null = null;
  if (job.type === 'reboot') {
    await fixOneRobot();
  } else if (job.type === 'delivery' && sys) {
    await takeCrate(now);
    const healed = await repairSystem(sys, DELIVERY_BONUS, now);
    systemHealth = healed.health;
    systemGain = healed.gained;
  } else if (sys) {
    // Healing scales with task difficulty (easy tasks only exist where
    // there is no fault, so clearFault is a harmless no-op for them).
    const instant = TASK_HEAL[job.difficulty];
    const healed = await repairSystem(sys, instant, now, {
      clearFault: true,
      recovery: true,
    });
    systemHealth = healed.health;
    systemGain = healed.gained;
  }
  return {
    type: 'job-complete',
    jobId,
    failed: false,
    stars: stars as number,
    gross,
    net,
    jobsToday,
    streak,
    systemHealth,
    system: sys,
    systemGain,
    saved: true,
    balance,
    balanceAt: now,
  };
}
