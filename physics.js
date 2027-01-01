// Curfew in the Old Town v0.4.0 — pure simulation.
// No DOM, no rendering, no randomness: the street grid, watchman
// patrols, lantern vision, parcels, ranks and the exact solver
// live here so the smoke and bot harnesses can certify every
// street headlessly.
//
// One readable verb: STEP the night porter one cell. Arrows/WASD
// or click a neighbouring cell; Space waits a beat. Deliver every
// parcel to its marked door, then reach the town gate before the
// move budget runs out. After each porter step the watchmen move
// one cell along their fixed patrol loops. Stepping into a
// watchman's lantern-lit cells — the cells beside him and the
// lane his lantern throws ahead — or letting him step beside you
// gets you caught, named in the readout. Walls and the town edge
// deny the step by name and cost nothing. Par is the
// solver-optimal number of moves; rank S at par, A at par+2, B
// inside the budget (par+4). There is no oracle: lantern cells
// show where the watchmen can see, never where you should step.

export const VERSION = '0.4.0';

export const DIRS = {
  N: { dx: 0, dy: -1, name: 'north' },
  E: { dx: 1, dy: 0, name: 'east' },
  S: { dx: 0, dy: 1, name: 'south' },
  W: { dx: -1, dy: 0, name: 'west' },
};
export const DIR_ORDER = ['N', 'E', 'S', 'W'];
export const WAIT = '.';

// Depth systems, unsealed at M4 (binding rules in the sprint
// GOAL.md): shadow alcoves wake street VII, thrown pebbles VIII,
// the curfew bell IX, all three combined X–XII. SYSTEMS is the
// global availability; each level carries its own active set in
// level.systems (teaching streets wake one system at a time).
export const SYSTEMS = { shadow: true, pebbles: true, bell: true };
export function systemsFor(index) {
  if (index === 7) return { shadow: true, pebbles: false, bell: false };
  if (index === 8) return { shadow: false, pebbles: true, bell: false };
  if (index === 9) return { shadow: false, pebbles: false, bell: true };
  if (index >= 10) return { shadow: true, pebbles: true, bell: true };
  return { shadow: false, pebbles: false, bell: false };
}
export const THROW = 'F';
export const SYSTEM_WAKES = { shadow: 'VII', pebbles: 'VIII', bell: 'IX' };

// --- Shadow alcoves (VII): cells marked 's' in a street map. A
// porter standing in shadow is not caught by lantern-lit vision
// cells, even inside a watchman's throw. Shadow does not save
// you from a watchman stepping beside you (adjacent still
// catches), nor from stepping onto the watchman himself.
export function inShadow(level, x, y) {
  return level.shadows.some((s) => s.x === x && s.y === y);
}

// --- Thrown pebbles (VIII): press F to throw a pebble up to three
// cells in the direction the porter last stepped (east at street
// start); it lands on the last open cell before a house front.
// The throw costs the move and the porter holds still. Every
// watchman within three cells (Manhattan) of the landing turns to
// face the noise and misses his next patrol step; he resumes his
// loop from the same cell the turn after. Three pebbles a street.
export const PEBBLES_PER_STREET = 3;
export const PEBBLE_RANGE = 3;
export const PEBBLE_HEARING = 3;
export function pebbleThrow(level, state, dir, guards) {
  const d = DIRS[dir];
  if (!d) return null;
  let lx = state.x, ly = state.y;
  for (let i = 0; i < PEBBLE_RANGE; i++) {
    const nx = lx + d.dx, ny = ly + d.dy;
    if (isWall(level, nx, ny)) break;
    lx = nx; ly = ny;
  }
  if (lx === state.x && ly === state.y) return null; // wall in the face: free denial
  const distracted = guards
    .map((g, i) => (Math.abs(g.x - lx) + Math.abs(g.y - ly) <= PEBBLE_HEARING ? i : -1))
    .filter((i) => i >= 0);
  return { landing: { x: lx, y: ly }, distracted };
}
export function faceToward(from, to) {
  const dx = to.x - from.x, dy = to.y - from.y;
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? 'E' : 'W';
  return dy >= 0 ? 'S' : 'N';
}

