// Job flow (permanent game code).
// GO → openJob(locationId): start the server-assigned task, play the
// minigame in a modal, complete on the server, show the c7 result card.
// Locations without an assignment get a Vela line instead of a game.

import type { JobCompleteResponse, JobStartResponse } from '../../shared/jobs';
import { diminishMult, LOCATION_TASK_TITLES } from '../../shared/jobs';
import type { JobType, TaskAssignment, TaskDifficulty } from '../../shared/jobs';
import { GAME_TIME_LIMIT, TASK_TIME_S } from '../../shared/tuning';
import type { SystemId } from '../../shared/colony';
import { iconSpan, X_SVG } from '../ui/icons';
import { playMini } from './minigames';

export const JOB_TITLE: Record<JobType, string> = {
  reroute: 'Reroute the grid',
  filterSwap: 'Swap the filters',
  balance: 'Balance life support',
  reboot: 'Reboot the bot',
  delivery: 'Run the delivery',
  dustSweep: 'Dust Sweep',
  patchCracks: 'Seal the Cracks',
  wireMatch: 'Reconnect the Wires',
  tendCrops: 'Tend the Crops',
  sortSupplies: 'Sort Supplies',
};

export const DIFF_LABEL: Record<TaskDifficulty, 'Easy' | 'Medium' | 'Hard'> = {
  easy: 'Easy',
  medium: 'Medium',
  hard: 'Hard',
};

/** Minigame/result title: location wording for universal games. */
export function taskTitle(type: JobType, locationId?: string): string {
  const local = locationId ? LOCATION_TASK_TITLES[locationId]?.[type] : undefined;
  return local ?? JOB_TITLE[type];
}

/** Prompt bubble line for an assigned task: "Reroute · Hard", or the
 * location's wording for universal games ("Clean the hab windows · Hard"). */
export function taskLabel(a: TaskAssignment, locationId?: string): string {
  return `${taskTitle(a.type, locationId)} · ${DIFF_LABEL[a.difficulty]}`;
}

function modal(): {
  root: HTMLElement;
  close: () => void;
  setOnX: (fn: () => void) => void;
} {
  const overlay = document.createElement('div');
  overlay.className = 'c7';
  overlay.style.cssText =
    'position:fixed;inset:0;z-index:50;display:grid;place-items:center;' +
    'background:rgba(12,22,38,0.55);padding:16px;';
  const panel = document.createElement('div');
  panel.className = 'c7 c7-panel c7-scroll c7-scroll--cream';
  panel.style.cssText =
    'width:360px;max-width:94vw;max-height:86vh;overflow:auto;position:relative;';
  // Round ✕ top-right (Part 9): leave the task anytime. The handler is
  // swapped per stage: plain close before start / after the result card,
  // abandon during the minigame. The ✕ lives outside the content div so
  // stage rewrites (root.innerHTML) never remove it.
  const box = { fn: (): void => undefined };
  const x = document.createElement('button');
  x.type = 'button';
  x.className = 'c7 c7-xbtn';
  x.setAttribute('aria-label', 'Close');
  x.innerHTML = X_SVG;
  x.addEventListener('click', () => box.fn());
  const content = document.createElement('div');
  panel.append(x, content);
  overlay.appendChild(panel);
  document.body.appendChild(overlay);
  const close = (): void => overlay.remove();
  box.fn = close;
  return { root: content, close, setOnX: (fn) => { box.fn = fn; } };
}

function velaSay(root: HTMLElement, text: string): void {
  const v = document.createElement('div');
  v.className = 'c7 c7-vela';
  v.style.marginBottom = '12px';
  v.innerHTML =
    `<div class="c7-vela__portrait"><img src="/characters/vela-neutral-128.png" alt="Vela"></div>` +
    `<div class="c7-vela__box"><div class="c7-vela__name">Vela</div>` +
    `<p class="c7-vela__text"></p></div>`;
  const t = v.querySelector('.c7-vela__text');
  if (t) t.textContent = text;
  root.appendChild(v);
}

