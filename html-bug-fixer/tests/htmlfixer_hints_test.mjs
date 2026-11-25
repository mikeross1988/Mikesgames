// Red tests for line-by-line hints on a wrong answer, escaped tags in hints,
// red error-box styling, and free-form correct answers still passing.
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';

const f = process.argv[2];
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
const p = await b.newPage({ viewport: { width: 393, height: 851 } });
await p.goto('file://' + f);
await p.evaluate(() => { localStorage.removeItem('htmlFixerProgress'); startGame(); });

let fails = 0;
function check(name, cond, detail) {
  if (cond) console.log(`ok   ${name}`);
  else { fails++; console.log(`FAIL ${name}${detail ? ': ' + detail : ''}`); }
}

// (a) wrong answer shows a hint naming the problem line(s) with the user's line and the expected line
const a = await p.evaluate(() => {
  const i = levels.findIndex(l => l.title === 'Open and Close a Tag');
  loadLevel(i);
  document.getElementById('codeEditor').value = '<h2>Goodbye</h2>';
  checkCode();
  const fb = document.getElementById('feedback');
  const text = fb.innerText;
  return {
    isError: fb.classList.contains('error') && !fb.classList.contains('success'),
    text,
    hasProblemLine: /problem on line/i.test(text),
    hasYouWrote: /you wrote/i.test(text),
    hasShouldBe: /should be closer to/i.test(text),
    hasUserLine: text.includes('<h2>Goodbye</h2>'),
    hasExpectedLine: text.includes('<h1>Hello World</h1>'),
  };
});
check('(a) feedback is an error, not success', a.isError);
check('(a) hint names the problem line', a.hasProblemLine, 'text was: ' + JSON.stringify(a.text));
check('(a) hint shows what the user wrote', a.hasYouWrote && a.hasUserLine, 'text was: ' + JSON.stringify(a.text));
check('(a) hint shows the expected line', a.hasShouldBe && a.hasExpectedLine, 'text was: ' + JSON.stringify(a.text));

// (b) a wrong answer containing tags like <p>hello</p> shows the tag literally as visible text (escaped, not rendered)
const bRes = await p.evaluate(() => {
  const i = levels.findIndex(l => l.title === 'Open and Close a Tag');
  loadLevel(i);
  document.getElementById('codeEditor').value = '<p>hello</p>';
  checkCode();
  const fb = document.getElementById('feedback');
  const allowed = new Set(['STRONG', 'BR', 'BUTTON', 'CODE']);
  const stray = [...fb.querySelectorAll('*')].filter(e => !allowed.has(e.tagName)).map(e => e.tagName);
  return {
    text: fb.innerText,
    hasLiteralTag: fb.innerText.includes('<p>hello</p>'),
    stray,
    renderedP: fb.querySelectorAll('p').length,
  };
});
check('(b) <p>hello</p> is visible as literal text in the hint', bRes.hasLiteralTag, 'text was: ' + JSON.stringify(bRes.text));
check('(b) user tags are not rendered as elements in the hint', bRes.stray.length === 0 && bRes.renderedP === 0, 'stray=' + bRes.stray.join(',') + ' pCount=' + bRes.renderedP);

// (c) error feedback box has a red/error style (computed background #450a0a, not transparent/default)
const c = await p.evaluate(() => {
  const fb = document.getElementById('feedback');
  const bg = getComputedStyle(fb).backgroundColor;
  return { bg, hasErrorClass: fb.classList.contains('error') };
});
check('(c) feedback has error class', c.hasErrorClass);
check('(c) error box background is #450a0a (rgb(69, 10, 10)), not transparent/default', c.bg === 'rgb(69, 10, 10)', 'got ' + c.bg);

// (d) a correct answer in different wording still passes
const dCases = [
  ['Basic Page Structure', `<!DOCTYPE html><html><head><title>Mike's Site</title></head><body><h1>Welcome Mike</h1></body></html>`, true],
  ['Text Formatting', `<p>I am <strong>strong</strong> and <em>fancy</em></p>`, true],
  ['Basic Form', `<form><input type="text" id="name"><button type="submit">Go</button></form>`, true],
  ['What is a Tag?', `<p>Hello`, false],
];
for (const [title, code, want] of dCases) {
  const got = await p.evaluate(([title, code]) => {
    const i = levels.findIndex(l => l.title === title);
    loadLevel(i);
    document.getElementById('codeEditor').value = code;
    checkCode();
    return document.getElementById('feedback').classList.contains('success');
  }, [title, code]);
  check(`(d) ${title}: expected ${want ? 'accept' : 'reject'}`, got === want, `got ${got ? 'accept' : 'reject'}`);
}

await b.close();
console.log(fails ? `RED: ${fails} hint checks fail` : 'GREEN: all hint checks pass');
process.exit(fails ? 1 : 0);
