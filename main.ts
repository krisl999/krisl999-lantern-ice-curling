// Lantern Ice: a 4-end curling match (8 stones a side) on a lake under the
// aurora - your amber lanterns vs Sanna, the skip who talks back. Before each
// of your throws, your skip simulates guard, draw, freeze, takeout and peel
// candidates on real physics, the same planner Sanna uses, then locks curl-
// compensated aim and suggests power. Switch the four called shots (1-4), free
// the aim (Shift+mouse), set curl (A/D), charge and release, then sweep a
// ribbon of light that carries the stone farther and straighter. The preview
// labels RESTS HERE, FREEZE HERE, IMPACT, HOGGED or OUT OF PLAY (no sweep
// assumed) before you commit, and shows HER LINE before Sanna throws. Hammer,
// blank and extra ends, line removals, momentum collisions, numbered counting
// stones, scoreboard and rematch are in; three difficulties change only
// Sanna's execution error. Canvas/WebAudio only: no libraries, assets or
// network.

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
