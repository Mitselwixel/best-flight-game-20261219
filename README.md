# Aurora Runway

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/Mitselwixel/best-flight-game-20261219/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/Mitselwixel/best-flight-game-20261219/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

Built for the [make.fun "Make the best flight game" bounty](https://make.fun/bounty/best-flight-game-20261219-1200).


A complete original flight game for the browser. Thread **8 golden rings** up a
mountain valley — past snow-capped peaks, a winding river and a lit city — then
bring the Aurora home and **stick the landing** on the runway before the fuel
runs out.

## How to play

Open `game/index.html` in a desktop browser, or run the bundled server:

```sh
node serve.ts   # then open http://localhost:4173/
```

| Input | Action |
| --- | --- |
| `←` `→` or `A` / `D` | Bank and turn (mouse steering works too) |
| `↑` / `↓` | Climb / descend |
| `W` / `S` | Throttle up / down |
| `SHIFT` | Boost (drinks extra fuel) |
| `C` or `V` | Toggle chase / cockpit view |
| `P` | Pause |
| `ENTER` | Take off / restart |

## Scoring

- Each ring: 400 points, plus up to 600 more for threading it dead-centre.
- Landing bonus: up to 2,000 for a gentle, centred touchdown.
- Fuel bonus: 12 points per second of fuel left in the tanks.
- Crash into terrain, land sideways/too hard/too fast, or run dry and the
  flight ends — the score breakdown shows exactly what you earned.

Watch the HUD: compass strip with heading, big speed/altitude readouts, ring
pips, fuel gauge, a target dial with climb/descend guidance, a minimap of the
valley, stall and terrain warnings. The cockpit view has a working attitude
indicator, airspeed/altimeter/throttle/fuel gauges and warning lamps.

## Tech

- Pure canvas pseudo-3D, no libraries, no external assets, fonts or network.
- Deterministic seeded world (`game/src/world.js`); shot modes
  `?shot=title|chase|cockpit|win&seed=7` render fixed composed scenes — the
  screenshots in `screenshots/` are real renders of the game's own code.
- Synthesized WebAudio engine, wind, ring chimes and crash sounds.
- `main.ts` (Node 22+, standard library only) copies `game/` and
  `screenshots/` to `MAKEFUN_OUTPUT_DIR` (or `/output`) and writes
  `dossier.json` via the vendored `vendor/makefun-game.ts`. Two runs produce
  byte-identical output.
