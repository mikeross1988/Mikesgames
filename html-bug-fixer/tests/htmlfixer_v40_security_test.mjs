// v4.0 Cyber Security pack: practice-only, defensive topics, explanations,
// official solutions, no exploit payloads in level data, escaped output,
// plain-English fail reasons.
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

await p.evaluate(() => { localStorage.clear(); startGame('security'); });

const meta = await p.evaluate(() => ({
  n: levels.length,
  titles: levels.map(l => l.title),
  blob: levels.map(l => [l.title, l.desc, l.explanation, l.broken, l.correct].join('\n')).join('\n'),
  lower: levels.map(l => [l.title, l.desc, l.explanation].join('\n').toLowerCase()).join('\n'),
  data: levels.map(l => JSON.stringify({ t: l.title, b: l.broken, c: l.correct, d: l.desc })),
}));

check(meta.n >= 15 && meta.n <= 18, 'Security pack size is about 15', 'n=' + meta.n);

const topics = [
  ['XSS / escaping output', /xss|escape|textcontent|innerhtml/],
  ['input validation', /validat/],
  ['strong passwords or hashing', /password|hash/],
  ['HTTPS', /https/],
  ['phishing URLs', /phish/],
  ['safe forms', /form/],
  ['SQL injection / parameterized queries', /sql|parameter/],
];
for (const [name, re] of topics) {
  check(re.test(meta.lower), `security pack covers ${name}`, 'titles=' + JSON.stringify(meta.titles));
}

// practice-only disclaimer is visible in the pack
const disclaimer = await p.evaluate(() => {
  const bits = [
    document.getElementById('levelDesc') && document.getElementById('levelDesc').innerText,
    document.getElementById('levelExplain') && document.getElementById('levelExplain').innerText,
    document.getElementById('levelTitle') && document.getElementById('levelTitle').innerText,
    document.querySelector('header') && document.querySelector('header').innerText,
    document.getElementById('game').innerText.slice(0, 1500),
  ].filter(Boolean).join('\n');
  return bits;
});
// Also accept a banner or pack note shown when the pack starts
const startDisc = await p.evaluate(() => {
  // go back if possible and read picker card text, plus any pack intro
  const start = document.getElementById('startScreen');
  return start ? start.innerText : '';
});
const discOk = /practice[- ]only|not (for|to) attack|defensive|inside this game|do not use .* (attack|real site)/i.test(disclaimer + '\n' + startDisc)
  || await p.evaluate(() => {
    const note = document.getElementById('packNote') || document.querySelector('.pack-note, .practice-only');
    const header = document.querySelector('header');
    const blob = ((note && note.innerText) || '') + ' ' + ((header && header.innerText) || '') + ' ' + (typeof PACKS !== 'undefined' && PACKS.security && (PACKS.security.note || PACKS.security.disclaimer || PACKS.security.blurb) || '');
    return /practice[- ]only|not (for|to) attack|defensive|inside (the|this) game/i.test(blob);
  });
check(!!discOk, 'security pack is labeled practice-only / defensive / inside the game', 'header+start snippet missing a practice-only note');

// no real attack tooling / exploit payloads in starter or solution code
const payloadRe = /<script>alert|onerror\s*=\s*alert|' or 1=1|or 1=1--|union select|document\.cookie\s*=/i;
const payloadHits = meta.data.filter(s => payloadRe.test(s));
check(payloadHits.length === 0, 'level starters/solutions do not include exploit payloads or attack tooling', 'hits=' + payloadHits.join(' | ').slice(0, 400));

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

async function tryOn(titleRe, code) {
  return p.evaluate(async ([titleReSrc, code]) => {
    const re = new RegExp(titleReSrc, 'i');
    const i = levels.findIndex(l => re.test(l.title) || re.test(l.desc || '') || re.test(l.explanation || ''));
    if (i < 0) return { missing: true };
    loadLevel(i);
    document.getElementById('codeEditor').value = code;
    const ret = checkCode();
    if (ret && typeof ret.then === 'function') await ret;
    const fb = document.getElementById('feedback');
    const allowed = new Set(['STRONG', 'BR', 'BUTTON', 'CODE']);
    const stray = [...fb.querySelectorAll('*')].filter(e => !allowed.has(e.tagName)).map(e => e.tagName);
    return { missing: false, title: levels[i].title, success: fb.classList.contains('success'), error: fb.classList.contains('error'), text: fb.innerText, stray, official: levels[i].correct };
  }, [titleRe.source, code]);
}

