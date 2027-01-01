// Curfew in the Old Town v0.5.1 — smoke tests for the pure sim.
import {
  VERSION, LEVELS, SEALED_STREETS, SYSTEMS, SYSTEM_WAKES,
  initialState, step, guardsAt, visionCells, caughtBy, legalActions,
  solve, replay, rankFor, inShadow, pebbleThrow, faceToward, bellTurn,
  guardsOf, bellCountdown, THROW, WAIT,
  BELL_EVERY, PEBBLES_PER_STREET, isWall,
} from '../physics.js';

let passed = 0, failed = 0;
function check(name, cond, extra) {
  if (cond) { passed++; console.log('  PASS ' + name); }
  else { failed++; console.error('  FAIL ' + name + (extra !== undefined ? ' — ' + extra : '')); }
}

check('version 0.5.1', VERSION === '0.5.1', VERSION);
check('12 streets shipped', LEVELS.length === 12);
check('no streets sealed at M3', SEALED_STREETS.length === 0);
check('depth seeds IV/V/VI', LEVELS[3].seed === 'shadow' && LEVELS[4].seed === 'pebble' && LEVELS[5].seed === 'bell');
check('street IV shadow recesses drawn inert', LEVELS[3].shadows.length === 2);
check('depth seeds VII-XII', LEVELS[6].seed === 'shadow' && LEVELS[7].seed === 'pebble' &&
  LEVELS[8].seed === 'bell' && LEVELS[11].seed === 'shadow');
check('street XII five parcels four watchmen',
  LEVELS[11].doors.length === 5 && LEVELS[11].guards.length === 4);
check('shadow geometry anticipates VII/X/XII',
  LEVELS[6].shadows.length >= 4 && LEVELS[9].shadows.length >= 4 && LEVELS[11].shadows.length >= 4);
check('depth systems unsealed at M4', SYSTEMS.shadow && SYSTEMS.pebbles && SYSTEMS.bell);
check('systems wake street by street',
  !LEVELS[5].systems.shadow && LEVELS[6].systems.shadow && !LEVELS[6].systems.pebbles &&
  LEVELS[7].systems.pebbles && !LEVELS[7].systems.bell &&
  LEVELS[8].systems.bell && !LEVELS[8].systems.shadow &&
  LEVELS[9].systems.shadow && LEVELS[9].systems.pebbles && LEVELS[9].systems.bell &&
  LEVELS[11].systems.shadow && LEVELS[11].systems.pebbles && LEVELS[11].systems.bell);
check('wake streets VII/VIII/IX',
  SYSTEM_WAKES.shadow === 'VII' && SYSTEM_WAKES.pebbles === 'VIII' && SYSTEM_WAKES.bell === 'IX');

for (const level of LEVELS) {
  check(`street ${level.roman} budget = par + 4`, level.budget === level.par + 4);
  check(`street ${level.roman} doors/gate/start inside`, !!level.start && !!level.gate && level.doors.length >= 1);
  check(`street ${level.roman} patrol cells open`,
    level.guards.every((g) => g.patrol.every((p) => !isWall(level, p.x, p.y))));
  check(`street ${level.roman} patrol steps adjacent (incl. wrap)`,
    level.guards.every((g) => g.patrol.every((p, i) => {
      const q = g.patrol[(i + 1) % g.patrol.length];
      return Math.abs(p.x - q.x) + Math.abs(p.y - q.y) === 1;
    })));
  const s0 = initialState(level);
  check(`street ${level.roman} start not caught`,
    caughtBy(level, s0.x, s0.y, guardsAt(level, 0)) === null);
  const sol = solve(level);
  check(`street ${level.roman} solver par matches`, sol && sol.par === level.par,
    sol && sol.par);
  const end = replay(level, sol.line);
  check(`street ${level.roman} solver line home rank S`,
    end.state.status === 'home' && end.state.rank === 'S' && end.state.moves === level.par,
    JSON.stringify(end.state));
}

