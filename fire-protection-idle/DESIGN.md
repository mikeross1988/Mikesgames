# Fire Protection Idle — design (v0.1 + v0.2)

In-app title is **Fire Protection Idle**. The folder and HTML filename stay `fire-chief-idle` so existing paths and saves keep working.

**Target:** Mike's Samsung phone browser, portrait first (landscape works). ONE plain HTML file: `play/fire-chief-idle.html` (no zip, no APK).
**Why idle:** Mike works day shifts; the game should earn while he is away and feel good in 30-second check-ins.

**Setting:** a fire-protection *inspection and service* company, not a fire department. The shop and office dispatch certified techs in service vans to client buildings. There is no fire station, no fire truck, and nobody puts out fires. You tag extinguishers, verify alarms, inspect sprinklers and do flow tests, and run fire pumps.

## Core loop
1. **Tap** a work order's *Inspect* button = do a job by hand (tag extinguishers, run a verification, and so on), earn cash (5% chance of a 5x after-hours **rush job**).
2. **Hire techs** per contract. Each tech earns `value / seconds` $/s forever (idle income, a progress bar shows the crew working).
3. **Upgrade** the shop: Service Vans (speed x1.25/level), Tools & Test Gear (pay x1.3/level), Dispatcher (tap x1.5/level — the office books extra walk-in work).
4. **Unlock** bigger contracts: Extinguisher Tags (NFPA 10) -> Fire Alarm Verification (CAN/ULC-S536) -> Sprinkler & Flow Test (NFPA 25) -> Fire Pump Run (NFPA 25). Techs drive service vans to client buildings (plazas, schools, factories, hospitals). Each job pays far more but costs far more to unlock and staff.
5. **Come back later:** offline earnings = income/s x time away, capped at 8 h, with a "Welcome back to the shop" popup.

Pacing (optimal bot, taps): job 3 at ~8 min, job 4 at ~22 min; pure idle slightly slower. Real players will be slower.

## v0.1 scope (done)
4 job types, techs, 3 upgrades, offline earnings, save/load (localStorage, safe fallback), tap popups, unlock toast, welcome-back popup, big-number format (K/M/B/T/Qa/Qi/e-notation), reset (two-tap confirm). Nothing else.

## Layout of the project
- `src/data/*.json` — balance, jobs, upgrades (all numbers live here).
- `src/logic/` — pure TypeScript (no DOM, time passed in): `game.ts`, `save.ts`, `format.ts`.
- `src/render/ui.ts` — DOM only; builds cards once, updates text. `src/main.ts` — wiring, storage guard, timers.
- `tests/` — Node test runner (`./run-tests.sh` builds then runs everything). `./build.sh` makes the single HTML (esbuild).

## Risks and guards (each has a test)
| Risk | Guard |
|---|---|
| Runaway numbers / overflow | `maxCash` 1e18 clamp, `maxTechsPerJob` 500, upgrade `maxLevel` 30, `fmt()` never returns NaN/Infinity and stays <= 9 chars; worst-case income test |
| Offline exploit / clock tricks | 8 h cap, negative or NaN elapsed earns 0, saved `lastSeen` clamped to now on load |
| Corrupt or old save | `v` save version (`balance.saveVersion`), load never throws, sanitizes every field, unknown/future version -> fresh game, new jobs in later versions appear locked |
| Phone blocks localStorage (the Code Medic bug) | `store` wrapper in `main.ts` falls back to memory; test opens the page with localStorage throwing |
| Deadlock at the start | start cash = first tech cost; test |
| Stalled progression | seeded unattended auto-play (3 seeds with taps, 1 pure idle, 1 long run): new game -> 3rd job, no gap > 4 min between purchases |
| Randomness not reproducible | emergency rolls use a seeded RNG saved in the save file |
| Buttons off screen / text cut off on phone | layout test at 412x915, 915x412, 360x740, 740x360, in new-game and late-game (max numbers): no sideways scroll, nothing off screen, no clipped text, tap targets >= 40 px, cash readout and first Inspect button visible |

## Later ideas (not in v0.1)
See report: ideas for v0.2 — rush-job call-out, a manager or estimator who auto-hires, prestige ("open a second shop"), more vans and test gear, client types (plaza, school, hospital), achievements, sound, daily reward, a "while you were away" job log.


