import { Hono } from 'hono';
import { redis } from '@devvit/web/server';
import { colonyTick } from '../colony';

export const cron = new Hono();

// RISK TEST 2 (temporary scaffolding, removed after Day-1 tests pass).
// Fires every 5 min per devvit.json scheduler config; bumps a counter so
// the playtester can watch ticks land in Redis.
cron.post('/risk-tick', async (c) => {
  console.log('Risk tick invoked');
  try {
    const input = (await c.req.json().catch(() => null)) as {
      type?: string;
    } | null;
    console.log(`Risk tick payload type: ${input?.type ?? 'none'}`);
    const count = await redis.incrBy('risk:tick', 1);
    await redis.set('risk:tick-last', new Date().toISOString());
    console.log(`Risk tick #${count} fired`);
    return c.json({ status: 'ok' }, 200);
  } catch (error) {
    console.error('Risk tick error:', error);
    return c.json({ status: 'error' }, 500);
  }
});

// COLONY TICK (permanent game code). Every ~15 min: drain systems, roll
// storm schedule/fire, flares, breakdowns, rockets. Keep one stable version
// (no saves) for 5+ min when verifying.
cron.post('/colony-tick', async (c) => {
  try {
    const done = await colonyTick();
    console.log(`Colony tick: ${done.length > 0 ? done.join('; ') : 'quiet'}`);
    return c.json({ status: 'ok', events: done }, 200);
  } catch (error) {
    console.error('Colony tick error:', error);
    return c.json({ status: 'error' }, 500);
  }
});

// Daily reset 00:00 UTC: archive Crew of the Day, clear the board.
cron.post('/daily-reset', async (c) => {
  try {
    const yesterday = new Date(Date.now() - 24 * 3600e3).toISOString().slice(0, 10);
    const key = `lb:day:${yesterday}`;
    const top = await redis.zRange(key, 0, 0, { reverse: true, by: 'rank' });
    const winner = top[0];
    if (winner) {
      await redis.hSet('colony:crew:last', {
        username: winner.member,
        repairs: String(winner.score),
        day: yesterday,
      });
      console.log(`Crew of the Day ${yesterday}: ${winner.member} (${winner.score})`);
    }
    await redis.del(key);
    return c.json({ status: 'ok' }, 200);
  } catch (error) {
    console.error('Daily reset error:', error);
    return c.json({ status: 'error' }, 500);
  }
});
