// Red tests: every level needs a beginner explanation (2+ sentences + a code-chip example),
// and typical mistakes must get a specific plain-English "what to fix" reason.
import { chromium } from 'playwright-core';

const f = process.argv[2];
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
const p = await b.newPage({ viewport: { width: 393, height: 851 } });
await p.goto('file://' + f);
await p.evaluate(() => { localStorage.removeItem('htmlFixerProgress'); startGame(); });

let fails = 0;
function check(ok, msg, detail) {
  if (ok) console.log(`ok   ${msg}`);
  else { fails++; console.log(`FAIL ${msg}${detail ? ': ' + detail : ''}`); }
}

const n = await p.evaluate(() => levels.length);

// (a) every level's explanation is at least ~2 sentences and includes an example code chip
for (let i = 0; i < n; i++) {
  const r = await p.evaluate((i) => {
    loadLevel(i);
    const ex = document.getElementById('levelExplain');
    const allowed = new Set(['STRONG', 'BR', 'BUTTON', 'CODE']);
    const stray = [...ex.querySelectorAll('*')].filter(e => !allowed.has(e.tagName)).map(e => e.tagName);
    const codes = [...ex.querySelectorAll('code')];
    const chip = codes.find(c => /</.test(c.innerText));
    const clone = ex.cloneNode(true);
    clone.querySelectorAll('code').forEach(c => c.remove());
    const text = clone.innerText.replace(/^Read this first:\s*/i, '').trim();
    const sentences = text.split(/(?<=[.!?])\s+/).map(s => s.trim()).filter(s => /[a-zA-Z]/.test(s) && s.length > 8);
    return {
      title: levels[i].title,
      sentences: sentences.length,
      preview: text.slice(0, 160),
      chipText: chip ? chip.innerText : '',
      chipCount: codes.length,
      stray,
    };
  }, i);
  check(r.sentences >= 2, `(a) ${r.title}: 2+ sentences`, `got ${r.sentences} — ${JSON.stringify(r.preview)}`);
  check(!!r.chipText, `(a) ${r.title}: example code chip`, `chips=${r.chipCount} stray=${r.stray.join(',')}`);
  check(r.stray.length === 0, `(a) ${r.title}: example tags escaped, not rendered`, `stray=${r.stray.join(',')}`);
}

// (b) typical mistakes get a specific plain-English reason (not just a line diff)
const mistakes = [
  ['Make a Link', '<a href="http://example.com">click me \n</a>', /use https:\/\//i, 'http vs https'],
  ['Make a Link', '<a href="https://example.com">hello</a>', /link text|clickable text|text should|should say/i, 'wrong link text'],
  ['Make a Link', '<a href="https://example.com">Click me', /clos(e|ing)|add <\/a>|missing <\/a>/i, 'missing closing </a>'],
  ['What is a Tag?', '<p>Hello', /clos(e|ing) tag|add <\/p>|missing.*<\/p>/i, 'unclosed p'],
  ['Fix Missing Quotes', '<a href=https://example.com>Visit</a>', /quotes?/i, 'unquoted href'],
  ['Add an Image', '<img src="photo.jpg">', /alt (attribute|text|description)|needs an alt|missing alt/i, 'missing alt'],
  ['Fix Unclosed Paragraph', '<h1>Welcome</h1>\n<p>This paragraph is not closed.', /add <\/p>|close the paragraph|closing <\/p>/i, 'unclosed p'],
  ['Fix Bad Nesting', '<p>Text <strong>bold <em>italic</strong></em></p>', /reverse order|crossed|nest/i, 'crossed tags'],
];

for (const [title, code, re, why] of mistakes) {
  const r = await p.evaluate(([title, code]) => {
    const i = levels.findIndex(l => l.title === title);
    if (i < 0) return { missing: true };
    loadLevel(i);
    document.getElementById('codeEditor').value = code;
    checkCode();
    const fb = document.getElementById('feedback');
    return {
      missing: false,
      success: fb.classList.contains('success'),
      error: fb.classList.contains('error'),
      text: fb.innerText,
    };
  }, [title, code]);
  if (r.missing) { check(false, `(b) ${title} [${why}]`, 'level not found'); continue; }
  check(r.error && !r.success && re.test(r.text), `(b) ${title} [${why}] has a plain-English reason`, `text=${JSON.stringify(r.text)}`);
}

await b.close();
console.log(fails ? `RED: ${fails} explain/hint checks fail` : `GREEN: all explain/hint checks pass`);
process.exit(fails ? 1 : 0);
