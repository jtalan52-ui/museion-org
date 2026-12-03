import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planImport } from '../cloud-data.mjs';

test('plans object import preserving supported details and history without touching source', () => {
  const source = { objects: [{ id: 'OBJ-1', name: 'Jar', detail: 'Clay', collection: 'Archaeology', location: 'Shelf', status: 'In storage', m: '2026-12', hist: [{d:'Today',m:'Moved'}] }] };
  const result = planImport(JSON.stringify(source), []);
  assert.deepEqual(result.candidates[0], { id:'OBJ-1', name:'Jar', detail:'Clay', collection:'Archaeology', location:'Shelf', status:'In storage', month:'2026-12', history:[{d:'Today',m:'Moved'}] });
  assert.equal(source.objects[0].hist[0].m, 'Moved');
  assert.equal(result.skipped.length, 0);
});
test('does not overwrite existing IDs and skips invalid and repeated records', () => {
  const raw = JSON.stringify({objects:[{id:'existing',name:'Existing',status:'In storage'}, {id:'new',name:'A',status:'On display'}, {id:'new',name:'Again',status:'On display'}, {id:'bad',name:'Invalid',status:'Unrecognized'}]});
  const result = planImport(raw, ['existing']);
  assert.deepEqual(result.candidates.map(x=>x.id), ['new']);
  assert.equal(result.skipped.length, 3);
});
test('rejects unreadable or incompatible browser data', () => {
  assert.throws(() => planImport('{', []), /not valid JSON/);
  assert.throws(() => planImport('{}', []), /No collection objects/);
});
