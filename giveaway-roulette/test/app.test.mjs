import { chromium } from 'playwright';
import { startServer } from './server.mjs';

const srv = await startServer(new URL('..', import.meta.url).pathname, 8101);

const APP = `${srv.url}/index.html`;
const errors = [];
let failures = 0;
const ok  = (m) => console.log('  PASS  ' + m);
const bad = (m) => { failures++; console.log('  FAIL  ' + m); };
const check = (cond, m) => cond ? ok(m) : bad(m);

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1600, height: 950 } });
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
page.on('dialog', d => d.accept());   // confirm() prompts default to dismiss in headless

const setMode = async (m) => { await page.click('.tab[data-tab="settings"]'); await page.selectOption('#modeSel', m); };

await page.goto(APP, { waitUntil: 'networkidle' });

// ---------- 1. Boots clean, empty state ----------
console.log('\n[1] Initial load');
check(await page.locator('#emptyState').isVisible(), 'empty state shown with no participants');
check(await page.locator('#spinBtn').isDisabled(), 'spin disabled when pool is empty');
check((await page.locator('#statPool').textContent()) === '0', 'pool counter reads 0');

// ---------- 2. Manual quick-add ----------
console.log('\n[2] Manual add (the late-entry flow)');
await page.fill('#quickAddInput', 'Ana López');
await page.press('#quickAddInput', 'Enter');
await page.fill('#quickAddInput', 'Marco Ruiz');
await page.press('#quickAddInput', 'Enter');
check((await page.locator('#statPool').textContent()) === '2', 'two people added');
check(await page.locator('#emptyState').isHidden(), 'empty state hides once populated');
check(!(await page.locator('#spinBtn').isDisabled()), 'spin enabled');

// duplicate -> extra entry
await page.fill('#quickAddInput', 'ana lópez');
await page.press('#quickAddInput', 'Enter');
check((await page.locator('#statPool').textContent()) === '2', 'duplicate does not add a new person');
check(await page.locator('#poolList .wt').first().textContent() === '2×', 'duplicate becomes a 2x entry');

// ---------- 3. Paste bulk ----------
console.log('\n[3] Bulk paste with weights');
await page.click('.tab[data-tab="import"]');
await page.fill('#pasteBox', 'Yuki Tanaka\nSofia Rossi, 3\nLiam O’Connor\n\n  Priya Nair  ');
await page.click('#pasteAdd');
check((await page.locator('#statPool').textContent()) === '6', 'blank lines skipped, 4 new people added');
const summary = await page.locator('#poolSummary').textContent();
check(/6 people/.test(summary) && /9 entries/.test(summary), `weights counted in summary ("${summary.trim()}")`);

// ---------- 4. Wheel renders ----------
console.log('\n[4] Wheel rendering');
check(await page.locator('#wheelWrap').isVisible(), 'wheel visible at small pool size');
const wheelBox = await page.locator('#wheel').boundingBox();
check(wheelBox.width > 400 && Math.abs(wheelBox.width - wheelBox.height) < 2,
  `wheel is square and large (${Math.round(wheelBox.width)}x${Math.round(wheelBox.height)})`);
const painted = await page.evaluate(() => {
  const c = document.querySelector('#wheel');
  const d = c.getContext('2d').getImageData(c.width / 2, Math.round(c.height * 0.12), 1, 1).data;
  return d[3] > 0 && (d[0] + d[1] + d[2]) > 60;
});
check(painted, 'canvas actually has coloured pixels');

// ---------- 5. Auto mode switches to reel ----------
console.log('\n[5] Auto mode switch at >50 people');
await page.evaluate(() => {
  const names = Array.from({length: 60}, (_, i) => 'Person ' + (i + 1)).join('\n');
  document.querySelector('#pasteBox').value = names;
  document.querySelector('#pasteReplace').click();
});
await page.waitForTimeout(150);
check(await page.locator('#reelWrap').isVisible(), 'reel shown for 60 people');
check(await page.locator('#wheelWrap').isHidden(), 'wheel hidden in reel mode');
check((await page.locator('.reel-item').count()) === 5, 'reel idle shows 5 rows');

