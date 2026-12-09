import { existsSync } from 'node:fs';
import { ISO_RECTS } from '../src/render/isoart.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import jobs from '../src/data/jobs.json' with { type: 'json' };
import upgrades from '../src/data/upgrades.json' with { type: 'json' };

const ROOT = join(import.meta.dirname, '..');

// Player-facing copy must read as a fire-protection shop (vans, techs, inspections),
// not a fire station of firefighters.
const BANNED = [
  'Fire Chief',
  'Faster Truck',
  'Welcome back, Chief',
  'fire station',
  'Fire Station',
  'firefighter',
  'Firefighter',
  'fire truck',
  'Fire Truck',
  'firetruck',
  '🚒',
];

function hits(text: string, label: string) {
  const found = BANNED.filter((b) => text.includes(b));
  assert.deepEqual(found, [], `${label} still has firefighter wording: ${found.join(', ')}`);
}

test('job names and icons are inspection work, not firefighting', () => {
  const names = jobs.map((j: { name: string }) => j.name).join(' | ');
  hits(names, 'jobs.json names');
  hits(jobs.map((j: { icon: string }) => j.icon).join(''), 'jobs.json icons');
  // v0.5: jobs.json is the four trade crews; the work they do is in work.json
  assert.match(jobs.find((j: { id: string }) => j.id === 'ext').name, /extinguisher/i);
  assert.match(jobs.find((j: { id: string }) => j.id === 'fa').name, /alarm/i);
  assert.match(jobs.find((j: { id: string }) => j.id === 'spr').name, /sprinkler/i);
  assert.match(jobs.find((j: { id: string }) => j.id === 'elec').name, /electrician/i);
  const work = JSON.parse(readFileSync(new URL('../src/data/work.json', import.meta.url), 'utf8'));
  hits(work.map((w: { name: string }) => w.name).join(' | '), 'work.json names');
  assert.ok(work.some((w: { name: string }) => /inspection/i.test(w.name)) && work.some((w: { name: string }) => /pump/i.test(w.name)));
});

test('upgrade names are vans, test gear, and office staff — not fire trucks', () => {
  const names = upgrades.map((u: { name: string; desc: string; icon: string }) => `${u.name} ${u.desc} ${u.icon}`).join(' | ');
  hits(names, 'upgrades.json');
  assert.match(upgrades.find((u: { id: string }) => u.id === 'truck').name, /van/i);
  assert.match(upgrades.find((u: { id: string }) => u.id === 'tools').name, /tool|gear|test/i);
  assert.match(upgrades.find((u: { id: string }) => u.id === 'hands').name, /dispatch|estimat|office|staff/i);
});

test('shell and welcome-back text do not say Chief, Garage, or use a fire-truck emoji', () => {
  hits(readFileSync(join(ROOT, 'src/shell.html'), 'utf8'), 'shell.html');
  hits(readFileSync(join(ROOT, 'src/render/ui.ts'), 'utf8'), 'ui.ts');
  const shell = readFileSync(join(ROOT, 'src/shell.html'), 'utf8');
  assert.match(shell, /<h2>Shop<\/h2>/);
  assert.doesNotMatch(shell, /<h2>Garage<\/h2>/);
});

test('built HTML has no firefighter wording in player-facing strings', () => {
  const html = readFileSync(join(ROOT, 'play/fire-chief-idle.html'), 'utf8');
  hits(html, 'play/fire-chief-idle.html');
});

test('v0.4: iso city art is ONE PixelLab pixel style, credited, no fire trucks, ambulances, police or stations', () => {
  const credits = readFileSync(join(ROOT, 'CREDITS.md'), 'utf8');
  assert.match(credits, /PixelLab/);
  for (const n of Object.keys(ISO_RECTS)) assert.ok(existsSync(join(ROOT, 'assets/pixellab', n + '.png')), n + ' source png kept');
  const picks = readFileSync(join(ROOT, 'tools/make-iso-atlas.py'), 'utf8') + Object.keys(ISO_RECTS).join(' ');
  assert.doesNotMatch(picks, /firetruck|ambulance|police|station/i);
  assert.ok(!existsSync(join(ROOT, 'src/render/cityart.ts')), 'old flat Kenney city removed: one art style');
  assert.ok(!existsSync(join(ROOT, 'src/render/sprites.ts')), 'old v0.2 van sprites removed: one art style');
  const map = readFileSync(join(ROOT, 'src/data/map.json'), 'utf8') + readFileSync(join(ROOT, 'src/data/clients.json'), 'utf8');
  assert.doesNotMatch(map, /fire ?station|fire ?truck|firefight/i);
  const html = readFileSync(join(ROOT, 'play/fire-chief-idle.html'), 'utf8');
  hits(html, 'built html (v0.3)');
});
