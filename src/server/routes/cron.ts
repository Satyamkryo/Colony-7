import { Hono } from 'hono';
import { redis } from '@devvit/web/server';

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