// --- The curfew bell (IX): every sixth move the bell tolls as the
// porter steps, and the watchmen halt for that beat — they hold
// their cell and facing instead of taking their patrol step,
// listening. A countdown chip shows moves to the next toll.
export const BELL_EVERY = 6;
export function bellTurn(moves) {
  return moves > 0 && moves % BELL_EVERY === 0;
}

// --- Street definitions. Map legend: '#' house front / town wall,
// '.' cobbled street, 'P' porter start, 'D' parcel door, 'G' town
// gate, 's' shadow alcove (live from VII; inert shade before). Watchmen patrol fixed loops; `offset`
// is the loop index at move 0. Facing is the direction of the
// next patrol step. Par/budget are solver-certified (tests/bot.js
// re-proves them); budget = par + 4.
function parseMap(rows) {
  const walls = [], doors = [], shadows = [];
  let start = null, gate = null;
  rows.forEach((row, y) => {
    [...row].forEach((ch, x) => {
      if (ch === '#') walls.push({ x, y });
      else if (ch === 'D') doors.push({ x, y });
      else if (ch === 'P') start = { x, y };
      else if (ch === 'G') gate = { x, y };
      else if (ch === 's') shadows.push({ x, y });
    });
  });
  return { w: rows[0].length, h: rows.length, walls, doors, shadows, start, gate };
}

// Patrol loops are ping-pong walks between two ends of a lane.
function pingPong(pts) {
  const r = pts.slice();
  for (let i = pts.length - 2; i >= 1; i--) r.push(pts[i]);
  return r;
}
const laneEW = (y, x1, x2) =>
  pingPong(Array.from({ length: x2 - x1 + 1 }, (_, i) => [x1 + i, y]));
const laneNS = (x, y1, y2) =>
  pingPong(Array.from({ length: y2 - y1 + 1 }, (_, i) => [x, y1 + i]));