// HTTPS: http rejected, https accepted, hint mentions https
const httpsOff = await p.evaluate(() => levels[currentLevel] && levels[0].correct);
const httpsLvl = await p.evaluate(() => levels.findIndex(l => /https/i.test(l.title + l.desc + l.correct)));
check(httpsLvl >= 0, 'there is an HTTPS level');
if (httpsLvl >= 0) {
  const official = await p.evaluate((i) => { loadLevel(i); return levels[i].correct; }, httpsLvl);
  const httpish = official.replace(/https:\/\//ig, 'http://');
  const bad = await tryOn(/https/, httpish);
  // if official already had only https, replacing should make it wrong
  if (/https:\/\//i.test(official) && /http:\/\//i.test(httpish) && !/https:\/\//i.test(httpish)) {
    check(bad.error && !bad.success, '(c) HTTP is rejected on the HTTPS level', bad.text);
    check(/https/i.test(bad.text), '(c) HTTPS fail reason says to use https', bad.text);
  }
  const good = await tryOn(/https/, official.replace(/HTTPS/g, 'https'));
  check(good.success, '(c) official HTTPS answer (case tweak) is accepted', good.text);
}

// XSS: innerHTML = userInput rejected; textContent accepted if that's the lesson
const xssIdx = await p.evaluate(() => levels.findIndex(l => /xss|innerhtml|textcontent|escap/i.test(l.title + l.desc + l.explanation)));
check(xssIdx >= 0, 'there is an XSS / escaping level');
if (xssIdx >= 0) {
  const xss = await p.evaluate(async (i) => {
    loadLevel(i);
    const broken = levels[i].broken;
    const official = levels[i].correct;
    async function run(code) {
      document.getElementById('codeEditor').value = code;
      const ret = checkCode();
      if (ret && typeof ret.then === 'function') await ret;
      const fb = document.getElementById('feedback');
      return { success: fb.classList.contains('success'), error: fb.classList.contains('error'), text: fb.innerText };
    }
    const bad = await run(broken);
    const good = await run(official);
    return { title: levels[i].title, broken, official, bad, good };
  }, xssIdx);
  check(xss.bad.error && !xss.bad.success, '(d) the unsafe XSS starter is rejected', xss.bad.text);
  check(/textcontent|escap|innerhtml|safe/i.test(xss.bad.text), '(d) XSS fail reason tells you the safe approach', xss.bad.text);
  check(xss.good.success, '(d) the official XSS fix is accepted', xss.good.text);
}

// Phishing: typo-squat rejected, official accepted, reason mentions fake/phish/real
const phishIdx = await p.evaluate(() => levels.findIndex(l => /phish/i.test(l.title + l.desc + l.explanation)));
check(phishIdx >= 0, 'there is a phishing-URL level');
if (phishIdx >= 0) {
  const ph = await p.evaluate(async (i) => {
    loadLevel(i);
    async function run(code) {
      document.getElementById('codeEditor').value = code;
      const ret = checkCode();
      if (ret && typeof ret.then === 'function') await ret;
      const fb = document.getElementById('feedback');
      return { success: fb.classList.contains('success'), error: fb.classList.contains('error'), text: fb.innerText };
    }
    const official = levels[i].correct;
    const bad = await run('https://paypa1.com/login');
    const good = await run(official);
    return { title: levels[i].title, official, bad, good };
  }, phishIdx);
  check(ph.bad.error && !ph.bad.success, '(e) a typo-squat URL is rejected', ph.bad.text);
  check(/phish|fake|real|typo|look-?alike|not the real/i.test(ph.bad.text), '(e) phishing fail reason is plain English', ph.bad.text);
  check(ph.good.success, '(e) the official real URL is accepted', ph.good.text);
}

// SQL: string-concat query rejected; parameterized accepted
const sqlIdx = await p.evaluate(() => levels.findIndex(l => /sql|parameter/i.test(l.title + l.desc + l.explanation)));
check(sqlIdx >= 0, 'there is a SQL / parameterized-query level');
if (sqlIdx >= 0) {
  const sql = await p.evaluate(async (i) => {
    loadLevel(i);
    async function run(code) {
      document.getElementById('codeEditor').value = code;
      const ret = checkCode();
      if (ret && typeof ret.then === 'function') await ret;
      const fb = document.getElementById('feedback');
      return { success: fb.classList.contains('success'), error: fb.classList.contains('error'), text: fb.innerText };
    }
    const official = levels[i].correct;
    const concat = `const query = "SELECT * FROM users WHERE name = '" + name + "'";\ndb.run(query);`;
    const bad = await run(concat);
    const good = await run(official);
    return { title: levels[i].title, official, bad, good };
  }, sqlIdx);
  check(sql.bad.error && !sql.bad.success, '(f) a concatenated SQL string is rejected', sql.bad.text);
  check(/parameter|\?|placeholder|concat|join|inject/i.test(sql.bad.text), '(f) SQL fail reason mentions parameterized queries or placeholders', sql.bad.text);
  check(sql.good.success, '(f) the official parameterized query is accepted', sql.good.text);
}

// tags escaped in a wrong answer
await p.evaluate((i) => loadLevel(i), 0);
const esc = await p.evaluate(async () => {
  document.getElementById('codeEditor').value = '<p>hello</p>';
  const ret = checkCode();
  if (ret && typeof ret.then === 'function') await ret;
  const fb = document.getElementById('feedback');
  const allowed = new Set(['STRONG', 'BR', 'BUTTON', 'CODE']);
  const stray = [...fb.querySelectorAll('*')].filter(e => !allowed.has(e.tagName)).map(e => e.tagName);
  return { stray, text: fb.innerText, error: fb.classList.contains('error') };
});
check(esc.error, '(g) a nonsense answer is rejected');
check(esc.stray.length === 0, '(g) tags in a wrong answer are not rendered in the hint', 'stray=' + esc.stray.join(','));

await b.close();
console.log(fails ? `RED: ${fails} v4 security checks fail` : 'GREEN: all v4 security checks pass');
process.exit(fails ? 1 : 0);
