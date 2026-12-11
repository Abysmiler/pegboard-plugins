import test from 'node:test';
import assert from 'node:assert/strict';
import { add, decode, groups, readYear, setStatus, without } from '../src/model.ts';
import { CollectionStore } from '../src/storage.ts';

const empty = () => decode(null);
const one = () => add(empty(), 'b1', 'books', ' 冬牧场 ');
const slot = () => ({ text: null, async read() { return this.text; }, async write(text) { this.text = text; } });

test('empty starts with no samples; plans and years are peers, newest year first', () => {
  assert.deepEqual(groups(empty(), 'books'), []);
  let lib = add(add(one(), 'b2', 'books', '观看之道'), 'b3', 'books', '浮生六记');
  lib = setStatus(lib, 'b2', 'done', 2026, '２０２３');
  lib = setStatus(lib, 'b3', 'done', 2026);
  assert.deepEqual(groups(lib, 'books').map(g => [g.title, g.items[0].id]), [['计划清单','b1'], ['2026','b3'], ['2023','b2']]);
  assert.equal(setStatus(lib, 'b2', 'done', 2026), lib);
  lib = setStatus(lib, 'b2', 'done', 2026, '2024');
  assert.equal(lib.entries.length, 3); assert.equal(lib.entries.find(e => e.id==='b2').year, 2024);
  assert.equal(setStatus(lib, 'b2', 'active', 2026).entries.find(e => e.id==='b2').year, null);
  assert.deepEqual(groups(lib, 'books', '冬').map(g => g.items[0].title), ['冬牧场']);
  for (const invalid of ['2027', '23', '2020.5', '0000', '']) assert.throws(() => readYear(invalid, 2026));
});
test('films support backdating; games keep platforms, not years; duplicate titles have distinct IDs', () => {
  let lib = add(add(one(),'f1','films','冬牧场'),'g1','games','GRIS','Steam');
  lib = setStatus(setStatus(lib,'f1','done',2026,'2023'),'g1','done',2026);
  assert.equal(groups(lib,'films')[0].title,'2023');assert.equal(groups(lib,'games','steam')[0].title,'Steam');
  assert.equal(groups(lib,'games','gris')[0].items[0].year,null);assert.deepEqual(decode(JSON.stringify(lib)),lib);
  assert.equal(without(lib,'f1').entries.length,2); assert.equal(groups(lib,'books')[0].items[0].id,'b1');
});
test('only completion years use year keys; counts reflect the filtered items', () => {
  const lib = decode(JSON.stringify({ version: 1, entries: [
    { id: 'b1', kind: 'books', title: '山茶', status: 'done', year: 2023, platform: null },
    { id: 'b2', kind: 'books', title: '冬牧场', status: 'done', year: 2023, platform: null },
    { id: 'b3', kind: 'books', title: '山中', status: 'active', year: null, platform: null },
    { id: 'g1', kind: 'games', title: 'GRIS', status: 'done', year: null, platform: '2023' },
  ] }));
  const counts = (kind, query) => groups(lib, kind, query).map(g => [g.key, g.items.length]);
  assert.deepEqual(counts('books'), [['plan', 1], ['y:2023', 2]]);
  assert.deepEqual(counts('books', '山'), [['plan', 1], ['y:2023', 1]]);
  assert.deepEqual(counts('games'), [['p:2023', 1]]);
});
test('unreadable, future schema, duplicate IDs and malformed state never turn into writable empty data', async () => {
  const e = one().entries[0];
  for (const text of ['', '{', '{"version":2,"entries":[]}', JSON.stringify({version:1,entries:[e,e]}), ...[{kind:'constructor'},{status:'done',year:null},{year:2023},{platform:'Steam'},{title:' '}].map(p=>JSON.stringify({version:1,entries:[{...e,...p}]}))]) {
    let writes=0; await assert.rejects(CollectionStore.open({read:async()=>text, write:async()=>{writes++}})); assert.equal(writes,0);
  }
  await assert.rejects(CollectionStore.open({read:async()=>{throw Error('IO')},write:async()=>assert.fail()}));
});
test('only acknowledged writes move the list and undo; reopening reads the same IDs', async () => {
  const data = slot(), s = await CollectionStore.open(data);
  await s.change(()=>one()); await s.change(d=>setStatus(d,'b1','done',2026,'2023'));
  const reopened = await CollectionStore.open(data); assert.deepEqual(reopened.value,s.value);
  const write = data.write; data.write=async()=>{throw Error('full')};
  await assert.rejects(s.change(d=>without(d,'b1'))); await assert.rejects(s.undo()); assert.equal(s.value.entries[0].year,2023);
  data.write=write; await s.undo(); assert.equal(s.value.entries[0].status,'planned'); assert.equal(await s.undo(),false);
});
test('an in-flight change cannot be overwritten by a second edit', async () => {
  let release; const data=slot(); data.write=()=>new Promise(resolve=>{release=resolve}); const s=await CollectionStore.open(data);
  const pending=s.change(()=>one()); await assert.rejects(s.change(()=>one()),/正在保存/); assert.deepEqual(s.value,empty()); release(); await pending;
  assert.equal(s.value.entries[0].id,'b1');
});
