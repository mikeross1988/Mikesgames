#!/usr/bin/env node
/**
 * Screenshot and layout checker for a self-contained HTML file.
 *
 * Usage:
 *   node tools/check-layout.mjs <html-file> [out-dir]
 *
 * Checks Samsung-ish phone sizes in portrait and landscape, plus two
 * laptop sizes. Flags visible interactive elements that are off-screen,
 * overlapping another interactive element, or have clipped text
 * (scrollWidth > clientWidth, or scrollHeight > clientHeight).
 *
 * Requires playwright-core and Chrome (default /usr/bin/google-chrome).
 * Override with PLAYWRIGHT_CORE_PATH and CHROME_PATH.
 */
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const VIEWPORTS = [
  { name: '360x780-portrait', width: 360, height: 780, kind: 'phone' },
  { name: '360x780-landscape', width: 780, height: 360, kind: 'phone' },
  { name: '393x851-portrait', width: 393, height: 851, kind: 'phone' },
  { name: '393x851-landscape', width: 851, height: 393, kind: 'phone' },
  { name: '412x915-portrait', width: 412, height: 915, kind: 'phone' },
  { name: '412x915-landscape', width: 915, height: 412, kind: 'phone' },
  { name: '1366x768-laptop', width: 1366, height: 768, kind: 'laptop' },
  { name: '1280x720-laptop', width: 1280, height: 720, kind: 'laptop' },
];

const SELECTOR = [
  'button',
  'a[href]',
  'input',
  'select',
  'textarea',
  '[role="button"]',
  '[role="link"]',
  '[role="tab"]',
  '[role="menuitem"]',
  '[contenteditable="true"]',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

async function loadChromium() {
  if (process.env.PLAYWRIGHT_CORE_PATH) {
    const href = pathToFileURL(process.env.PLAYWRIGHT_CORE_PATH).href;
    return (await import(href)).chromium;
  }
  try {
    return (await import('playwright-core')).chromium;
  } catch (err) {
    const require = createRequire(import.meta.url);
    try {
      const resolved = require.resolve('playwright-core');
      return (await import(pathToFileURL(resolved).href)).chromium;
    } catch {
      throw new Error(
        `Cannot import playwright-core. Install it or set PLAYWRIGHT_CORE_PATH. (${err.message})`,
      );
    }
  }
}

function stamp() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'local';
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())} (${zone})`;
}

async function scanPage(page) {
  return page.evaluate(({ selector }) => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    function isVisible(el) {
      const st = getComputedStyle(el);
      if (st.display === 'none' || st.visibility === 'hidden' || Number(st.opacity) === 0) {
        return false;
      }
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    }

    function label(el) {
      const id = el.id ? `#${el.id}` : '';
      const name = el.getAttribute('name') ? `[name="${el.getAttribute('name')}"]` : '';
      const aria = el.getAttribute('aria-label');
      const text = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40);
      return `${el.tagName.toLowerCase()}${id}${name}${aria ? `[aria-label="${aria}"]` : ''}${text ? ` "${text}"` : ''}`;
    }

    function box(r) {
      return {
        x: Math.round(r.left * 10) / 10,
        y: Math.round(r.top * 10) / 10,
        w: Math.round(r.width * 10) / 10,
        h: Math.round(r.height * 10) / 10,
      };
    }

    function overlap(a, b) {
      const x = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
      const y = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
      return x > 1 && y > 1;
    }

    const nodes = [...document.querySelectorAll(selector)].filter(isVisible);
    const issues = [];

    for (const el of nodes) {
      const r = el.getBoundingClientRect();
      const fullyOff = r.right <= 0 || r.bottom <= 0 || r.left >= vw || r.top >= vh;
      const partial = r.left < -1 || r.top < -1 || r.right > vw + 1 || r.bottom > vh + 1;
      if (fullyOff || partial) {
        issues.push({
          kind: fullyOff ? 'off-screen' : 'off-screen (partial)',
          element: label(el),
          rect: box(r),
        });
      }
      if (el.scrollWidth > el.clientWidth + 1) {
        issues.push({
          kind: 'clipped-text',
          element: label(el),
          scrollWidth: el.scrollWidth,
          clientWidth: el.clientWidth,
        });
      }
      if (el.scrollHeight > el.clientHeight + 1) {
        issues.push({
          kind: 'clipped-text (vertical)',
          element: label(el),
          scrollHeight: el.scrollHeight,
          clientHeight: el.clientHeight,
        });
      }
    }

    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const a = nodes[i];
        const b = nodes[j];
        if (a.contains(b) || b.contains(a)) continue;
        const ra = a.getBoundingClientRect();
        const rb = b.getBoundingClientRect();
        if (overlap(ra, rb)) {
          issues.push({
            kind: 'overlapping',
            a: label(a),
            b: label(b),
            aRect: box(ra),
            bRect: box(rb),
          });
        }
      }
    }

    return { viewport: { width: vw, height: vh }, interactive: nodes.length, issues };
  }, { selector: SELECTOR });
}

