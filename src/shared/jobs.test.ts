// Jobs math tests (Build Plan §§5–7). Pure logic only — no Redis.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  assignDifficulty,
  assignTaskType,
  baseReward,
  diminishMult,
  isGuestId,
  isJobType,
  isValidStars,
  jobSystem,
  LOCATION_POOLS,
  nextStreak,
  pickPoolTask,
  splitReward,
  validateCompleteInput,
} from './jobs';
import type { JobType } from './jobs';
import { GAME_TIME_LIMIT, TASK_REWARD } from './tuning';

void describe('reward tables', () => {
  void it('pays easy 10 / medium 20 / hard 35', () => {
    assert.deepEqual(TASK_REWARD, { easy: 10, medium: 20, hard: 35 });
  });
  void it('gives every game a countdown matching its star economy', () => {
    const from = (t: JobType, d: 'easy' | 'medium' | 'hard'): number =>
      GAME_TIME_LIMIT[t]?.[d] ?? NaN;
    assert.ok(from('dustSweep', 'hard') < from('dustSweep', 'easy'));
    for (const t of ['reroute', 'filterSwap', 'balance', 'reboot', 'delivery', 'dustSweep', 'patchCracks', 'wireMatch', 'tendCrops'] as JobType[]) {
      assert.ok(from(t, 'easy') > 0 && from(t, 'hard') > 0, `${t} has limits`);
    }
  });
});

void describe('jobSystem', () => {
  void it('maps repair jobs to their fixed systems', () => {
    assert.equal(jobSystem('reroute'), 'power');
    assert.equal(jobSystem('filterSwap'), 'oxygen');
    assert.equal(jobSystem('balance'), 'life');
  });
  void it('leaves reboot and delivery system-less', () => {
    assert.equal(jobSystem('reboot'), null);
    assert.equal(jobSystem('delivery'), null);
  });
});

void describe('baseReward', () => {
  void it('pays flat by difficulty: easy 10, medium 20, hard 35', () => {
    assert.equal(baseReward('easy'), 10);
    assert.equal(baseReward('medium'), 20);
    assert.equal(baseReward('hard'), 35);
  });
});

void describe('diminishMult', () => {
  void it('pays full for jobs 1–5, half for 6–10, fifth for 11+', () => {
    assert.equal(diminishMult(0), 1);
    assert.equal(diminishMult(4), 1);
    assert.equal(diminishMult(5), 0.5);
    assert.equal(diminishMult(9), 0.5);
    assert.equal(diminishMult(10), 0.2);
    assert.equal(diminishMult(99), 0.2);
  });
});

void describe('splitReward', () => {
  void it('applies stars then diminishing, full payout, no tax', () => {
    // 30 base × 1.5 stars × full = 45 gross = 45 net.
    assert.deepEqual(splitReward(30, 3, 0), { gross: 45, net: 45 });
  });
  void it('halves output on the 6th job of the day', () => {
    // 30 × 1.0 × 0.5 = 15 gross = 15 net.
    assert.deepEqual(splitReward(30, 1, 5), { gross: 15, net: 15 });
  });
  void it('floors fractional credits', () => {
    // 25 × 1.25 = 31.25 → 31 gross = 31 net.
    assert.deepEqual(splitReward(25, 2, 0), { gross: 31, net: 31 });
  });
  void it('never pays a silent 0: floor binds on heavy diminishing', () => {
    // easy 10 × 1 × 0.2 = 2 → floored to the minimum reward.
    assert.deepEqual(splitReward(10, 1, 10), { gross: 5, net: 5 });
    assert.deepEqual(splitReward(2, 1, 99), { gross: 5, net: 5 });
  });
});

void describe('validateCompleteInput', () => {
  void it('accepts real completions', () => {
    assert.equal(validateCompleteInput(3, 5000, 2000), null);
    assert.equal(validateCompleteInput(1, 2000, 2000), null);
    assert.equal(validateCompleteInput(0, 20000, 2000), null);
  });
  void it('rejects bad stars', () => {
    assert.equal(validateCompleteInput(4, 5000, 2000), 'stars must be 0–3');
    assert.equal(validateCompleteInput('3', 5000, 2000), 'stars must be 0–3');
  });
  void it('rejects scripted sub-second completions, not fast players', () => {
    assert.equal(
      validateCompleteInput(3, 1500, 2000),
      'completion too fast to be real'
    );
    assert.equal(validateCompleteInput(3, Number.NaN, 2000), 'completion too fast to be real');
    // A sharp easy reboot lands around 3 s: accepted.
    assert.equal(validateCompleteInput(3, 3200, 2000), null);
  });
});

void describe('assignments', () => {
  const allowed = ['reroute', 'filterSwap', 'balance', 'reboot', 'delivery'] as const;
  void it('is deterministic per location, slot and count', () => {
    const a = assignTaskType('power-station', 7, 0, [...allowed]);
    assert.equal(assignTaskType('power-station', 7, 0, [...allowed]), a);
    const seen = new Set<string>();
    for (let slot = 0; slot < 3; slot++) {
      for (let count = 0; count < 3; count++) {
        for (const loc of ['power-station', 'park-270', 'hab-a']) {
          seen.add(assignTaskType(loc, slot, count, [...allowed]));
        }
      }
    }
    // Same building must not always get the same task: rerolls vary it.
    assert.ok(seen.size > 1);
  });
  void it('pushes difficulty up with the fault', () => {
    assert.equal(assignDifficulty('none', 'park-270', 3, 0), 'easy');
    assert.equal(assignDifficulty('critical', 'power-station', 3, 0), 'hard');
    assert.ok(['easy', 'medium'].includes(assignDifficulty('minor', 'power-station', 3, 0)));
    assert.ok(['medium', 'hard'].includes(assignDifficulty('major', 'power-station', 3, 0)));
  });
});

