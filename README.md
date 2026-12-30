# Lantern Ice — Aurora Curling


Lantern Ice: a 4-end curling match (8 stones a side) on a lake under the
aurora - your amber lanterns vs Sanna, the skip who talks back. Before each
of your throws, your skip simulates guard, draw, freeze, takeout and peel
candidates on real physics, the same planner Sanna uses, then locks curl-
compensated aim and suggests power. Switch the four called shots (1-4), free
the aim (Shift+mouse), set curl (A/D), charge and release, then sweep a
ribbon of light that carries the stone farther and straighter. The preview
labels RESTS HERE, FREEZE HERE, IMPACT, HOGGED or OUT OF PLAY (no sweep
assumed) before you commit, and shows HER LINE before Sanna throws. Hammer,
blank and extra ends, line removals, momentum collisions, numbered counting
stones, scoreboard and rematch are in; three difficulties change only
Sanna's execution error. Canvas/WebAudio only: no libraries, assets or
network.


![Lantern Ice mid-match](screenshots/1-hero-match.jpg)


## Why this curling game

- **A complete match** — 4 ends, 8 stones a side, hammer passes to
  the side that didn't score, a blank end keeps it, extra ends
  until decided, end-by-end scoreboard and a last-shots line.
- **Called shots** — GUARD / DRAW / FREEZE / TAKEOUT buttons (keys 1–4)
  set aim and suggested power with curl compensation; your skip's
  suggestion is chosen by simulating guard / draw / freeze /
  takeout / peel candidates on the real physics (the same planner
  Sanna uses), checked against guards; the live dotted preview
  shows your curling path (no sweep assumed — sweep to stretch it), resting ghost,
  impact, or a HOGGED / OUT warning, and her intended line before she
  throws; aim is iteratively solved for curl drift, pressing to
  charge never re-aims, Shift+mouse frees aim, Esc cancels charge.
- **Sweeping you can see** — hold SPACE while the lantern slides: it runs
  farther and straighter, brush heads scrub the ice, and a ribbon of
  light is painted down the sheet.
- **A skip who reads the house** — Sanna simulates guard / draw / freeze /
  takeout / peel candidates on the real physics before choosing, guards
  her counting stones late in the end, peels guards sideways, and
  turns aggressive when behind in the final end; three
  difficulties change her execution accuracy, and she comments on her
  calls and the result.
- **Rules that decide ends** — closest-to-the-button scoring,
  hog-line and back-line removal, momentum collisions, counting
  lanterns numbered in the house.

## Play

Serve the `game/` folder with any static server and open it in a desktop
browser — no build step, no network requests, no assets:

```sh
python3 -m http.server --directory game 8080
# open http://localhost:8080
```

- **Mouse** — aim (the dotted line previews the curling path and where
  the stone rests, or what it would strike); **Shift+mouse** frees a
  locked called shot, **Esc** cancels a charge
- **Hold mouse / SPACE, release** — charge the power meter and throw
- **A / D or arrow keys** — set curl amount and direction before throwing
- **Hold SPACE / mouse while the stone slides** — sweep: the stone runs
  farther and straighter, brush heads scrub the ice, and a light brush
  trail is painted on the sheet
- **GUARD / DRAW / FREEZE / TAKEOUT buttons (or keys 1–4)** — called shots that
  set aim and suggested power; the skip's suggestion updates every throw

Rules as played: 4 ends, 8 stones a side, alternating throws, hammer
(last stone) passes to the side that didn't score (a blank end keeps
it), extra ends until decided if tied, scoring by stones closer to
the button than the opponent's best, momentum collisions, stones
fully past the back or side lines removed, a stone stopping short
of the far hog line removed. Three difficulties (Casual / Club /
Skip) change Sanna's
accuracy; she comments on draws, freezes, takeouts, guards, and the
result. Optional WebAudio sound, no audio files.

## Screenshots

The four images in `screenshots/` are rendered from deterministic
demo scenes in the actual game (`?shot=1..4`, 1280×800):
a swept draw mid-slide, a freeze call with trajectory/power/curl,
a swept takeout closing on the counting stone, and
the match result with the end-by-end score table.

![Freeze call, trajectory and suggested power](screenshots/2-aiming.jpg)
![Swept takeout, end 4, score tied 3-3](screenshots/3-takeout.jpg)
![Match result, amber wins 5-3](screenshots/4-match-result.jpg)

[![make.fun · best-curling-game-20261228-2125](https://make.fun/badge/best-curling-game-20261228-2125.svg)](https://make.fun/bounty/best-curling-game-20261228-2125?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)
[![rank](https://make.fun/badge/best-curling-game-20261228-2125/krisl999/krisl999-lantern-ice-curling/rank.svg)](https://make.fun/bounty/best-curling-game-20261228-2125/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)
[![reward](https://make.fun/badge/best-curling-game-20261228-2125/krisl999/krisl999-lantern-ice-curling/reward.svg)](https://make.fun/bounty/best-curling-game-20261228-2125?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)

## Layout

- `game/index.html`, `game/src/game.js` — match, input, AI and rendering (canvas, no libraries)
- `game/src/logic.js` — pure scoring / hammer / collision / physics rules
- `tests/logic.test.mjs` — 23 Node tests for those rules (`node tests/logic.test.mjs`)
- `screenshots/` — four demo-scene renders (`?shot=1|2|3|4`)
- `main.ts` — Node 22 entry program: copies `game/` and `screenshots/` to
  `/output` and writes `dossier.json` with the kit's vendored library
  (`vendor/makefun-game.ts`, copied unchanged from the make.fun kit)
- `LICENSE` — MIT

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```