// ---------- 6. Spin the reel ----------
console.log('\n[6] Reel spin');
await page.click('.tab[data-tab="settings"]'); await page.fill('#durInput','2'); await page.evaluate(()=>document.querySelector('#durInput').dispatchEvent(new Event('input')));
await page.click('#spinBtn');
await page.waitForSelector('#winnerOverlay.show', { timeout: 12000 });
const reelWinner = (await page.locator('#winnerName').textContent()).trim();
check(/^Person \d+$/.test(reelWinner), `reel produced a real winner ("${reelWinner}")`);
check((await page.locator('#statPool').textContent()) === '59', 'winner removed from pool');
check((await page.locator('#statDrawn').textContent()) === '1', 'winner counted');

// ---------- 7. Put back in pool ----------
console.log('\n[7] Put winner back');
await page.click('#wKeep');
await page.waitForTimeout(200);
check((await page.locator('#statPool').textContent()) === '60', 'pool restored to 60');
check((await page.locator('#statDrawn').textContent()) === '0', 'winner count rolled back');

// ---------- 8. Wheel spin lands on the announced winner ----------
console.log('\n[8] Wheel spin lands where the pointer says');
await setMode('wheel');
await page.evaluate(() => {
  document.querySelector('#pasteBox').value = Array.from({length: 12}, (_, i) => 'W' + (i + 1)).join('\n');
  document.querySelector('#pasteReplace').click();
});
await page.waitForTimeout(150);
// Sample the segment under the pointer at the instant of reveal — after this the
// winner is removed and the segments are rebuilt, so reading it later is stale.
await page.evaluate(() => {
  const orig = window.showWinner;
  window.showWinner = function (p) {
    window.__landed = wheelSegments[segmentAtPointer()].name;
    return orig.apply(this, arguments);
  };
});
for (let i = 0; i < 5; i++) {
  await page.click('#spinBtn');
  await page.waitForSelector('#winnerOverlay.show', { timeout: 12000 });
  const announced = (await page.locator('#winnerName').textContent()).trim();
  const underPointer = await page.evaluate(() => window.__landed);
  check(announced === underPointer, `spin ${i + 1}: pointer (${underPointer}) matches reveal (${announced})`);
  await page.click('#wKeep');
  await page.waitForTimeout(150);
}

// ---------- 9. Weighted fairness ----------
console.log('\n[9] Weighted RNG distribution (100k draws)');
const dist = await page.evaluate(() => {
  const saved = state.participants;
  state.participants = [{name:'A',weight:1},{name:'B',weight:3},{name:'C',weight:6}];
  const c = {A:0,B:0,C:0};
  for (let i = 0; i < 100000; i++) c[state.participants[pickWinnerIndex()].name]++;
  state.participants = saved;
  return c;
});
const pct = k => dist[k] / 1000;
check(Math.abs(pct('A') - 10) < 1, `A ~10% (got ${pct('A').toFixed(1)}%)`);
check(Math.abs(pct('B') - 30) < 1.5, `B ~30% (got ${pct('B').toFixed(1)}%)`);
check(Math.abs(pct('C') - 60) < 1.5, `C ~60% (got ${pct('C').toFixed(1)}%)`);

// ---------- 10. CSV parser ----------
console.log('\n[10] CSV parsing');
const csv = await page.evaluate(() => {
  const rows = parseCSV('Name,Entries\n"Ruiz, Marco",2\n"She said ""hi""",1\nPlain,3');
  return JSON.stringify(rows);
});
check(csv === JSON.stringify([["Name","Entries"],["Ruiz, Marco","2"],['She said "hi"',"1"],["Plain","3"]]),
  `quoted commas and escaped quotes handled (${csv})`);

// ---------- 11. Sheet URL conversion ----------
console.log('\n[11] Google Sheet URL handling');
const urls = await page.evaluate(() => ({
  edit: sheetCsvUrl('https://docs.google.com/spreadsheets/d/1AbC-dEf_123/edit#gid=456', ''),
  tab:  sheetCsvUrl('https://docs.google.com/spreadsheets/d/1AbC-dEf_123/edit', 'Sign ups'),
  pub:  sheetCsvUrl('https://docs.google.com/spreadsheets/d/e/2PACX-1vABC/pub?gid=0&single=true', ''),
  junk: sheetCsvUrl('https://example.com/not-a-sheet', '')
}));
check(urls.edit === 'https://docs.google.com/spreadsheets/d/1AbC-dEf_123/gviz/tq?tqx=out:csv&gid=456', 'edit URL + gid → gviz csv');
check(urls.tab === 'https://docs.google.com/spreadsheets/d/1AbC-dEf_123/gviz/tq?tqx=out:csv&sheet=Sign%20ups', 'tab name encoded');
check(urls.pub.includes('output=csv'), 'published link gets output=csv');
check(urls.junk === null, 'non-sheet URL rejected');

