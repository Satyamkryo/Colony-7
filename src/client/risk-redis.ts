import type {
  RiskJobsResponse,
  RiskRedisResponse,
  RiskStatusResponse,
} from '../shared/api';
import { setRiskSection } from './risk-panel';

// RISK TEST 2 (temporary scaffolding, removed after Day-1 tests pass).
// Appends Redis round-trip + scheduler/menu status lines to the on-screen
// risk panel, refreshing the tick/menu state every 30 s so the phone alone
// is enough to verify.

const SECTION = 'RISK TEST 2: redis/scheduler/menu';

async function fetchStatus(): Promise<string[]> {
  try {
    const res = await fetch('/api/risk/status');
    if (!res.ok) return [`test2 status: HTTP ${res.status}`];
    const data = (await res.json()) as RiskStatusResponse;
    return [
      `test2 tick count: ${data.tick} (last: ${data.tickLast ?? 'never'})`,
      `test2 menu ping: ${data.menuPing ?? 'never'}`,
      ...(await fetchJobs()),
    ];
  } catch (err) {
    return [`test2 status: FAIL — ${err instanceof Error ? err.message : String(err)}`];
  }
}

async function fetchJobs(): Promise<string[]> {
  try {
    const res = await fetch('/api/risk/jobs');
    if (!res.ok) return [`test2 jobs: HTTP ${res.status}`];
    const data = (await res.json()) as RiskJobsResponse;
    if (data.count === 0) return ['test2 jobs: NONE registered'];
    return [
      `test2 jobs: ${data.count} (${data.jobs.map((j) => `${j.name}@${j.cron ?? 'once'}`).join(', ')})`,
    ];
  } catch (err) {
    return [`test2 jobs: FAIL — ${err instanceof Error ? err.message : String(err)}`];
  }
}

export async function runRedisRiskTest(): Promise<void> {
  let roundTrip = 'redis round-trip: pending…';
  const refresh = async (): Promise<void> => {
    setRiskSection(SECTION, [roundTrip, ...(await fetchStatus())]);
  };
  try {
    const res = await fetch('/api/risk/redis');
    if (!res.ok) throw new Error(`server route HTTP ${res.status}`);
    const data = (await res.json()) as RiskRedisResponse;
    roundTrip = `redis round-trip: ${data.match ? 'MATCH' : 'MISMATCH'} in ${data.roundTripMs}ms`;
  } catch (err) {
    setRiskSection(SECTION, [
      `RESULT: FAIL — ${err instanceof Error ? err.message : String(err)}`,
    ]);
    return;
  }
  await refresh();
  setInterval(() => {
    void refresh();
  }, 30_000);
}
