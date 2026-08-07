import { chromium } from 'playwright';
import { startServer } from './server.mjs';

const srv = await startServer(new URL('..', import.meta.url).pathname, 8105);
let f = 0; const errs = [];
const check = (c, m) => c ? console.log('  PASS  ' + m) : (f++, console.log('  FAIL  ' + m));

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1600, height: 950 } });
page.on('pageerror', e => errs.push('pageerror: ' + e.message));
page.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
page.on('dialog', d => d.accept());
await page.goto(`${srv.url}/index.html`, { waitUntil: 'networkidle' });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle' });

// Populate so the wheel is real.
await page.click('.tab[data-tab="import"]');
await page.fill('#pasteBox', ['Ana López','Marco Ruiz','Yuki Tanaka','Sofia Rossi',
  "Liam O'Connor",'Priya Nair','Diego Fernández','Chloe Martin'].join('\n'));
await page.click('#pasteAdd');
await page.fill('#prizeInput', 'Grand Prize').catch(()=>{});
await page.click('.tab[data-tab="winners"]');
await page.fill('#prizeInput', 'Grand Prize — Nintendo Switch 2');
await page.waitForTimeout(200);

console.log('\n[1] Button is discoverable');
check(await page.locator('#showModeBtn').isVisible(), 'Show mode button visible in the top bar');
check((await page.locator('#showModeBtn').textContent()).includes('Show mode'), 'button is labelled, not just an icon');

const wheelBefore = (await page.locator('#wheel').boundingBox()).width;

console.log('\n[2] Entering show mode');
await page.click('#showModeBtn');
await page.waitForTimeout(400);
check(await page.evaluate(() => document.body.classList.contains('show-mode')), 'show-mode active');
check(await page.locator('#panel').isHidden(), 'control panel hidden');
check(await page.locator('#panelToggle').isHidden(), 'panel toggle hidden');
check(await page.locator('#showModeBtn').isHidden(), 'show-mode button itself hidden');
check(await page.locator('#hint').isHidden(), 'keyboard hint hidden');
check(await page.locator('#eventTitle').isVisible(), 'event title still shown');
check(await page.locator('#prizeTag').isVisible(), 'prize still shown');
check(await page.locator('#statPool').isVisible(), 'pool counter still shown');

const wheelAfter = (await page.locator('#wheel').boundingBox()).width;
check(wheelAfter > wheelBefore, `wheel got bigger (${Math.round(wheelBefore)} → ${Math.round(wheelAfter)})`);

console.log('\n[3] Exit affordance');
check(await page.locator('#exitShow').isVisible(), 'exit chip present');
await page.waitForTimeout(3000);
check(await page.evaluate(() => document.body.classList.contains('idle')), 'goes idle (cursor hides) after inactivity');
check(await page.evaluate(() => getComputedStyle(document.querySelector('#exitShow')).opacity === '0'),
  'exit chip fades out when idle');
await page.mouse.move(700, 500);
await page.waitForTimeout(250);
check(!(await page.evaluate(() => document.body.classList.contains('idle'))), 'mouse movement wakes it');
check(await page.evaluate(() => getComputedStyle(document.querySelector('#exitShow')).opacity === '1'),
  'exit chip returns on mouse move');

// The chip is fixed-position and the counters live in the corner — they collided once.
const overlap = await page.evaluate(() => {
  const r = s => document.querySelector(s).getBoundingClientRect();
  const chip = r('#exitShow');
  return ['#statPool', '#statDrawn', '#eventTitle', '#prizeTag', '#spinBtn'].filter(sel => {
    const b = r(sel);
    return !(chip.right < b.left || chip.left > b.right || chip.bottom < b.top || chip.top > b.bottom);
  });
});
check(overlap.length === 0, `exit chip covers nothing${overlap.length ? ' — overlaps ' + overlap.join(', ') : ''}`);

console.log('\n[4] Still fully operable');
await page.click('.tab[data-tab="settings"]', { force: true }).catch(()=>{});
await page.evaluate(() => { state.opts.duration = 2; save(); });
await page.click('#spinBtn');
await page.waitForSelector('#winnerOverlay.show', { timeout: 15000 });
check(true, 'can still spin in show mode');
const nm = (await page.locator('#winnerName').textContent()).trim();
check(nm.length > 0, `winner revealed (${nm})`);

console.log('\n[5] Esc steps back one level at a time');
await page.keyboard.press('Escape');
await page.waitForTimeout(300);
check(!(await page.evaluate(() => document.querySelector('#winnerOverlay').classList.contains('show'))),
  'first Esc closes the winner overlay');
check(await page.evaluate(() => document.body.classList.contains('show-mode')),
  'first Esc does NOT also drop out of show mode');
await page.keyboard.press('Escape');
await page.waitForTimeout(300);
check(!(await page.evaluate(() => document.body.classList.contains('show-mode'))), 'second Esc exits show mode');
check(await page.locator('#panel').isVisible(), 'panel comes back');

console.log('\n[6] S toggles, and the state survives a reload');
await page.locator('body').click({ position: { x: 500, y: 600 } });
await page.keyboard.press('s');
await page.waitForTimeout(250);
check(await page.evaluate(() => document.body.classList.contains('show-mode')), 'S enters show mode');
await page.reload({ waitUntil: 'networkidle' });
await page.waitForTimeout(400);
check(await page.evaluate(() => document.body.classList.contains('show-mode')),
  'still in show mode after a refresh on the monitor');
check(await page.locator('#panel').isHidden(), 'panel still hidden after reload');
await page.keyboard.press('s');
await page.waitForTimeout(250);
check(!(await page.evaluate(() => document.body.classList.contains('show-mode'))), 'S exits again');

console.log('\n[7] Empty pool in show mode is not a dead end');
await page.evaluate(() => { state.participants = []; state.winners = []; save(); renderAll(); });
await page.locator('body').click({ position: { x: 500, y: 600 } });
await page.keyboard.press('s');
await page.waitForTimeout(300);
check(await page.locator('#emptyCta').isVisible(), 'empty-state CTA reachable in show mode');
await page.click('#emptyCta');
await page.waitForTimeout(350);
check(!(await page.evaluate(() => document.body.classList.contains('show-mode'))), 'CTA drops out of show mode');
check(await page.locator('#panel').isVisible(), 'and opens the panel so you can actually import');

await page.screenshot({ path: 'docs/tmp/showmode-off.png' });
await page.evaluate(() => {
  state.participants = ['Ana López','Marco Ruiz','Yuki Tanaka','Sofia Rossi',"Liam O'Connor",
    'Priya Nair','Diego Fernández','Chloe Martin','Omar Haddad','Nina Petrova']
    .map(n => ({ name: n, weight: 1 }));
  state.prize = 'Grand Prize — Nintendo Switch 2';
  state.title = 'Summer Giveaway 2026';
  save(); renderAll();
  document.querySelector('#eventTitle').textContent = state.title;
  document.querySelector('#prizeTag').textContent = state.prize;
});
await page.keyboard.press('s');
await page.waitForTimeout(600);
await page.mouse.move(800, 400);
await page.waitForTimeout(200);
await page.screenshot({ path: 'docs/tmp/showmode-on.png' });

console.log('\n' + '='.repeat(52));
if (errs.length) { console.log('JS ERRORS:'); errs.forEach(e => console.log('  ' + e)); f += errs.length; }
else console.log('No JS errors.');
console.log(f ? f + ' FAILURE(S)' : 'ALL CHECKS PASSED');
console.log('='.repeat(52));
await browser.close();
await srv.close();
process.exit(f ? 1 : 0);
