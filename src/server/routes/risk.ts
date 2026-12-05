import { Hono } from 'hono';
import { redis, reddit } from '@devvit/web/server';
import type {
  RiskRedisResponse,
  RiskSnoovatarResponse,
  RiskStatusResponse,
} from '../../shared/api';

export const risk = new Hono();

// RISK TEST 2 (temporary scaffolding, removed after Day-1 tests pass).
// Redis round-trip: writes a timestamped key, reads it back, reports ms.
risk.get('/redis', async (c) => {
  const started = Date.now();
  try {
    const value = `risk-ping-${Date.now()}`;
    await redis.set('risk:redis', value);
    const read = await redis.get('risk:redis');
    return c.json<RiskRedisResponse>({
      type: 'risk-redis',
      wrote: value,
      read: read ?? null,
      match: read === value,
      roundTripMs: Date.now() - started,
    });
  } catch (error) {
    console.error('Risk redis error:', error);
    return c.json(
      {
        status: 'error',
        message: error instanceof Error ? error.message : 'unknown error',
      },
      500
    );
  }
});
// RISK TEST 1 (temporary scaffolding, removed after Day-1 tests pass).
// Returns the viewer's username + snoovatar URL (null when none).
risk.get('/snoovatar', async (c) => {  try {
    const username = await reddit.getCurrentUsername();
    if (!username) {
      return c.json<RiskSnoovatarResponse>({
        type: 'risk-snoovatar',
        username: null,
        snoovatarUrl: null,
      });
    }
    const url = await reddit.getSnoovatarUrl(username);
    return c.json<RiskSnoovatarResponse>({
      type: 'risk-snoovatar',
      username,
      snoovatarUrl: url ?? null,
    });
  } catch (error) {
    console.error('Risk snoovatar error:', error);
    return c.json(
      {
        status: 'error',
        message: error instanceof Error ? error.message : 'unknown error',
      },
      500
    );
  }
});

// RISK TEST 2 (temporary scaffolding, removed after Day-1 tests pass).
// Status readout for the on-screen panel: scheduler tick count + last
// tick time + last menu-ping time (all null until each has fired once).
risk.get('/status', async (c) => {
  try {
    const [tick, tickLast, menuPing] = await Promise.all([
      redis.get('risk:tick'),
      redis.get('risk:tick-last'),
      redis.get('risk:menu-ping'),
    ]);
    return c.json<RiskStatusResponse>({
      type: 'risk-status',
      tick: tick ? parseInt(tick, 10) : 0,
      tickLast: tickLast ?? null,
      menuPing: menuPing ?? null,
    });
  } catch (error) {
    console.error('Risk status error:', error);
    return c.json(
      {
        status: 'error',
        message: error instanceof Error ? error.message : 'unknown error',
      },
      500
    );
  }
});
