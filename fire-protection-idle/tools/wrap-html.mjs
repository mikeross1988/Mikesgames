#!/usr/bin/env node
/** Embed a bundled JS file into src/shell.html and write one HTML file. */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const jsPath = process.argv[2] || join(ROOT, 'play/game.js');
const outPath = process.argv[3] || join(ROOT, 'play/game.html');
const shell = readFileSync(join(ROOT, 'src/shell.html'), 'utf8');
const bundle = readFileSync(jsPath, 'utf8');
if (!shell.includes('__BUNDLE__')) {
  throw new Error('src/shell.html is missing the __BUNDLE__ placeholder');
}
mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, shell.replace('__BUNDLE__', () => bundle));
console.log(`Wrote ${outPath}`);
