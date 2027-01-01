# Devlog — Curfew in the Old Town

## v0.1.0 — M1 core (2027-01-01, local build; deploy pending)

Game #80 of the rolling sprint (second 3D game of the loop),
chained from The Buoy Tender's Channel finale. A turn-based
stealth puzzle: step the night porter one cobble at a time,
deliver parcels to marked doors, reach the town gate, and stay
out of the watchmen's lantern light.

Shipped in M1:

- Core step-and-sneak verb: arrows/WASD/click neighbour, Space
  waits; discrete taps only, no oracle. Lantern-lit cells
  (beside the watchman + two ahead) show where he can see,
  never where you should step.
- 3 solver-certified streets (I The First Round par 17,
  II Two Doors, Two Lanterns par 20, III The Market Cross
  par 28; budget par+4, ranks S/A/B). Exact BFS over porter +
  delivered mask + patrol phase.
- Bot gates: solver line home at rank S on all three; greedy
  straight-to-target porter caught on all three (I adjacent
  @8, II lantern @10, III lantern @11); random legal stepping
  0/2000 wins per street; wait-forever spent, never home.
- Named denials (house front / town wall, free) and named
  caught reasons (lantern / adjacent / watchman).
- Depth systems sealed as "?" chips with pure helpers
  smoke-tested and flags false: shadow alcoves wake VII,
  thrown pebbles VIII, curfew bell IX (binding rules in the
  sprint GOAL.md).
- Showpiece curfew notice board over the live moonlit street
  (watchmen patrol behind the menu), porter's-log HUD,
  moon-seal rank stamp, settings persisted, WebAudio night
  sounds, `?level=N` / `?unlock=1` deep links, `window.__curfew`
  test hook.
- Tuning note: a three-cell lantern throw made a full-height
  vertical patrol an impassable wall, and a single-cell
  chokepoint in a patrol column is always covered. Streets use
  two-cell throw and full-width lane patrols crossed behind
  the watchman or on his turn; offsets were searched against
  solver + greedy before curating.

Next: M2 expands to six streets with depth seeds visible
(alcove recesses, pebble pouch, bell tower); M3 completes
twelve streets with a baseline visual scorecard; M4 unseals
the three systems with ablation evidence.
