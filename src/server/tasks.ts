// Server task assignments (Build Plan Part 2): which task each location
// offers right now. Deterministic per (location, slot, completion count)
// so every player sees the same assignment; rerolls on the slot cadence
// (~10 min) and after each completion at that location.
import { redis } from '@devvit/web/server';
import {
  LOCATION_POOLS,
  LOCATION_SYSTEM,
  pickPoolTask,
  type JobType,
  type TaskAssignment,
} from '../shared/jobs';
import type { Fault, SystemId } from '../shared/colony';
import { TASK_REROLL_MS } from '../shared/tuning';

/** Reroll slot: assignments change on this cadence (~10 min). */
export function taskSlot(now: number): number {
  return Math.floor(now / TASK_REROLL_MS);
}

export interface AssignmentInputs {
  faults: Record<SystemId, Fault>;
  robotsBroken: number;
  crates: number;
  now: number;
}

/**
 * Current assignment for one location. Reboot needs a broken bot and
 * delivery needs a crate, otherwise the prompt would offer a task that
 * can't start.
 */
export async function currentAssignment(
  locationId: string,
  inputs: AssignmentInputs
): Promise<TaskAssignment | null> {
  const pool = LOCATION_POOLS[locationId];
  if (!pool) return null;
  const counts = await redis.hGetAll('tasks:count');
  const count = parseInt(counts[locationId] ?? '0', 10) || 0;
  return pickAssignment(pool, locationId, inputs, taskSlot(inputs.now), count);
}

function pickAssignment(
  pool: JobType[],
  locationId: string,
  inputs: AssignmentInputs,
  slot: number,
  count: number
): TaskAssignment | null {
  const exclude: JobType[] = [];
  if (inputs.robotsBroken < 1) exclude.push('reboot');
  if (inputs.crates < 1) exclude.push('delivery');
  const sys = LOCATION_SYSTEM[locationId] ?? null;
  const fault = sys ? (inputs.faults[sys] ?? 'none') : 'none';
  return pickPoolTask(pool, fault, slot, count, locationId, exclude);
}

/** All pooled locations' assignments for the colony snapshot (one Redis read). */
export async function loadAssignments(
  inputs: AssignmentInputs
): Promise<Record<string, TaskAssignment>> {
  const counts = await redis.hGetAll('tasks:count');
  const slot = taskSlot(inputs.now);
  const out: Record<string, TaskAssignment> = {};
  for (const [locationId, pool] of Object.entries(LOCATION_POOLS)) {
    const count = parseInt(counts[locationId] ?? '0', 10) || 0;
    const a = pickAssignment(pool, locationId, inputs, slot, count);
    if (a) out[locationId] = a;
  }
  return out;
}

/** Bump a location's completion count so its task rerolls. */
export async function bumpTaskCount(locationId: string): Promise<void> {
  await redis.hIncrBy('tasks:count', locationId, 1);
}
