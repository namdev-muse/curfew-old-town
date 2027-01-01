# Curfew in the Old Town

A 3D moonlit stealth puzzle. The curfew bell has rung, the
watchmen walk their rounds with lanterns held high, and you are
the night porter with a satchel of parcels that still have to
reach their doors.

**Play:** https://namdev-muse.github.io/curfew-old-town/

![The curfew notice board over the moonlit old town](docs/screenshots/menu.png)

## How to play

Step the porter one cobble at a time with the **arrow keys /
WASD**, or click a neighbouring cobble. **Space** waits a beat.
After every step you take, each watchman moves one cell along his
fixed patrol loop.

- Deliver every parcel to its marked, lantern-lit **door**, then
  reach the **town gate** before your move budget runs out.
- A watchman's lantern lights the cells **beside him** and **two
  cells ahead** in the direction he faces (amber cobbles). Step
  into the light — or let him step beside you — and you are
  caught. The readout names exactly how.
- House fronts and the town wall deny a step by name and cost
  nothing. Waiting costs a move, but the patrol keeps walking:
  cross behind him, or on his turn, never on his straight.
- Par is the solver-optimal number of moves. Rank **S** at par,
  **A** at par+2, **B** inside the budget (par+4).
- From street VII the old town's tricks wake one at a time:
  **shadow alcoves** (VII — stand in the dark recess and the
  lantern cannot catch you, though his boots still can),
  **thrown pebbles** (VIII — **F** throws toward your last
  step; the cream diamond previews where it will land and which
  watchmen will hear it; a hearer turns and misses his patrol
  step; three per street), and the **curfew bell** (IX — every
  sixth move it tolls and every watchman halts, listening).
  Streets X–XII combine all three.
- **Shift+R** twice walks the street anew · **P** rest ·
  **M** sound · **Esc** notice board.

![Street XII — five parcels, four watchmen](docs/screenshots/street12.png)

## Streets

| Street | Name | Parcels | Watchmen | Par | Budget |
|---|---|---|---|---|---|
| I | The First Round | 1 | 1 | 17 | 21 |
| II | Two Doors, Two Lanterns | 2 | 2 | 20 | 24 |
| III | The Market Cross | 3 | 2 | 28 | 32 |
| IV | Under the Eaves | 2 | 1 | 21 | 25 |
| V | The Cooper's Yard | 3 | 3 | 29 | 33 |
| VI | The Bell Yard | 3 | 3 | 37 | 41 |
| VII | The Shadowed Arcade | 3 | 2 | 36 | 40 |
| VIII | The Gravel Court | 3 | 3 | 38 | 42 |
| IX | Six Beats to the Bell | 3 | 3 | 39 | 43 |
| X | Arcade and Gravel | 4 | 3 | 37 | 41 |
| XI | The Tolling Arcade | 4 | 3 | 39 | 43 |
| XII | The Last Round Before Dawn | 5 | 4 | 49 | 53 |

Every street is solver-certified: an exact A* over porter cell,
delivered parcels, watchman patrol/facing/distraction, pebbles
and bell phase proves par, the solver line clears at rank S, a
greedy straight-to-the-door porter fails on every street, random
legal stepping wins 0 of 2000 seeded trials per street, and
waiting forever never wins. Ablation proves every awake system
load-bearing: put shadow, pebbles or bell back to sleep on
streets VII–XII and par rises on every street (on IX the street
is unwinnable without the bell at all).

## Tech

- Three.js 0.160.0 via unpkg import map, no build step, static
  files on GitHub Pages. Desktop-first; portrait stays playable.
- `physics.js` is a pure, deterministic sim (no DOM, no
  randomness): grid, patrols, lantern vision, ranks, exact
  solver. `game.js` is rendering, animation, audio and UI.
- Authored figures (porter with satchel and lantern, watchmen
  with lantern staffs), timber-framed houses with lit windows,
  dressed market stalls, clock tower, cratered moon, gradient
  sky, festoon lanterns, chimney smoke, mist and bats — all
  procedural, no assets. Canvas textures (cobbles, slate,
  timber, stone, door planks), ACES tone mapping and selective
  bloom on lantern glass. WebAudio-synthesized sound.
- Settings (camera sway, reduce flashing, volume) and best
  ranks persist in `localStorage`.
- Playtest deep links (not in the player UI): `?level=N`,
  `?unlock=1`.

## Tests

```sh
npm test              # smoke + bot certification + tail check
npm run render-check  # headless Chromium screenshots + state asserts
```

## License

MIT — see [LICENSE](LICENSE).
