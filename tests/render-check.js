// Curfew in the Old Town v0.5.0 — headless render check.
// Serves the game locally, drives it through the public keyboard
// input and the __curfew hook, and captures menu / street / mid /
// caught / win / portrait / wide screenshots for the eye-check.
// Asserts no console errors and real state changes.
import path from 'node:path';
import { launchGame, makeChecker, GAME_DIR } from './browser-harness.js';

const SHOTS = path.join(GAME_DIR, 'docs', 'screenshots');
const { check, summary } = makeChecker('render-check');
const KEY = { N: 'ArrowUp', E: 'ArrowRight', S: 'ArrowDown', W: 'ArrowLeft', '.': 'Space', F: 'KeyF' };

async function settle(page) {
  await page.waitForFunction(() => !window.__curfew.state().animating,
    null, { timeout: 15000 });
  await page.waitForTimeout(60);
}
async function pressLine(page, line) {
  for (const d of line) {
    await page.keyboard.press(KEY[d]);
    await settle(page);
  }
}

let failed = 0;
{
  const { page, errors, goto, shot, close } = await launchGame({ width: 1600, height: 900 });
  await goto();
  let st = await page.evaluate(() => window.__curfew.state());
  check('menu over live old town', st.screen === 'menu', st.screen);
  check('version hook 0.5.0', await page.evaluate(() => window.__curfew.version) === '0.5.0');
  check('notice board lists 12 streets',
    await page.evaluate(() => document.querySelectorAll('.street-entry').length) === 12);
  check('no sealed entries at M4', await page.evaluate(() =>
    document.querySelectorAll('.street-entry.sealed').length) === 0);
  check('settings wired', await page.evaluate(() =>
    !!document.getElementById('set-shake') && !!document.getElementById('set-flash') &&
    !!document.getElementById('set-volume')));
  await page.waitForTimeout(900);
  await shot(path.join(SHOTS, 'menu.png'));

  // Street I by keyboard: solver line EEEEEE S . SSS WWWWWW, par 17.
  await page.evaluate(() => window.__curfew.start(1));
  await page.waitForTimeout(500);
  st = await page.evaluate(() => window.__curfew.state());
  check('street I starts sneaking', st.screen === 'play' && st.status === 'sneaking' && st.moves === 0);
  check('HUD shows par 17', await page.evaluate(() =>
    document.getElementById('move-sub').textContent.includes('par 17')));
  check('rule chips shown', await page.evaluate(() =>
    document.getElementById('rule-chips').textContent.includes('shadow alcoves')));
  await shot(path.join(SHOTS, 'street1.png'));

  await pressLine(page, 'EEEEEE');
  st = await page.evaluate(() => window.__curfew.state());
  check('six steps east along the north row',
    st.moves === 6 && st.porter.x === 7 && st.porter.y === 1, JSON.stringify(st.porter));
  await shot(path.join(SHOTS, 'mid.png'));

  // Denial is named and free: north into the houses.
  await page.keyboard.press('ArrowUp');
  await page.waitForTimeout(350);
  st = await page.evaluate(() => window.__curfew.state());
  check('house denial free', st.moves === 6, st.moves);
  check('denial named in readout', await page.evaluate(() =>
    /house front/.test(document.getElementById('readout').textContent)));

  // Restart via Shift+R twice, then the full solver line wins.
  await settle(page);
  await page.keyboard.press('Shift+R');
  await page.waitForTimeout(200);
  await page.keyboard.press('Shift+R');
  await page.waitForFunction(() => window.__curfew.state().moves === 0,
    null, { timeout: 20000 }).catch(() => {});
  st = await page.evaluate(() => window.__curfew.state());
  check('Shift+R twice restarts', st.moves === 0 && st.status === 'sneaking');
  await pressLine(page, 'EEEEEES.SSSWWWWWW');
  await page.waitForTimeout(180);
  await shot(path.join(SHOTS, 'motion-home.png')); // burst + banner mid-flight
  await page.waitForTimeout(1400);
  st = await page.evaluate(() => window.__curfew.state());
  check('street I home at par, rank S',
    st.status === 'home' && st.rank === 'S' && st.moves === 17, JSON.stringify(st));
  check('endcard with moon seal shown', await page.evaluate(() =>
    !document.getElementById('endcard').classList.contains('hidden') &&
    document.getElementById('rank-letter').textContent === 'S'));
  await shot(path.join(SHOTS, 'win.png'));

  // Caught state: the greedy line walks into the lantern.
  await page.evaluate(() => window.__curfew.start(1));
  await page.waitForTimeout(400);
  await pressLine(page, 'EEEEEESS');
  await page.waitForTimeout(1500);
  st = await page.evaluate(() => window.__curfew.state());
  check('greedy line caught', st.status === 'caught' && st.moves === 8, JSON.stringify(st));
  check('caught named in readout', await page.evaluate(() =>
    /watchman|lantern/i.test(document.getElementById('readout').textContent)));
  await shot(path.join(SHOTS, 'caught.png'));

  // Street III (the late view at M1) via hook start.
  await page.evaluate(() => window.__curfew.start(3));
  await page.waitForTimeout(600);
  st = await page.evaluate(() => window.__curfew.state());
  check('street III three parcels two watchmen',
    st.delivered.length === 3 && st.guards.length === 2 && st.roman === 'III');
  await shot(path.join(SHOTS, 'street3.png'));

  // Street VI (hardest at M2): three parcels, three watchmen.
  await page.evaluate(() => window.__curfew.start(6));
  await page.waitForTimeout(600);
  st = await page.evaluate(() => window.__curfew.state());
  check('street VI three parcels three watchmen',
    st.delivered.length === 3 && st.guards.length === 3 && st.roman === 'VI' && st.par === 37);
  await shot(path.join(SHOTS, 'street6.png'));
  await page.evaluate(() => window.__curfew.start(4));
  await page.waitForTimeout(600);
  st = await page.evaluate(() => window.__curfew.state());
  check('street IV rest beat', st.roman === 'IV' && st.guards.length === 1 && st.par === 21);
  await shot(path.join(SHOTS, 'street4.png'));

  // Street XII (hardest): five parcels, four watchmen, par 49.
  await page.evaluate(() => window.__curfew.start(12));
  await page.waitForTimeout(600);
  st = await page.evaluate(() => window.__curfew.state());
  check('street XII five parcels four watchmen',
    st.delivered.length === 5 && st.guards.length === 4 && st.roman === 'XII' && st.par === 49);
  await shot(path.join(SHOTS, 'street12.png'));
  // Street VII shadow-arcade geometry.
  await page.evaluate(() => window.__curfew.start(7));
  await page.waitForTimeout(600);
  st = await page.evaluate(() => window.__curfew.state());
  check('street VII shadow awake', st.roman === 'VII' && st.par === 36 && st.systems.shadow && !st.systems.pebbles);
  check('shadow chip live on VII', await page.evaluate(() =>
    document.getElementById('rule-chips').textContent.includes('shadow alcoves hide you')));
  // Street VIII: F throws a pebble and spends it.
  await page.evaluate(() => window.__curfew.start(8));
  await page.waitForTimeout(500);
  st = await page.evaluate(() => window.__curfew.state());
  check('street VIII pebbles awake', st.roman === 'VIII' && st.systems.pebbles && st.pebbles === 3);
  check('pebble preview shows landing + hearers (M5)',
    st.pebblePreview && st.pebblePreview.landing &&
    Array.isArray(st.pebblePreview.distracted), JSON.stringify(st.pebblePreview));
  check('pebble chip previews outcome', await page.evaluate(() =>
    /will hear|house front/.test(document.getElementById('rule-chips').textContent)));
  check('legend names porter + pebble preview', await page.evaluate(() =>
    document.getElementById('legend').textContent.includes('porter') &&
    document.getElementById('legend').textContent.includes('pebble lands')));
  await shot(path.join(SHOTS, 'street8-preview.png'));
  await page.keyboard.press('KeyF');
  await settle(page);
  st = await page.evaluate(() => window.__curfew.state());
  check('F throw spends pebble and move', st.pebbles === 2 && st.moves === 1, JSON.stringify(st));
  check('throw named in readout', await page.evaluate(() =>
    /pebble clatters/.test(document.getElementById('readout').textContent)));
  await shot(path.join(SHOTS, 'street8.png'));
  // Street IX: bell countdown chip.
  await page.evaluate(() => window.__curfew.start(9));
  await page.waitForTimeout(500);
  st = await page.evaluate(() => window.__curfew.state());
  check('street IX bell awake', st.roman === 'IX' && st.systems.bell && st.bellIn === 6);
  check('bell chip counts down', await page.evaluate(() =>
    document.getElementById('rule-chips').textContent.includes('bell in 6 moves')));
  await shot(path.join(SHOTS, 'street9.png'));
  await shot(path.join(SHOTS, 'street7.png'));

  check('no console errors (1600x900)', errors.length === 0, errors.join(' | '));
  await close();
}
{
  const { page, errors, goto, shot, close } = await launchGame({ width: 1280, height: 720 });
  await goto();
  await page.waitForTimeout(700);
  await shot(path.join(SHOTS, 'menu-1280.png'));
  await goto('?level=12');
  await page.waitForTimeout(600);
  const st = await page.evaluate(() => window.__curfew.state());
  check('deep link ?level=12 opens street XII', st.roman === 'XII' && st.screen === 'play');
  await shot(path.join(SHOTS, 'street12-1280.png'));
  check('no console errors (1280x720)', errors.length === 0, errors.join(' | '));
  await close();
}
{
  const { page, errors, goto, shot, close } = await launchGame({ width: 2560, height: 1080 });
  await goto('?level=3');
  await page.waitForTimeout(600);
  await shot(path.join(SHOTS, 'wide.png'));
  check('no console errors (2560x1080)', errors.length === 0, errors.join(' | '));
  await close();
}
{
  const { page, errors, goto, shot, close } = await launchGame({ width: 1080, height: 2340 });
  await goto();
  await page.waitForTimeout(600);
  await shot(path.join(SHOTS, 'portrait-menu.png'));
  await page.evaluate(() => window.__curfew.start(12));
  await page.waitForTimeout(600);
  await shot(path.join(SHOTS, 'portrait.png'));
  check('no console errors (portrait)', errors.length === 0, errors.join(' | '));
  await close();
}
failed = summary();
process.exit(failed ? 1 : 0);
