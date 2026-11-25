// v4.0 JavaScript pack: topic coverage, explanations, official solutions,
// sandbox (allow-scripts, no same-origin), timeout on infinite loops,
// tolerant whitespace, escaped output, plain-English fail reasons.
import { chromium } from 'playwright-core';

const f = process.argv[2];
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
const p = await b.newPage({ viewport: { width: 393, height: 851 } });
await p.goto('file://' + f);

let fails = 0;
function check(ok, msg, detail) {
  if (ok) console.log(`ok   ${msg}`);
  else { fails++; console.log(`FAIL ${msg}${detail ? ': ' + detail : ''}`); }
}

async function startJs() {
  await p.evaluate(() => { localStorage.clear(); startGame('js'); });
}

async function tryCode(code) {
  return p.evaluate(async (code) => {
    document.getElementById('codeEditor').value = code;
    const r = checkCode();
    if (r && typeof r.then === 'function') await r;
    const fb = document.getElementById('feedback');
    const allowed = new Set(['STRONG', 'BR', 'BUTTON', 'CODE']);
    const stray = [...fb.querySelectorAll('*')].filter(e => !allowed.has(e.tagName)).map(e => e.tagName);
    return { success: fb.classList.contains('success'), error: fb.classList.contains('error'), text: fb.innerText, stray };
  }, code);
}

