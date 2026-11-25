// Red test: explanation/feedback text must show tag names literally (e.g. "<h1>"), never render them as real elements.
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
const f = process.argv[2];
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
const p = await b.newPage({ viewport: { width: 393, height: 851 } });
await p.goto('file://' + f);
await p.evaluate(() => startGame());
let fails = 0;
const n = await p.evaluate(() => levels.length);
for (let i = 0; i < n; i++) {
  const r = await p.evaluate((i) => {
    loadLevel(i);
    const ex = document.getElementById('levelExplain');
    const lvl = levels[i];
    document.getElementById('codeEditor').value = lvl.correct; checkCode();
    const fb = document.getElementById('feedback');
    const stray = [...ex.querySelectorAll('*'), ...fb.querySelectorAll('*')].filter(e => !['STRONG','BR','BUTTON','CODE'].includes(e.tagName)).map(e => e.tagName);
    const want = (lvl.explanation.match(/<\/?[a-z0-9!]+[^>]*>/gi) || []);
    const missing = want.filter(t => !ex.innerText.includes(t) || !fb.innerText.includes(t));
    return { stray, missing };
  }, i);
  try { assert.deepEqual(r.stray, [], `level ${i+1}: tags rendered as elements: ${r.stray}`); assert.deepEqual(r.missing, [], `level ${i+1}: tag text missing: ${r.missing}`); console.log(`ok level ${i+1}`); }
  catch (e) { fails++; console.log('FAIL', e.message.split('\n')[0]); }
}
await b.close();
console.log(fails ? `RED: ${fails} of ${n} levels fail` : `GREEN: all ${n} levels pass`);
process.exit(fails ? 1 : 0);
