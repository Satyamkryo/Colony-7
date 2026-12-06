// Colony 7 shared Mars clock (shared by client and server).
// Everyone sees the same sky: phase derives from wall-clock time, and the
// server is the source of `now` (step 5). Until then the client passes
// Date.now() — same function, same phases, no rework.

/** Full day–night cycle. */
export const SOL_LENGTH_MS = 2 * 60 * 60 * 1000;
/** Fixed epoch so every client and the server agree on the phase. */
export const EPOCH_MS = Date.UTC(2026, 11, 5, 0, 0, 0);

/** Sol phase in [0, 1): 0 = dawn, 0.25 = midday, 0.5 = dusk, 0.75 = midnight. */
export function solPhase(nowMs: number): number {
  return (((nowMs - EPOCH_MS) / SOL_LENGTH_MS) % 1 + 1) % 1;
}

export type SolPhaseName = 'morning' | 'day' | 'sunset' | 'night';

export function phaseName(phase: number): SolPhaseName {
  if (phase < 0.2) return 'morning';
  if (phase < 0.45) return 'day';
  if (phase < 0.6) return 'sunset';
  return 'night';
}