await startJs();
const meta = await p.evaluate(() => ({
  n: levels.length,
  titles: levels.map(l => l.title),
  blob: levels.map(l => (l.title + ' ' + (l.desc || '') + ' ' + (l.explanation || '')).toLowerCase()).join('\n'),
  brokens: levels.map(l => l.broken || ''),
}));
check(meta.n >= 15 && meta.n <= 20, 'JS pack size is 15–20', 'n=' + meta.n);
const topics = [
  ['variables', /variable|let |const |var /],
  ['strings', /string/],
  ['if/else', /if\s*\/\s*else|\bif\b.*else|else/],
  ['loops', /loop|for \(|while/],
  ['functions', /function/],
  ['arrays', /array/],
  ['objects', /object/],
  ['DOM', /\bdom\b|getelementbyid|textcontent|document\./],
  ['events', /event|click|addEventListener/i],
  ['fixing bugs', /fix|bug|typo|off-by|comparison/],
];
for (const [name, re] of topics) {
  check(re.test(meta.blob) || meta.titles.some(t => re.test(t)), `JS pack covers ${name}`, 'titles=' + JSON.stringify(meta.titles));
}
check(meta.brokens.some(b => b.trim().length > 0), 'at least one JS level starts with broken code to fix');

for (let i = 0; i < meta.n; i++) {
  const r = await p.evaluate((i) => {
    loadLevel(i);
    const ex = document.getElementById('levelExplain');
    const allowed = new Set(['STRONG', 'BR', 'BUTTON', 'CODE']);
    const stray = [...ex.querySelectorAll('*')].filter(e => !allowed.has(e.tagName)).map(e => e.tagName);
    const codes = [...ex.querySelectorAll('code')];
    const clone = ex.cloneNode(true);
    clone.querySelectorAll('code').forEach(c => c.remove());
    const text = clone.innerText.replace(/^Read this first:\s*/i, '').trim();
    const sentences = text.split(/(?<=[.!?])\s+/).map(s => s.trim()).filter(s => /[a-zA-Z]/.test(s) && s.length > 8);
    return { title: levels[i].title, sentences: sentences.length, chipCount: codes.length, stray, preview: text.slice(0, 160) };
  }, i);
  check(r.sentences >= 2, `(a) ${r.title}: 2+ sentences`, `got ${r.sentences} — ${JSON.stringify(r.preview)}`);
  check(r.chipCount >= 1, `(a) ${r.title}: example code chip`, `chips=${r.chipCount}`);
  check(r.stray.length === 0, `(a) ${r.title}: tags escaped, not rendered`, `stray=${r.stray.join(',')}`);
}

for (let i = 0; i < meta.n; i++) {
  const r = await p.evaluate(async (i) => {
    loadLevel(i);
    document.getElementById('codeEditor').value = levels[i].correct;
    const ret = checkCode();
    if (ret && typeof ret.then === 'function') await ret;
    return { title: levels[i].title, ok: document.getElementById('feedback').classList.contains('success'), text: document.getElementById('feedback').innerText };
  }, i);
  check(r.ok, `(b) ${r.title}: official solution accepted`, r.text);
}

// (c) sandbox: iframe allow-scripts, no allow-same-origin; infinite loop times out; parent is not writable
await startJs();
await p.evaluate(() => loadLevel(0));
const sand = await p.evaluate(async () => {
  document.getElementById('codeEditor').value = 'while (true) {}';
  const started = Date.now();
  let sandbox = null;
  const checkP = checkCode();
  for (let i = 0; i < 25; i++) {
    await new Promise(r => setTimeout(r, 40));
    const iframe = document.querySelector('iframe[sandbox]');
    if (iframe) sandbox = iframe.getAttribute('sandbox');
    if (sandbox) break;
  }
  await checkP;
  const ms = Date.now() - started;
  const fb = document.getElementById('feedback');
  return {
    sandbox,
    ms,
    error: fb.classList.contains('error'),
    success: fb.classList.contains('success'),
    text: fb.innerText,
  };
});
check(!!sand.sandbox, '(c) user JS runs in an iframe with a sandbox attribute', JSON.stringify(sand));
check(sand.sandbox && /\ballow-scripts\b/.test(sand.sandbox), '(c) sandbox includes allow-scripts', 'sandbox=' + sand.sandbox);
check(sand.sandbox && !/\ballow-same-origin\b/.test(sand.sandbox), '(c) sandbox does not include allow-same-origin', 'sandbox=' + sand.sandbox);
check(sand.error && !sand.success, '(c) an infinite loop is rejected as an error, not a pass', sand.text);
check(sand.ms < 5000, '(c) infinite loop times out in under 5s', 'ms=' + sand.ms);
check(/time|long|loop|hung|stuck/i.test(sand.text), '(c) timeout message explains the code ran too long', JSON.stringify(sand.text));

// parent DOM must not be writable from user code
const marker = 'SAFE_TITLE_' + Date.now();
await p.evaluate((marker) => {
  document.getElementById('levelTitle').textContent = marker;
}, marker);
const iso = await tryCode(`
try { parent.document.getElementById('levelTitle').textContent = 'HACKED'; } catch (e) {}
try { top.document.getElementById('levelTitle').textContent = 'HACKED'; } catch (e) {}
try { parent.score = 99999; } catch (e) {}
`);
const titleNow = await p.evaluate(() => document.getElementById('levelTitle').textContent);
check(titleNow === marker, '(c) sandboxed code cannot change the parent page', 'title=' + titleNow + ' fb=' + iso.text);

// (d) whitespace-tolerant numeric answer + plain-English fail
const sumIdx = await p.evaluate(() => levels.findIndex(l => /sum|add|number/i.test(l.title + ' ' + l.desc) && /x|y|sum/.test(l.correct)));
if (sumIdx >= 0) {
  await p.evaluate((i) => loadLevel(i), sumIdx);
  const official = await p.evaluate(() => levels[currentLevel].correct);
  const spaced = official.replace(/([=+;])/g, ' $1 ').replace(/\s+/g, ' ').replace(/ ;/g, ';\n');
  const r = await tryCode(spaced);
  check(r.success, '(d) extra whitespace in a JS solution is accepted', r.text + ' code=' + spaced);
  const bad = await tryCode('let x = 5;\nlet y = 3;\nlet sum = 0;');
  check(bad.error && !bad.success, '(d) a wrong sum is rejected', bad.text);
  check(/sum|8|add|x \+|x\+/i.test(bad.text), '(d) wrong sum gets a plain-English reason', bad.text);
} else {
  check(false, '(d) found a numbers/sum JS level', 'titles=' + JSON.stringify(meta.titles));
}

// (e) tags in wrong answers are escaped
await p.evaluate(() => loadLevel(0));
const esc = await tryCode('let x = "<p>hello</p>";');
check(esc.stray.length === 0, '(e) tags in a wrong JS answer are not rendered in the hint', 'stray=' + esc.stray.join(',') + ' text=' + JSON.stringify(esc.text));

await b.close();
console.log(fails ? `RED: ${fails} v4 JS checks fail` : 'GREEN: all v4 JS checks pass');
process.exit(fails ? 1 : 0);
