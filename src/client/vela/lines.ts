// Monday M4: Vela's line sets (Build Plan §9).
// Sassy colony director, original sci-fi lady. Relative time + sol phase
// come from the caller; lines stay short for phone toasts.

import type { Fault, SystemId } from '../../shared/colony';
import type { JobType } from '../../shared/jobs';

const SYS_NAME: Record<SystemId, string> = {
  power: 'the grid',
  oxygen: 'the air',
  life: 'life support',
  network: 'the relays',
};

export function velaGreeting(firstVisit: boolean, reportN: number): string {
  if (firstVisit) {
    return 'New colonist. I\u2019m Vela. I run this dome. Touch a building, tap GO, try not to break anything.';
  }
  if (reportN > 0) {
    return `Back on shift. ${reportN} thing${reportN === 1 ? '' : 's'} happened while you were gone. I kept the dome standing. Mostly.`;
  }
  return 'Back on shift. Quiet dome. Suspiciously quiet.';
}

export function velaJobStart(type: JobType, buildingName: string): string {
  switch (type) {
    case 'reroute':
      return `${buildingName} is flickering. Reroute the grid: follow the numbers, sparky.`;
    case 'filterSwap':
      return 'Filters are choking. Time it right, or breathe dust.';
    case 'balance':
      return 'Life support is drifting. Coax the valves into their bands.';
    case 'reboot':
      return 'A bot bricked itself. Watch the pads, repeat the pattern, try not to teach it bad habits.';
    case 'delivery':
      return 'Crates at the Cargo Bay. Right crate, right system, hold to load.';
    case 'dustSweep':
      return 'Dust everywhere. Wipe it clean.';
    case 'patchCracks':
      return 'Cracks in the wall. Seal them before they spread.';
    case 'wireMatch':
      return 'Wires everywhere. Match every symbol.';
    case 'tendCrops':
      return 'Thirsty crops. Water the brown ones, harvest the glowing ones.';
    case 'sortSupplies':
      return 'Supplies everywhere. Every item in its bin.';
  }
}

export function velaJobDone(stars: number, failed: boolean): string {
  if (failed) {
    return 'That was rough. Shake the dust off. The colony only pays for finished work.';
  }
  if (stars >= 3) return 'Three stars. Don\u2019t let it go to your head.';
  if (stars === 2) return 'Solid work. The colony notices.';
  return 'Done is done. Barely counts, but it counts.';
}

export function velaFault(system: SystemId, fault: Fault): string {
  if (fault === 'none') return `${cap(SYS_NAME[system])} is holding. Enjoy it while it lasts.`;
  if (fault === 'minor') return `${cap(SYS_NAME[system])} is acting up. Minor fault. Go pat it better.`;
  if (fault === 'major') return `Major fault on ${SYS_NAME[system]}. This is the part where you hurry.`;
  return `CRITICAL: ${SYS_NAME[system]} is failing. Drop everything.`;
}

function cap(s: string): string {
  const c = s[0];
  return c !== undefined ? c.toUpperCase() + s.slice(1) : s;
}

export function velaStorm(severity: string): string {
  return `${severity} storm on the scope. Batten the hatches, colonist.`;
}

export function velaCrew(username: string): string {
  return `${username} topped the crew today. I\u2019ll pretend I\u2019m not impressed.`;
}

export function velaHint(kind: 'first-go' | 'board' | 'streak'): string {
  if (kind === 'first-go') {
    return 'Walk into a glowing prompt and tap GO. Power station\u2019s a good first date.';
  }
  if (kind === 'board') {
    return 'That board? My report card for the whole dome. Read it before things blink red.';
  }
  return 'Daily streak, colonist. One job a day keeps the dome, and my respect, alive.';
}
