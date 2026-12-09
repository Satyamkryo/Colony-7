// Live chat shared contract (Build Plan §10): one realtime channel, JSON
// messages with "kind". Pure text helpers live here so server and client
// agree; the server re-checks everything (client hints are never trusted
// for limits).

/** One channel for now; the Sessions task can change this without touching the rest. */
export function channelName(): string {
  return 'colony7_chat';
}

export type ChatWireKind = 'chat' | 'presence' | 'leave' | 'vela' | 'mod';

export type ChatWireMessage = {
  kind: 'chat';
  id: string;
  from: string;
  /** Snoovatar URL (may be null → colonist fallback). Display hint only. */
  snoov: string | null;
  text: string;
  /** 1–3 emojis and nothing else → rendered large. */
  emojiOnly: boolean;
  t: number;
};

export type VelaWireMessage = {
  kind: 'vela';
  id: string;
  text: string;
  t: number;
};

/**
 * Live-player presence (Step 2). Broadcast on the colony channel and
 * returned as `peers` from the heartbeat: the sender's own echo is
 * dropped by comparing userId (never the display name).
 */
export type PresenceWireMessage = {
  kind: 'presence';
  userId: string;
  username: string;
  /** Snoovatar URL (may be null → colonist fallback). Display hint only. */
  snoov: string | null;
  x: number;
  z: number;
  /** Velocity m/s at send time (0,0 on the stop packet). */
  vx: number;
  vz: number;
  /** 1 = facing right, -1 = mirrored left (same rule as the local card). */
  facing: 1 | -1;
  t: number;
};

/** Freshness window for a presence fix: older entries are gone. */
export const PRESENCE_LIVE_MS = 8000;

/** Pure prune: keep live presence fixes only. Unit-tested. */
export function prunePresence(
  raw: Record<string, string>,
  now: number
): PresenceWireMessage[] {
  const out: PresenceWireMessage[] = [];
  for (const json of Object.values(raw)) {
    try {
      const p = JSON.parse(json) as PresenceWireMessage;
      if (
        p &&
        p.kind === 'presence' &&
        typeof p.userId === 'string' &&
        typeof p.t === 'number' &&
        now - p.t < PRESENCE_LIVE_MS
      ) {
        out.push(p);
      }
    } catch {
      // Skip malformed entries.
    }
  }
  return out;
}

export type ModWireMessage = {
  kind: 'mod';
  action: 'delete' | 'clear';
  id?: string;
};

export interface ReportPayload {
  id: string;
}

/** Grapheme count (Intl.Segmenter): one emoji = 1, even ZWJ sequences. */
export function countGraphemes(text: string): number {
  const seg = new Intl.Segmenter('en', { granularity: 'grapheme' });
  return [...seg.segment(text)].length;
}

/**
 * Strip URLs/links: http(s)://…, www.…, and bare something.tld(/…).
 * The TLD must be 2+ letters so "v1.5" and "colony.7" survive.
 */
export function stripUrls(text: string): string {
  return text
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/www\.\S+/gi, '')
    .replace(/\b(?:[a-z0-9-]+\.)+[a-z]{2,}(?::\d+)?(?:\/\S*)?/gi, '')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

/**
 * Emoji-only: 1–3 graphemes, every cluster containing a pictograph.
 * Combines (❤️), skin tones (👋🏽) and ZWJ chains (😮‍💨) all count.
 */
export function isEmojiOnly(text: string): boolean {
  const seg = new Intl.Segmenter('en', { granularity: 'grapheme' });
  const clusters = [...seg.segment(text)].map((s) => s.segment);
  if (clusters.length < 1 || clusters.length > 3) return false;
  return clusters.every((c) => /\p{Extended_Pictographic}/u.test(c));
}

/** One-tap quick emotes above the input; each sends immediately. */
export const QUICK_EMOTES = ['👋', '🔧', '🎉', '😮‍💨', '❤️', '😂'] as const;

/** Small picker (~24 common emojis); keyboard emojis work too. */
export const PICKER_EMOJIS = [
  '😀', '😂', '😍', '😮', '😢', '😡',
  '👋', '👍', '👏', '🙏', '💪', '✌️',
  '🔧', '⚡', '🌱', '🚀', '🛸', '🤖',
  '🎉', '❤️', '💔', '⭐', '🔥', '💩',
] as const;
