# 🎡 Giveaway Roulette

A big-screen random winner picker for live giveaways. Put it on the monitor, hit
**SPIN**, and let the room watch.

- **Deploys to Render in two minutes.** A `render.yaml` blueprint is included. No build
  step, no server, no database — `index.html` is the entire app.
- **Offline safety net.** A service worker caches the app so a dropped connection at the
  venue shouldn't take the screen down. Test it on your actual setup before the event.
- **Two display modes.** A classic spinning wheel for small groups, and a slot-machine
  name reel that stays readable with thousands of people.
- **Built for the last-minute rush.** Pull participants straight from your Google Sheet,
  re-sync as sign-ups keep landing, and type in walk-ups one at a time.
- **Provably fair.** Winners are drawn from `crypto.getRandomValues` *before* the
  animation runs; the wheel is then aimed at the result.

![The wheel](docs/screenshot-wheel.png)

<p align="center">
  <img src="docs/screenshot-reel.png" width="49%" alt="Name reel mode">
  <img src="docs/screenshot-winner.png" width="49%" alt="Winner reveal">
</p>

---

## Deploy to Render

The repo ships a `render.yaml` blueprint, so this is a two-minute job:

1. Push this repo to GitHub.
2. In Render: **New → Blueprint**, pick the repo, **Apply**.
3. You get a URL like `https://giveaway-roulette.onrender.com`. Open it on the monitor.

> **If this folder lives inside a larger repo:** Render's Blueprint flow only looks for
> `render.yaml` at the repository root, so it won't find it in a subdirectory. Either
> give this folder its own repo (below), or skip the blueprint and use
> **New → Static Site** with **Root Directory** set to `giveaway-roulette`,
> **Build Command** empty, and **Publish Directory** `.`.

### Giving it its own repo

```bash
# from inside the giveaway-roulette folder
git init && git add -A && git commit -m "Giveaway roulette"
git branch -M main
git remote add origin git@github.com:<you>/giveaway-roulette.git
git push -u origin main
```

Then the one-click Blueprint flow above works as written.

Render reads the blueprint and creates a **static site** — no build step, no server.
That's deliberate: Render's free *web services* spin down when idle and take ~50 seconds
to wake up, which you do not want with a room watching. Static sites are always on and
free.

Prefer clicking through instead of the blueprint? **New → Static Site**, point it at the
repo, and leave *Build Command* empty with *Publish Directory* set to `.`.

### Why hosting helps

Chrome blocks `fetch()` from `file://` pages, so **the Google Sheet import doesn't work
if you just double-click `index.html`** — it needs to be served over http(s). Running it
on Render (or any host) is what makes the sheet sync reliable.

### If the wifi dies mid-event

`sw.js` caches the app after the first visit, so the page should still load with no
connection, and your pool is already in the browser either way.

**Verify this yourself before the event** — open the Render URL, load your participants,
then turn wifi off and refresh. Service worker behaviour varies by browser and it is not
worth discovering a surprise live. If it doesn't hold up, the fallback is simple: don't
refresh the page during the event, and the app keeps running regardless.

Either way you can't sync the sheet without a network, so import everyone *before* you
need to rely on it.

---

## Running it locally

```bash
git clone <this-repo>
cd giveaway-roulette
npm run serve      # http://127.0.0.1:8099
```

Serve it rather than opening the file directly, for the `file://` reason above. Opening
`index.html` by double-clicking does work for everything *except* the Google Sheet import
— paste, CSV upload, and manual entry are all fine offline.

Everything is saved in the browser, so a refresh (or a laptop crash five minutes before
the draw) doesn't lose your pool.

---

## Connecting your Google Sheet

1. In Google Sheets: **Share → General access → Anyone with the link → Viewer**.
2. Copy the normal browser URL.
3. Paste it into **Import → Sheet URL** and hit **Load sheet**.

The app converts the link into a CSV export automatically. A
**File → Share → Publish to web** CSV link works too.

**Picking columns.** After loading, two dropdowns appear. The app guesses the name
column (it looks for headings like `Name`, `Nombre`, `Participant`, `Full Name`) but you
can override it. The optional **Entries column** lets one row be worth several chances —
point it at a `Tickets` or `Entries` column and someone with `3` gets triple the odds.

A sheet with no heading row is fine; the first row is only skipped when it actually
looks like headings.

### Keeping up with late sign-ups

This is the part built for your setup — people signing up right until the draw:

- **Sync new** re-reads the sheet and adds only people who weren't already in the pool.
- **Auto-sync every 60s** does that on a timer, and pauses itself while a spin or a
  winner reveal is on screen.
- **Anyone who already won is never re-added by a sync**, so a mid-event refresh can't
  put a past winner back in the running.
- **Walk-ups**: type a name in the **Pool** tab and press Enter. Adding a name that's
  already there gives that person an extra entry instead of duplicating them.

`sample-sheet.csv` in this repo shows the expected shape (headings, a name column, an
optional tickets column) if you want to test the flow before the real thing.

---

## Running the draw

| Key | Does |
| --- | --- |
| `Space` / `Enter` | Spin — and from the winner screen, reveal the next one |
| `S` | **Show mode** — the monitor-facing view |
| `F` | Fullscreen |
| `P` | Show/hide the control panel |
| `Esc` | Close the winner screen, then leave show mode |

