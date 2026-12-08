// Colony 7 — tiny game entry. First paint needs only game.html (inline
// critical CSS) + this chunk: the loader driver starts tips, timeout and
// webfonts, then the heavy world (three.js, town, title, game.css) loads via
// dynamic import() — fetched in parallel, evaluated after paint, so the
// module script never delays first paint. Chunk-load failure (or the 15 s
// loader timeout) shows Retry instead of hanging.
import './loading';
import { failLoading } from './loading';

try {
  void import('./game-boot').catch((err: unknown) => {
    console.error('c7:boot chunk error', err);
    failLoading("Couldn't reach the colony");
  });
} catch (err) {
  console.error('c7:boot entry error', err);
  failLoading(
    err instanceof Error && err.message ? err.message : "Couldn't reach the colony"
  );
}
