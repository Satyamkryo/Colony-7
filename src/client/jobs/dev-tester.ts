// DEV-only minigame tester (WORLD TEST debug UI — delete before launch).
// Opens a list of every job × difficulty; tapping one runs the minigame
// immediately (no walking, no server call, no reward) and shows stars +
// time, then returns to the list.
import { JOB_TYPES, TASK_DIFFICULTIES, type JobType, type TaskDifficulty } from '../../shared/jobs';
import { GAME_TIME_LIMIT } from '../../shared/tuning';
import { playMini } from './minigames';
import { JOB_TITLE, DIFF_LABEL } from './jobs';

export function openDevTester(): void {
  const overlay = document.createElement('div');
  overlay.className = 'c7';
  overlay.style.cssText =
    'position:fixed;inset:0;z-index:60;display:grid;place-items:center;' +
    'background:rgba(12,22,38,0.55);padding:16px;';
  const panel = document.createElement('div');
  panel.className = 'c7 c7-panel c7-scroll c7-scroll--cream';
  panel.style.cssText =
    'width:360px;max-width:94vw;max-height:86vh;overflow:auto;position:relative;';
  const x = document.createElement('button');
  x.type = 'button';
  x.className = 'c7 c7-hud__btn';
  x.setAttribute('aria-label', 'Close tester');
  x.textContent = '✕';
  x.style.cssText =
    'position:absolute;top:-18px;right:-10px;min-width:48px;min-height:48px;z-index:1;';
  const list = document.createElement('div');
  panel.append(x, list);
  overlay.appendChild(panel);
  document.body.appendChild(overlay);

  let session: { quit: () => void } | null = null;
  const close = (): void => {
    session?.quit();
    session = null;
    overlay.remove();
  };
  x.addEventListener('click', close);

  const showList = (): void => {
    session = null;
    list.innerHTML = `<h2 class="c7-panel__title">Minigames</h2>`;
    for (const type of JOB_TYPES) {
      for (const d of TASK_DIFFICULTIES) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'c7 c7-btn';
        b.style.cssText = 'width:100%;margin-bottom:8px;';
        b.textContent = `${JOB_TITLE[type]} · ${DIFF_LABEL[d]}`;
        b.addEventListener('click', () => void runOne(type, d));
        list.appendChild(b);
      }
    }
  };

  const runOne = async (type: JobType, difficulty: TaskDifficulty): Promise<void> => {
    list.innerHTML = '';
    const t0 = performance.now();
    const s = playMini(type, list, {
      difficulty,
      seed: Math.floor(Math.random() * 0xffffffff),
      dest: 'power',
      timeLimit: GAME_TIME_LIMIT[type]?.[difficulty] ?? 20,
      title: JOB_TITLE[type],
    });
    session = s;
    const res = await s.result;
    session = null;
    const secs = ((performance.now() - t0) / 1000).toFixed(1);
    list.innerHTML =
      `<h2 class="c7-panel__title">${JOB_TITLE[type]} · ${DIFF_LABEL[difficulty]}</h2>` +
      `<p class="c7-result__head">${res === null ? 'Quit' : `${res.stars}★ in ${secs}s`}</p>`;
    const back = document.createElement('button');
    back.type = 'button';
    back.className = 'c7 c7-btn';
    back.style.width = '100%';
    back.textContent = 'Back to list';
    back.addEventListener('click', showList);
    list.appendChild(back);
  };

  showList();
}
