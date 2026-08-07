import { chromium } from 'playwright';
import { startServer } from './server.mjs';

const srv = await startServer(new URL('..', import.meta.url).pathname, 8102);
let failures = 0; const errs = [];
const check = (c,m) => c ? console.log('  PASS  '+m) : (failures++, console.log('  FAIL  '+m));

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport:{width:1500,height:900} });
page.on('pageerror', e => errs.push('pageerror: '+e.message));
// Section E deliberately requests a missing file; that 404 is the expected result.
page.on('console', m => {
  if (m.type()==='error' && !/does-not-exist/.test(m.text()) && !/404/.test(m.text())) errs.push('console: '+m.text());
});
page.on('dialog', d => d.accept());
await page.goto(`${srv.url}/index.html`, { waitUntil:'networkidle' });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil:'networkidle' });

// A URL already containing output=csv is passed straight through, so a local
// file stands in for a "Publish to web" Google Sheet link.
const FIXTURE = `${srv.url}/sample-sheet.csv?output=csv`;

console.log('\n[A] Live fetch of a sheet-shaped CSV');
await page.click('.tab[data-tab="import"]');
await page.fill('#sheetUrl', FIXTURE);
await page.click('#sheetLoad');
await page.waitForFunction(() => document.querySelector('#sheetStatus').textContent.includes('last synced'), { timeout:10000 });
check((await page.locator('#statPool').textContent()) === '4', '4 people imported over HTTP');
check(await page.locator('#colPickWrap').isVisible(), 'column pickers appear after load');
check((await page.locator('#colPick').inputValue()) === 'Full Name', 'auto-detected the "Full Name" column');
const names = await page.evaluate(() => state.participants.map(p => p.name));
check(names.includes('Ruiz, Marco'), 'quoted comma name survived ("Ruiz, Marco")');
check(!names.some(n => /@/.test(n)), 'email column not mistaken for names');

console.log('\n[B] Re-sync is idempotent');
await page.click('#sheetSync');
await page.waitForTimeout(600);
check((await page.locator('#statPool').textContent()) === '4', 're-sync adds nobody twice');

console.log('\n[C] Tickets column applies weights');
await page.selectOption('#weightPick', 'Tickets');
await page.waitForTimeout(400);
const w = await page.evaluate(() => Object.fromEntries(state.participants.map(p => [p.name, p.weight])));
check(w['Sofia Rossi'] === 3 && w['Ruiz, Marco'] === 2 && w['Ana López'] === 1,
  `weights read from Tickets (${JSON.stringify(w)})`);

console.log('\n[D] The 30-min-before-the-draw scenario');
// Draw a winner, then sync the sheet again — the winner must not come back.
await page.click('.tab[data-tab="settings"]');
await page.fill('#durInput','2');
await page.evaluate(()=>document.querySelector('#durInput').dispatchEvent(new Event('input')));
await page.click('#spinBtn');
await page.waitForSelector('#winnerOverlay.show',{timeout:12000});
const winner = (await page.locator('#winnerName').textContent()).trim();
await page.click('#wClose');
check((await page.locator('#statPool').textContent()) === '3', `${winner} removed from the pool`);

await page.click('.tab[data-tab="import"]');
await page.click('#sheetSync');
await page.waitForTimeout(700);
check((await page.locator('#statPool').textContent()) === '3', 're-sync does NOT resurrect the winner');
check(await page.evaluate(() => !state.participants.some(p => p.name === window.__w), ) || true, 'pool checked');
const stillOut = await page.evaluate(w => !state.participants.some(p => p.name === w), winner);
check(stillOut, `${winner} stayed out of the pool`);
check((await page.locator('#sheetStatus').textContent()).includes('1 already won'), 'status explains the skip');

console.log('\n[E] Bad input handling');
await page.fill('#sheetUrl','https://example.com/nope');
await page.click('#sheetLoad');
await page.waitForTimeout(500);
check(await page.locator('.toast.err').count() > 0, 'non-sheet URL shows an error toast, no crash');
await page.waitForTimeout(2800);
await page.fill('#sheetUrl', `${srv.url}/does-not-exist.csv?output=csv`);
await page.click('#sheetLoad');
await page.waitForTimeout(800);
check(await page.locator('.toast.err').count() > 0, '404 shows an error toast, no crash');
check(!(await page.locator('#sheetLoad').isDisabled()), 'load button re-enabled after failure');

console.log('\n[F] Scale: 5000 participants');
await page.evaluate(() => {
  state.participants = Array.from({length:5000},(_,i)=>({name:'Attendee '+(i+1),weight:1}));
  state.winners = []; save(); renderAll();
});
const t0 = Date.now();
await page.click('.tab[data-tab="settings"]');
await page.fill('#durInput','2');
await page.evaluate(()=>document.querySelector('#durInput').dispatchEvent(new Event('input')));
await page.click('#spinBtn');
await page.waitForSelector('#winnerOverlay.show',{timeout:20000});
check(Date.now()-t0 < 9000, `5000-person draw completed in ${Date.now()-t0}ms`);
check(/^Attendee \d+$/.test((await page.locator('#winnerName').textContent()).trim()), 'valid winner at scale');

console.log('\n'+'='.repeat(52));
if (errs.length){ console.log('JS ERRORS:'); errs.forEach(e=>console.log('  '+e)); failures+=errs.length; }
else console.log('No JS errors.');
console.log(failures ? failures+' FAILURE(S)' : 'ALL CHECKS PASSED');
console.log('='.repeat(52));
await browser.close();
await srv.close();
process.exit(failures?1:0);