const STREET_DEFS = [
  {
    roman: 'I', name: 'The First Round', sub: 'One parcel, one watchman, the long way home',
    hint: 'His lantern throws two cells ahead and lights the cobbles beside him. Wait in the dark, cross behind him.',
    map: [
      '#########',
      '#P......#',
      '#...##..#',
      '#.......#',
      '#..##...#',
      '#G.....D#',
      '#########',
    ],
    guards: [{ patrol: laneEW(3, 2, 6), offset: 5 }],
    par: 17, budget: 21,
  },
  {
    roman: 'II', name: 'Two Doors, Two Lanterns', sub: 'The baker and the cooper, either order',
    hint: 'Two rounds cross here — one walks the lane, one watches the east door. Cross on the turn, not the straight.',
    map: [
      '###########',
      '#P.......D#',
      '#....##...#',
      '#.........#',
      '#..##.....#',
      '#G.....D..#',
      '###########',
    ],
    guards: [
      { patrol: laneEW(3, 3, 8), offset: 7 },
      { patrol: [[9, 4], [9, 5]], offset: 0 },
    ],
    par: 20, budget: 24,
  },
  {
    roman: 'III', name: 'The Market Cross', sub: 'Three parcels under the clock tower',
    hint: 'The cross is watched from the lane and the east alley. Slip south-west on the diagonal beats.',
    map: [
      '#############',
      '#P.........D#',
      '#....##.....#',
      '#...........#',
      '#..##...D...#',
      '#...........#',
      '#.##....##..#',
      '#G......D...#',
      '#############',
    ],
    guards: [
      { patrol: laneEW(5, 3, 10), offset: 9 },
      { patrol: laneNS(11, 2, 4), offset: 0 },
    ],
    par: 28, budget: 32,
  },
  {
    roman: 'IV', name: 'Under the Eaves', sub: 'A quieter round — dark recesses line the lane',
    hint: 'The eaves throw deep shade here, but shade hides no one yet — it wakes on street VII. Cross behind him as before.',
    seed: 'shadow',
    map: [
      '###########',
      '#P...s...D#',
      '#....##...#',
      '#.........#',
      '#..##..s..#',
      '#G......D.#',
      '###########',
    ],
    guards: [{ patrol: laneEW(3, 2, 8), offset: 9 }],
    par: 21, budget: 25,
  },
  {
    roman: 'V', name: 'The Cooper\'s Yard', sub: 'Three rounds cross — and a pouch of pebbles, still tied',
    hint: 'Three lanterns tonight. Your pebble pouch stays tied until street VIII — timing alone must carry you.',
    seed: 'pebble',
    map: [
      '#############',
      '#P....D.....#',
      '#...##....D.#',
      '#...........#',
      '#..##....##.#',
      '#...........#',
      '#D....##....#',
      '#G..........#',
      '#############',
    ],
    guards: [
      { patrol: laneEW(3, 2, 10), offset: 9 },
      { patrol: laneNS(11, 2, 5), offset: 0 },
      { patrol: laneEW(5, 3, 8), offset: 0 },
    ],
    par: 29, budget: 33,
  },
  {
    roman: 'VI', name: 'The Bell Yard', sub: 'Under the curfew bell, every lane is watched',
    hint: 'The bell above the yard is silent until street IX. Two lanes and the yard round — pick your beats.',
    seed: 'bell',
    map: [
      '#############',
      '#P.........D#',
      '#..##....##.#',
      '#...........#',
      '#.##..D..##.#',
      '#...........#',
      '#....##.....#',
      '#G....D.....#',
      '#############',
    ],
    guards: [
      { patrol: laneEW(3, 2, 10), offset: 0 },
      { patrol: laneEW(5, 3, 11), offset: 0 },
      { patrol: laneNS(6, 1, 5), offset: 7 },
    ],
    par: 37, budget: 41,
  },
  {
    roman: 'VII', name: 'The Shadowed Arcade', sub: 'Dark alcoves line every lane',
    hint: 'The alcoves wake tonight: stand in the dark recess and his lantern cannot catch you — but never let him step beside you.',
    seed: 'shadow',
    map: [
      '#############',
      '#P..s....s.D#',
      '#....##.....#',
      '#..s.....##.#',
      '#.....D.....#',
      '#.##....s...#',
      '#G....D...s.#',
      '#############',
    ],
    guards: [
      { patrol: laneEW(3, 2, 7), offset: 6 },
      { patrol: laneEW(5, 5, 10), offset: 2 },
    ],
    par: 36, budget: 40,
  },
  {
    roman: 'VIII', name: 'The Gravel Court', sub: 'Loose stones underfoot — and the gate to the south-east',
    hint: 'Your pebble pouch is untied: press F to throw toward your last step. A watchman who hears it turns and misses his patrol step. Three pebbles.',
    seed: 'pebble',
    map: [
      '#############',
      '#P....D.....#',
      '#..##......D#',
      '#...........#',
      '#....##..##.#',
      '#D..........#',
      '#...##......#',
      '#..........G#',
      '#############',
    ],
    guards: [
      { patrol: laneEW(3, 3, 9), offset: 7 },
      { patrol: laneNS(11, 3, 6), offset: 1 },
      { patrol: laneEW(5, 4, 9), offset: 6 },
    ],
    par: 38, budget: 42,
  },
  {
    roman: 'IX', name: 'Six Beats to the Bell', sub: 'The bell frame looms over the yard',
    hint: 'The curfew bell wakes: every sixth move it tolls and the watchmen halt, listening. Count the chip, cross on the toll.',
    seed: 'bell',
    map: [
      '#############',
      '#P.........D#',
      '#..##...##..#',
      '#...........#',
      '#....D......#',
      '#.##.....##.#',
      '#...........#',
      '#G...D......#',
      '#############',
    ],
    guards: [
      { patrol: laneEW(3, 2, 8), offset: 3 },
      { patrol: laneEW(6, 5, 11), offset: 4 },
      { patrol: laneNS(6, 3, 6), offset: 3 },
    ],
    par: 39, budget: 43,
  },
  {
    roman: 'X', name: 'Arcade and Gravel', sub: 'Four parcels where the arcade meets the court',
    hint: 'Alcoves, pebbles and the bell together now. Shade to wait in, a stone to turn a lantern, a toll to cross on.',
    seed: 'shadow',
    map: [
      '###############',
      '#P..s......s.D#',
      '#....##.......#',
      '#..s..s....##.#',
      '#......D......#',
      '#.##..s...s...#',
      '#....D....##..#',
      '#G......D...s.#',
      '###############',
    ],
    guards: [
      { patrol: laneEW(3, 2, 8), offset: 7 },
      { patrol: laneEW(5, 6, 12), offset: 3 },
      { patrol: laneNS(13, 2, 5), offset: 5 },
    ],
    par: 37, budget: 41,
  },
  {
    roman: 'XI', name: 'The Tolling Arcade', sub: 'A breath before the last round',
    hint: 'All three tricks, and a breath before the last round. Spend pebbles only where shade and the bell cannot help.',
    seed: 'bell',
    map: [
      '###############',
      '#P.....s.....D#',
      '#..##......##.#',
      '#....s........#',
      '#....D....s...#',
      '#.##......##..#',
      '#..D.....s....#',
      '#G.....s...D..#',
      '###############',
    ],
    guards: [
      { patrol: laneEW(3, 3, 9), offset: 11 },
      { patrol: laneEW(6, 5, 12), offset: 10 },
      { patrol: laneNS(7, 3, 6), offset: 2 },
    ],
    par: 39, budget: 43,
  },
  {
    roman: 'XII', name: 'The Last Round Before Dawn', sub: 'Five parcels, four watchmen, one gate',
    hint: 'Every lane watched, dawn coming. Shade, stone and bell — this is the round the log will remember.',
    seed: 'shadow',
    map: [
      '###############',
      '#P..s......s.D#',
      '#....##....##.#',
      '#..s..........#',
      '#.##..D....s..#',
      '#......##...s.#',
      '#..Ds.....s.D.#',
      '#G.....D......#',
      '###############',
    ],
    guards: [
      { patrol: laneEW(3, 2, 8), offset: 2 },
      { patrol: laneEW(5, 9, 13), offset: 6 },
      { patrol: laneNS(13, 2, 5), offset: 5 },
      { patrol: laneNS(4, 4, 7), offset: 5 },
    ],
    par: 49, budget: 53,
  },
];

