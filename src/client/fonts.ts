// Colony 7 webfont loader — one shared place, imported by both app entries
// (game: via loading.ts, splash: via splash.ts). The stylesheet is injected
// after first paint, so webfonts never block it; with display=swap the UI
// renders in system fallback fonts until Fredoka/Nunito arrive.

const FONTS_CSS =
  'https://fonts.googleapis.com/css2?family=Fredoka:wght@500;600;700&family=Nunito:wght@600;700;800&display=swap';

let loaded = false;

/** Inject the webfont stylesheet (safe to call early and often, runs once). */
export function loadAppFonts(): void {
  if (loaded) return;
  loaded = true;
  try {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = FONTS_CSS;
    document.head.appendChild(link);
  } catch {
    // Fonts are enhancement only: system fallbacks stay, boot never breaks.
  }
}
