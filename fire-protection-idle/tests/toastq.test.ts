// v0.5 (Mike, Dec 9): "text goes away too fast to read". Every toast, popup, radio line and call text stays up at
// least ~2.5 s + ~60 ms per character, waits its turn in a queue (no overwriting), and a tap dismisses it.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as Q from '../src/logic/toastq.ts';

test('read time: 2.5 s + 60 ms per character (emoji count once)', () => {
  assert.equal(Q.readMs(''), 2500);
  assert.equal(Q.readMs('x'.repeat(50)), 2500 + 50 * 60);
  assert.equal(Q.readMs('📻 Mike: hi'), 2500 + 10 * 60);
  // the old timings (1.8 s when queued, 2.6 s otherwise) were below this for any real line
  assert.ok(Q.readMs('Service manager bought: Fire Alarm, $164') > 4000);
});

test('queue: FIFO, each one shown for its full read time, nothing overwritten', () => {
  let q = Q.empty();
  q = Q.push(q, 'first message here', 0);
  q = Q.push(q, 'second', 10);
  q = Q.push(q, 'third one', 20);
  assert.equal(Q.current(q, 0)?.text, 'first message here');
  const d1 = Q.readMs('first message here');
  q = Q.tick(q, d1 - 1); assert.equal(Q.current(q, d1 - 1)?.text, 'first message here', 'still up 1 ms before its time');
  q = Q.tick(q, d1); assert.equal(Q.current(q, d1)?.text, 'second');
  const d2 = d1 + Q.readMs('second');
  q = Q.tick(q, d2); assert.equal(Q.current(q, d2)?.text, 'third one');
  q = Q.tick(q, d2 + Q.readMs('third one')); assert.equal(Q.current(q, 1e9), null);
});

test('tap to dismiss shows the next one right away (with its own full time); duplicates merge', () => {
  let q = Q.empty();
  q = Q.push(q, 'a', 0); q = Q.push(q, 'b', 0); q = Q.push(q, 'b', 0); q = Q.push(q, 'a', 0);
  assert.equal(q.items.length, 2, 'same text showing or waiting is not queued twice');
  q = Q.dismiss(q, 500);
  assert.equal(Q.current(q, 500)?.text, 'b');
  assert.equal(Q.current(q, 500)!.until, 500 + Q.readMs('b'));
  q = Q.dismiss(q, 600); assert.equal(Q.current(q, 600), null);
});

test('same-key updates replace a WAITING item (manager buys) but never cut the one on screen; the backlog is bounded', () => {
  let q = Q.empty();
  q = Q.push(q, 'Manager bought: A', 0, 'mgr');
  q = Q.push(q, 'Kyle is back', 0);
  q = Q.push(q, 'Manager bought: B', 0, 'mgr');
  assert.equal(Q.current(q, 0)?.text, 'Manager bought: A', 'showing item is not replaced');
  q = Q.push(q, 'Manager bought: C', 1, 'mgr');
  q = Q.push(q, 'Manager bought: D', 2, 'mgr');
  assert.deepEqual(q.items.map((i) => i.text), ['Manager bought: A', 'Kyle is back', 'Manager bought: D']);
  for (let i = 0; i < 30; i++) q = Q.push(q, 'msg ' + i, 3);
  assert.ok(q.items.length <= Q.MAX, 'backlog capped at ' + Q.MAX);
  assert.equal(Q.current(q, 3)?.text, 'Manager bought: A');
});
