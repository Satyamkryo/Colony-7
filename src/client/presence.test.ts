import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { sampleRemote, type PresenceFix } from './presence';

const fix = (x: number, t: number, vx = 0): PresenceFix => ({ x, z: 0, t, vx, vz: 0 });

void describe('sampleRemote', () => {
  void it('interpolates between the last two snapshots', () => {
    const s = sampleRemote(fix(0, 1000), fix(10, 2000), 1500);
    assert.equal(s.x, 5);
    assert.equal(s.speed, 10);
  });
  void it('holds the first fix before its time', () => {
    const s = sampleRemote(fix(4, 1000), fix(10, 2000), 500);
    assert.equal(s.x, 4);
  });
  void it('extrapolates on velocity for 300 ms past the newest fix', () => {
    const s = sampleRemote(fix(0, 1000), fix(10, 2000, 2), 2200);
    assert.ok(Math.abs(s.x - 10.4) < 1e-9);
    assert.equal(s.speed, 2);
  });
  void it('eases toward a stop after 300 ms without new snapshots', () => {
    const s = sampleRemote(fix(0, 1000), fix(10, 2000, 2), 3000);
    assert.ok(s.x > 10.6 && s.x < 11, `x=${s.x}`);
    assert.ok(s.speed < 2 && s.speed > 0, `speed=${s.speed}`);
  });
  void it('uses the newest fix when the previous is missing or stale', () => {
    const s = sampleRemote(null, fix(7, 2000, 1), 1900);
    assert.equal(s.x, 7);
  });
});
