// Live-player presence (Step 2): heartbeat in, peers out, fan-out live.
// Guests never broadcast (the route 401s without a login): they are
// invisible and see nobody. Entries older than LIVE_MS are pruned on read,
// so idle players vanish without a leave call and new joiners see everyone
// idle within one heartbeat (3 s).
import { Hono } from 'hono';
import { redis, reddit, realtime } from '@devvit/web/server';
import {
  channelName,
  prunePresence,
  type PresenceWireMessage,
} from '../../shared/chat';

const KEY = 'presence:live';

export const presence = new Hono();

presence.post('/heartbeat', async (c) => {
  const now = Date.now();
  const username = await reddit.getCurrentUsername();
  if (!username) {
    return c.json({ status: 'error', message: 'login required' }, 401);
  }
  const body = (await c.req.json().catch(() => null)) as {
    x?: unknown;
    z?: unknown;
    snoov?: unknown;
  } | null;
  const x = typeof body?.x === 'number' && Number.isFinite(body.x) ? body.x : 0;
  const z = typeof body?.z === 'number' && Number.isFinite(body.z) ? body.z : 0;
  const snoov =
    typeof body?.snoov === 'string' && body.snoov.startsWith('https://')
      ? body.snoov.slice(0, 500)
      : null;
  const msg: PresenceWireMessage = {
    kind: 'presence',
    userId: username,
    username,
    snoov,
    x,
    z,
    t: now,
  };
  await redis.hSet(KEY, { [username]: JSON.stringify(msg) });
  // Best-effort live fan-out; the heartbeat response carries the full
  // peer list anyway, so a dropped broadcast self-heals in 3 s.
  try {
    await realtime.send(channelName(), msg);
  } catch {
    // Offline/local: peers still flow through the response.
  }
  const raw = await redis.hGetAll(KEY);
  return c.json({ status: 'ok', peers: prunePresence(raw, now) });
});
