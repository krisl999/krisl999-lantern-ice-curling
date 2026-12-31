# CALL IT IN THE DARK — Lantern Ice

CALL IT IN THE DARK: tied 3-3, hammer stone, one lantern left.
Every two stones a lantern dies and your aim preview dies with it —
call GUARD / DRAW / FREEZE / TAKEOUT from a fading line, sweep to
paint the light back, and a made call relights a lantern. Full
4-end duel vs Skip Sanna (same-physics planner), one lake sheet
under dying light, broadcast scorebug + house-cam inset, counting stones
measured to the button, predicted rest on every call, hammer /
blank / extra ends, hog- and back-line removals, 3 difficulties.
Win, and all eight lanterns relight.

![Hammer stone, tied 3-3, 1 of 8 lanterns lit](screenshots/1-hero-match.jpg)
![Freeze call as the preview light fades, LIGHT ENDS HERE](screenshots/2-aiming.jpg)
![Takeout made, a lantern relights](screenshots/3-takeout.jpg)
![Match result, amber wins 5-3, all 8 lanterns relit](screenshots/4-match-result.jpg)

## The mechanic

Eight lanterns ring the sheet. One dies every two stones thrown,
later ends start darker, and over the last four stones the aim
preview's lit reach fades (LIGHT ENDS HERE) — on the hammer stone
only the house spotlight, the called-target ring and the first
stretch of ice stay lit. A made called shot relights one lantern
(up to two an end), so light is earned back, not only lost.
Sweeping paints the light back along the stone's path.

## The match

- **Complete rules** — 4 ends, 8 stones a side, alternating throws,
  hammer (last stone) passes to the side that didn't score, a blank
  end keeps it, extra ends until decided, closest-to-the-button
  scoring with counting stones numbered and measured to the button,
  calls-made tracked across the match, momentum
  collisions, hog-line and back-line removals, end-by-end scoreboard.
- **Called shots** — GUARD / DRAW / FREEZE / TAKEOUT (keys 1–4) set
  aim and suggested power with curl compensation. The skip's
  suggestion is chosen by simulating guard / draw / freeze /
  takeout / peel candidates on the real physics — the same planner
  Sanna uses. The dotted preview shows the curling path, resting
  ghost, impact, or a HOGGED / OUT warning; pressing to charge
  never re-aims, Shift+mouse frees aim, Esc cancels.
- **Sanna** — simulates candidates on the real physics before
  choosing, guards her counting stones late, peels guards, turns
  aggressive when behind in the final end, and comments on calls.
  Three difficulties change her execution accuracy.
- **Sweeping you can see** — hold SPACE while the stone slides: it
  runs farther and straighter, brush heads scrub the ice with
  spray, and a polished swept-ice trail is painted down the sheet.
  Both skips stand at the house end; a broadcast scorebug and
  house-cam inset carry end, score, hammer, counting and lanterns.

## Play

Serve the `game/` folder with any static server and open it in a
desktop browser — no build step, no network requests, no assets:

```sh
python3 -m http.server --directory game 8080
# open http://localhost:8080
```

- **Mouse** — aim; **Shift+mouse** frees a locked called shot,
  **Esc** cancels a charge
- **Hold mouse / SPACE, release** — charge power and throw
- **A / D or arrow keys** — curl amount and direction
- **Hold SPACE / mouse while the stone slides** — sweep
- **1–4** — called shots; **R** restart, **M** sound (WebAudio, no files)

The four screenshots are deterministic demo scenes in the actual
game (`?shot=1..4`, 1280×800): hammer stone under the last
lantern, freeze call as the preview fades, takeout relighting a
lantern, and the relit match result.

[![make.fun · best-curling-game-20261228-2125](https://make.fun/badge/best-curling-game-20261228-2125.svg)](https://make.fun/bounty/best-curling-game-20261228-2125?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)
[![rank](https://make.fun/badge/best-curling-game-20261228-2125/krisl999/krisl999-lantern-ice-curling/rank.svg)](https://make.fun/bounty/best-curling-game-20261228-2125/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)
[![reward](https://make.fun/badge/best-curling-game-20261228-2125/krisl999/krisl999-lantern-ice-curling/reward.svg)](https://make.fun/bounty/best-curling-game-20261228-2125?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)

## Layout

- `game/index.html`, `game/src/game.js` — match, input, AI, rendering (canvas, no libraries)
- `game/src/logic.js` — pure scoring / hammer / collision / physics / lantern rules
- `tests/logic.test.mjs` — 33 Node tests (`node tests/logic.test.mjs`)
- `screenshots/` — four demo-scene renders (`?shot=1|2|3|4`)
- `main.ts` — Node 22 entry: copies `game/` and `screenshots/` to
  `/output`, writes `dossier.json` via the kit's vendored library
  (`vendor/makefun-game.ts`, copied unchanged)
- `LICENSE` — MIT

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```
