import { Hono } from 'hono';
import { reddit } from '@devvit/web/server';
import type { RiskSnoovatarResponse } from '../../shared/api';

export const risk = new Hono();

// RISK TEST 1 (temporary scaffolding, removed after Day-1 tests pass).
// Returns the viewer's username + snoovatar URL (null when none).
risk.get('/snoovatar', async (c) => {
  try {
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
