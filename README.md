![make.fun](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)
![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/23Cellos/best-kart-racer-game-20261222-1600/rank.svg)
![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/23Cellos/best-kart-racer-game-20261222-1600/reward.svg)

[View this bounty on make.fun](https://make.fun/bounty/best-kart-racer-game-20261222-1600)

# Pumpkin Hollow GP — Moonlit Manor Kart Racing

An original arcade kart racer for the make.fun competition
`best-kart-racer-game-20261222-1600`. Race seven haunted rivals around a
moonlit manor circuit at night: hairpins with red-and-white kerbs, a
graveyard, pumpkin piles, lanterns, boost pads, slippery ectoplasm puddles,
and a dirt shortcut through the pumpkin patch that skips a third of the lap
— if you dare the mud.

The whole game is plain static files in `game/` (HTML/CSS/JavaScript, no
build step, no external assets, no network requests). It runs offline in any
desktop browser.

## How to run

Needs Node.js 22.18 or later for the local server and hand-in program.

```sh
node serve.ts            # serves game/ at http://localhost:8080
```

Then open <http://localhost:8080> in a desktop browser and press
**START RACE** (or Enter). Any other static file server pointed at `game/`
works too, e.g. `python3 -m http.server --directory game 8000`.

To build the competition hand-in (copies `game/` and `screenshots/` to
`out/` and writes `out/dossier.json`):

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## Controls

| Action | Keyboard | Mouse / touch |
| --- | --- | --- |
| Accelerate | W or Up | GAS button |
| Brake / reverse | S or Down | BRAKE button |
| Steer | A / D or Left / Right | ◀ ▶ buttons |
| Drift (hold, release for boost) | Space or Shift | DRIFT button |
| Use held item | E or F | ITEM button |
| Pause / resume | P or Esc | Pause button (top centre) |
| Restart race | R | "Race again" button |
| Start race / confirm | Enter | Click START RACE |

On touch devices, on-screen steer, GAS, BRAKE, DRIFT and ITEM buttons appear
automatically.

## How to play

- **Grid start:** 8 karts on a 2×4 grid (you start in row 3). Watch the
  countdown lights, then GO.
- **Drifting:** hold Space while steering through a corner. Sparks build
  white → blue → orange; release Space for a boost burst. The bottom-left
  HUD bar shows your charge.
- **Items:** drive through glowing purple Moon Crates. Your slot (bottom
  right) spins, then settles — weighted by your position so trailing racers
  get comeback boosts and leaders get bombs:
  - *Moonberry Boost* — a burst of top speed.
  - *Pumpkin Bomb* — drops behind you; anyone who touches it spins out
    (exactly once per hit).
  - *Ghost Shield* — a bubble that blocks one hit.
- **Hazards:** grass and gravel slow you down, ectoplasm puddles make you
  slide, and the manor, trees and pumpkin piles bounce you. Yellow chevron
  plates on the road are boost pads.
- **Shortcut:** a dirt lane cuts across the south infield from the left
  hairpin to the start straight. It is shorter but slower and muddy — one
  rival AI driver knows about it.
- **Race:** 2, 3 or 5 laps (click *Laps* on the menu). The HUD shows lap,
  position, race clock, best lap and a live minimap; banners announce the
  final lap and wrong-way mistakes. Cross the checkered line first to win;
  the results panel lists every racer's finish and best lap.

## Features

- 8 distinct racers (pumpkin, witch, skeleton, ghost, captain, moth,
  reaper-hood, crowned ghoul) with per-driver AI skill, racing lines,
  drift use, item tactics, stuck recovery and gentle rubber-banding so
  races stay close without feeling rigged.
- Full race loop: menu over the live grid → countdown → racing with
  laps/positions/timer → finish results → instant restart; pause on P/Esc
  or when the tab loses focus.
- Juice with no sound: drift smoke and colour-coded sparks, boost flames,
  fading skid marks, pickup bursts, bomb explosions, confetti at the
  finish, screen shake, camera look-ahead and a smooth follow camera.
- Deterministic staging for screenshots: `?shot=start|play|shortcut|end&seed=N`
  plays the real rules forward with the AI driver and paints the scene
  (used for the four screenshots in `screenshots/`, listed in `shots.json`).
- Robust loop: fixed 60 Hz simulation steps with clamped frame time,
  resize-safe rendering at any window size or device pixel ratio.

## Source layout (`game/src/`)

- `config.js` — every tuning number, colour, track point and racer.
- `track.js` — Catmull-Rom circuit spline, shortcut lane, surfaces,
  decorations and obstacles.
- `karts.js` — arcade kart physics (engine, grip, drift/boost) and the AI
  driver (racing line, shortcut, item use, rubber-banding).
- `items.js` — Moon Crates, the three held items and Pumpkin Bombs.
- `race.js` — grid placement, countdown, laps/checkpoints, positions,
  collisions, hazards and the finish.
- `effects.js` — particles, skid marks, popups, shake and confetti.
- `render.js` — pre-painted circuit, animated karts, HUD/minimap and the
  menu, pause and results panels.
- `input.js` — keyboard, mouse-button and touch controls.
- `shots.js` — deterministic screenshot staging.
- `main.js` — boot and the requestAnimationFrame loop.

`main.ts` (repository root) is the competition hand-in program; `serve.ts`
is a tiny local static server. License: see `LICENSE` (MIT).
