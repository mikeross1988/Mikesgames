// v4.0: pack picker, per-pack progress, level counts, HTML pack unchanged,
// data kept separate from engine, and a "What you can do now" win screen per pack.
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

async function ev(fn, arg) {
  return p.evaluate(fn, arg);
}

const HTML_TITLES = [
  'What is a Tag?', 'Open and Close a Tag', 'Two Tags Together',
  'Your First Heading', 'Heading and Paragraph', 'Make a Link', 'Add an Image',
  'Unordered List', 'Basic Page Structure', 'Ordered List', 'Simple Table',
  'Basic Form', 'Text Formatting', 'Div Container', 'Semantic Tags',
  'Fix Unclosed Paragraph', 'Fix Missing Quotes', 'Fix Bad Nesting',
  'Fix Unclosed List', 'Fix Missing Alt', 'Fix Mixed Errors',
];

// --- start screen pack picker ---
const picker = await ev(() => {
  const start = document.getElementById('startScreen');
  const text = start ? start.innerText : '';
  const visible = start && getComputedStyle(start).display !== 'none';
  return {
    visible,
    text,
    hasHtml: /html/i.test(text),
    hasCss: /css/i.test(text),
    hasJs: /javascript|\bjs\b/i.test(text),
    hasSec: /cyber|security/i.test(text),
  };
});
check(picker.visible, 'start screen is visible before play');
check(picker.hasHtml, 'pack picker lists HTML', 'text=' + JSON.stringify(picker.text).slice(0, 240));
check(picker.hasCss, 'pack picker lists CSS', 'text=' + JSON.stringify(picker.text).slice(0, 240));
check(picker.hasJs, 'pack picker lists JavaScript', 'text=' + JSON.stringify(picker.text).slice(0, 240));
check(picker.hasSec, 'pack picker lists Cyber Security', 'text=' + JSON.stringify(picker.text).slice(0, 240));

// --- PACKS data object exists and is shaped like data, not only engine state ---
const packsMeta = await ev(() => {
  const src = [...document.querySelectorAll('script')].map(s => s.textContent).join('\n');
  const hasBegin = /BEGIN PACK DATA/i.test(src);
  const hasEnd = /END PACK DATA/i.test(src);
  const keys = (typeof PACKS !== 'undefined') ? Object.keys(PACKS) : [];
  const summary = {};
  if (typeof PACKS !== 'undefined') {
    for (const k of keys) {
      const pack = PACKS[k];
      const lvls = pack.levels || [];
      summary[k] = {
        id: pack.id || k,
        name: pack.name || pack.title || '',
        n: lvls.length,
        titles: lvls.map(l => l.title),
        canDo: (pack.canDo || []).length,
        fields: lvls.length ? Object.keys(lvls[0]).sort() : [],
        allHaveData: lvls.every(l => l.title && l.desc && l.explanation && 'broken' in l && 'correct' in l),
      };
    }
  }
  return { hasBegin, hasEnd, keys, summary, hasPACKS: typeof PACKS !== 'undefined' };
});
check(packsMeta.hasPACKS, 'PACKS data object is exposed');
check(packsMeta.hasBegin && packsMeta.hasEnd, 'level data lives in a marked PACK DATA block (separate from engine logic)');
check(packsMeta.keys.includes('html') && packsMeta.keys.includes('css') && packsMeta.keys.includes('js') && packsMeta.keys.includes('security'),
  'PACKS has html, css, js, and security keys', 'keys=' + JSON.stringify(packsMeta.keys));

const cssN = packsMeta.summary.css ? packsMeta.summary.css.n : 0;
const jsN = packsMeta.summary.js ? packsMeta.summary.js.n : 0;
const secN = packsMeta.summary.security ? packsMeta.summary.security.n : 0;
check(cssN >= 15 && cssN <= 20, 'CSS pack has about 15–20 levels', 'n=' + cssN);
check(jsN >= 15 && jsN <= 20, 'JavaScript pack has about 15–20 levels', 'n=' + jsN);
check(secN >= 15 && secN <= 18, 'Cyber Security pack has about 15 levels', 'n=' + secN);
check(packsMeta.summary.css && packsMeta.summary.css.allHaveData, 'CSS levels have title/desc/explanation/broken/correct');
check(packsMeta.summary.js && packsMeta.summary.js.allHaveData, 'JS levels have title/desc/explanation/broken/correct');
check(packsMeta.summary.security && packsMeta.summary.security.allHaveData, 'Security levels have title/desc/explanation/broken/correct');
check(packsMeta.summary.css && packsMeta.summary.css.canDo >= 5, 'CSS pack has a can-do list of at least 5 items', 'n=' + (packsMeta.summary.css && packsMeta.summary.css.canDo));
check(packsMeta.summary.js && packsMeta.summary.js.canDo >= 5, 'JS pack has a can-do list of at least 5 items', 'n=' + (packsMeta.summary.js && packsMeta.summary.js.canDo));
check(packsMeta.summary.security && packsMeta.summary.security.canDo >= 5, 'Security pack has a can-do list of at least 5 items', 'n=' + (packsMeta.summary.security && packsMeta.summary.security.canDo));

