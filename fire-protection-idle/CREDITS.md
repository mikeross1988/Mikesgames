# Credits
- **Art (v0.3 city): Kenney "Roguelike Modern City"** — https://kenney.nl/assets/roguelike-modern-city (also https://opengameart.org/content/roguelike-modern-city-pack). License: **CC0 1.0 (public domain)**, free for personal and commercial use; credit "Kenney.nl" appreciated. Sheet + `License.txt` kept in `assets/kenney-roguelike-modern-city/`; `tools/make-atlas.py` cuts a small atlas (grass, sidewalk, asphalt, roofs, walls, door, tree, plain cars) into `src/render/cityart.ts`. No fire trucks, ambulances, police or stations used. This is the only image art in the game (the v0.2 Pixel Vehicle Pack vans were removed for one consistent style).
- **Road dashes, progress bars, "SHOP" sign, locked-building shade:** drawn in code.
- **Icons:** standard Unicode emoji from the phone's own emoji font (Google Noto Color Emoji on Samsung/Android).
- **Sound:** none.
- **Terms:** job names are loosely based on public fire-code names (Ontario CAN/ULC-S536 annual alarm inspection, CAN/ULC-S537 verification, NFPA 10, NFPA 25). This is a game about inspection and service techs, not firefighters. Game numbers are made up and are not inspection advice.
- **Tools:** esbuild (MIT) to bundle; Node test runner; Playwright-core + Chrome for the layout check.
- Realm of Iron's medieval art is not used here.
