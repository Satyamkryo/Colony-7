// Colony 7 feed splash (inline in the Reddit feed: NO three.js here).
// Dark space, wordmark, Enter button. Nothing else.
//
// Webfonts load after first paint via fonts.ts (never a render-blocking
// @import): splash text renders in system fallback until they arrive.
import { requestExpandedMode } from '@devvit/web/client';
import { loadAppFonts } from './fonts';

loadAppFonts();

const enterButton = document.getElementById('enter-button');
enterButton?.addEventListener('click', (e) => {
  requestExpandedMode(e, 'game');
});
