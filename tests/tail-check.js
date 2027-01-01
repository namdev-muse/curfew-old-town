// Curfew in the Old Town v0.4.0 — tail check: shipped files,
// version strings, identity hygiene.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
let passed = 0, failed = 0;
function check(name, cond, extra) {
  if (cond) { passed++; console.log('  PASS ' + name); }
  else { failed++; console.error('  FAIL ' + name + (extra !== undefined ? ' — ' + extra : '')); }
}

for (const f of ['index.html', 'style.css', 'game.js', 'physics.js', 'README.md',
  'docs/DEVLOG.md', 'favicon.svg', 'LICENSE', 'package.json']) {
  check('ships ' + f, fs.existsSync(path.join(ROOT, f)));
}
const pkg = JSON.parse(read('package.json'));
check('package version 0.4.0', pkg.version === '0.4.0', pkg.version);
check('package name curfew-old-town', pkg.name === 'curfew-old-town');
const index = read('index.html');
check('style cache-bust 0.4.0', index.includes('style.css?v=0.4.0'));
check('game cache-bust 0.4.0', index.includes('game.js?v=0.4.0'));
check('title present', index.includes('Curfew in the Old Town'));
check('unpkg three 0.160.0 import map',
  index.includes('https://unpkg.com/three@0.160.0/build/three.module.js'));
check('settings wired in markup',
  index.includes('set-shake') && index.includes('set-flash') &&
  index.includes('set-volume'));
check('notice-board UI shipped',
  index.includes('id="notice-board"') && index.includes('id="street-list"') &&
  index.includes('id="log-card"'));
check('rule chips + throw button in HUD', index.includes('id="rule-chips"') && index.includes('id="throw-btn"'));
const game = read('game.js');
check('game.js header version 0.4.0', game.includes('Curfew in the Old Town v0.4.0'));
check('physics import cache-bust 0.4.0', game.includes('physics.js?v=0.4.0'));
check('test hook window.__curfew', game.includes('window.__curfew'));
check('DPR capped at 1.75', game.includes('Math.min(window.devicePixelRatio || 1, 1.75)'));
check('deep links supported', game.includes("params.get('level')") &&
  game.includes("params.get('unlock')"));
check('ACES tone mapping', game.includes('ACESFilmicToneMapping'));
check('authored porter/watchman shipped',
  game.includes('buildPorter') && game.includes('buildWatchman') &&
  game.includes('buildDoorProp') && game.includes('buildGateProp'));
check('settings persisted', game.includes('curfew-old-town-settings'));
check('no neon identity', !/neon/i.test(game) && !/neon/i.test(index));
check('no buoy/falcon leftovers',
  !/buoy|falcon/i.test(game) && !/buoy|falcon/i.test(index));
const physics = read('physics.js');
check('physics header version 0.4.0', physics.includes('Curfew in the Old Town v0.4.0'));
check('physics VERSION 0.4.0', physics.includes("VERSION = '0.4.0'"));
check('streets VII-XII in sim',
  /The Shadowed Arcade/.test(physics) && /The Gravel Court/.test(physics) &&
  /Six Beats to the Bell/.test(physics) && /Arcade and Gravel/.test(physics) &&
  /The Tolling Arcade/.test(physics) && /The Last Round Before Dawn/.test(physics));
check('readability cutaway shipped',
  game.includes('foregroundHouses') && game.includes('caughtText') &&
  physics.includes('caughtPhase'));
check('streets I-VI in sim',
  /The First Round/.test(physics) && /Two Doors, Two Lanterns/.test(physics) &&
  /The Market Cross/.test(physics) && /Under the Eaves/.test(physics) &&
  /Cooper/.test(physics) && /The Bell Yard/.test(physics));
check('cell-ownership rings shipped', game.includes('cellRing') && game.includes('stallAwnings'));
check('sim has no DOM', !physics.includes('document.') && !physics.includes('window.'));
check('sim has no Math.random', !physics.includes('Math.random'));
check('depth systems unsealed in sim',
  physics.includes('shadow: true, pebbles: true, bell: true') &&
  physics.includes('systemsFor'));
check('system helpers bound',
  physics.includes('inShadow') && physics.includes('pebbleThrow') &&
  physics.includes('bellTurn'));
const readme = read('README.md');
check('README play link', readme.includes('https://namdev-muse.github.io/curfew-old-town/'));
check('README lists streets',
  /The First Round/.test(readme) && /Two Doors, Two Lanterns/.test(readme) &&
  /The Market Cross/.test(readme) && /Under the Eaves/.test(readme) &&
  /The Bell Yard/.test(readme) && /The Last Round Before Dawn/.test(readme));
check('README controls', /Shift\+R/.test(readme) && /arrow keys/.test(readme));

console.log('tail-check: ' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
