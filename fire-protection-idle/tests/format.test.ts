import test from 'node:test';
import assert from 'node:assert/strict';
import { fmt } from '../src/logic/format.ts';

test('fmt small numbers', () => {
  assert.equal(fmt(0), '0');
  assert.equal(fmt(7), '7');
  assert.equal(fmt(999), '999');
  assert.equal(fmt(12.5), '12.5');
});
test('fmt suffixes', () => {
  assert.equal(fmt(1000), '1.00K');
  assert.equal(fmt(1500), '1.50K');
  assert.equal(fmt(2_500_000), '2.50M');
  assert.equal(fmt(3e9), '3.00B');
  assert.equal(fmt(4e12), '4.00T');
  assert.equal(fmt(123456), '123.5K');
});
test('fmt never returns NaN/Infinity text or long strings', () => {
  for (const v of [NaN, Infinity, -Infinity, -5, 1e18, 1e30, 1e300, Number.MAX_VALUE]) {
    const s = fmt(v);
    assert.ok(!/NaN|Infinity|undefined/.test(s), `bad text for ${v}: ${s}`);
    assert.ok(s.length <= 9, `too long for ${v}: ${s}`);
  }
  assert.equal(fmt(NaN), '0');
  assert.equal(fmt(-5), '0');
});
test('fmtTime', async () => {
  const { fmtDuration } = await import('../src/logic/format.ts');
  assert.equal(fmtDuration(45), '45s');
  assert.equal(fmtDuration(125), '2m 5s');
  assert.equal(fmtDuration(3 * 3600 + 120), '3h 2m');
});
test('v0.3.1: fmt never uses e-notation from 1e15 through 1e60 and beyond', () => {
  const named: [number, string][] = [
    [1e15, '1.00Qa'], [1e18, '1.00Qi'], [1e21, '1.00Sx'], [1e24, '1.00Sp'],
    [1.46e25, '14.60Sp'], [1e27, '1.00Oc'], [1e30, '1.00No'], [1e33, '1.00Dc'],
  ];
  for (const [n, want] of named) assert.equal(fmt(n), want, String(n));
  for (let e = 15; e <= 120; e++) {
    const s = fmt(10 ** e);
    assert.ok(!/\de[+-]?\d/i.test(s), `e-notation for 1e${e}: ${s}`);
    assert.ok(s.length <= 9, `too long for 1e${e}: ${s}`);
    assert.match(s, /^[0-9]+(\.[0-9]+)?[A-Za-z]+$/, `odd fmt for 1e${e}: ${s}`);
  }
  for (const v of [1e300, Number.MAX_VALUE]) {
    const s = fmt(v);
    assert.ok(!/\de[+-]?\d/i.test(s), `e-notation for ${v}: ${s}`);
    assert.ok(s.length <= 9, s);
  }
});