export const LEVELS = STREET_DEFS.map((def, i) => ({
  index: i + 1,
  roman: def.roman, name: def.name, sub: def.sub, hint: def.hint, seed: def.seed || null,
  ...parseMap(def.map),
  map: def.map,
  guards: def.guards.map((g) => ({
    patrol: g.patrol.map(([x, y]) => ({ x, y })),
    offset: g.offset,
  })),
  par: def.par, budget: def.budget,
  systems: systemsFor(i + 1),
}));

// All twelve streets are built; depth systems unsealed at M4
// street by street (VII/VIII/IX teach, X–XII combine).
export const SEALED_STREETS = [];

export function isWall(level, x, y) {
  if (x < 0 || y < 0 || x >= level.w || y >= level.h) return true;
  if (!level._wallSet) level._wallSet = new Set(level.walls.map((w) => w.x + ',' + w.y));
  return level._wallSet.has(x + ',' + y);
}

// Watchman positions/facings after `moves` porter moves. Facing is
// the direction of his next patrol step.
export function guardsAt(level, moves) {
  return level.guards.map((g) => {
    const n = g.patrol.length;
    const pos = g.patrol[(g.offset + moves) % n];
    const next = g.patrol[(g.offset + moves + 1) % n];
    const facing = DIR_ORDER.find(
      (d) => pos.x + DIRS[d].dx === next.x && pos.y + DIRS[d].dy === next.y) || 'S';
    return { x: pos.x, y: pos.y, facing };
  });
}

// Lantern-lit cells for one watchman: the four cells beside him
// plus the lane ahead — two cells of throw in his facing
// direction — stopped by house fronts. Returns a Set of "x,y"
// keys, excluding the watchman's own cell. (A three-cell throw
// made a full-height vertical patrol an impassable wall in
// tuning; two cells keeps every crossing a timing decision.)
export const LANTERN_THROW = 2;
export function visionCells(level, guard) {
  if (!level._visionCache) level._visionCache = new Map();
  const cacheKey = guard.x + ',' + guard.y + guard.facing;
  const cached = level._visionCache.get(cacheKey);
  if (cached) return cached;
  const cells = new Set();
  for (const d of DIR_ORDER) {
    const nx = guard.x + DIRS[d].dx, ny = guard.y + DIRS[d].dy;
    if (!isWall(level, nx, ny)) cells.add(nx + ',' + ny);
  }
  const d = DIRS[guard.facing];
  for (let i = 1; i <= LANTERN_THROW; i++) {
    const nx = guard.x + d.dx * i, ny = guard.y + d.dy * i;
    if (isWall(level, nx, ny)) break;
    cells.add(nx + ',' + ny);
  }
  level._visionCache.set(cacheKey, cells);
  return cells;
}

