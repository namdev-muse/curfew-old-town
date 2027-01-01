# Devlog — Curfew in the Old Town

## v0.5.1 — M6 readability fixes (2027-01-01)

- The M5 playtest's readability queue, closed before the
  release gate: a door cell is now a filled amber square with
  a thick border and its parcel floats centred over the cell;
  lantern-vision tiles have brighter, thicker edges so
  adjacency reads at a glance; west and east side houses fade
  like the south row when a figure walks the column behind
  them; the pebble landing marker is a filled diamond inside
  a stronger hearing outline. No rules changed — pars, patrols
  and ranks are exactly the v0.5.0 build's.

## v0.5.0 — M5: PEAK graphics + menu max-out (2027-01-01)

- Readability queue from the M4 playtest closed: the porter
  wears a vermilion + cream double ring (never a door's amber),
  watchman facing chevrons are bigger with a dark underlay so
  they read on amber tiles, stalls fade whole (goods, posts,
  sign, lamp) and faster in the occlusion cutaway, shadow
  alcoves render through stall roofs, and step hints are
  bolder.
- Pebble preview: a cream diamond marks where **F** will land,
  the Manhattan hearing diamond shows its reach, diamond rings
  mark every watchman who would hear it, a crossed marker
  shows a house-front denial, and the rule chip says the
  outcome in words ("3 east, 1 will hear"). The thrown pebble
  arcs to its landing cell.
- Materials: procedural canvas textures with bump — wet
  speckled cobbles, slate shingles, timber grain, stone
  blocks, door planks, seamed awning canvas. Houses gain
  plinths, corner posts, window frames, shutters, flower
  boxes and capped chimneys (with drifting smoke);
  stalls gain fruit/jars/cloth/bread by character, scalloped
  valances, signs and stall lanterns; doors gain steps,
  plaques and wreaths; the gate gains pennants and a keystone.
- Light and world: selective bloom (lantern glass and lit
  windows only), lantern halo sprites, gradient sky dome,
  cratered moon, a second spire, festoon lanterns along the
  north rooftops, dust motes, delivery/caught/
  home particle bursts, a swinging bell with an expanding
  toll ring, and a caught vignette.
- Notice board max-out: timber frame with brass pins, title
  ornament rule, roman-numeral seals, lantern-pulse play
  button; HUD move count sits in an indigo moon seal, parcel
  pips carry parcel bands, rule chips carry system dots, and
  the banner is a parchment ribbon. Legend now names the
  porter, shadow alcoves and the pebble preview.

## v0.3.0 — M3 twelve streets + readability cutaway (2027-01-01)

The full twelve streets are open: VII The Shadowed Arcade
(par 35, rest beat, alcove geometry), VIII The Gravel Court
(par 38, gate in the south-east corner), IX Six Beats to the
Bell (par 40), X Arcade and Gravel (par 46, four parcels),
XI The Tolling Arcade (par 44, breath before the climax),
XII The Last Round Before Dawn (par 51, five parcels, four
watchmen). Sawtooth pacing across the whole board; every
street solver-certified (solver at par rank S, greedy
straight-to-door fails on all twelve, random 0/2000,
wait-forever spent). The shadow/pebble/bell systems stay
sealed as "?" chips — their geometry is in the maps so M4
can unseal them street by street with ablation evidence.

Readability fixes from the M2 live playtest (FUN GO,
readability NO-GO): the south row is now a low dollhouse
cutaway that fades when a figure walks behind it, stall
canopies and counters fade the same way, a faint plumb-line
links each figure's cell ring to its shoulders, lantern-lit
cobbles render through occlusion, shadow alcoves are flush
dark cobbles with an indigo border (not furniture), the gate
cell gets a square marker like the doors, the camera sits
steeper, and caught wording now names who moved into whom
("he patrolled right beside you" vs "you stepped right
beside the watchman").

Baseline visual scorecard logged in the sprint milestone
notes; named categories below the PEAK bar get their fix
pass at M5.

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

## v0.4.0 — M4: the tricks wake (2027-01-01)

- Shadow alcoves live from VII (lantern forgiven in shade,
  adjacent/watchman never), thrown pebbles from VIII (F throws
  toward your last step, three a street; a hearer turns to the
  noise and misses his patrol step), curfew bell from IX (every
  sixth move the watchmen halt; countdown chip). X–XII combine
  all three. Live chips replace the sealed "?" chips street by
  street; lantern tiles falling on awake alcoves dim to indigo.
- Watchman patrol index/facing/distraction are sim state now;
  solver is exact A* (admissible Manhattan-route heuristic) over
  the grown state, with an ablation switch. Streets VII–XII
  re-tuned (offsets searched; lane alcoves added in X–XII where
  shade could never save) so every awake system is load-bearing:
  VII par 36 (no-shadow 39), VIII 38 (no-pebbles 40), IX 39
  (no-bell unwinnable), X 37 (39/40/41), XI 39 (44/44/48),
  XII 49 (51/51/52). Solver lines use shade-saves and throws;
  greedy fails everywhere, random 0/2000.
- A pebble heard on a bell beat is owed its turn on the next
  patrol beat; no bell tolls on the move that reaches the gate.
