import { Hono } from 'hono';
import { context, redis, reddit } from '@devvit/web/server';
import {
  SYSTEM_IDS,
  type ColonyResponse,
  type Fault,
  type InitResponse,
  type SystemId,
} from '../../shared/colony';
import {
  effectiveNow,
  loadSnapshot,
  recentVisitors,
  recordVisit,
} from '../colony';
import { completeJob, startJob } from '../jobs';
import { isGuestId } from '../../shared/jobs';
import {
  clearChat,
  deleteChatMessage,
  isModerator,
  muteChatter,
  reportChat,
  sendChat,
} from '../chat';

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
      // Guests play but never persist: random name + colonist suit from
      // the server, kept stable for the session by the client.
      const guest = {
        name: `Guest-${100 + Math.floor(Math.random() * 900)}`,
        suit: Math.floor(Math.random() * 7),
      };
      return c.json<InitResponse>({
        type: 'colony-init',
        player: null,
        guest,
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
      guest: null,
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

api.post('/job/start', async (c) => {
  try {
    const username = await reddit.getCurrentUsername();
    const body = (await c.req.json().catch(() => null)) as {
      locationId?: unknown;
      system?: unknown;
      guestId?: unknown;
    } | null;
    // Guests play with a session token (no userId): the token binds
    // `guest:{id}` and completions persist nothing. The server enforces
    // this — the client merely passes its session token through.
    let owner: string | null = username ?? null;
    if (!owner) {
      if (!isGuestId(body?.guestId)) {
        return c.json<ErrorResponse>(
          { status: 'error', message: 'login required for jobs' },
          401
        );
      }
      owner = `guest:${body.guestId}`;
    }
    const now = await effectiveNow();
    const snap = await loadSnapshot();
    const faults = {} as Record<SystemId, Fault>;
    for (const id of SYSTEM_IDS) faults[id] = snap.systems[id]?.fault ?? 'none';
    const res = await startJob(
      owner,
      body?.locationId,
      body?.system,
      faults,
      snap.robotsBroken,
      snap.crates,
      now
    );
    return c.json(res);
  } catch (error) {
    console.error('API Job Start Error:', error);
    return c.json<ErrorResponse>(
      {
        status: 'error',
        message: error instanceof Error ? error.message : 'job start failed',
      },
      400
    );
  }
});

api.post('/job/complete', async (c) => {
  try {
    const username = await reddit.getCurrentUsername();
    const body = (await c.req.json().catch(() => null)) as {
      jobId?: unknown;
      stars?: unknown;
      durationMs?: unknown;
      guestId?: unknown;
    } | null;
    // Same owner rule as start: logged-in user, or the guest session token
    // the job was issued to. Either way the server re-checks the token.
    let owner: string | null = username ?? null;
    if (!owner) {
      if (!isGuestId(body?.guestId)) {
        return c.json<ErrorResponse>(
          { status: 'error', message: 'login required for jobs' },
          401
        );
      }
      owner = `guest:${body.guestId}`;
    }
    if (typeof body?.jobId !== 'string') {
      return c.json<ErrorResponse>(
        { status: 'error', message: 'jobId is required' },
        400
      );
    }
    const now = await effectiveNow();
    const res = await completeJob(
      owner,
      body.jobId,
      body?.stars,
      body?.durationMs,
      now
    );
    return c.json(res);
  } catch (error) {
    console.error('API Job Complete Error:', error);
    return c.json<ErrorResponse>(
      {
        status: 'error',
        message:
          error instanceof Error ? error.message : 'job complete failed',
      },
      400
    );
  }
});

// Live chat (Build Plan §10). Session-scoped: no history endpoint.
api.post('/chat/send', async (c) => {
  try {
    const username = await reddit.getCurrentUsername();
    if (!username) {
      return c.json<ErrorResponse>(
        { status: 'error', message: 'login required for chat' },
        401
      );
    }
    const body = (await c.req.json().catch(() => null)) as {
      text?: unknown;
      snoov?: unknown;
    } | null;
    const now = await effectiveNow();
    const res = await sendChat(
      username,
      typeof body?.snoov === 'string' && body.snoov ? body.snoov : null,
      body?.text,
      now
    );
    if (res.status === 'ok') return c.json(res);
    if (res.status === 'filtered') {
      return c.json({ reason: 'filtered' }, 400);
    }
    if (res.retryInMs !== undefined) {
      return c.json({ status: 'error', message: res.message, retryInMs: res.retryInMs }, 429);
    }
    const code = res.message === 'you are muted' ? 403 : 400;
    return c.json<ErrorResponse>({ status: 'error', message: res.message }, code);
  } catch (error) {
    console.error('API Chat Send Error:', error);
    return c.json<ErrorResponse>(
      { status: 'error', message: 'chat send failed' },
      500
    );
  }
});

api.post('/chat/report', async (c) => {
  try {
    const username = await reddit.getCurrentUsername();
    if (!username) {
      return c.json<ErrorResponse>(
        { status: 'error', message: 'login required to report' },
        401
      );
    }
    const body = (await c.req.json().catch(() => null)) as {
      id?: unknown;
    } | null;
    const now = await effectiveNow();
    const res = await reportChat(username, body?.id, now);
    if (res.status === 'ok') return c.json(res);
    return c.json<ErrorResponse>(
      { status: 'error', message: res.message },
      400
    );
  } catch (error) {
    console.error('API Chat Report Error:', error);
    return c.json<ErrorResponse>(
      { status: 'error', message: 'chat report failed' },
      500
    );
  }
});

type ModGate = { username: string } | { response: Response };

async function requireMod(c: {
  json: <T extends object>(o: T, s?: number) => Response;
}): Promise<ModGate> {
  const username = await reddit.getCurrentUsername();
  if (!username) {
    return {
      response: c.json<ErrorResponse>(
        { status: 'error', message: 'login required' },
        401
      ),
    };
  }
  if (!(await isModerator(username))) {
    return {
      response: c.json<ErrorResponse>(
        { status: 'error', message: 'moderators only' },
        403
      ),
    };
  }
  return { username };
}

function gateUsername(gate: ModGate): string | null {
  return 'username' in gate ? gate.username : null;
}

function gateResponse(gate: ModGate): Response | null {
  return 'response' in gate ? gate.response : null;
}

api.post('/chat/delete', async (c) => {
  try {
    const gate = await requireMod(c);
    if (!gateUsername(gate)) return gateResponse(gate) as Response;
    const body = (await c.req.json().catch(() => null)) as {
      id?: unknown;
    } | null;
    if (typeof body?.id !== 'string' || !body.id) {
      return c.json<ErrorResponse>(
        { status: 'error', message: 'id is required' },
        400
      );
    }
    return c.json(await deleteChatMessage(body.id));
  } catch (error) {
    console.error('API Chat Delete Error:', error);
    return c.json<ErrorResponse>(
      { status: 'error', message: 'chat delete failed' },
      500
    );
  }
});

api.post('/chat/mute', async (c) => {
  try {
    const gate = await requireMod(c);
    if (!gateUsername(gate)) return gateResponse(gate) as Response;
    const body = (await c.req.json().catch(() => null)) as {
      username?: unknown;
    } | null;
    if (typeof body?.username !== 'string' || !body.username) {
      return c.json<ErrorResponse>(
        { status: 'error', message: 'username is required' },
        400
      );
    }
    return c.json(await muteChatter(body.username));
  } catch (error) {
    console.error('API Chat Mute Error:', error);
    return c.json<ErrorResponse>(
      { status: 'error', message: 'chat mute failed' },
      500
    );
  }
});

api.post('/chat/clear', async (c) => {
  try {
    const gate = await requireMod(c);
    if (!gateUsername(gate)) return gateResponse(gate) as Response;
    return c.json(await clearChat());
  } catch (error) {
    console.error('API Chat Clear Error:', error);
    return c.json<ErrorResponse>(
      { status: 'error', message: 'chat clear failed' },
      500
    );
  }
});

// Lets the client decide whether to show Delete/Mute on long-press.
api.get('/chat/mod', async (c) => {
  try {
    const username = await reddit.getCurrentUsername();
    if (!username) return c.json({ mod: false });
    return c.json({ mod: await isModerator(username) });
  } catch (error) {
    console.error('API Chat Mod Error:', error);
    return c.json({ mod: false });
  }
});