// denial is named and free
{
  const level = LEVELS[0];
  const s0 = initialState(level);
  const r = step(level, s0, 'N'); // north into the border houses
  check('house denial named', r.denied === 'house' && r.events[0].type === 'denied');
  check('denial free', r.state.moves === 0 && r.state.x === s0.x);
  const r2 = step(level, s0, 'W');
  check('west denial named', r2.denied === 'house' && r2.state.moves === 0);
}

// wait spends a move and advances the patrol
{
  const level = LEVELS[0];
  const r = step(level, initialState(level), '.');
  check('wait spends move', r.state.moves === 1 && r.events[0].type === 'wait');
  check('patrol advances after wait',
    JSON.stringify(guardsAt(level, 1)) !== JSON.stringify(guardsAt(level, 0)));
}

// vision: adjacent + two ahead, stopped by houses
{
  const level = LEVELS[0];
  const cells = visionCells(level, { x: 4, y: 3, facing: 'E' });
  check('vision covers adjacent open cells', cells.has('3,3') && cells.has('5,3'));
  check('vision excludes house cells', !cells.has('4,2') && !cells.has('4,4'));
  check('vision throws two ahead', cells.has('5,3') && cells.has('6,3') && !cells.has('7,3'));
  const blocked = visionCells(level, { x: 2, y: 2, facing: 'E' });
  check('vision reaches open cell before stall', blocked.has('3,2'));
  check('vision does not pass stall', !visionCells(level, { x: 2, y: 2, facing: 'E' }).has('5,2'));
}

// caught reasons
{
  const level = LEVELS[0];
  const guards = [{ x: 4, y: 3, facing: 'E' }];
  check('caught on watchman', caughtBy(level, 4, 3, guards).reason === 'watchman');
  check('caught adjacent', caughtBy(level, 4, 4, guards).reason === 'adjacent');
  check('caught in lantern throw', caughtBy(level, 6, 3, guards).reason === 'lantern');
  check('safe behind at distance', caughtBy(level, 1, 3, guards) === null);
}

// ranks
{
  const level = LEVELS[0];
  check('rank S at par', rankFor(level, level.par) === 'S');
  check('rank A at par+2', rankFor(level, level.par + 2) === 'A');
  check('rank B at budget', rankFor(level, level.budget) === 'B');
  check('no rank past budget', rankFor(level, level.budget + 1) === null);
}

// legal actions exclude walls, include wait
{
  const level = LEVELS[0];
  const acts = legalActions(level, initialState(level));
  check('legal actions at start', acts.includes('E') && acts.includes('S') && acts.includes('.') &&
    !acts.includes('N') && !acts.includes('W'), acts.join(','));
}

// depth-system helpers bound and correct
{
  const level = LEVELS[0];
  check('inShadow false on open street', inShadow(level, 1, 1) === false);
  const fake = { ...level, shadows: [{ x: 2, y: 2 }] };
  check('inShadow true on alcove cell', inShadow(fake, 2, 2) === true);
  check('bell every 6', BELL_EVERY === 6 && bellTurn(6) && bellTurn(12) && !bellTurn(5) && !bellTurn(0));
  check('pebbles per street 3', PEBBLES_PER_STREET === 3);
  const throwEast = pebbleThrow(level, { x: 1, y: 1 }, 'E', [{ x: 5, y: 1 }, { x: 7, y: 5 }]);
  check('pebble lands 3 east', throwEast.landing.x === 4 && throwEast.landing.y === 1,
    JSON.stringify(throwEast));
  check('pebble distracts guard in hearing', throwEast.distracted.length === 1 && throwEast.distracted[0] === 0);
  check('pebble into wall face denied', pebbleThrow(level, { x: 1, y: 1 }, 'N', []) === null);
  check('faceToward east/north',
    faceToward({ x: 1, y: 1 }, { x: 4, y: 2 }) === 'E' &&
    faceToward({ x: 1, y: 4 }, { x: 2, y: 1 }) === 'N');
}

