// Red tests: levels without structural checks must not reject correct HTML
// just because of text case, trailing whitespace/newlines, quote style, or a trailing slash.
import { chromium } from 'playwright-core';

const f = process.argv[2];
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
const p = await b.newPage({ viewport: { width: 393, height: 851 } });
await p.goto('file://' + f);
await p.evaluate(() => { localStorage.removeItem('htmlFixerProgress'); startGame(); });

const cases = [
  // --- Make a Link (Level 6) ---
  ['Make a Link', '<a href="https://example.com">click me \n</a>', true, 'case + trailing whitespace/newline'],
  ['Make a Link', "<a href='https://example.com'>Click me</a>", true, 'single quotes'],
  ['Make a Link', '<a href="https://example.com/">Click Me</a>', true, 'trailing slash + case'],
  // Unquoted href is valid in browsers. This level's job is the link + text, not quotes
  // (quotes are the lesson in "Fix Missing Quotes"). Accept it.
  ['Make a Link', '<a href=https://example.com>Click me</a>', true, 'unquoted href accepted here'],
  ['Make a Link', '<a href="http://example.com">click me \n</a>', false, 'http instead of https'],
  ['Make a Link', '<a>Click me</a>', false, 'missing href'],
  ['Make a Link', '<a href="https://example.com">hello</a>', false, 'wrong link text'],

  // --- Other exact-match levels: case + trailing whitespace/newlines inside elements ---
  ['What is a Tag?', '<p>hello \n</p>', true, 'case + trailing whitespace'],
  ['What is a Tag?', '<p>Hello', false, 'unclosed p'],

  ['Open and Close a Tag', '<h1>hello world \n</h1>', true, 'case + trailing whitespace'],
  ['Open and Close a Tag', '<h1>Hello</h1>', false, 'wrong text'],

  ['Two Tags Together', '<h1>hi </h1>\n<p>welcome\n</p>', true, 'case + trailing whitespace'],
  ['Two Tags Together', '<h1>Hi</h1>', false, 'missing paragraph'],

  ['Your First Heading', '<h1>hello html \n</h1>', true, 'case + trailing whitespace'],
  ['Your First Heading', '<h2>Hello HTML</h2>', false, 'wrong tag'],

  ['Heading and Paragraph', '<h1>my page \n</h1>\n<p>This is my first paragraph. \n</p>', true, 'case + trailing whitespace'],
  ['Heading and Paragraph', '<h1>My Page</h1>', false, 'missing paragraph'],

  ['Add an Image', '<img src="photo.jpg" alt="A Photo ">', true, 'alt case + trailing space'],
  ['Add an Image', "<img src='photo.jpg' alt='a photo'>", true, 'single quotes'],
  ['Add an Image', '<img src="photo.jpg">', false, 'missing alt'],

  ['Unordered List', '<ul>\n<li>html </li>\n<li>css\n</li>\n<li>JavaScript</li>\n</ul>', true, 'case + trailing whitespace'],
  ['Unordered List', '<ul><li>HTML</li><li>CSS</li></ul>', false, 'missing item'],

  ['Ordered List', '<ol>\n<li>open editor </li>\n<li>Write code\n</li>\n<li>Save file</li>\n</ol>', true, 'case + trailing whitespace'],
  ['Ordered List', '<ol><li>Open editor</li><li>Write code</li></ol>', false, 'missing item'],

  ['Simple Table', '<table><tr><th>name </th><th>score\n</th></tr><tr><td>alice </td><td>100</td></tr></table>', true, 'case + trailing whitespace'],
  ['Simple Table', '<table><tr><th>Name</th><th>Score</th></tr></table>', false, 'missing data row'],

  ['Fix Unclosed Paragraph', '<h1>welcome </h1>\n<p>This paragraph is not closed. \n</p>', true, 'closed p + case/whitespace'],
  ['Fix Unclosed Paragraph', '<h1>Welcome</h1>\n<p>This paragraph is not closed.', false, 'still unclosed'],

  // Quotes ARE the lesson here — reject unquoted, accept either quote style
  ['Fix Missing Quotes', '<a href="https://example.com">visit </a>', true, 'double quotes + case/whitespace'],
  ['Fix Missing Quotes', "<a href='https://example.com'>Visit</a>", true, 'single quotes'],
  ['Fix Missing Quotes', '<a href=https://example.com>Visit</a>', false, 'unquoted href (quotes lesson)'],

  ['Fix Bad Nesting', '<p>text <strong>Bold <em>Italic \n</em></strong></p>', true, 'proper nest + case/whitespace'],
  ['Fix Bad Nesting', '<p>Text <strong>bold <em>italic</strong></em></p>', false, 'crossed tags'],

  ['Fix Unclosed List', '<ul>\n<li>item one </li>\n<li>Item two\n</li>\n</ul>', true, 'both li closed + case/whitespace'],
  ['Fix Unclosed List', '<ul>\n  <li>Item one\n  <li>Item two</li>\n</ul>', false, 'still unclosed li'],

  ['Fix Missing Alt', '<img src="logo.png" alt="logo ">', true, 'alt present, case/whitespace'],
  ['Fix Missing Alt', '<img src="logo.png">', false, 'still missing alt'],

  ['Fix Mixed Errors', '<div class="box">\n  <h2>title </h2>\n  <p>Some text \n</p>\n</div>', true, 'quoted class, closed p, case/whitespace'],
  ['Fix Mixed Errors', "<div class='box'><h2>Title</h2><p>Some text</p></div>", true, 'single quotes'],
  ['Fix Mixed Errors', '<div class=box>\n  <h2>Title</h2>\n  <p>Some text</p>\n</div>', false, 'unquoted class (quotes are part of this lesson)'],
  ['Fix Mixed Errors', '<div class="box">\n  <h2>Title</h2>\n  <p>Some text\n</div>', false, 'unclosed p'],
];

let fails = 0;
for (const [title, code, want, why] of cases) {
  const got = await p.evaluate(([title, code]) => {
    const i = levels.findIndex(l => l.title === title);
    if (i < 0) return { missing: true };
    loadLevel(i);
    document.getElementById('codeEditor').value = code;
    checkCode();
    return { missing: false, ok: document.getElementById('feedback').classList.contains('success') };
  }, [title, code]);
  if (got.missing) {
    fails++;
    console.log(`FAIL ${title}: level not found (${why})`);
    continue;
  }
  const ok = got.ok === want;
  if (!ok) fails++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${title} [${why}]: expected ${want ? 'accept' : 'reject'}, got ${got.ok ? 'accept' : 'reject'}`);
}

// http typo must be rejected AND the hint must specifically say to use https://
const hint = await p.evaluate(() => {
  const i = levels.findIndex(l => l.title === 'Make a Link');
  loadLevel(i);
  document.getElementById('codeEditor').value = '<a href="http://example.com">click me \n</a>';
  checkCode();
  const fb = document.getElementById('feedback');
  return { success: fb.classList.contains('success'), error: fb.classList.contains('error'), text: fb.innerText };
});
const hintOk = hint.error && !hint.success && /use https:\/\//i.test(hint.text);
if (!hintOk) fails++;
console.log(`${hintOk ? 'ok  ' : 'FAIL'} Make a Link [http hint says use https://]: text=${JSON.stringify(hint.text)}`);

await b.close();
console.log(fails ? `RED: ${fails} tolerant checks fail` : `GREEN: all ${cases.length + 1} tolerant checks pass`);
process.exit(fails ? 1 : 0);
