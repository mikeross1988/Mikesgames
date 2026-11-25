# mike-games

TypeScript starter kit and screenshot/layout checker for Mike's browser games.

Bots should copy this kit (or start a new folder in this repo from it) rather than rebuilding the test runner, the HTML build, or the layout checker each time.

## Layout

```
src/logic/          Game logic only. No canvas, no DOM, no I/O.
src/render/         Canvas 2D drawing. Reads state; never ticks it.
src/data/           Levels, balance, and entities as JSON (or simple .ts data).
src/main.ts         Wires logic + render. Keep this thin.
src/shell.html      The HTML/CSS shell. One placeholder, __BUNDLE__, for the build.
src/logic/types.ts  Shared types for game objects.
tests/              node --test specs. TypeScript via Node's type stripping.
tools/check-layout.mjs
build.sh            One command → one self-contained HTML file (play/game.html).
run-tests.sh        Full suite + test-results/latest.txt + tests.lock warning.
```

`play/game.html` is a single file. It can be opened on a phone as-is — no unzip.

## Everyday TDD loop

Standing rule: tests first, never weaken a test to make it pass, paste the full suite before calling the work done.

```bash
./run-tests.sh              # run every test, print a pass/fail summary
./run-tests.sh --lock       # only after Mike approves new or changed tests
./build.sh                  # write play/game.html
node tools/check-layout.mjs play/game.html
node tools/check-layout.mjs path/to/other.html [out-dir]
```

1. Write a failing test for the bug or the new rule. Run `./run-tests.sh` and confirm it is red for the right reason.
2. Change only production code, as little as possible, until the test passes.
3. Do not edit the test to make it pass.
4. Run `./run-tests.sh` again. The work is not done until the full suite is green.

`run-tests.sh` warns if `tests/` has changed since `tests.lock` was written. Relock only when Mike has approved the new tests.

Tests import `.ts` files directly (`node --test --no-warnings tests/*.test.ts` on Node 22+). Keep TypeScript in the subset Node can strip (no enums or namespaces). Logic modules must stay importable from Node — no `document` or `canvas` in `src/logic/`.

A worked red-then-green run of the demo lives in `docs/red-run.txt` and `docs/green-run.txt`.

## Starting a new browser game

1. Copy this kit (or add a sibling folder with the same `src/logic`, `src/render`, `src/data`, `tests`, `run-tests.sh`, `build.sh`, and `tools/check-layout.mjs` layout).
2. Put entity, level, and balance numbers in `src/data/` as JSON or a simple TypeScript data file. Do not bury them in core logic.
3. Write tests for the first behavior, confirm they fail, then fill in `src/logic/`.
4. Draw in `src/render/` only. The renderer takes a state snapshot and paints it.
5. Keep `src/main.ts` as the thin loop: input → `tick` → `draw`.
6. `./build.sh` when you need a phone-playable file. Send `play/game.html`.
7. After any change that affects controls, layout, or performance, run the layout checker and note what still needs a check on a real phone (touch targets, orientation, frame rate).

## Layout checker

`tools/check-layout.mjs` opens the HTML file in headless Chrome and screenshots it at:

- Phone portrait: 360×780, 393×851, 412×915
- The same sizes rotated (landscape)
- Laptop: 1366×768, 1280×720

It flags any visible button or other interactive element that is off-screen (fully or partially), overlapping another interactive element (ignoring parent/child pairs), or has clipped text (`scrollWidth > clientWidth`, and also vertical clip). It writes `report.txt` plus a PNG per viewport into `layout-reports/<name>/` (or the folder you pass as the second argument).

Needs `playwright-core` (already resolvable on the bot box) and Chrome at `/usr/bin/google-chrome`. Overrides: `PLAYWRIGHT_CORE_PATH`, `CHROME_PATH`.

It only inspects the first loaded view — it does not click into later screens. It also only flags interactive elements, not static paragraphs or code blocks.

A known-bad page at `tools/fixtures/bad-layout.html` is there so a bot can confirm the three flags still fire (off-screen, overlapping, clipped text).

The checker is a bot aid, not a substitute for Mike playing the build on his Samsung and laptop.

## Demo

The shipped demo is four units bouncing around a 360×640 world. Movement and wall bounces live in `src/logic/game.ts`. Circles are painted in `src/render/canvas.ts`. Starting positions, speeds, and colors are in `src/data/units.json` and `src/data/world.json`.

## Notes

- Default language for new browser-game code is TypeScript. Do not switch to plain JS unless asked.
- Make the smallest change that solves the request. Do not refactor unrelated code.
- On the shared bot box, do not put keepers in folders named `dist`, `build`, `out`, `coverage`, or `target` — those can be wiped. This kit uses `play/` and `layout-reports/`.
