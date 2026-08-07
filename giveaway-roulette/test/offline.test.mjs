/* Verifies the offline safety net: once the app has been loaded, it still opens
 * and can run a draw with the server completely gone.
 *
 * Uses a persistent context — service workers need a real on-disk profile, and
 * an ephemeral headless context silently drops registrations. */
import { chromium } from 'playwright';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startServer } from './server.mjs';

let f = 0;
const check = (c, m) => c ? console.log('  PASS  ' + m) : (f++, console.log('  FAIL  ' + m));

const ROOT = new URL('..', import.meta.url).pathname;
const profile = await mkdtemp(join(tmpdir(), 'gr-profile-'));
let srv = await startServer(ROOT, 8103);

const ctx = await chromium.launchPersistentContext(profile, { headless: true });
const page = ctx.pages()[0] || await ctx.newPage();

console.log('\n[SW] Registration');
await page.goto(`${srv.url}/index.html`, { waitUntil: 'networkidle' });
const active = await page.evaluate(() =>
  Promise.race([
    navigator.serviceWorker.ready.then(r => !!r.active),
    new Promise(r => setTimeout(() => r(false), 8000))
  ]));
check(active, 'service worker becomes active');

console.log('\n[SW] Survives the server disappearing');
await page.evaluate(() => {
  state.participants = [{ name: 'Ana López', weight: 1 }, { name: 'Marco Ruiz', weight: 2 }];
  state.winners = []; save();
});
await srv.close();                              // venue wifi just died
srv = null;

await page.goto(`${srv?.url ?? 'http://127.0.0.1:8103'}/index.html`, { waitUntil: 'domcontentloaded' })
  .catch(() => {});
const offline = await page.evaluate(() => ({
  title: document.title,
  pool: document.querySelector('#statPool')?.textContent,
  spinnable: !document.querySelector('#spinBtn')?.disabled
})).catch(() => ({}));

check(offline.title === 'Giveaway Roulette', 'app served from cache with the server down');
check(offline.pool === '2', 'pool survived the offline reload');
check(offline.spinnable, 'spin still available offline');

if (offline.spinnable) {
  await page.click('.tab[data-tab="settings"]');
  await page.fill('#durInput', '2');
  await page.evaluate(() => document.querySelector('#durInput').dispatchEvent(new Event('input')));
  await page.click('#spinBtn');
  await page.waitForSelector('#winnerOverlay.show', { timeout: 15000 });
  const w = (await page.locator('#winnerName').textContent()).trim();
  check(['Ana López', 'Marco Ruiz'].includes(w), `offline draw produced a winner (${w})`);
}

console.log('\n' + (f ? f + ' FAILURE(S)' : 'ALL CHECKS PASSED'));
await ctx.close();
await rm(profile, { recursive: true, force: true });
process.exit(f ? 1 : 0);