// ---------- 12. Header detection ----------
console.log('\n[12] Header row detection');
const hdr = await page.evaluate(() => {
  state.sheet.col = '';
  const withHeader = rowsToEntries([['Full Name','Entries'],['Ana','2'],['Bob','1']]);
  state.sheet.col = '';
  const noHeader = rowsToEntries([['Ana'],['Bob'],['Cara']]);
  return { withHeader, noHeader };
});
check(JSON.stringify(hdr.withHeader) === JSON.stringify([['Ana',1],['Bob',1]]), 'header row consumed, not treated as a person');
check(hdr.noHeader.length === 3, 'headerless list keeps all 3 names');

// ---------- 13. Persistence ----------
console.log('\n[13] Persistence across reload');
const before = await page.locator('#statPool').textContent();
await page.reload({ waitUntil: 'networkidle' });
check((await page.locator('#statPool').textContent()) === before, `pool survives reload (${before})`);

// ---------- 14. Keyboard + panel ----------
console.log('\n[14] Keyboard shortcuts');
await page.locator('body').click({ position: { x: 400, y: 500 } });
await page.keyboard.press('p');
check(await page.evaluate(() => document.body.classList.contains('panel-hidden')), 'P hides the panel');
await page.keyboard.press('p');
check(await page.evaluate(() => !document.body.classList.contains('panel-hidden')), 'P shows it again');
// typing in a field must not trigger a spin
await page.click('.tab[data-tab="pool"]');
await page.fill('#quickAddInput', 'Space Cadet');
await page.keyboard.press('Space');
check(!(await page.evaluate(() => spinning)), 'Space inside an input does not spin');

// ---------- 15. Screenshots ----------
console.log('\n[15] Screenshots');
await page.evaluate(() => {
  localStorage.clear();
});
await page.reload({ waitUntil: 'networkidle' });
await page.evaluate(() => {
  document.querySelector('#eventTitle').textContent = 'Summer Giveaway 2026';
  document.querySelector('#eventTitle').dispatchEvent(new Event('input'));
  document.querySelector('#prizeInput').value = 'Grand Prize — Nintendo Switch 2';
  document.querySelector('#prizeInput').dispatchEvent(new Event('input'));
  document.querySelector('#pasteBox').value = ['Ana López','Marco Ruiz','Yuki Tanaka','Sofia Rossi',
    "Liam O'Connor",'Priya Nair','Diego Fernández','Chloe Martin','Omar Haddad','Nina Petrova',
    'Tomás Silva','Aisha Bello','Lucas Moreau','Mei Chen'].join('\n');
  document.querySelector('#pasteReplace').click();
});
await page.waitForTimeout(400);
await page.screenshot({ path: './docs/tmp/shot-wheel.png' });

await page.click('#spinBtn');
await page.waitForSelector('#winnerOverlay.show', { timeout: 12000 });
await page.waitForTimeout(500);
await page.screenshot({ path: './docs/tmp/shot-winner.png' });
await page.click('#wClose');

await setMode('reel');
await page.waitForTimeout(300);
await page.screenshot({ path: './docs/tmp/shot-reel.png' });
ok('screenshots captured');

// ---------- Result ----------
console.log('\n' + '='.repeat(58));
if (errors.length) { console.log('JS ERRORS:'); errors.forEach(e => console.log('  ' + e)); failures += errors.length; }
else console.log('No JS errors or console errors.');
console.log(failures === 0 ? 'ALL CHECKS PASSED' : `${failures} FAILURE(S)`);
console.log('='.repeat(58));

await browser.close();
await srv.close();
process.exit(failures ? 1 : 0);