// Why the porter at (x,y) is caught by these watchmen, or null.
// Reasons: 'watchman' (same cell), 'adjacent' (beside him),
// 'lantern' (in the throw ahead). Where shadow alcoves are awake
// (VII, X–XII) a porter standing in shadow is forgiven 'lantern'
// only — adjacent and watchman still catch.
export function caughtBy(level, x, y, guards) {
  const shadowed = level.systems?.shadow && inShadow(level, x, y);
  for (let i = 0; i < guards.length; i++) {
    const g = guards[i];
    if (g.x === x && g.y === y) return { guard: i, reason: 'watchman' };
    if (Math.abs(g.x - x) + Math.abs(g.y - y) === 1) return { guard: i, reason: 'adjacent' };
    if (!shadowed && visionCells(level, g).has(x + ',' + y)) return { guard: i, reason: 'lantern' };
  }
  return null;
}

// Facing of a patrol at loop index idx: direction of next step.
function patrolFacing(level, gi, idx) {
  const g = level.guards[gi];
  const pos = g.patrol[idx % g.patrol.length];
  const next = g.patrol[(idx + 1) % g.patrol.length];
  return DIR_ORDER.find(
    (d) => pos.x + DIRS[d].dx === next.x && pos.y + DIRS[d].dy === next.y) || 'S';
}

// Live watchmen from a state: patrol index + facing are state now
// (pebbles turn a man and stall his loop; the bell halts all), so
// position is no longer a pure function of moves. guardsAt(level,
// moves) above remains the undisturbed patrol, for the menu.
export function guardsOf(level, state) {
  return state.guards.map((g, i) => {
    const pos = level.guards[i].patrol[g.idx];
    return { x: pos.x, y: pos.y, facing: g.facing, distracted: !!g.distractedTo };
  });
}

export function initialState(level) {
  return {
    x: level.start.x, y: level.start.y,
    delivered: level.doors.map(() => false),
    moves: 0,
    status: 'sneaking', // 'sneaking' | 'caught' | 'spent' | 'home'
    rank: null,
    caughtReason: null,
    caughtPhase: null, // 'step' | 'patrol' — who moved into whom
    lastDir: 'E', // pebble throw direction; east at street start
    pebbles: level.systems?.pebbles ? PEBBLES_PER_STREET : 0,
    guards: level.guards.map((g, i) => ({
      idx: g.offset % g.patrol.length,
      facing: patrolFacing(level, i, g.offset),
      distractedTo: null, // facing a heard pebble; misses next patrol step
    })),
  };
}

export function rankFor(level, moves) {
  if (moves <= level.par) return 'S';
  if (moves <= level.par + 2) return 'A';
  if (moves <= level.budget) return 'B';
  return null;
}

