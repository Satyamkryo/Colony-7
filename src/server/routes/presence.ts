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
const RL_KEY = 'presence:rl';
/** Movers heartbeat at ~6/s (166 ms); anything faster is a bug or a flood. */
const MIN_INTERVAL_MS = 120;

export const presence = new Hono();

presence.post('/heartbeat', async (c) => {
  const now = Date.now();
  const username = await reddit.getCurrentUsername();
  if (!username) {
    return c.json({ status: 'error', message: 'login required' }, 401);
  }
  // Rate-limit fallback: one fix per MIN_INTERVAL_MS per player.
  const last = parseInt((await redis.hGet(RL_KEY, username)) ?? '0', 10) || 0;
  if (now - last < MIN_INTERVAL_MS) {
    return c.json({ status: 'error', message: 'slow down' }, 429);
  }
  await redis.hSet(RL_KEY, { [username]: String(now) });
  const body = (await c.req.json().catch(() => null)) as {
    x?: unknown;
    z?: unknown;
    vx?: unknown;
    vz?: unknown;
    facing?: unknown;
    snoov?: unknown;
  } | null;
  const num = (v: unknown): number =>
    typeof v === 'number' && Number.isFinite(v) ? v : 0;
  const vclamp = (v: number): number => Math.min(12, Math.max(-12, v));
  const snoov =
    typeof body?.snoov === 'string' && body.snoov.startsWith('https://')
      ? body.snoov.slice(0, 500)
      : null;
  const msg: PresenceWireMessage = {
    kind: 'presence',
    userId: username,
    username,
    snoov,
    x: num(body?.x),
    z: num(body?.z),
    vx: vclamp(num(body?.vx)),
    vz: vclamp(num(body?.vz)),
    facing: body?.facing === -1 ? -1 : 1,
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