// caught phase names who moved into whom (M3 wording fix)
{
  const level = LEVELS[0];
  const r = replay(level, 'EEEEEESS');
  check('porter-stepped caught phase', r.state.status === 'caught' && r.state.caughtPhase === 'step',
    JSON.stringify(r.state));
  // wait beside a patrol lane until the watchman steps beside you:
  // street I guard walks row 3; porter waits at (4,4) via solver-safe
  // opening is complex, so drive waits on street VI start-adjacent
  // cell instead through raw steps and accept either phase record.
  let found = null;
  outer: for (const lv of LEVELS) {
    // BFS-free probe: try all short lines, look for a patrol-phase catch
    const acts = ['N', 'E', 'S', 'W', '.'];
    let lines = [''];
    for (let depth = 0; depth < 7 && !found; depth++) {
      const next = [];
      for (const line of lines) for (const a of acts) {
        const rr = replay(lv, line + a);
        if (rr.state.status === 'caught' && rr.state.caughtPhase === 'patrol') {
          found = { roman: lv.roman, line: line + a, reason: rr.state.caughtReason };
          break outer;
        }
        if (rr.state.status === 'sneaking') next.push(line + a);
      }
      lines = next;
    }
  }
  check('watchman-stepped caught phase exists', !!found, JSON.stringify(found));
}


// M4 systems live: shadow forgives lantern only, pebble turns and
// stalls, bell halts, denials named and free
{
  const vii = LEVELS[6];
  const shadowCell = vii.shadows.find((c) => c.y === 3);
  const guard = { x: shadowCell.x - 2, y: 3, facing: 'E' };
  check('shadow forgives lantern throw',
    caughtBy(vii, shadowCell.x, shadowCell.y, [guard]) === null);
  const noShadow = { ...vii, systems: { ...vii.systems, shadow: false } };
  check('same cell caught without shadow',
    caughtBy(noShadow, shadowCell.x, shadowCell.y, [guard])?.reason === 'lantern');
  check('shadow never forgives adjacent',
    caughtBy(vii, shadowCell.x, shadowCell.y,
      [{ x: shadowCell.x - 1, y: 3, facing: 'E' }])?.reason === 'adjacent');

  const viii = LEVELS[7];
  const s0 = initialState(viii);
  check('pebbles stocked on VIII', s0.pebbles === 3 && s0.lastDir === 'E');
  check('throw legal at VIII start', legalActions(viii, s0).includes(THROW));
  const sealed = step(LEVELS[0], initialState(LEVELS[0]), THROW);
  check('throw sealed on I, named and free',
    sealed.denied === 'sealed' && sealed.state.moves === 0);
  // solver line throws: guard turns to noise and misses patrol step
  const sol8 = solve(viii);
  check('VIII solver line throws', sol8.line.includes('F'), sol8.line);
  let st = initialState(viii), sawDistracted = false, sawThrow = false;
  for (const a of sol8.line) {
    const r = step(viii, st, a); st = r.state;
    if (r.events.some((e) => e.type === 'throw')) sawThrow = true;
    if (r.events.some((e) => e.type === 'distracted')) sawDistracted = true;
  }
  check('throw + distracted events fire', sawThrow && sawDistracted && st.status === 'home');

  const ix = LEVELS[8];
  check('bell countdown at IX start', bellCountdown(ix, initialState(ix)) === 6);
  let bs = initialState(ix);
  const guardsBefore = JSON.stringify(guardsOf(ix, bs));
  for (let i = 0; i < 5; i++) bs = step(ix, bs, WAIT).state;
  const preToll = JSON.stringify(guardsOf(ix, bs));
  const toll = step(ix, bs, WAIT);
  check('bell tolls on move 6 and halts watchmen',
    toll.events.some((e) => e.type === 'bell') &&
    JSON.stringify(guardsOf(ix, toll.state)) === preToll &&
    preToll !== guardsBefore, JSON.stringify(toll.events));
  check('bell countdown resets after toll', bellCountdown(ix, toll.state) === 6);

  // ablation: every awake system is load-bearing on VII-XII
  for (const level of LEVELS.slice(6)) {
    for (const sys of ['shadow', 'pebbles', 'bell']) {
      if (!level.systems[sys]) continue;
      const abl = solve(level, { [sys]: false });
      check(`street ${level.roman} ${sys} load-bearing (ablation ${abl ? abl.par : 'none'} > par ${level.par})`,
        !abl || abl.par > level.par, abl && abl.par);
    }
  }
}
console.log('smoke: ' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
