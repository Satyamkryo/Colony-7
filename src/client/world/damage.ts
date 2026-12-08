// Monday M3: damage visuals driver (permanent game code).
// Polls /api/colony every 15 s and applies the mood-only layer. Keyed off
// FAULTS, never raw stats: a fresh or zero-data colony reads fully healthy
// (no dim, green lawns, normal fog) no matter what the numbers say.
// Caps: dim 20%, lawn wilt 50% toward brown. Changes fade in via
// tickDamage (~2 s); the overlay div fades via CSS transition.

import type { ColonySnapshot, Fault, SystemId } from '../../shared/colony';
import type { WorldRefs } from './scene';

function faultRank(f: Fault): number {
  return f === 'none' ? 0 : f === 'minor' ? 1 : f === 'major' ? 2 : 3;
}

export function setupDamage(
  refs: WorldRefs,
  onSnap?: (
    snap: ColonySnapshot,
    faults: Record<SystemId, Fault>
  ) => void
): { dispose: () => void } {
  const dim = document.createElement('div');
  dim.style.cssText =
    'position:fixed;inset:0;z-index:5;pointer-events:none;' +
    'background:#000;opacity:0;transition:opacity 2s;';
  document.body.appendChild(dim);
  let stopped = false;
  const poll = async (): Promise<void> => {
    try {
      const res = await fetch('/api/colony');
      if (res.ok) {
        const data = (await res.json()) as {
          type: string;
          colony?: ColonySnapshot;
        };
        const snap =
          data.type === 'colony' ? (data.colony ?? null) : null;
        if (snap) {
          const s = snap.systems;
          const faults = {
            power: s.power.fault,
            oxygen: s.oxygen.fault,
            life: s.life.fault,
            network: s.network.fault,
          };
          const worst = Math.max(
            faultRank(faults.power),
            faultRank(faults.oxygen),
            faultRank(faults.life),
            faultRank(faults.network)
          );
          dim.style.opacity = ((worst / 3) * 0.2).toFixed(3);
          refs.setDamage((faultRank(faults.life) / 3) * 0.5, worst / 3);
          onSnap?.(snap, faults);
        }
      }
    } catch {
      // Offline mode: hold the last look.
    }
    if (!stopped) setTimeout(() => void poll(), 15000);
  };
  void poll();
  return {
    dispose: () => {
      stopped = true;
      dim.remove();
    },
  };
}
