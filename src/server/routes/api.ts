import { Hono } from 'hono';
import { context, redis, reddit } from '@devvit/web/server';
import type {
  DecrementResponse,
  IncrementResponse,
} from '../../shared/api';
import type { InitResponse, ColonyResponse } from '../../shared/colony';
import {
  effectiveNow,
  loadSnapshot,
  recentVisitors,
  recordVisit,
} from '../colony';

type ErrorResponse = {
  status: 'error';
  message: string;
};

export const api = new Hono();

async function readReport(since: number, limit = 5): Promise<string[]> {
  const rows = await redis.zRange('colony:events', 0, -1, { reverse: true, by: 'rank' });
  const out: string[] = [];
  for (const row of rows) {
    try {
      const e = JSON.parse(row.member) as { t: number; text: string };
      if (e.t > since) out.push(e.text);
    } catch {
      // Skip malformed entries.
    }
    if (out.length >= limit) break;
  }
  return out;
}

api.get('/init', async (c) => {
  const { postId } = context;

  if (!postId) {
    console.error('API Init Error: postId not found in devvit context');
    return c.json<ErrorResponse>(
      {
        status: 'error',
        message: 'postId is required but missing from context',
      },
      400
    );
  }

  try {
    const now = await effectiveNow();
    const [username, colony] = await Promise.all([
      reddit.getCurrentUsername(),
      loadSnapshot(),
    ]);

    if (!username) {
      const visitors = await recentVisitors(null, now);
      return c.json<InitResponse>({
        type: 'colony-init',
        player: null,
        colony,
        report: [],
        visitors,
      });
    }

    let snoovatarUrl: string | null = null;
    try {
      snoovatarUrl = (await reddit.getSnoovatarUrl(username)) ?? null;
    } catch {
      snoovatarUrl = null;
    }
    const visit = await recordVisit(username, snoovatarUrl, now);
    const [report, visitors] = await Promise.all([
      readReport(visit.prevLastSeen),
      recentVisitors(username, now),
    ]);
    return c.json<InitResponse>({
      type: 'colony-init',
      player: {
        username: visit.username,
        snoovatarUrl,
        credits: visit.credits,
        streak: visit.streak,
        jobsToday: visit.jobsToday,
      },
      colony,
      report,
      visitors,
    });
  } catch (error) {
    console.error(`API Init Error for post ${postId}:`, error);
    let errorMessage = 'Unknown error during initialization';
    if (error instanceof Error) {
      errorMessage = `Initialization failed: ${error.message}`;
    }
    return c.json<ErrorResponse>(
      { status: 'error', message: errorMessage },
      400
    );
  }
});

api.get('/colony', async (c) => {
  try {
    const colony = await loadSnapshot();
    return c.json<ColonyResponse>({ type: 'colony', colony });
  } catch (error) {
    console.error('API Colony Error:', error);
    return c.json<ErrorResponse>(
      { status: 'error', message: 'colony snapshot failed' },
      500
    );
  }
});

api.post('/increment', async (c) => {
  const { postId } = context;
  if (!postId) {
    return c.json<ErrorResponse>(
      {
        status: 'error',
        message: 'postId is required',
      },
      400
    );
  }

  const count = await redis.incrBy('count', 1);
  return c.json<IncrementResponse>({
    count,
    postId,
    type: 'increment',
  });
});

api.post('/decrement', async (c) => {
  const { postId } = context;
  if (!postId) {
    return c.json<ErrorResponse>(
      {
        status: 'error',
        message: 'postId is required',
      },
      400
    );
  }

  const count = await redis.incrBy('count', -1);
  return c.json<DecrementResponse>({
    count,
    postId,
    type: 'decrement',
  });
});
