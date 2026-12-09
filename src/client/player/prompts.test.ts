// Any-side prompt trigger tests (Part 3). Pure geometry, no DOM.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { onRoad, pickPromptIndex, type PromptSpot } from './prompts';

const spot = (
  bx: number,
  bz: number,
  footR: number,
  radius = 2.5,
  farSpots: PromptSpot['farSpots'] = []
): PromptSpot => ({ bx, bz, footR, radius, farSpots });

void describe('pickPromptIndex', () => {
  void it('triggers behind the building, not just at the door', () => {
    const spots = [spot(0, 200, 10)];
    // Door side (east) and back side (west) both in range.
    assert.equal(pickPromptIndex(spots, 12, 200), 0);
    assert.equal(pickPromptIndex(spots, -12, 200), 0);
    // Out of the 2.5 m edge band on every side.
    assert.equal(pickPromptIndex(spots, 0, 216), -1);
  });
  void it('picks the nearer edge when locations overlap', () => {
    const spots = [spot(0, 200, 10), spot(18, 200, 10)];
    // x=12: edge 2 to the first, -4... second centre 18, edge |12-18|-10 = -4 → second wins.
    assert.equal(pickPromptIndex(spots, 12, 200), 1);
    assert.equal(pickPromptIndex(spots, 4, 200), 0);
  });
  void it('triggers on scatter spots (far park trees)', () => {
    const spots = [spot(0, 200, 0, 2.5, [{ x: 50, z: 200, r: 0.7 }])];
    assert.equal(pickPromptIndex(spots, 52, 200), 0);
    assert.equal(pickPromptIndex(spots, 25, 200), -1);
  });
  void it('ignores the edge boundary (>= 2.5 m is out)', () => {
    const spots = [spot(0, 200, 10, 5)];
    assert.equal(pickPromptIndex(spots, 15, 200), -1);
    assert.equal(pickPromptIndex(spots, 12.4, 200), 0);
  });
  void it('never triggers while the player stands on a road', () => {
    // Point (0, 40) sits on the south spoke, 1 m past the footprint edge.
    const spots = [spot(0, 30, 10)];
    assert.equal(pickPromptIndex(spots, 0, 40), -1);
    // Same distance off the road still triggers (inside the footprint).
    assert.equal(pickPromptIndex(spots, 5, 32), 0);
  });
});

void describe('onRoad', () => {
  void it('flags ring roads, spokes, stubs; clears plazas and lawns', () => {
    assert.equal(onRoad(50, 0), true); // inner ring, east
    assert.equal(onRoad(0, 50), true); // inner ring, south
    assert.equal(onRoad(86, 0), true); // outer ring
    assert.equal(onRoad(0, -30), true); // north spoke
    assert.equal(onRoad(6, -30), false); // beside the spoke
    assert.equal(onRoad(10, 30), false); // lawn between spokes
    assert.equal(onRoad(0, 200), false); // deep field
    assert.equal(onRoad(95 * Math.SQRT1_2, -95 * Math.SQRT1_2), true); // airlock stub NE
  });
});
