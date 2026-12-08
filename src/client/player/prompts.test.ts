// Any-side prompt trigger tests (Part 3). Pure geometry, no DOM.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { pickPromptIndex, type PromptSpot } from './prompts';

const spot = (
  bx: number,
  bz: number,
  footR: number,
  radius = 5,
  farSpots: PromptSpot['farSpots'] = []
): PromptSpot => ({ bx, bz, footR, radius, farSpots });

void describe('pickPromptIndex', () => {
  void it('triggers behind the building, not just at the door', () => {
    const spots = [spot(0, 0, 10)];
    // Door side (east) and back side (west) both in range.
    assert.equal(pickPromptIndex(spots, 13, 0), 0);
    assert.equal(pickPromptIndex(spots, -13, 0), 0);
    // Out of ring on every side.
    assert.equal(pickPromptIndex(spots, 0, 16), -1);
  });
  void it('picks the nearer edge when locations overlap', () => {
    const spots = [spot(0, 0, 10), spot(18, 0, 10)];
    // x=12: edge 2 to the first, -2... second centre 18, edge |12-18|-10 = -4 → second wins.
    assert.equal(pickPromptIndex(spots, 12, 0), 1);
    assert.equal(pickPromptIndex(spots, 4, 0), 0);
  });
  void it('triggers on scatter spots (far park trees)', () => {
    const spots = [spot(0, 0, 0, 4, [{ x: 50, z: 0, r: 0.7 }])];
    assert.equal(pickPromptIndex(spots, 52, 0), 0);
    assert.equal(pickPromptIndex(spots, 25, 0), -1);
  });
  void it('ignores the ring boundary (>= radius is out)', () => {
    const spots = [spot(0, 0, 10, 5)];
    assert.equal(pickPromptIndex(spots, 15, 0), -1);
    assert.equal(pickPromptIndex(spots, 14.9, 0), 0);
  });
});
