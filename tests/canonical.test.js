import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canonicalize } from '../shared/canonical.js';

test('key order does not change the output', () => {
  const a = canonicalize({ project: 'app', version: '1.0' });
  const b = canonicalize({ version: '1.0', project: 'app' });
  assert.equal(a, b);
  assert.equal(a, '{"project":"app","version":"1.0"}');
});

test('nested objects are sorted at every level', () => {
  const a = canonicalize({ meta: { b: 1, a: { z: 2, y: 3 } }, id: 7 });
  const b = canonicalize({ id: 7, meta: { a: { y: 3, z: 2 }, b: 1 } });
  assert.equal(a, b);
  assert.equal(a, '{"id":7,"meta":{"a":{"y":3,"z":2},"b":1}}');
});

test('arrays keep their order', () => {
  assert.equal(canonicalize([3, 1, 2]), '[3,1,2]');
  const x = canonicalize({ list: [{ b: 1, a: 2 }, 'x'] });
  const y = canonicalize({ list: [{ a: 2, b: 1 }, 'x'] });
  assert.equal(x, y);
  assert.notEqual(canonicalize([1, 2]), canonicalize([2, 1]));
});

test('strings are json encoded, including quotes and unicode', () => {
  assert.equal(canonicalize('say "hi"'), '"say \\"hi\\""');
  assert.equal(canonicalize('café'), '"café"');
});

test('null, booleans and numbers round trip through json', () => {
  assert.equal(canonicalize(null), 'null');
  assert.equal(canonicalize(true), 'true');
  assert.equal(canonicalize(0), '0');
  assert.equal(canonicalize(-1.5), '-1.5');
  assert.equal(canonicalize(1e21), '1e+21');
});

test('empty containers', () => {
  assert.equal(canonicalize({}), '{}');
  assert.equal(canonicalize([]), '[]');
});

test('undefined, functions and symbols are rejected', () => {
  assert.throws(() => canonicalize(undefined));
  assert.throws(() => canonicalize({ a: undefined }));
  assert.throws(() => canonicalize(() => 1));
});

test('canonical output is parseable json that deep-equals the input', () => {
  const entry = { version: '2.0', author: 'alice', meta: { arch: ['x64', 'arm'] } };
  const round = JSON.parse(canonicalize(entry));
  assert.deepEqual(round, { author: 'alice', meta: { arch: ['x64', 'arm'] }, version: '2.0' });
});
