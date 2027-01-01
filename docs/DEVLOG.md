# Devlog — Curfew in the Old Town

## v0.2.0 — M2 six streets (2027-01-01)

Streets IV–VI open on the notice board, sawtooth-paced: IV
Under the Eaves is the rest beat (2 parcels, 1 watchman, par
21), V The Cooper's Yard spikes to three watchmen (par 29),
VI The Bell Yard combines two lanes and a yard round (par 37).
All solver-certified to the M1 standard: solver at par rank S,
greedy straight-to-door caught on every street, random legal
stepping 0/2000, wait-forever spent.

Depth seeds are visible and inert-labelled: shadow recesses
under eaves on IV (wakes VII), a tied pebble pouch on the
porter's belt from V (wakes VIII), and a silent bell frame
over the yard on VI (wakes IX).

Readability fix from the M1 live playtest: cream/silver
cell-ownership rings under porter and watchmen render through
stall occlusion, stall awnings fade when a figure stands
behind them, and parcel doors gain a square cell marker so
the delivery cobble is unmistakable.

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