// --- startGame() with no args still loads the original 21 HTML levels ---
await ev(() => { localStorage.removeItem('htmlFixerProgress'); startGame(); });
const htmlState = await ev(() => ({
  n: levels.length,
  titles: levels.map(l => l.title),
  gameVisible: getComputedStyle(document.getElementById('game')).display !== 'none',
}));
check(htmlState.gameVisible, 'startGame() with no args opens the game');
check(htmlState.n === 21, 'HTML pack still has 21 levels', 'n=' + htmlState.n);
check(JSON.stringify(htmlState.titles) === JSON.stringify(HTML_TITLES),
  'HTML pack titles are unchanged', 'got=' + JSON.stringify(htmlState.titles));

// --- startGame('css') switches packs ---
await ev(() => startGame('css'));
const cssState = await ev(() => ({ n: levels.length, first: levels[0] && levels[0].title, pack: typeof currentPack !== 'undefined' ? currentPack : '' }));
check(cssState.n === cssN && cssState.n > 0, 'startGame("css") loads the CSS levels', JSON.stringify(cssState));

// --- per-pack progress: completing a CSS level does not mark HTML progress, and it survives reload ---
await ev(async () => {
  localStorage.clear();
  startGame('css');
  document.getElementById('codeEditor').value = levels[0].correct;
  const r = checkCode();
  if (r && typeof r.then === 'function') await r;
});
const afterCss = await ev(() => ({
  htmlProg: localStorage.getItem('htmlFixerProgress'),
  cssKeys: Object.keys(localStorage).filter(k => /css/i.test(k) || /bugFixer/i.test(k) || /pack/i.test(k)),
  allKeys: Object.keys(localStorage),
  completedCss: (typeof completed !== 'undefined') ? completed.slice() : null,
  pack: typeof currentPack !== 'undefined' ? currentPack : '',
}));
// HTML progress key should be empty/absent
const htmlProgEmpty = !afterCss.htmlProg || afterCss.htmlProg === '[]' || afterCss.htmlProg === 'null';
check(htmlProgEmpty, 'completing a CSS level does not write HTML progress', 'htmlFixerProgress=' + afterCss.htmlProg + ' keys=' + JSON.stringify(afterCss.allKeys));

await ev(() => startGame());
const htmlAfter = await ev(() => ({
  completed: (typeof completed !== 'undefined') ? completed.slice() : null,
  current: typeof currentLevel !== 'undefined' ? currentLevel : null,
  pack: typeof currentPack !== 'undefined' ? currentPack : '',
}));
check((htmlAfter.completed || []).length === 0, 'HTML completed list is still empty after a CSS win', JSON.stringify(htmlAfter));

// reload: CSS progress should resume at the next level
await p.reload();
await ev(() => startGame('css'));
const resumed = await ev(() => ({ current: currentLevel, completed: (completed || []).slice(), n: levels.length }));
check((resumed.completed || []).includes(0), 'CSS progress is restored after reload', JSON.stringify(resumed));
check(resumed.current === 1 || (resumed.completed || []).includes(0), 'CSS pack resumes after the last completed level', JSON.stringify(resumed));

// --- win screens per pack ---
async function checkWin(pack, expectRes) {
  await p.reload();
  await ev((pack) => { startGame(pack); showWin(); }, pack);
  const r = await ev(() => {
    const game = document.getElementById('game');
    const heading = [...game.querySelectorAll('h1,h2,h3,h4')].find(h => /what you can do now/i.test(h.innerText));
    const section = heading ? heading.parentElement : null;
    const lis = section ? [...section.querySelectorAll('li')] : [];
    return {
      hasHeading: !!heading,
      liCount: lis.length,
      items: lis.map(li => li.innerText.trim()),
      blob: lis.map(li => li.innerText).join('\n').toLowerCase(),
    };
  });
  check(r.hasHeading, `${pack} win screen has "What you can do now"`);
  check(r.liCount >= 5, `${pack} win screen lists at least 5 things`, 'liCount=' + r.liCount + ' items=' + JSON.stringify(r.items));
  for (const [name, re] of expectRes) {
    check(re.test(r.blob), `${pack} can-do list mentions ${name}`, 'items=' + JSON.stringify(r.items));
  }
}

await checkWin('html', [
  ['a page', /web page|personal (web )?page|html page/],
  ['a form', /form|sign-?up|contact/],
]);
await checkWin('css', [
  ['color or typography', /color|font| typograph/],
  ['box model / spacing', /box model|margin|padding|flexbox|grid|layout/],
]);
await checkWin('js', [
  ['variables or functions', /variable|function|loop|array|object/],
  ['DOM or events', /dom|page|event|click|interactive/],
]);
await checkWin('security', [
  ['xss or escaping', /xss|escap|innerhtml|textcontent/],
  ['https or phishing or sql or password', /https|phish|sql|password|validat/],
]);

await b.close();
console.log(fails ? `RED: ${fails} v4 pack checks fail` : 'GREEN: all v4 pack checks pass');
process.exit(fails ? 1 : 0);
