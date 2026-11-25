// v4.0 CSS pack: explanations, official solutions, tolerant color/whitespace,
// topic coverage, escaped user text, and plain-English fail reasons.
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

async function startCss() {
  await p.evaluate(() => {
    localStorage.clear();
    startGame('css');
  });
}

async function tryCode(code) {
  return p.evaluate(async (code) => {
    document.getElementById('codeEditor').value = code;
    const r = checkCode();
    if (r && typeof r.then === 'function') await r;
    const fb = document.getElementById('feedback');
    const allowed = new Set(['STRONG', 'BR', 'BUTTON', 'CODE']);
    const stray = [...fb.querySelectorAll('*')].filter(e => !allowed.has(e.tagName)).map(e => e.tagName);
    return {
      success: fb.classList.contains('success'),
      error: fb.classList.contains('error'),
      text: fb.innerText,
      stray,
    };
  }, code);
}

await startCss();
const meta = await p.evaluate(() => ({
  n: levels.length,
  titles: levels.map(l => l.title),
  descs: levels.map(l => (l.title + ' ' + (l.desc || '') + ' ' + (l.explanation || '')).toLowerCase()),
  brokens: levels.map(l => l.broken || ''),
}));
check(meta.n >= 15 && meta.n <= 20, 'CSS pack size is 15–20', 'n=' + meta.n);

const blob = meta.descs.join('\n');
const topics = [
  ['colors', /color/],
  ['fonts', /font/],
  ['box model', /box model|width|height/],
  ['margin', /margin/],
  ['padding', /padding/],
  ['flexbox', /flex/],
  ['grid', /grid/],
  ['selectors', /selector|class selector|\.|#hero|id selector/],
  ['fixing broken CSS', /fix|broken|missing semicolon|unclosed/],
];
for (const [name, re] of topics) {
  check(re.test(blob), `CSS pack covers ${name}`, 'titles=' + JSON.stringify(meta.titles));
}
check(meta.brokens.some(b => b.trim().length > 0), 'at least one CSS level starts with broken CSS to fix');

// (a) every level: 2+ sentences, a code chip, no rendered tags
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
    return { title: levels[i].title, sentences: sentences.length, chipCount: codes.length, chipText: codes.map(c => c.innerText), stray, preview: text.slice(0, 160) };
  }, i);
  check(r.sentences >= 2, `(a) ${r.title}: 2+ sentences`, `got ${r.sentences} — ${JSON.stringify(r.preview)}`);
  check(r.chipCount >= 1, `(a) ${r.title}: example code chip`, `chips=${r.chipCount}`);
  check(r.stray.length === 0, `(a) ${r.title}: tags escaped, not rendered`, `stray=${r.stray.join(',')}`);
}

// (b) every official solution passes
for (let i = 0; i < meta.n; i++) {
  const r = await p.evaluate(async (i) => {
    loadLevel(i);
    document.getElementById('codeEditor').value = levels[i].correct;
    const ret = checkCode();
    if (ret && typeof ret.then === 'function') await ret;
    return { title: levels[i].title, ok: document.getElementById('feedback').classList.contains('success') };
  }, i);
  check(r.ok, `(b) ${r.title}: official solution accepted`);
}

// (c) named color is tolerant of hex/rgb/whitespace/case
await startCss();
const colorIdx = await p.evaluate(() => levels.findIndex(l => /color/i.test(l.title + l.correct) && /red/i.test(l.correct)));
check(colorIdx >= 0, 'there is a CSS color level whose solution uses red', 'titles=' + JSON.stringify(meta.titles));
if (colorIdx >= 0) {
  await p.evaluate((i) => loadLevel(i), colorIdx);
  const official = await p.evaluate(() => levels[currentLevel].correct);
  const variants = [
    official.replace(/red/ig, 'RED'),
    official.replace(/red/ig, '#ff0000'),
    official.replace(/red/ig, '#f00'),
    official.replace(/red/ig, 'rgb(255, 0, 0)'),
    official.replace(/:\s*/g, ':  ').replace(/;\s*/g, ' ; '),
  ];
  for (const v of variants) {
    const r = await tryCode(v);
    check(r.success, `(c) color equivalent accepted: ${v.replace(/\s+/g, ' ').trim()}`, r.text);
  }
  const bad = official.replace(/red/ig, 'blue');
  const rBad = await tryCode(bad);
  check(rBad.error && !rBad.success, '(c) a wrong color is rejected', rBad.text);
  check(/color|red/i.test(rBad.text), '(c) wrong color gets a plain-English reason', rBad.text);
}

// (d) user-typed tags in a wrong answer are escaped
await startCss();
await p.evaluate(() => loadLevel(0));
const esc = await tryCode('<img src=x onerror=alert(1)>\nbody { color: nope }');
check(esc.error && !esc.success, '(d) garbage CSS is rejected');
check(esc.stray.length === 0, '(d) tags in a wrong answer are not rendered in the hint', 'stray=' + esc.stray.join(',') + ' text=' + JSON.stringify(esc.text));
check(esc.text.includes('<img') || esc.text.toLowerCase().includes('img'), '(d) the typed tag is visible as literal text', JSON.stringify(esc.text).slice(0, 300));

await b.close();
console.log(fails ? `RED: ${fails} v4 CSS checks fail` : 'GREEN: all v4 CSS checks pass');
process.exit(fails ? 1 : 0);
