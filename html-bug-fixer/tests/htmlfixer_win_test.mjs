// Red test: the final win screen must list what the player can now do with the skills they learned.
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';

const f = process.argv[2];
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
const p = await b.newPage({ viewport: { width: 393, height: 851 } });
await p.goto('file://' + f);
await p.evaluate(() => { localStorage.removeItem('htmlFixerProgress'); startGame(); showWin(); });

const r = await p.evaluate(() => {
  const game = document.getElementById('game');
  const heading = [...game.querySelectorAll('h1,h2,h3,h4')].find(h => /what you can do now/i.test(h.innerText));
  const section = heading ? heading.parentElement : null;
  const lis = section ? [...section.querySelectorAll('li')] : [];
  const blob = lis.map(li => li.innerText).join('\n').toLowerCase();
  return {
    gameVisible: getComputedStyle(game).display !== 'none',
    hasHeading: !!heading,
    headingText: heading ? heading.innerText.trim() : '',
    liCount: lis.length,
    items: lis.map(li => li.innerText.trim()),
    mentionsPage: /web page|personal (web )?page|html page/.test(blob),
    mentionsForm: /form|sign-?up|contact/.test(blob),
    mentionsStructure: /heading|list|table/.test(blob),
    mentionsSemantic: /semantic|accessibility|seo/.test(blob),
    mentionsFix: /fix|broken|debug|spot/.test(blob),
  };
});

let fails = 0;
function check(name, cond, detail) {
  if (cond) console.log(`ok   ${name}`);
  else { fails++; console.log(`FAIL ${name}${detail ? ': ' + detail : ''}`); }
}

check('win screen is visible', r.gameVisible);
check('win screen has a heading like "What you can do now"', r.hasHeading, 'heading=' + JSON.stringify(r.headingText));
check('win screen lists at least 5 things the player can now do', r.liCount >= 5, 'liCount=' + r.liCount + ' items=' + JSON.stringify(r.items));
check('list mentions building a page', r.mentionsPage, 'items=' + JSON.stringify(r.items));
check('list mentions a form', r.mentionsForm, 'items=' + JSON.stringify(r.items));
check('list mentions headings, lists, or tables', r.mentionsStructure, 'items=' + JSON.stringify(r.items));
check('list mentions semantic tags / accessibility / SEO', r.mentionsSemantic, 'items=' + JSON.stringify(r.items));
check('list mentions spotting/fixing broken HTML', r.mentionsFix, 'items=' + JSON.stringify(r.items));

await b.close();
console.log(fails ? `RED: ${fails} win-screen checks fail` : 'GREEN: all win-screen checks pass');
process.exit(fails ? 1 : 0);
