// Monday M3: damage visuals driver (permanent game code).
// Polls /api/colony every 15 s and applies the mood-only layer:
// darkness overlay, lawn wilt (life health), haze (worst fault).
// No credits or health logic here — visuals only.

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
          const avg =
            (s.power.computed +
              s.oxygen.computed +
              s.life.computed +
              s.network.computed) /
            400;
          dim.style.opacity = ((1 - avg) * 0.35).toFixed(3);
          const worst = Math.max(
            faultRank(s.power.fault),
            faultRank(s.oxygen.fault),
            faultRank(s.life.fault),
            faultRank(s.network.fault)
          );
          refs.setDamage(1 - s.life.computed / 100, worst / 3);
          onSnap?.(snap, {
            power: s.power.fault,
            oxygen: s.oxygen.fault,
            life: s.life.fault,
            network: s.network.fault,
          });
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
