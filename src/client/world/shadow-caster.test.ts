// Shadow-caster handover tests (FIX §5). Pure logic: the brighter light
// casts; the dusk/dawn gap keys hold both near ~0 so the switch is invisible.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { selectShadowCaster } from './sky';

void describe('selectShadowCaster', () => {
  void it('casts with the sun during the day', () => {
    assert.equal(selectShadowCaster(2.7, 0), 'sun');
  });
  void it('casts with the moon at night', () => {
    assert.equal(selectShadowCaster(0, 0.5), 'moon');
  });
  void it('switches inside the dark gap keys, never at full brightness', () => {
    // Dusk gap (sun fading out, moon fading in): the crossing sits < 0.1.
    assert.equal(selectShadowCaster(0.05, 0.08), 'moon');
    assert.equal(selectShadowCaster(0.08, 0.05), 'sun');
  });
  void it('breaks exact ties toward the sun (both ~dark, invisible either way)', () => {
    assert.equal(selectShadowCaster(0, 0), 'sun');
  });
});
