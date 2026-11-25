# Mikesgames

Browser games and the TypeScript starter kit used to build them.

## [game-kit/](game-kit/)

TypeScript starter kit with tests and a layout checker. Game rules live in `src/logic/`, drawing in `src/render/`, and level data in `src/data/`. `./run-tests.sh` runs the suite, `./build.sh` writes a single-file `play/game.html`, and `tools/check-layout.mjs` screenshots a page at phone and laptop sizes and flags off-screen controls, overlaps, and clipped text. Details are in [game-kit/README.md](game-kit/README.md).

## [realm-of-iron/](realm-of-iron/)

Single-file siege and conquest game, [realm-of-iron.src.html](realm-of-iron/realm-of-iron.src.html), plus Node tests in `tests/`. The game uses Wyrmsun art among other packs (CC0 tiles and buildings, and CC-BY-SA unit sheets). Asset credits live in the game's credits screen ([`drawCreditsPanel`](realm-of-iron/realm-of-iron.src.html#L11828)).

## [html-bug-fixer/](html-bug-fixer/)

Learning game for finding and fixing HTML, CSS, and JavaScript bugs. [html-bug-fixer-v3.3.html](html-bug-fixer/html-bug-fixer-v3.3.html) is v3.3. [bug-fixer-v4.0.html](html-bug-fixer/bug-fixer-v4.0.html) is v4.0, with lesson packs and a security set. Tests are in `tests/`; `./run-v40-tests.sh` runs the v4 suite.
