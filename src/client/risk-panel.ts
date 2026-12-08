// Shared on-screen panel for Day-1 risk tests (temporary scaffolding).
// Each test owns a named section; updates merge instead of clobbering.
// HIDE/SHOW toggles the panel and stays that way; reload to reset.
// Gated behind DEV: with DEV = false every call is a no-op and no debug
// UI is created.
import { DEV } from './config';
const sections = new Map<string, string[]>();
let hidden = false;

function ensureHideButton(): void {
  if (document.getElementById('risk-panel-hide')) return;
  const btn = document.createElement('button');
  btn.id = 'risk-panel-hide';
  btn.textContent = 'HIDE';
  btn.addEventListener('click', () => {
    hidden = !hidden;
    btn.textContent = hidden ? 'SHOW' : 'HIDE';
    if (hidden) document.getElementById('risk-panel')?.remove();
    else render();
  });
  document.body.appendChild(btn);
}

function render(): void {
  if (hidden) return;
  let el = document.getElementById('risk-panel') as HTMLDivElement | null;
  if (!el) {
    el = document.createElement('div');
    el.id = 'risk-panel';
    document.body.appendChild(el);
  }
  el.textContent = [...sections.entries()]
    .map(([section, sectionLines]) => `${section}\n${sectionLines.join('\n')}`)
    .join('\n---\n');
}

export function setRiskSection(name: string, lines: string[]): void {
  if (!DEV) return;
  sections.set(name, lines);
  ensureHideButton();
  render();
}
