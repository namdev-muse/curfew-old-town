// Curfew in the Old Town v0.5.1 — bot certification.
// Solver must clear at par (rank S); the greedy straight-to-target
// porter (nearest undelivered door, then gate; legal step that
// most reduces Manhattan distance, ties N/E/S/W, wait last; never
// looks at the watchmen) must fail every street; random legal
// stepping must win <=5% of 2000 seeded trials; waiting forever
// must never win.
import {
  LEVELS, DIRS, DIR_ORDER, WAIT,
  initialState, step, legalActions, solve, replay,
} from '../physics.js';

let passed = 0, failed = 0;
function check(name, cond, extra) {
  if (cond) { passed++; console.log('  PASS ' + name); }
  else { failed++; console.error('  FAIL ' + name + (extra !== undefined ? ' — ' + extra : '')); }
}
function rng(seed) {
  return () => {
    seed |= 0; seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
export function greedyRun(level) {
  let s = initialState(level);
  let line = '';
  while (s.status === 'sneaking') {
    const targets = level.doors.filter((d, j) => !s.delivered[j]);
    const t = targets.length
      ? targets.reduce((a, b) =>
          Math.abs(a.x - s.x) + Math.abs(a.y - s.y) <= Math.abs(b.x - s.x) + Math.abs(b.y - s.y) ? a : b)
      : level.gate;
    let best = null, bd = Infinity;
    for (const a of [...DIR_ORDER, WAIT]) {
      if (!legalActions(level, s).includes(a)) continue;
      const nx = s.x + (DIRS[a]?.dx || 0), ny = s.y + (DIRS[a]?.dy || 0);
      const d = Math.abs(t.x - nx) + Math.abs(t.y - ny);
      if (d < bd) { bd = d; best = a; }
    }
    line += best;
    s = step(level, s, best).state;
  }
  return { state: s, line };
}

const metrics = {};
for (const level of LEVELS) {
  const sol = solve(level);
  check(`street ${level.roman} solver par ${level.par}`,
    sol && sol.par === level.par, sol && sol.par);
  const end = replay(level, sol.line);
  check(`street ${level.roman} solver line rank S`,
    end.state.status === 'home' && end.state.rank === 'S');
  const greedy = greedyRun(level);
  check(`street ${level.roman} greedy fails (${greedy.state.status} @${greedy.state.moves})`,
    greedy.state.status !== 'home');
  const rand = rng(20270101 + level.index);
  let wins = 0;
  const trials = 2000;
  for (let i = 0; i < trials; i++) {
    let s = initialState(level);
    while (s.status === 'sneaking') {
      const acts = legalActions(level, s);
      s = step(level, s, acts[Math.floor(rand() * acts.length)]).state;
    }
    if (s.status === 'home') wins++;
  }
  check(`street ${level.roman} random wins ${wins}/${trials} <=5%`, wins / trials <= 0.05);
  let s = initialState(level);
  while (s.status === 'sneaking') s = step(level, s, WAIT).state;
  check(`street ${level.roman} wait-forever never wins (${s.status})`, s.status !== 'home');
  const ablation = {};
  for (const sys of ['shadow', 'pebbles', 'bell']) {
    if (!level.systems[sys]) continue;
    const abl = solve(level, { [sys]: false });
    ablation[sys] = abl ? abl.par : null;
    check(`street ${level.roman} ${sys} ablation dearer/no line (${ablation[sys]} > ${level.par})`,
      !abl || abl.par > level.par);
  }
  metrics[level.roman] = { ablation,
    par: level.par, budget: level.budget, solverLine: sol.line,
    greedy: { status: greedy.state.status, moves: greedy.state.moves,
      caughtReason: greedy.state.caughtReason, line: greedy.line },
    randomWins: wins, randomTrials: trials,
    waitForever: s.status,
  };
  console.log(`  street ${level.roman}: par ${level.par} line ${sol.line} | ` +
    `greedy ${greedy.state.status}@${greedy.state.moves} (${greedy.state.caughtReason || '-'}) | ` +
    `random ${wins}/${trials} | wait-forever ${s.status}`);
}
console.log('METRICS ' + JSON.stringify(metrics));
console.log('bot: ' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
