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
| VII | The Shadowed Arcade | 3 | 2 | 35 | 39 |
| VIII | The Gravel Court | 3 | 3 | 38 | 42 |
| IX | Six Beats to the Bell | 3 | 3 | 40 | 44 |
| X | Arcade and Gravel | 4 | 3 | 46 | 50 |
| XI | The Tolling Arcade | 4 | 3 | 44 | 48 |
| XII | The Last Round Before Dawn | 5 | 4 | 51 | 55 |

Every street is solver-certified: an exact BFS over porter cell,
delivered parcels and patrol phase proves par, the solver line
clears at rank S, a greedy straight-to-the-door porter is caught
on every street, random legal stepping wins 0 of 2000 seeded
trials per street, and waiting forever never wins.

All twelve streets are open. The depth systems are already in
the world as geometry — shadow alcoves lining the arcade
streets, a tied pebble pouch on the porter's belt, the silent
bell frame over the yard — but still sealed, visible as "?"
chips in the log, until they wake street by street:
**shadow alcoves** (VII — unseen inside the lantern throw),
**thrown pebbles** (VIII — turn a watchman's head), and the
**curfew bell** (IX — every sixth beat the patrols halt).

## Tech

- Three.js 0.160.0 via unpkg import map, no build step, static
  files on GitHub Pages. Desktop-first; portrait stays playable.
- `physics.js` is a pure, deterministic sim (no DOM, no
  randomness): grid, patrols, lantern vision, ranks, exact
  solver. `game.js` is rendering, animation, audio and UI.
- Authored figures (porter with satchel and lantern, watchmen
  with lantern staffs), timber-framed houses with lit windows,
  market stalls, clock tower, moon, mist and bats — all
  procedural, no assets. WebAudio-synthesized sound.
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
