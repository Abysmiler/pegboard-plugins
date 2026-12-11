import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkCatalog, checkManifest } from '../rules.mjs';

const source = readFileSync(new URL('../../catalog.json', import.meta.url), 'utf8');
const first = () => ({ format: 1, plugins: [{ id: 'one', summary: '测试目录', releases: [{version: '0.0.1', name: '一', category: '测试', contract: {min: 1, max: 1}, sha256: 'a'.repeat(64)}] }] });
const check = v => checkCatalog(JSON.stringify(v));
test('the published inventory follows the catalog contract', () => {
  const { catalog, problem } = checkCatalog(source); assert.ifError(problem); assert.ok(catalog.plugins.some(p => p.id === 'todo'));
});
test('catalog extensions at every level are ignored; package manifest rules stay strict', () => {
  const v = first(), p = v.plugins[0], r = p.releases[0];
  for (const o of [v,p,r,r.contract]) o.future = { field: 1 };
  assert.ifError(check(v).problem);
  assert.ok(checkManifest(JSON.stringify({id:p.id,name:r.name,category:r.category,entry:'index.html',version:r.version,contract:r.contract})).problem);
});
test('the catalog rejects ambiguous releases, malformed versions, paths, ranges and fingerprints', () => {
  for (const change of [v => v.format++, v => v.plugins.push(v.plugins[0]), (_v,p) => p.id = '../todo', (_v,p) => p.summary = 'a'.repeat(161), (_v,p) => p.releases = [], (_v,p,r) => p.releases.push({...r,sha256:'b'.repeat(64)}), (_v,p,r) => p.releases.push({...r,version:'0.0.2'}), (_v,_p,r) => r.contract.min = 2, (_v,_p,r) => r.sha256 = 'Z'.repeat(64), ...['0.00.1','0.0.-1','0.0.1-beta','4294967296.0.1','0.0.1.0'].map(x=>(_v,_p,r)=>r.version=x)]) {
    const v=first(), p=v.plugins[0];change(v,p,p.releases[0]);assert.ok(check(v).problem);
  }
  assert.ok(checkCatalog(' '.repeat(262145)).problem);
});

test('author checks reject ambiguous or floating format and range fields in raw JSON', () => {
  for (const raw of ['{"format":2,"format":1,"plugins":[]}', '{"format":1.0,"plugins":[]}', JSON.stringify(first()).replace('"min":1', '"min":1e0')]) assert.ok(checkCatalog(raw).problem);
  const v=first().plugins[0];v.summary='引号 "字段": 3';
  assert.ifError(checkCatalog(JSON.stringify({format:1,plugins:[v],future:1.5})).problem);
});
