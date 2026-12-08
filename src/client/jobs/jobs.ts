// Job flow (permanent game code).
// GO → openJob(locationId): start the server-assigned task, play the
// minigame in a modal, complete on the server, show the c7 result card.
// Locations without an assignment get a Vela line instead of a game.

import type { JobCompleteResponse, JobStartResponse } from '../../shared/jobs';
import { diminishMult } from '../../shared/jobs';
import type { JobType, TaskAssignment, TaskDifficulty } from '../../shared/jobs';
import { TASK_TIME_S } from '../../shared/tuning';
import type { SystemId } from '../../shared/colony';
import { iconSpan } from '../ui/icons';
import { playMini } from './minigames';

export const JOB_TITLE: Record<JobType, string> = {
  reroute: 'Reroute the grid',
  filterSwap: 'Swap the filters',
  balance: 'Balance life support',
  reboot: 'Reboot the bot',
  delivery: 'Run the delivery',
};

export const DIFF_LABEL: Record<TaskDifficulty, string> = {
  easy: 'Easy',
  medium: 'Medium',
  hard: 'Hard',
};

/** Prompt bubble line for an assigned task: "Reroute · Hard". */
export function taskLabel(a: TaskAssignment): string {
  return `${JOB_TITLE[a.type]} · ${DIFF_LABEL[a.difficulty]}`;
}

function modal(): { root: HTMLElement; close: () => void } {
  const overlay = document.createElement('div');
  overlay.className = 'c7';
  overlay.style.cssText =
    'position:fixed;inset:0;z-index:50;display:grid;place-items:center;' +
    'background:rgba(12,22,38,0.55);padding:16px;';
  const panel = document.createElement('div');
  panel.className = 'c7 c7-panel c7-scroll c7-scroll--cream';
  panel.style.cssText = 'width:360px;max-width:94vw;max-height:86vh;overflow:auto;';
  overlay.appendChild(panel);
  document.body.appendChild(overlay);
  return { root: panel, close: () => overlay.remove() };
}

function velaSay(root: HTMLElement, text: string): void {
  const v = document.createElement('div');
  v.className = 'c7 c7-vela';
  v.style.marginBottom = '12px';
  v.innerHTML =
    `<div class="c7-vela__portrait" style="display:grid;place-items:center;` +
    `font-size:44px;font-weight:800;background:var(--mars-sky)">V</div>` +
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
  sfx?: (n: 'tap' | 'good' | 'bad') => void;
  onDeck?: () => void;
  /** Live server assignments (locationId → task), refreshed by the poll. */
  getTasks: () => Record<string, TaskAssignment>;
}

export function setupJobs(opts: JobOpts): JobsApi {
  const openJob = (buildingId: string, buildingName: string): void => {
    opts.sfx?.('tap');
    if (buildingId === 'viewing-deck') {
      opts.onDeck?.();
      return;
    }
    // The task comes from the server assignment, never from the client.
    const assigned = opts.getTasks()[buildingId];
    if (!assigned) {
      const { root, close } = modal();
      velaSay(root, 'No work order on this spot right now. Check back soon.');
      const b = document.createElement('button');
      b.className = 'c7 c7-btn';
      b.style.width = '100%';
      b.textContent = 'Back to work';
      b.addEventListener('click', close);
      root.appendChild(b);
      return;
    }
    const { root, close } = modal();
    velaSay(
      root,
      assigned.type === 'delivery'
        ? 'Crates are piling up at the Cargo Bay. Pick the right one and haul it over.'
        : `${buildingName} needs hands. ${taskLabel(assigned)} — make it fast, make it clean.`
    );
    const startBtn = document.createElement('button');
    startBtn.className = 'c7 c7-btn';
    startBtn.style.width = '100%';
    startBtn.textContent = `Start: ${taskLabel(assigned)}`;
    root.appendChild(startBtn);
    startBtn.addEventListener('click', () => {
      void runJob(root, close, buildingId, buildingName, assigned.type, opts);
    });
  };
  return { openJob };
}

