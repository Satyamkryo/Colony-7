import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeForecast } from './colony';

void describe('normalizeForecast', () => {
  void it('maps empty-string severity to null (fresh Redis row)', () => {
    assert.deepEqual(normalizeForecast({ severity: '', stormAt: '' }), {
      severity: null,
      stormAt: null,
    });
  });
  void it('keeps a real storm untouched', () => {
    assert.deepEqual(
      normalizeForecast({ severity: 'strong', stormAt: 123 }),
      { severity: 'strong', stormAt: 123 }
    );
  });
  void it('maps missing fields to null', () => {
    assert.deepEqual(normalizeForecast({}), { severity: null, stormAt: null });
  });
  void it('drops a non-finite stormAt', () => {
    assert.deepEqual(normalizeForecast({ severity: 'mild', stormAt: NaN }), {
      severity: 'mild',
      stormAt: null,
    });
  });
});
