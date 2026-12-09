// Visual-pass helper: node tools/shot.mjs <w> <h> <name> [js to run first] [--full]
// Writes /tmp/fpi-shots/<name>.png and a half-size <name>-half.png. Temp files: delete after review.
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { execSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
const [w, h, name, js = '', full] = process.argv.slice(2);
const req = createRequire(import.meta.url);
let p; try { p = req.resolve('playwright-core'); } catch { p = execSync('ls -d /usr/local/lib/pnpm/*/.pnpm/playwright-core@*/node_modules/playwright-core/index.js | tail -1').toString().trim(); }
const m = await import(pathToFileURL(p).href); const chromium = m.default?.chromium ?? m.chromium;
const b = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome' });
const ctx = await b.newContext({ viewport: { width: +w, height: +h }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
const page = await ctx.newPage();
const errs = []; page.on('pageerror', (e) => errs.push(String(e.stack || e).split('\n').slice(0, 3).join(' <- ')));
await page.goto('file://' + new URL('../play/fire-chief-idle.html', import.meta.url).pathname);
await page.waitForTimeout(300);
const ret = js ? await page.evaluate(js) : undefined; if (ret !== undefined) console.log('JS:', JSON.stringify(ret));
await page.waitForTimeout(700);
mkdirSync('/tmp/fpi-shots', { recursive: true });
const out = `/tmp/fpi-shots/${name}.png`;
await page.screenshot({ path: out, fullPage: full === '--full' });
await b.close();
execSync(`python3 -c "from PIL import Image; i=Image.open('${out}'); i.resize((i.width//2,i.height//2), Image.NEAREST).save('${out.replace('.png', '-half.png')}')"`);
console.log(out, errs.length ? 'ERRORS: ' + errs.join(' | ') : 'ok');