// One porter action: 'N'|'E'|'S'|'W'|'.' (wait)|'F' (throw a
// pebble toward lastDir, where pebbles are awake). Pure: returns
// { state, events, denied }. A denied step (house front / town
// wall / wall in the face / empty pouch / sealed system) costs no
// move and the watchmen do not advance. Resolution order (binding,
// GOAL.md): porter steps/waits/throws → delivery → caught check
// against the watchmen as they stand → home check (all delivered
// + on gate, before the watchmen move; no bell tolls on the move
// that reaches the gate) → bell check → watchmen patrol (or halt
// on the toll, or turn toward a heard pebble and miss the step) →
// caught check again → spent check. A pebble heard on a bell beat
// is not forgotten: the turn is owed on the next patrol beat.
export function step(level, state, action) {
  if (state.status !== 'sneaking') return { state, events: [], denied: 'over' };
  const events = [];
  let { x, y } = state;
  let lastDir = state.lastDir;
  let pebbles = state.pebbles;
  let guards = state.guards.map((g) => ({ ...g }));
  if (action === THROW) {
    if (!level.systems?.pebbles) {
      return { state, events: [{ type: 'denied', reason: 'sealed', dir: lastDir }], denied: 'sealed' };
    }
    if (pebbles <= 0) {
      return { state, events: [{ type: 'denied', reason: 'pouch', dir: lastDir }], denied: 'pouch' };
    }
    const toss = pebbleThrow(level, state, lastDir, guardsOf(level, state));
    if (!toss) {
      return { state, events: [{ type: 'denied', reason: 'face', dir: lastDir }], denied: 'face' };
    }
    pebbles -= 1;
    for (const gi of toss.distracted) {
      const pos = level.guards[gi].patrol[guards[gi].idx];
      guards[gi].distractedTo = faceToward(pos, toss.landing);
    }
    events.push({
      type: 'throw', dir: lastDir, landing: toss.landing,
      distracted: toss.distracted.slice(), pebbles,
    });
  } else if (action !== WAIT) {
    const d = DIRS[action];
    if (!d) return { state, events: [], denied: 'unknown' };
    const nx = x + d.dx, ny = y + d.dy;
    if (nx < 0 || ny < 0 || nx >= level.w || ny >= level.h) {
      return { state, events: [{ type: 'denied', reason: 'edge', dir: action }], denied: 'edge' };
    }
    if (isWall(level, nx, ny)) {
      return { state, events: [{ type: 'denied', reason: 'house', dir: action }], denied: 'house' };
    }
    x = nx; y = ny; lastDir = action;
    events.push({ type: 'step', dir: action, to: { x, y } });
  } else {
    events.push({ type: 'wait', at: { x, y } });
  }
  const moves = state.moves + 1;
  const delivered = state.delivered.slice();
  level.doors.forEach((door, i) => {
    if (!delivered[i] && door.x === x && door.y === y) {
      delivered[i] = true;
      events.push({ type: 'delivered', door: i, left: delivered.filter((v) => !v).length });
    }
  });
  const base = { ...state, x, y, delivered, moves, lastDir, pebbles, guards };
  const caughtNow = caughtBy(level, x, y, guardsOf(level, base));
  if (caughtNow) {
    events.push({ type: 'caught', ...caughtNow, phase: 'step' });
    return { state: { ...base, status: 'caught', caughtReason: caughtNow.reason, caughtPhase: 'step' }, events, denied: null };
  }
  if (delivered.every(Boolean) && x === level.gate.x && y === level.gate.y) {
    const rank = rankFor(level, moves);
    events.push({ type: 'home', moves, rank });
    return { state: { ...base, status: 'home', rank }, events, denied: null };
  }
  // Watchmen beat: bell halt > pebble turn > patrol step.
  const tolls = !!(level.systems?.bell && bellTurn(moves));
  if (tolls) events.push({ type: 'bell', moves });
  guards = guards.map((g, i) => {
    if (tolls) return g; // halt: hold cell and facing, listening
    if (g.distractedTo) {
      events.push({ type: 'distracted', guard: i, facing: g.distractedTo });
      return { idx: g.idx, facing: g.distractedTo, distractedTo: null };
    }
    const idx = (g.idx + 1) % level.guards[i].patrol.length;
    return { idx, facing: patrolFacing(level, i, idx), distractedTo: null };
  });
  const after = { ...base, guards };
  const caughtAfter = caughtBy(level, x, y, guardsOf(level, after));
  if (caughtAfter) {
    events.push({ type: 'caught', ...caughtAfter, phase: 'patrol' });
    return { state: { ...after, status: 'caught', caughtReason: caughtAfter.reason, caughtPhase: 'patrol' }, events, denied: null };
  }
  if (moves >= level.budget) {
    events.push({ type: 'spent', moves });
    return { state: { ...after, status: 'spent' }, events, denied: null };
  }
  return { state: after, events, denied: null };
}

export function legalActions(level, state) {
  if (state.status !== 'sneaking') return [];
  const acts = [];
  for (const d of DIR_ORDER) {
    const nx = state.x + DIRS[d].dx, ny = state.y + DIRS[d].dy;
    if (!isWall(level, nx, ny)) acts.push(d);
  }
  acts.push(WAIT);
  if (level.systems?.pebbles && state.pebbles > 0 &&
      pebbleThrow(level, state, state.lastDir, guardsOf(level, state))) {
    acts.push(THROW);
  }
  return acts;
}

// Moves until the next bell toll (for the countdown chip), or
// null where the bell is not awake.
export function bellCountdown(level, state) {
  if (!level.systems?.bell) return null;
  return BELL_EVERY - (state.moves % BELL_EVERY);
}