function formatIssues(issues) {
  if (!issues.length) return '  issues: none';
  return issues
    .map((issue) => {
      if (issue.kind === 'overlapping') {
        return `  - overlapping: ${issue.a}  ∩  ${issue.b}  (${JSON.stringify(issue.aRect)} vs ${JSON.stringify(issue.bRect)})`;
      }
      if (issue.kind === 'clipped-text') {
        return `  - clipped-text: ${issue.element}  scrollWidth=${issue.scrollWidth} clientWidth=${issue.clientWidth}`;
      }
      if (issue.kind === 'clipped-text (vertical)') {
        return `  - clipped-text (vertical): ${issue.element}  scrollHeight=${issue.scrollHeight} clientHeight=${issue.clientHeight}`;
      }
      return `  - ${issue.kind}: ${issue.element}  rect=${JSON.stringify(issue.rect)}`;
    })
    .join('\n');
}

async function main() {
  const htmlArg = process.argv[2];
  if (!htmlArg) {
    console.error('Usage: node tools/check-layout.mjs <html-file> [out-dir]');
    process.exit(2);
  }
  const htmlPath = resolve(htmlArg);
  if (!existsSync(htmlPath)) {
    console.error(`File not found: ${htmlPath}`);
    process.exit(2);
  }

  const defaultOut = join(dirname(fileURLToPath(import.meta.url)), '..', 'layout-reports', basename(htmlPath, '.html'));
  const outDir = resolve(process.argv[3] || defaultOut);
  mkdirSync(outDir, { recursive: true });

  const chromium = await loadChromium();
  const chromePath = process.env.CHROME_PATH || '/usr/bin/google-chrome';
  const browser = await chromium.launch({
    executablePath: chromePath,
    headless: true,
    args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'],
  });

  const url = pathToFileURL(htmlPath).href;
  const results = [];
  let totalIssues = 0;

  try {
    for (const vp of VIEWPORTS) {
      const isPhone = vp.kind === 'phone';
      const context = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
        deviceScaleFactor: isPhone ? 2 : 1,
        hasTouch: isPhone,
        isMobile: isPhone,
      });
      const page = await context.newPage();
      const pageErrors = [];
      page.on('pageerror', (e) => pageErrors.push(e.message));
      await page.goto(url, { waitUntil: 'load', timeout: 30000 });
      await page.waitForTimeout(300);
      const scan = await scanPage(page);
      const shot = join(outDir, `${vp.name}.png`);
      await page.screenshot({ path: shot, fullPage: false });
      await context.close();
      totalIssues += scan.issues.length;
      results.push({ ...vp, scan, shot, pageErrors });
    }
  } finally {
    await browser.close();
  }

  const lines = [
    'Layout check',
    `file: ${htmlPath}`,
    `timestamp: ${stamp()}`,
    `viewports: ${VIEWPORTS.length}`,
    `issues: ${totalIssues}`,
    '----------------',
  ];

  for (const r of results) {
    lines.push('');
    lines.push(`[${r.name}]  ${r.width}x${r.height}`);
    lines.push(`  interactive: ${r.scan.interactive}`);
    if (r.pageErrors.length) {
      lines.push(`  page errors: ${r.pageErrors.join(' | ')}`);
    }
    lines.push(formatIssues(r.scan.issues));
    lines.push(`  screenshot: ${r.shot}`);
  }

  lines.push('');
  lines.push('----------------');
  lines.push(`SUMMARY: ${totalIssues} issue(s) across ${VIEWPORTS.length} viewports`);
  const report = lines.join('\n') + '\n';
  const reportPath = join(outDir, 'report.txt');
  writeFileSync(reportPath, report);
  process.stdout.write(report);
  process.stdout.write(`\nWrote ${reportPath}\n`);
  // Always exit 0 after a successful run so a game with known layout
  // issues can still be inspected. The report is the result.
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
