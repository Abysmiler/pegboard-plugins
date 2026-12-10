import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Saver } from '../src/saver.ts';

/** A pretend Pegboard: each write waits until the test answers it. */
function pegboard() {
  const writes = [];
  const reports = [];
  const write = text => new Promise((resolve, reject) => writes.push({ text, ok: () => resolve(), fail: m => reject(new Error(m)) }));
  const settle = () => new Promise(r => setImmediate(r));
  return { writes, reports, write, report: p => reports.push(p), settle };
}

test('a change is sent at once; changes made while a write is out go together after it', async () => {
  const p = pegboard();
  const saver = new Saver('T0', p.write, p.report);
  saver.keep('T0');
  assert.equal(p.writes.length, 0, 'what Pegboard already holds is not sent again');
  saver.keep('T1');
  assert.deepEqual(p.writes.map(w => w.text), ['T1'], 'sent before keep() returns');
  saver.keep('T2');
  saver.keep('T3');
  assert.equal(p.writes.length, 1, 'one write out at a time');
  p.writes[0].ok(); await p.settle();
  assert.deepEqual(p.writes.map(w => w.text), ['T1', 'T3'], 'then only the newest');
  p.writes[1].ok(); await p.settle();
  assert.equal(p.writes.length, 2);
  assert.deepEqual(p.reports, [null, null]);
});

test('going back to the saved text while a write is out is still saved', async () => {
  // A task deleted (T1 goes out), then 撤销 before Pegboard answers: the page is T0 again, Pegboard will hold T1.
  const p = pegboard();
  const saver = new Saver('T0', p.write, p.report);
  saver.keep('T1');
  saver.keep('T0');
  p.writes[0].ok(); await p.settle();
  assert.deepEqual(p.writes.map(w => w.text), ['T1', 'T0']);
});

test('a failure is shown, not retried on its own, and the next change or 重试 sends again', async () => {
  const p = pegboard();
  const saver = new Saver('T0', p.write, p.report);
  saver.keep('T1');
  p.writes[0].fail('本机读写没有成功。'); await p.settle();
  assert.deepEqual(p.reports, ['本机读写没有成功。']);
  assert.equal(p.writes.length, 1, 'no retry on its own');
  saver.keep('T1');
  assert.equal(p.writes.length, 2, 'the same text is sent again after a failure');
  p.writes[1].fail('本机读写没有成功。'); await p.settle();
  saver.retry();
  assert.deepEqual(p.writes.map(w => w.text), ['T1', 'T1', 'T1']);
  p.writes[2].ok(); await p.settle();
  assert.equal(p.reports.at(-1), null, 'a success clears the problem');
  // Back to what Pegboard holds after a failure: sent again, so the shown problem clears.
  saver.keep('T2');
  p.writes[3].fail('x'); await p.settle();
  saver.keep('T1');
  assert.deepEqual(p.writes.map(w => w.text).slice(-1), ['T1']);
  p.writes[4].ok(); await p.settle();
  assert.equal(p.reports.at(-1), null);
});
