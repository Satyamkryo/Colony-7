// Jobs math tests (Build Plan §§5–7). Pure logic only — no Redis.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  baseCredits,
  diminishMult,
  isJobType,
  isValidStars,
  jobSystem,
  nextStreak,
  splitReward,
  validateCompleteInput,
} from './jobs';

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

void describe('baseCredits', () => {
  void it('scales repairs by fault severity', () => {
    assert.equal(baseCredits('reroute', 'none'), 15);
    assert.equal(baseCredits('reroute', 'minor'), 30);
    assert.equal(baseCredits('reroute', 'major'), 50);
    assert.equal(baseCredits('reroute', 'critical'), 80);
  });
  void it('pays reboot and delivery flat', () => {
    assert.equal(baseCredits('reboot', 'critical'), 25);
    assert.equal(baseCredits('delivery', 'none'), 20);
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
    // 15 × 1 × 0.2 = 3 → floored to the minimum reward.
    assert.deepEqual(splitReward(15, 1, 10), { gross: 5, net: 5 });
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
});
