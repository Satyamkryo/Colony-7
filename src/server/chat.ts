// Live chat server (Build Plan §10): validated send, reports, mod tools.
// The Devvit Redis client has no list/set commands, so the "recent" and
// "report" caps use zsets (trimmed by rank) and the mute set is a hash.
// Realtime fan-out is best-effort: chat/Vela retry once, then log.
import { context, reddit, redis, realtime } from '@devvit/web/server';
import { RegExpMatcher, englishDataset, englishRecommendedTransformers } from 'obscenity';
import {
  CHAT_MAX_GRAPHEMES,
  CHAT_MOD_CACHE_S,
  CHAT_RECENT_CAP,
  CHAT_RECENT_TTL_S,
  CHAT_REPORT_CAP,
  CHAT_RL_LONG_MS,
  CHAT_RL_LONG_N,
  CHAT_RL_SHORT_MS,
  CHAT_RL_SHORT_N,
} from '../shared/tuning';
import {
  channelName,
  countGraphemes,
  isEmojiOnly,
  stripUrls,
  type ChatWireMessage,
  type ModWireMessage,
  type VelaWireMessage,
} from '../shared/chat';

const matcher = new RegExpMatcher({
  ...englishDataset.build(),
  ...englishRecommendedTransformers,
});

export type SendError =
  | { status: 'error'; message: string; retryInMs?: number }
  | { status: 'filtered' };

export interface SendOk {
  status: 'ok';
  message: ChatWireMessage;
}

function msgId(now: number): string {
  return `c7-${now.toString(36)}-${Math.floor(Math.random() * 0xffffff).toString(36)}`;
}

async function hitRateLimit(username: string): Promise<number> {
  // Two windows, atomic increments; first hit arms the TTL.
  const shortKey = `chat:rl:${username}:s`;
  const longKey = `chat:rl:${username}:m`;
  const [shortN, longN] = await Promise.all([
    redis.incrBy(shortKey, 1),
    redis.incrBy(longKey, 1),
  ]);
  await Promise.all([
    shortN === 1 ? redis.expire(shortKey, Math.ceil(CHAT_RL_SHORT_MS / 1000)) : Promise.resolve(),
    longN === 1 ? redis.expire(longKey, Math.ceil(CHAT_RL_LONG_MS / 1000)) : Promise.resolve(),
  ]);
  if (shortN > CHAT_RL_SHORT_N) return CHAT_RL_SHORT_MS;
  if (longN > CHAT_RL_LONG_N) return CHAT_RL_LONG_MS;
  return 0;
}

/** Moderator check, cached 5 min. Small subreddit: full mod listing is cheap. */
export async function isModerator(username: string): Promise<boolean> {
  const key = 'chat:mods';
  try {
    const raw = await redis.get(key);
    if (raw) {
      return (JSON.parse(raw) as string[]).includes(username);
    }
  } catch {
    // Cache miss or corrupt: refetch below.
  }
  const subredditName = context.subredditName;
  if (!subredditName) return false;
  const mods = await reddit.getModerators({ subredditName }).all();
  const names = mods.map((m) => m.username);
  await redis.set(key, JSON.stringify(names));
  await redis.expire(key, CHAT_MOD_CACHE_S);
  return names.includes(username);
}

async function sendRealtimeOnce(
  msg: ChatWireMessage | VelaWireMessage | ModWireMessage
): Promise<boolean> {
  try {
    await realtime.send(channelName(), msg);
    return true;
  } catch {
    return false;
  }
}

async function fanOut(
  msg: ChatWireMessage | VelaWireMessage | ModWireMessage,
  retries: number
): Promise<void> {
  for (let i = 0; i <= retries; i++) {
    if (await sendRealtimeOnce(msg)) return;
  }
  console.error('c7:chat realtime fan-out failed');
}

export async function sendChat(
  username: string,
  snoov: string | null,
  rawText: unknown,
  now: number
): Promise<SendOk | SendError> {
  if (typeof rawText !== 'string') {
    return { status: 'error', message: 'text is required' };
  }
  const clean = stripUrls(rawText.trim());
  if (!clean) return { status: 'error', message: 'message is empty' };
  if (countGraphemes(clean) > CHAT_MAX_GRAPHEMES) {
    return { status: 'error', message: `max ${CHAT_MAX_GRAPHEMES} characters` };
  }
  // Profanity filter: never echo the bad text back.
  if (matcher.hasMatch(clean)) return { status: 'filtered' };
  const muted = await redis.hGet('chat:muted', username);
  if (muted) return { status: 'error', message: 'you are muted' };
  const retryInMs = await hitRateLimit(username);
  if (retryInMs > 0) return { status: 'error', message: 'slow down', retryInMs };

  const message: ChatWireMessage = {
    kind: 'chat',
    id: msgId(now),
    from: username,
    snoov,
    text: clean,
    emojiOnly: isEmojiOnly(clean),
    t: now,
  };
  // Recent list is moderation/reports only — never sent to clients.
  await redis.zAdd('chat:recent', { member: JSON.stringify(message), score: now });
  await redis.zRemRangeByRank('chat:recent', 0, -(CHAT_RECENT_CAP + 1));
  await redis.expire('chat:recent', CHAT_RECENT_TTL_S);
  // Chat is synchronous feedback: retry once so a tap rarely vanishes.
  await fanOut(message, 1);
  return { status: 'ok', message };
}

export async function reportChat(
  reporter: string,
  id: unknown,
  now: number
): Promise<{ status: 'ok' } | { status: 'error'; message: string }> {
  if (typeof id !== 'string' || !id) {
    return { status: 'error', message: 'id is required' };
  }
  const rows = await redis.zRange('chat:recent', 0, -1, { reverse: true, by: 'rank' });
  let original: { from?: string; text?: string } | null = null;
  for (const row of rows) {
    try {
      const m = JSON.parse(row.member) as { id?: string; from?: string; text?: string };
      if (m.id === id) {
        original = m;
        break;
      }
    } catch {
      // Skip malformed entries.
    }
  }
  await redis.zAdd('chat:reports', {
    member: JSON.stringify({
      id,
      reporter,
      from: original?.from ?? null,
      text: original?.text ?? null,
      t: now,
    }),
    score: now,
  });
  await redis.zRemRangeByRank('chat:reports', 0, -(CHAT_REPORT_CAP + 1));
  return { status: 'ok' };
}

export async function deleteChatMessage(
  id: string
): Promise<{ status: 'ok' } | { status: 'error'; message: string }> {
  if (!id) return { status: 'error', message: 'id is required' };
  await fanOut({ kind: 'mod', action: 'delete', id }, 1);
  return { status: 'ok' };
}

export async function muteChatter(username: string): Promise<{ status: 'ok' }> {
  await redis.hSet('chat:muted', { [username]: '1' });
  return { status: 'ok' };
}

export async function clearChat(): Promise<{ status: 'ok' }> {
  await fanOut({ kind: 'mod', action: 'clear' }, 1);
  return { status: 'ok' };
}
