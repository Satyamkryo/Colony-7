// Shared on-screen panel for Day-1 risk tests (temporary scaffolding).
// Each test owns a named section; updates merge instead of clobbering.
// A HIDE button collapses the panel so the 3D scene can be inspected;
// reload the post to bring it back.
const sections = new Map<string, string[]>();

function ensureHideButton(): void {
  if (document.getElementById('risk-panel-hide')) return;
  const btn = document.createElement('button');
  btn.id = 'risk-panel-hide';
  btn.textContent = 'HIDE';
  btn.addEventListener('click', () => {
    document.getElementById('risk-panel')?.remove();
    btn.remove();
  });
  document.body.appendChild(btn);
}

export function setRiskSection(name: string, lines: string[]): void {
  sections.set(name, lines);
  ensureHideButton();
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