**Multiple prizes.** Leave *Remove winner from the pool* on. Set the prize name in the
**Winners** tab between draws — it shows on the big screen and is saved with each result.
Hit **Next draw** straight from the winner screen to keep rolling.

**If you need to undo one.** **Put back in pool** on the winner screen reverses the draw
completely — the person returns to the pool and drops off the winners list.

**Exports.** Both the pool and the winners list export to CSV from their tabs.

### Show mode

The **Show mode** button in the top bar (or `S`) is the one-click monitor view. It:

- hides the control panel, the toolbar buttons, and the keyboard hint
- goes fullscreen
- gives the extra space to the wheel, which grows noticeably
- keeps what the room cares about: event title, prize, pool count, winner count
- hides the mouse pointer once you stop moving it

![Show mode](docs/screenshot-showmode.png)

To get out: press `Esc`, or move the mouse and click **Exit show mode** (bottom right —
it fades in on movement and back out when you stop).

`Esc` steps back one level at a time, so if a winner is on screen the first `Esc` just
dismisses the winner and leaves you in show mode.

Show mode persists across a refresh, so if the monitor machine reloads it comes back
clean. Fullscreen can't be restored automatically — browsers require a click or keypress
for that — so press `F` or `S` again after a reload.

### Presentation tips

- The event title at the top left is editable — click it and type.
- Wheel vs. reel is automatic (wheel up to 50 people, reel beyond), overridable in
  **Settings**. Names on the wheel get genuinely unreadable past ~50, so the reel is
  usually the better call for a big crowd.
- Spin length is adjustable from 2 to 15 seconds. About 6 is the sweet spot: long enough
  to build tension, short enough that a ten-prize run doesn't drag.
- Sound is synthesised in-browser (ticks while spinning, a fanfare on the reveal), so
  there are no audio files to go missing. Browsers block audio until you interact with
  the page — the first click on SPIN unblocks it.

---

## How the draw works

The winner is chosen first, then the animation is pointed at them:

1. `crypto.getRandomValues` — the browser's cryptographic RNG, not `Math.random` — picks
   a number, weighted by each person's entry count.
2. That decides the winner. Nothing about the animation can change it.
3. The wheel's final rotation is computed so the pointer lands inside the winner's slice
   (at a random spot within it, so it doesn't always stop dead-centre).

Automated tests verify this: across repeated spins, the segment under the pointer at the
moment of the reveal always matches the announced winner, and a 100,000-draw distribution
check confirms weighted entries come out at their intended odds.

---

## Privacy

Everything stays in your browser's `localStorage`. There is no backend, no analytics, and
no external requests — the only network call the app ever makes is fetching your Google
Sheet, directly from your browser to Google. Participant names are never sent anywhere
else. **Reset everything** in Settings wipes local data.

---

## Tests

```bash
npm install        # Playwright only
npm test
```

Three Playwright suites (88 checks) cover the draw mechanics, the wheel/reel rendering,
CSV and Google-Sheet URL parsing, the event-day sync workflow, error handling, and a
5,000-participant scale run, plus show mode's layout, exit paths, and persistence.

`test/offline.test.mjs` covers the service worker but is **not** part of `npm test`:
service workers don't activate under sandboxed headless Chromium, so it can only be run
in an environment with a normal browser profile (`node test/offline.test.mjs`).

---

## Browser support

Any current Chrome, Edge, Firefox, or Safari. Chrome is the safest bet for a live event.

---

## Troubleshooting

| Problem | Fix |
| --- | --- |
| *"Got a login page instead of data"* | The sheet isn't shared. Set it to **Anyone with the link → Viewer**. |
| *"That doesn't look like a Google Sheets link"* | Paste the full `docs.google.com/spreadsheets/...` URL. |
| Wrong column imported | Change **Name column** in the Import tab — it rebuilds the pool from the same data. |
| Emails/timestamps showing up as names | Same fix: pick the right **Name column**. |
| Someone appears twice | Turn on **Merge duplicate names** in Settings. Off by default, so duplicate sheet rows count as extra entries. |
| Nothing happens on SPIN | The pool is empty — check the counter top right. |
| Sheet import fails when you open the file directly | Expected — browsers block `fetch()` from `file://`. Use the Render URL or `npm run serve`. |
| Deployed a fix but still see the old version | Hard-refresh once (`Ctrl/Cmd+Shift+R`) to update the service worker. |
| No sound | Click SPIN once (browsers block audio until you interact), and check **Sound effects** in Settings. |
| Names unreadable on the wheel | Switch to **Name reel** in Settings. |

---

## One machine, one pool

Worth knowing before the event: the participant list lives in **the browser that's
running the app**, not on a server. So:

- The laptop driving the monitor is the source of truth. Do the adding there.
- Opening the URL on your phone gives you a *separate, empty* pool — it won't mirror
  the screen, and names added on the phone won't show up on the monitor.
- Sharing the Render URL with participants is safe: they see an empty roulette, never
  your list.

If you need several people adding names from their own phones and having the monitor
update live, that needs a real backend — say the word and it can be built.

## Other hosts

Nothing here is Render-specific. Any static host works: Netlify (drag the folder in),
Vercel, Cloudflare Pages, or GitHub Pages (*Settings → Pages*, `main` branch, `/root`).
