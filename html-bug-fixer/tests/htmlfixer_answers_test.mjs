// Red test: free-form levels must accept any correct HTML (own words), and still reject wrong HTML.
import { chromium } from 'playwright-core';
const f = process.argv[2];
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
const p = await b.newPage({ viewport: { width: 393, height: 851 } });
await p.goto('file://' + f);
await p.evaluate(() => startGame());
const cases = [
  ['Basic Page Structure', `<!DOCTYPE html><html><head><title>Mike's Site</title></head><body><h1>Welcome Mike</h1></body></html>`, true],
  ['Basic Page Structure', `<html><body><h1>Hi</h1></body></html>`, false],
  ['Basic Form', `<form><input type="text" id="name"><button type="submit">Go</button></form>`, true],
  ['Basic Form', `<form><input type="text" id="name"></form>`, false],
  ['Text Formatting', `<p>I am <strong>strong</strong> and <em>fancy</em></p>`, true],
  ['Text Formatting', `<p>I am <strong>strong</strong></p>`, false],
  ['Div Container', `<div class="card"><h2>My Card</h2><p>Stuff about me.</p></div>`, true],
  ['Div Container', `<div><h2>My Card</h2><p>x</p></div>`, false],
  ['Semantic Tags', `<header><h1>Mike's Games</h1></header><main><p>Cool games here.</p></main><footer><p>Bye</p></footer>`, true],
  ['Semantic Tags', `<div><h1>x</h1></div>`, false],
  ['What is a Tag?', `<p>Hello</p>`, true],
  ['What is a Tag?', `<p>Hello`, false],
  ['Fix Bad Nesting', `<p>Text <strong>bold <em>italic</strong></em></p>`, false],
];
let fails = 0;
for (const [title, code, want] of cases) {
  const got = await p.evaluate(([title, code]) => {
    const i = levels.findIndex(l => l.title === title); loadLevel(i);
    document.getElementById('codeEditor').value = code; checkCode();
    return document.getElementById('feedback').classList.contains('success');
  }, [title, code]);
  const ok = got === want; if (!ok) fails++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${title}: expected ${want ? 'accept' : 'reject'}, got ${got ? 'accept' : 'reject'}`);
}
// every level's own solution must still pass
const n = await p.evaluate(() => levels.length);
for (let i = 0; i < n; i++) {
  const got = await p.evaluate(i => { loadLevel(i); document.getElementById('codeEditor').value = levels[i].correct; checkCode(); return document.getElementById('feedback').classList.contains('success'); }, i);
  if (!got) { fails++; console.log(`FAIL level ${i+1} own solution rejected`); }
}
await b.close();
console.log(fails ? `RED: ${fails} checks fail` : `GREEN: all ${cases.length} answer checks + ${n} solutions pass`);
process.exit(fails ? 1 : 0);