function starsRow(n: number): string {
  let out = '';
  for (let i = 0; i < 3; i++) {
    out += `<span style="font-size:34px;color:${i < n ? 'var(--sun-400)' : 'var(--cream-300)'}">★</span>`;
  }
  return `<div style="display:flex;justify-content:center;gap:6px;margin:8px 0">${out}</div>`;
}

async function post<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = (await res.json()) as T | { status: string; message: string };
  if (!res.ok) {
    throw new Error(
      (data as { message?: string }).message ?? `request failed: ${path}`
    );
  }
  return data as T;
}

export interface JobsApi {
  openJob: (buildingId: string, buildingName: string) => void;
}

export interface JobOpts {
  onCredits: (net: number, balance: number, balanceAt: number) => void;
  onSystemHealed?: () => void;
  /** Live server assignments (locationId → task), refreshed by the poll. */
  getTasks: () => Record<string, TaskAssignment>;
  /** Guests practice without persisting: start/complete carry a session token. */
  isGuest: () => boolean;
  guestId: () => string | null;
}

/** Shown once per session on the first unsaved guest reward. */
let guestNudged = false;

export function setupJobs(opts: JobOpts): JobsApi {
  const openJob = (buildingId: string, buildingName: string): void => {
    // The task comes from the server assignment, never from the client.
    const assigned = opts.getTasks()[buildingId];
    const { root, close, setOnX } = modal();
    // ✕ and Esc close plainly here (no token exists yet).
    let modalOpen = true;
    let onX: () => void = () => closeModal();
    const closeModal = (): void => {
      if (!modalOpen) return;
      modalOpen = false;
      window.removeEventListener('keydown', onEsc);
      close();
    };
    const onEsc = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onX();
    };
    window.addEventListener('keydown', onEsc);
    setOnX(() => onX());
    if (!assigned) {
      velaSay(root, 'No work order on this spot right now. Check back soon.');
      const b = document.createElement('button');
      b.className = 'c7 c7-btn';
      b.style.width = '100%';
      b.textContent = 'Back to work';
      b.addEventListener('click', closeModal);
      root.appendChild(b);
      return;
    }
    velaSay(
      root,
      assigned.type === 'delivery'
        ? 'Crates are piling up at the Cargo Bay. Pick the right one and haul it over.'
        : `${buildingName} needs hands. ${taskLabel(assigned, buildingId)}. Make it fast, make it clean.`
    );
    const startBtn = document.createElement('button');
    startBtn.className = 'c7 c7-btn';
    startBtn.style.width = '100%';
    startBtn.textContent = `Start: ${taskLabel(assigned, buildingId)}`;
    root.appendChild(startBtn);
    startBtn.addEventListener('click', () => {
      void runJob(root, assigned.type, opts, {
        buildingName,
        locationId: buildingId,
        setOnX: (fn) => { onX = fn; },
        closeModal: () => closeModal(),
        isOpen: () => modalOpen,
      });
    });
  };
  return { openJob };
}

interface RunCtl {
  buildingName: string;
  locationId: string;
  /** Swap what ✕ / Esc / back-gesture does from here on. */
  setOnX: (fn: () => void) => void;
  closeModal: () => void;
  isOpen: () => boolean;
}

