# Mikesgames

Games by Mike, a fire protection technician in Ontario, built with a team of Grok Bots (project management, bugs, art and general help). Most are single-file browser games you can open on a phone or laptop.

## Games

### [Fire Protection Idle](fire-protection-idle/) (v0.4.0.1)
An idle game about running a fire inspection and service shop: tag extinguishers, verify fire alarms, run sprinkler and pump tests, hire techs and send service vans out to client buildings.
- **Engine:** TypeScript, built into one HTML file.
- **Folder:** [`fire-protection-idle/`](fire-protection-idle/)
- **Play:** open [`fire-protection-idle/play/fire-chief-idle.html`](fire-protection-idle/play/fire-chief-idle.html) in a browser (phone or laptop). No install.
- **Build from source:** `cd fire-protection-idle && ./build.sh` (needs Node; uses esbuild). Tests: `./run-tests.sh`.
- **Credits:** [`fire-protection-idle/CREDITS.md`](fire-protection-idle/CREDITS.md) (iso city, vans, job icons and Mike portraits: PixelLab, generated for this game; some job icons and map details drawn or hand-pixelled in code; other icons: standard Unicode emoji from the device font).

### [Realm of Iron](realm-of-iron/) (v1.9.0)
A medieval siege and conquest campaign: gather resources, raise a host and take enemy strongholds.
- **Engine:** single HTML file (JavaScript + canvas).
- **Folder:** [`realm-of-iron/`](realm-of-iron/)
- **Play:** open [`realm-of-iron/realm-of-iron.src.html`](realm-of-iron/realm-of-iron.src.html) in a browser.
- **Credits:** in the game's Credits screen (Wyrmsun CC0 and CC-BY-SA art, CC0 music and sounds, and other packs).

### [HTML Bug Fixer](html-bug-fixer/)
A learning game for finding and fixing HTML, CSS and JavaScript bugs, with lesson packs and a web-security set.
- **Engine:** single HTML file (JavaScript).
- **Folder:** [`html-bug-fixer/`](html-bug-fixer/)
- **Play:** open [`html-bug-fixer/bug-fixer-v4.0.html`](html-bug-fixer/bug-fixer-v4.0.html) (latest) or [`html-bug-fixer/html-bug-fixer-v3.3.html`](html-bug-fixer/html-bug-fixer-v3.3.html) in a browser.

## Tools

### [game-kit](game-kit/)
The TypeScript starter kit and screenshot/layout checker used to build the browser games. Game rules live in `src/logic/`, drawing in `src/render/`, and data in `src/data/`. `./run-tests.sh` runs the suite and `./build.sh` writes a single-file `play/game.html`. Details: [game-kit/README.md](game-kit/README.md).

## Credits
Every game credits its art, music and sound. See the Fire Protection Idle [CREDITS.md](fire-protection-idle/CREDITS.md) and the Realm of Iron in-game Credits screen.
