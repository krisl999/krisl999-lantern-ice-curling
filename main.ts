// CALL IT IN THE DARK: tied 3-3, hammer stone, one lantern left.
// Every two stones a lantern dies and your aim preview dies with it —
// call GUARD / DRAW / FREEZE / TAKEOUT from a fading line, sweep to
// paint the light back, and a made call relights a lantern. Full
// 4-end duel vs Skip Sanna (same-physics planner), one lake sheet
// under dying light, broadcast scorebug + house-cam inset, counting stones
// measured to the button, predicted rest on every call, hammer /
// blank / extra ends, hog- and back-line removals, 3 difficulties.
// Win, and all eight lanterns relight.

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

// Hand-in: copies game/ + screenshots/ to /output, writes dossier.json
// via vendor/makefun-game.ts. Play: python3 -m http.server --directory game 8080
const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  const dossier = buildDossier(out, caps);
  writeFileSync(join(out, 'dossier.json'), dossier);
  // Report the dossier size so a local run can confirm the hand-in is
  // complete (game + 4 screenshots) without opening the JSON.
  console.log('Lantern Ice: game/, screenshots/ and dossier.json (' +
    dossier.length + ' bytes) written to ' + out);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error('dossier refused: ' + err.message);
  process.exitCode = 1;
}