async function runJob(
  root: HTMLElement,
  close: () => void,
  locationId: string,
  buildingName: string,
  type: JobType,
  opts: JobOpts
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
    const body: { locationId: string; system?: SystemId } = { locationId };
    if (type === 'delivery') body.system = dest;
    start = await post<JobStartResponse>('/api/job/start', body);
  } catch (e) {
    root.innerHTML = '';
    velaSay(
      root,
      e instanceof Error ? e.message : 'The work order fell through.'
    );
    const b = document.createElement('button');
    b.className = 'c7 c7-btn';
    b.style.width = '100%';
    b.textContent = 'Back to work';
    b.addEventListener('click', close);
    root.appendChild(b);
    return;
  }

  // The token binds the server's assignment (type + difficulty): the client
  // plays whatever the location offered, so easy tasks can't be farmed.
  const playType = start.assigned.type;
  const playDiff = start.assigned.difficulty;
  // Destination is final: server locked it at start.
  if (playType === 'delivery' && start.system) dest = start.system;

  root.innerHTML = '';
  const t0 = performance.now();
  const { stars } = await playMini(playType, root, {
    difficulty: playDiff,
    seed: start.seed,
    dest,
    timeLimit: TASK_TIME_S[playDiff],
  });
  const durationMs = Math.round(performance.now() - t0);

  let done: JobCompleteResponse;
  try {
    done = await post<JobCompleteResponse>('/api/job/complete', {
      jobId: start.jobId,
      stars,
      durationMs,
    });
  } catch (e) {
    root.innerHTML = '';
    velaSay(
      root,
      e instanceof Error ? e.message : 'The report got lost in a dust storm.'
    );
    const b = document.createElement('button');
    b.className = 'c7 c7-btn';
    b.style.width = '100%';
    b.textContent = 'Back to work';
    b.addEventListener('click', close);
    root.appendChild(b);
    return;
  }

  if (!done.failed) {
    // Authoritative balance from the server: the HUD rolls to it at once.
    // The count-up plays the reward sound; the card stays silent on success.
    opts.onCredits(done.net, done.balance, done.balanceAt);
    opts.onSystemHealed?.();
  }
  if (done.failed) opts.sfx?.('bad');
  showResult(root, close, playType, buildingName, done);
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

function showResult(
  root: HTMLElement,
  close: () => void,
  type: JobType,
  buildingName: string,
  done: JobCompleteResponse
): void {
  // Jobs before this one today set the band that priced this reward.
  const bandMult = done.failed ? 1 : diminishMult(Math.max(0, done.jobsToday - 1));
  root.innerHTML =
    `<div class="c7 c7-result" style="width:100%">` +
    `<p class="c7-result__head">${done.failed ? 'Blown it' : JOB_TITLE[type]}</p>` +
    starsRow(done.failed ? 0 : done.stars) +
    `<div class="c7-result__rows">` +
    (done.failed
      ? `<div class="c7-result__row"><span>No reward, try again</span><span class="c7-num">+0</span></div>`
      : `<div class="c7-result__row"><span>${iconSpan('credits', 22)} Earned</span><span class="c7-num">+${done.net}</span></div>` +
        (bandMult < 1
          ? `<div class="c7-result__row"><span>Daily bonus used up</span><span class="c7-num">×${bandMult}</span></div>`
          : '') +
        `<div class="c7-result__row"><span>${iconSpan('streak', 22)} Streak</span><span class="c7-num">${done.streak} day${done.streak === 1 ? '' : 's'}</span></div>` +
        (done.systemHealth !== null
          ? `<div class="c7-result__row"><span>${iconSpan('repair', 22)} System</span><span class="c7-num">${done.systemHealth.toFixed(0)}%</span></div>`
          : `<div class="c7-result__row"><span>${iconSpan('robot', 22)} Bot</span><span class="c7-num">back online</span></div>`) +
        `<div class="c7-result__row"><span>Today</span><span class="c7-num">${done.jobsToday} job${done.jobsToday === 1 ? '' : 's'}</span></div>`) +
    `</div></div>`;
  velaSay(
    root,
    done.failed
      ? 'That was rough. Shake the dust off and go again — the colony only pays for finished work.'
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