void describe('pools', () => {
  void it('every pool holds real job types', () => {
    for (const [loc, pool] of Object.entries(LOCATION_POOLS)) {
      assert.ok(pool.length > 0, `${loc} has an empty pool`);
      for (const t of pool) assert.ok(isJobType(t), `${loc} has bogus type ${t}`);
    }
  });
  void it('offers dust sweep where the location table says so', () => {
    for (const loc of ['oxygen-plant', 'park-150', 'hab-a', 'med-bay', 'cafe']) {
      assert.ok(
        (LOCATION_POOLS[loc] ?? []).includes('dustSweep'),
        `${loc} missing dustSweep`
      );
    }
    for (const loc of ['power-station', 'oxygen-plant', 'life-support']) {
      assert.ok(
        (LOCATION_POOLS[loc] ?? []).includes('patchCracks'),
        `${loc} missing patchCracks`
      );
    }
    for (const loc of ['greenhouse', 'greenhouse-fields', 'farm-plots', 'park-150']) {
      assert.ok(
        (LOCATION_POOLS[loc] ?? []).includes('tendCrops'),
        `${loc} missing tendCrops`
      );
    }
    for (const loc of ['cargo-bay', 'storage', 'cafe']) {
      assert.ok(
        (LOCATION_POOLS[loc] ?? []).includes('sortSupplies'),
        `${loc} missing sortSupplies`
      );
    }
    for (const loc of ['power-station', 'repair-shop', 'hab-a', 'med-bay', 'command-tower']) {
      assert.ok(
        (LOCATION_POOLS[loc] ?? []).includes('wireMatch'),
        `${loc} missing wireMatch`
      );
    }
  });
  void it('forces the pool-first job when broken', () => {
    const a = pickPoolTask(['reroute', 'filterSwap'], 'major', 3, 0, 'power-station', []);
    assert.equal(a?.type, 'reroute');
    assert.ok(a?.difficulty === 'medium' || a?.difficulty === 'hard');
  });
  void it('falls through to the pool when the forced job is excluded', () => {
    // Patch-the-cracks cover: the fallback wins over a random pick.
    const a = pickPoolTask(['reboot', 'patchCracks'], 'minor', 3, 0, 'repair-shop', ['reboot']);
    assert.equal(a?.type, 'patchCracks');
    assert.ok(a?.difficulty === 'easy' || a?.difficulty === 'medium');
  });
  void it('returns null when nothing in the pool can run', () => {
    assert.equal(pickPoolTask(['reboot'], 'none', 3, 0, 'repair-shop', ['reboot']), null);
  });
  void it('picks deterministically from the pool when healthy', () => {
    const pool: JobType[] = ['reroute', 'filterSwap', 'balance'];
    const a = pickPoolTask(pool, 'none', 7, 0, 'park-150', []);
    assert.equal(pickPoolTask(pool, 'none', 7, 0, 'park-150', [])?.type, a?.type);
    assert.equal(a?.difficulty, 'easy');
  });
});

void describe('nextStreak', () => {
  void it('keeps streak on repeat completions the same day', () => {
    assert.equal(nextStreak(4, '2026-12-07', '2026-12-07'), 4);
  });
  void it('increments on a consecutive day', () => {
    assert.equal(nextStreak(4, '2026-12-07', '2026-12-08'), 5);
  });
  void it('restarts after a missed day', () => {
    assert.equal(nextStreak(4, '2026-12-05', '2026-12-08'), 1);
  });
  void it('starts at 1 for a first-timer', () => {
    assert.equal(nextStreak(0, '', '2026-12-08'), 1);
  });
});

void describe('guards', () => {
  void it('accepts the five job types and 0–3 stars only', () => {
    assert.equal(isJobType('reroute'), true);
    assert.equal(isJobType('hacking'), false);
    assert.equal(isValidStars(3), true);
    assert.equal(isValidStars(4), false);
  });
  void it('accepts dust sweep as a job type', () => {
    assert.equal(isJobType('dustSweep'), true);
  });
  void it('accepts wire match as a job type', () => {
    assert.equal(isJobType('wireMatch'), true);
  });
  void it('accepts tend crops as a job type', () => {
    assert.equal(isJobType('tendCrops'), true);
  });
  void it('accepts sort supplies as a job type', () => {
    assert.equal(isJobType('sortSupplies'), true);
  });
  void it('accepts guest session tokens, rejects junk and colons', () => {
    assert.equal(isGuestId('gabc123'), true);
    assert.equal(isGuestId('Guest-XYZ-9'), true);
    assert.equal(isGuestId('guest:abc'), false);
    assert.equal(isGuestId(''), false);
    assert.equal(isGuestId('a'.repeat(33)), false);
    assert.equal(isGuestId(null), false);
  });
});