async function runJob(
  root: HTMLElement,
  type: JobType,
  opts: JobOpts,
  ctl: RunCtl
): Promise<void> {
  root.innerHTML = '';
  // Delivery picks its destination BEFORE start: the server locks the
  // system when the job is issued.
  let dest: SystemId = 'power';
  if (type === 'delivery') {
    dest = await pickDestination(root, null);
    root.innerHTML = `<p class="c7-muted">Calling it in…</p>`;
  } else {
    root.innerHTML = `<p class="c7-muted">Calling it in…</p>`;
  }
  let start: JobStartResponse;
  try {
    const body: { locationId: string; system?: SystemId; guestId?: string } = { locationId: ctl.locationId };
    if (type === 'delivery') body.system = dest;
    const gid = opts.guestId();
    if (opts.isGuest() && gid) body.guestId = gid;
    start = await post<JobStartResponse>('/api/job/start', body);
  } catch (e) {
    if (!ctl.isOpen()) return;
    root.innerHTML = '';
    velaSay(
      root,
      e instanceof Error ? e.message : 'The work order fell through.'
    );
    const b = document.createElement('button');
    b.className = 'c7 c7-btn';
    b.style.width = '100%';
    b.textContent = 'Back to work';
    b.addEventListener('click', () => ctl.closeModal());
    root.appendChild(b);
    return;
  }

  // Closed while the work order was in flight: never build a game on a
  // detached modal; the stray token simply expires.
  if (!ctl.isOpen()) return;

  // The token binds the server's assignment (type + difficulty): the client
  // plays whatever the location offered, so easy tasks can't be farmed.
  const playType = start.assigned.type;
  const playDiff = start.assigned.difficulty;
  // Destination is final: server locked it at start.
  if (playType === 'delivery' && start.system) dest = start.system;

  root.innerHTML = '';
  // Leaving mid-task (Part 9): ✕, Esc and the back gesture abandon with
  // zero consequences — no POST, no fail, no card. The server token just
  // expires, and a fresh start at the same spot always mints a new one.
  let abandoned = false;
  const session = playMini(playType, root, {
    difficulty: playDiff,
    seed: start.seed,
    dest,
    timeLimit: (GAME_TIME_LIMIT[playType] ?? TASK_TIME_S)[playDiff] ?? TASK_TIME_S[playDiff] ?? 20,
    title: taskTitle(start.assigned.type, ctl.locationId),
  });
  const t0 = performance.now();
  let popped = false;
  const onPop = (): void => {
    popped = true;
    doAbandon();
  };
  const teardownHist = (): void => {
    window.removeEventListener('popstate', onPop);
    if (!popped) {
      try {
        history.back();
      } catch {
        // No history entry (edge case): nothing to consume.
      }
    }
  };
  const doAbandon = (): void => {
    if (!ctl.isOpen()) return;
    abandoned = true;
    session.quit();
    teardownHist();
    ctl.closeModal();
  };
  ctl.setOnX(doAbandon);
  window.addEventListener('popstate', onPop);
  try {
    history.pushState({ c7job: 1 }, '');
  } catch {
    // History unavailable (edge case): ✕ and Esc still work.
  }
  const res = await session.result;
  // Quit (or a quit/finish tie): report nothing, show nothing.
  if (res === null || abandoned || !ctl.isOpen()) return;
  const { stars } = res;
  const durationMs = Math.round(performance.now() - t0);

  // The task finished for real: leaving now just closes (back gesture
  // included) — the reward already landed.
  const finishClose = (): void => {
    teardownHist();
    ctl.closeModal();
  };
  ctl.setOnX(finishClose);

  let done: JobCompleteResponse;
  try {
    const cbody: { jobId: string; stars: number; durationMs: number; guestId?: string } = {
      jobId: start.jobId,
      stars,
      durationMs,
    };
    const gid = opts.guestId();
    if (opts.isGuest() && gid) cbody.guestId = gid;
    done = await post<JobCompleteResponse>('/api/job/complete', cbody);
  } catch (e) {
    if (!ctl.isOpen()) return;
    root.innerHTML = '';
    velaSay(
      root,
      e instanceof Error ? e.message : 'The report got lost in a dust storm.'
    );
    const b = document.createElement('button');
    b.className = 'c7 c7-btn';
    b.style.width = '100%';
    b.textContent = 'Back to work';
    b.addEventListener('click', finishClose);
    root.appendChild(b);
    return;
  }

  if (!done.failed && done.saved) {
    // Authoritative balance from the server: the HUD rolls to it at once.
    // Guests skip this: nothing lands, the card shows what they WOULD have earned.
    opts.onCredits(done.net, done.balance, done.balanceAt);
    opts.onSystemHealed?.();
  }
  showResult(root, finishClose, playType, ctl.buildingName, ctl.locationId, done);
}

