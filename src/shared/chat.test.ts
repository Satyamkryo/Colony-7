// Pure chat-helper tests (no rendering, no server).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  countGraphemes,
  isEmojiOnly,
  prunePresence,
  stripUrls,
} from './chat';

void describe('prunePresence', () => {
  const fix = (userId: string, t: number): string =>
    JSON.stringify({ kind: 'presence', userId, username: userId, snoov: null, x: 1, z: 2, vx: 0, vz: 0, facing: 1, t });
  void it('keeps live fixes, drops stale and junk', () => {
    const now = 100000;
    const raw = {
      a: fix('a', now - 1000),
      b: fix('b', now - 9000),
      c: 'not json',
      d: JSON.stringify({ kind: 'chat', id: 'x' }),
    };
    const out = prunePresence(raw, now);
    assert.equal(out.length, 1);
    assert.equal(out[0]?.userId, 'a');
  });
});

void describe('countGraphemes', () => {
  void it('counts one emoji as 1, even ZWJ sequences', () => {
    assert.equal(countGraphemes('hello'), 5);
    assert.equal(countGraphemes('👋'), 1);
    assert.equal(countGraphemes('😮‍💨'), 1);
    assert.equal(countGraphemes('❤️'), 1);
    assert.equal(countGraphemes('hi 👋'), 4);
  });
});

void describe('stripUrls', () => {
  void it('removes links but keeps normal words and versions', () => {
    assert.equal(stripUrls('see https://x.com/a hi'), 'see hi');
    assert.equal(stripUrls('go www.foo.com/bar now'), 'go now');
    assert.equal(stripUrls('visit colony.tld/now ok'), 'visit ok');
    assert.equal(stripUrls('power is low'), 'power is low');
    assert.equal(stripUrls('v1.5 is out'), 'v1.5 is out');
  });
});

void describe('isEmojiOnly', () => {
  void it('flags 1–3 emojis and nothing else', () => {
    assert.equal(isEmojiOnly('👋'), true);
    assert.equal(isEmojiOnly('🎉🎉🎉'), true);
    assert.equal(isEmojiOnly('😮‍💨'), true);
    assert.equal(isEmojiOnly('hi 👋'), false);
    assert.equal(isEmojiOnly('🎉🎉🎉🎉'), false);
    assert.equal(isEmojiOnly(''), false);
  });
});