// Exact A* over (porter cell, delivered mask, per-guard patrol
// index/facing/distraction, pebbles left, last step direction,
// moves mod 6 for the bell). Finite state, admissible heuristic
// (shortest Manhattan route through the undelivered doors to the
// gate, ignoring walls and watchmen), so the first home state
// popped proves par. Returns { par, line } with line a string of
// N/E/S/W/./F actions, or null if unwinnable. `override` merges
// into level.systems — the ablation switch: solve(level,
// { shadow: false }) proves what the street costs with that
// system put back to sleep. Throws no watchman hears are pruned:
// waiting dominates them exactly (same beat, pouch unspent).
export function solve(level, override = null) {
  const lv = override
    ? { ...level, systems: { ...level.systems, ...override } }
    : level;
  const wide = { ...lv, budget: Number.MAX_SAFE_INTEGER };
  const manh = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
  const heuristic = (s) => {
    const left = lv.doors.filter((d, i) => !s.delivered[i]);
    if (!left.length) return manh(s, lv.gate);
    // exact TSP over <=5 doors, Manhattan legs
    let best = Infinity;
    const permute = (rest, at, acc) => {
      if (acc >= best) return;
      if (!rest.length) { best = Math.min(best, acc + manh(at, lv.gate)); return; }
      rest.forEach((d, i) => permute(
        rest.filter((_, j) => j !== i), d, acc + manh(at, d)));
    };
    permute(left, s, 0);
    return best;
  };
  const key = (s) =>
    s.x + ',' + s.y + '|' + s.delivered.map((v) => (v ? 1 : 0)).join('') +
    '|' + s.guards.map((g) => g.idx + g.facing + (g.distractedTo || '-')).join(',') +
    (lv.systems.pebbles ? '|' + s.pebbles + s.lastDir : '') +
    (lv.systems.bell ? '|' + (s.moves % BELL_EVERY) : '');
  const start = initialState(lv);
  const bestG = new Map([[key(start), 0]]);
  // binary heap by f, ties to the deeper node
  const heap = [{ s: start, line: '', f: heuristic(start), g: 0 }];
  const push = (node) => {
    heap.push(node);
    let i = heap.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heap[p].f < heap[i].f || (heap[p].f === heap[i].f && heap[p].g >= heap[i].g)) break;
      [heap[p], heap[i]] = [heap[i], heap[p]]; i = p;
    }
  };
  const pop = () => {
    const top = heap[0], last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        let m = i;
        const l = 2 * i + 1, r = l + 1;
        if (l < heap.length && (heap[l].f < heap[m].f ||
            (heap[l].f === heap[m].f && heap[l].g > heap[m].g))) m = l;
        if (r < heap.length && (heap[r].f < heap[m].f ||
            (heap[r].f === heap[m].f && heap[r].g > heap[m].g))) m = r;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i], heap[m]]; i = m;
      }
    }
    return top;
  };
  while (heap.length) {
    const { s, line, g } = pop();
    if (g > (bestG.get(key(s)) ?? Infinity)) continue;
    if (s.status === 'home') return { par: s.moves, line };
    for (const a of [...DIR_ORDER, WAIT, THROW]) {
      if (a === THROW) {
        if (!lv.systems.pebbles || s.pebbles <= 0) continue;
        const toss = pebbleThrow(lv, s, s.lastDir, guardsOf(lv, s));
        if (!toss || !toss.distracted.length) continue;
      }
      const r = step(wide, s, a);
      if (r.denied || r.state.status === 'caught' || r.state.status === 'spent') continue;
      const k = key(r.state);
      if (r.state.moves >= (bestG.get(k) ?? Infinity)) continue;
      bestG.set(k, r.state.moves);
      push({ s: r.state, line: line + a, g: r.state.moves, f: r.state.moves + heuristic(r.state) });
    }
  }
  return null;
}

// Replay an action line from street start; returns final state
// plus the full event log. Used by bots and the render check.
export function replay(level, line) {
  let state = initialState(level);
  const events = [];
  for (const a of line) {
    const r = step(level, state, a);
    state = r.state;
    events.push(...r.events);
    if (state.status !== 'sneaking') break;
  }
  return { state, events };
}