## v0.2 (Mike's feedback, one batch)
- **Home = shop + dispatch board** on one screen (no job screens): top-down-ish **service map** (shop at left, a road, client buildings north and south), a **rush row**, then the **Dispatch board** (one card per job: Inspect / Hire tech / Send out), **Clients**, and the **Shop** (vans, tools, dispatcher, estimator).
- **Dispatch:** hired techs wait in the shop; only techs you *Send out* (or *Send all*) earn. `JobState.out <= techs`. Recall exists in logic and tests but has no button yet.
- **Vans (cosmetic):** one van per dispatched tech (round-robin across jobs), up to 2 per open client building, max 10. Position comes only from the clock and the job cycle (`logic/map.ts`: out 20% / work 60% / back 20%). Cash pop at the shop when a van gets back. The money itself is the continuous income rate; vans never change numbers.
- **New job:** Annual Fire Alarm Inspection (CAN/ULC-S536), separate from Fire Alarm Verification (CAN/ULC-S537). Ladder is now 5 jobs: Extinguisher Tags, Alarm Verification, Annual Alarm Inspection, Sprinkler & Flow Test, Fire Pump Run.
- **Rush service calls:** appear every 50-100 s (first at 35 s), live play only, need 6 taps in 10 s, pay max(15 taps' worth, 45 s of income). Seeded.
- **Estimator (office staff, 5 levels):** every 60/level s it hires the best-value tech it can afford (spends at most half of cash) and sends them out. Offline, new hires are applied on return only (they do not earn during the absence) and are capped at 3 per level per session (L1=3, L5=15) — `estimator.offlineHireCapPerLevel` in balance.json.
- **Clients:** Corner Store (free), Strip Plaza (+5% pay), School (+5% speed), Factory (+10% pay), Hospital (rush bonus x2). Opened clients get buildings and parking on the map.
- **While you were away:** popup lists time, earnings per job and estimator hires. Tap outside the popup (or OK) to close.
- **Save v2:** version bumped; v1 saves migrate (every hired tech counts as sent out, new content locked).
- **Art:** Kenney Pixel Vehicle Pack (CC0), four van sprites only, inlined (see CREDITS.md). Buildings/roads are plain shapes. The pack's vans are side-view sprites, so the "map" is a street scene where vans drive along the road. No fire trucks or stations.

### Pacing decision (the "wall" fix)
v0.1 went $40K -> $25M for job 4. Now every step is bounded: unlock cost x14 or less, hire cost x14 or less, per-tech rate x8 or less (data test). An optimal seeded bot with taps unlocks job 3 / 4 / 5 at about 6 / 10 / 13 min (idle-only: 8 / 11 / 15 min); real play is slower. Gate: job 5 within **30 min** (bot with taps) or **60 min** (idle), no gap over **300 s** between purchases (observed max 16 s). X = 30 min was my call: the bot is a perfect player, so a human should land around 30-60 min.

### v0.2 guards added
No-overlap tests (shop, buildings, roads, lanes, parking slots, van poses) in data and on screen at 412x915 / 915x412 / 360x740 / 740x360; van and building minimum on-screen size; canvas not blank; welcome popup fits and closes on outside tap; a v0.1 save loads in the page.

### Later ideas
Recall buttons, rush call minigame variants, prestige ("second shop"), more client types, sound, achievements, daily reward, bigger map with a second road.


## v0.3
- **Names:** Inspect/Swap Extinguisher, Service Manager (id `manager`, old saves' `estimator` level carried over), Sprinkler Inspection; NFPA 25 split into Quarterly (`nfpa25q`) and Annual (`nfpa25a`). Save v3 reads v1/v2/v3; old ids map, progress kept.
- **Reputation:** jobs earn ⭐ rep (never spent). Rep thresholds open clients (×16 ladder: 3k, 48k, 768k, 12M, 190M, 3B) and each client opens its job. Cash only buys hires and upgrades.
- **Offline:** cash at the rate you left with (no compounding); rep at 25% (`offlineRepEfficiency`); unlocks applied after cash; manager offline buys capped at 3 x level (total of hires + upgrades).
- **Upgrades:** van tiers (Used Pickup → Cargo → Sprinter → Fleet), gear tiers (Pro Kit → Gauges → Flow Meter Kit → Digital Suite), office staff (Dispatcher, Office Admin = rep bonus, Service Manager, Accountant). Each tier needs the previous one.
- **Service Manager:** compares hires AND upgrades by return per dollar. No Accountant: spends up to 50% of cash on the best value. Accountant: keeps a reserve of 30/60/120 s of income and spends 25/40/60% of the rest. Away log shows one-line reasons.
- **Pacing (bot, seeds 1–2):** unlocks at ~11, 30, 56, 89, 129, 209 min; last client 3.49 h; longest gap ~193 s. Idle-only: 3rd client ~35 min. Casual (15 min check-ins, 8 h apart): ~1.3 days, 4+ sessions (test window 1–10 days; a perfect bot beats a human).
- **City (D):** 320x224 native map, 16 px tiles, 1 horizontal + 2 vertical roads (2 intersections), shop + 7 client buildings on blocks (locked ones shaded with "?"). Vans path along road centre lines (out 20% / work 60% / back 20% of the job timer; cosmetic only). Crisp: backing store = native x integer scale (from devicePixelRatio), smoothing off, image-rendering pixelated, sprites at whole pixels.

## v0.3.1
- **Vans:** at most one visible van per job type, capped at 5 (extra techs are implied). Right-hand travel lanes, unique shop sidewalk bays and client parking slots, staggered departures, and a simple follow/yield queue so vans no longer stack. Cosmetic only; still driven by the job timer.
- **Numbers:** suffixes go K M B T Qa Qi Sx Sp Oc No Dc, then aa, ab, … so hire costs never show e-notation.


## v0.3.2
- **Mike:** a named tech (always dispatched on Friday nuisance calls). Tunable rates and all radio lines live in `src/data/mike.json`. On a real local Friday, a random "super thinks the panel is in alarm" call pulls Mike off a job, ties him up, and pays a small call-out fee. ~25% of calls he rants (bleeped `#@%!`, light screen shake, respect `prefers-reduced-motion`); ~10% of rants he storms back to the shop early. `Fridays ruined` is saved on the v3 save (missing field loads as 0).

## v0.3.3
- **Mike, any day:** weekday/weekend nuisance calls (gaps 4–8 min, chance 0.5, rant 10%) plus worse Fridays (2–4 min, chance 0.8, rant 35%). Friday quips stay Friday-only; weekday quips in `mike.json`. Header shows `Days ruined: X (Fridays: Y)`. Old v3 `fridaysRuined` migrates into both counters.

## v0.6.0 (fix round 6)
- **Map blocker:** Chrome paints a canvas it could not allocate as a white box with a broken-image icon. The Service map backing store scaled with devicePixelRatio / page zoom with no limit, so a big scale (Samsung with zoom, long session) could fail. Now `pickScale` caps the canvas (`balance.map`: 3M pixels, 4096 px side), `canvasWorks()` probes it every second, and a failed or lost canvas switches to a code-drawn inline SVG city (`#map-fallback`, no images) and retries the canvas every 4 s. `pix()` uses a 1px transparent GIF, never an empty src. Tests: `tests/map_file.test.ts` (file://, migrated v4 save, long 10x session with hide/show, absurd DPR, forced canvas failure, no broken `<img>`).
- **Title:** both buttons every time. New: "Watch how to play" / "Just start". With a save: "How to play" / "Continue".
- **Trades:** Fire Alarm (CFAA), Sprinkler (427A) and Electrician (309A) keep apprentice > licensed > senior, each with a plain-words `explain` in trades.json shown in its info panel. Extinguisher is plain techs (`ladder:false` in jobs.json): no ranks, no Senior, all ext work is minRank 0. Old ranked ext crews migrate to plain techs worth the same (cred x2, senior x4, `out` scaled).
- **Lines:** a line never names a trade the player lacks. `calls.json tradeWords` lists the words per trade; `lineOk`/`pickOk` filter chatter, Kyle, Mike's titles/quips/rants/callbacks/grumbles/nuisance calls. A trade is open with techs hired and work unlocked (electricians: techs). Rush emergencies only for staffed trades. Ground-fault hunts only with fire alarm open. Test: `tests/chatter.test.ts`.
- **Mike:** weekday gap 70-140 s, Friday 50-110 s (call to call about 2-3 min at 1x, cooldown 45 s kept). A save that never had a Mike call gets him 75-90 s after loading.
- **Tagline** names electricians. Version 0.6.0. Save version unchanged (5).

## v0.6.0 final batch (small crews, Mike)
- **Crew cap** (`balance.crew`): fire alarm, sprinkler and electrician crews start at 4 and get +2 per van tier (Used Pickup, Cargo, Sprinter, Fleet) = 12 max. Extinguisher: 25, +5 per tier = 45. Hiring always brings in an apprentice; at the cap the button reads "Crew full n/cap".
- **Named people:** each ladder tech is a person (`crew.json` names, stable per trade): "Amir · CFAA Tech". Tap a name to pick him; Train / Make senior act on the picked person or the longest-serving one in line, and the button names him. A promotion shows a short line (`crew.json promo`, through the trade filter).
- **Ranks** (`balance.ranks`): bill x1 / x2.5 / x5 (senior = 5x apprentice), reputation x1 / x1.5 / x2.5. Course price = hireBase x trainCost[rank] x trainGrowth^(courses already done to that rank): trainCost [0, 10, 1,000,000], growth 3. Hiring more apprentices never raises the course price.
- **Old saves over the cap** (`fitCrew` at load): keep the best people up to the cap, promote until the crew earns what it did, then fold any shortfall into a per-trade crew bonus (`jobs[id].mult`) so income and reputation are kept. No NaN, no unpayable price.
- **Manager:** hires up to the cap, trains, then buys upgrades (hire options vanish at the cap).
- **Pacing (perfect bot, seeds 1-2):** 2nd client 9.6 min, $1M 15.8-16.1 min, $1B 35.5-35.7 min, every client 3.28 h, first senior ~32 min. Gaps: <= 78 s in the first hour, <= 15 min later (full crews, saving for senior courses and big upgrades). Before: 9.6 / 14.5 / 28.4 min, 3.16 h. `node tools/pace.ts` prints these.
