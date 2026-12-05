// Shared on-screen panel for Day-1 risk tests (temporary scaffolding).
// Each test owns a named section; updates merge instead of clobbering.
const sections = new Map<string, string[]>();

export function setRiskSection(name: string, lines: string[]): void {
  sections.set(name, lines);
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