function pickDestination(
  root: HTMLElement,
  def: SystemId | null
): Promise<SystemId> {
  return new Promise((resolve) => {
    root.innerHTML =
      `<div class="c7-label" style="margin-bottom:8px">Where to?</div>` +
      `<div style="display:flex;gap:8px"></div>`;
    const row = root.querySelector('div:last-child') as HTMLElement;
    const picks: SystemId[] = ['power', 'oxygen', 'life'];
    // Default first so one tap always works.
    picks.sort((a) => (a === (def ?? 'power') ? -1 : 0));
    for (const s of picks) {
      const b = document.createElement('button');
      b.className = 'c7 c7-btn';
      // Three-up with room to spare: never overflow, never scroll.
      b.style.flex = '1';
      b.style.minWidth = '0';
      b.style.paddingLeft = '8px';
      b.style.paddingRight = '8px';
      b.style.fontSize = '15px';
      b.innerHTML =
        iconSpan(s === 'power' ? 'power' : s === 'oxygen' ? 'oxygen' : 'life', 20) +
        `<span>${s === 'power' ? 'Power' : s === 'oxygen' ? 'Oxygen' : 'Life'}</span>`;
      b.style.display = 'inline-flex';
      b.style.alignItems = 'center';
      b.style.justifyContent = 'center';
      b.style.gap = '6px';
      b.addEventListener('click', () => resolve(s));
      row.appendChild(b);
    }
  });
}

const SYS_NAME: Record<string, string> = {
  power: 'Power grid',
  oxygen: 'Oxygen',
  life: 'Life support',
  network: 'Network',
};

function showResult(
  root: HTMLElement,
  close: () => void,
  type: JobType,
  buildingName: string,
  locationId: string,
  done: JobCompleteResponse
): void {
  // Jobs before this one today set the band that priced this reward.
  const bandMult = done.failed ? 1 : diminishMult(Math.max(0, done.jobsToday - 1));
  // Guests never save: "+N (not saved)" plus the login nudge, once per session.
  const nudge =
    !done.failed && !done.saved && !guestNudged
      ? `<div class="c7-result__row"><span>Nice work! Log in to keep your credits and join the chat.</span><span></span></div>`
      : '';
  if (nudge) guestNudged = true;
  root.innerHTML =
    `<div class="c7 c7-result" style="width:100%">` +
    `<p class="c7-result__head">${done.failed ? 'Blown it' : taskTitle(type, locationId)}</p>` +
    starsRow(done.failed ? 0 : done.stars) +
    `<div class="c7-result__rows">` +
    (done.failed
      ? `<div class="c7-result__row"><span>No reward, try again</span><span class="c7-num">+0</span></div>`
      : !done.saved
        ? `<div class="c7-result__row"><span>${iconSpan('credits', 22)} Earned</span><span class="c7-num">+${done.net} (not saved)</span></div>` +
          nudge
        : `<div class="c7-result__row"><span>${iconSpan('credits', 22)} Earned</span><span class="c7-num">+${done.net}</span></div>` +
        (bandMult < 1
          ? `<div class="c7-result__row"><span>Daily bonus used up</span><span class="c7-num">×${bandMult}</span></div>`
          : '') +
        `<div class="c7-result__row"><span>${iconSpan('streak', 22)} Streak</span><span class="c7-num">${done.streak} day${done.streak === 1 ? '' : 's'}</span></div>` +
        (done.system && done.systemHealth !== null
          ? `<div class="c7-result__row"><span>${iconSpan('repair', 22)} ${SYS_NAME[done.system] ?? done.system}</span><span class="c7-num">+${done.systemGain ?? 0}%</span></div>`
          : `<div class="c7-result__row"><span>${iconSpan('robot', 22)} Bot</span><span class="c7-num">back online</span></div>`) +
        `<div class="c7-result__row"><span>Today</span><span class="c7-num">${done.jobsToday} job${done.jobsToday === 1 ? '' : 's'}</span></div>`) +
    `</div></div>`;
  velaSay(
    root,
    done.failed
      ? 'That was rough. Shake the dust off and go again. The colony only pays for finished work.'
      : done.stars >= 3
        ? 'Three stars. Don\u2019t let it go to your head.'
        : done.stars === 2
          ? 'Solid work. The colony notices.'
          : 'Done is done. Barely counts, but it counts.'
  );
  void buildingName;
  const b = document.createElement('button');
  b.className = 'c7 c7-btn';
  b.style.width = '100%';
  b.textContent = 'Back to work';
  b.addEventListener('click', close);
  root.appendChild(b);
}
