import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const { setPathLimit } = createRequire(import.meta.url)('../plugins/withCmakePathLimit.js');

test('CMake yol sınırı ayarı bir kez yazılır, diğer satırlar korunur', () => {
  const other = [
    { type: 'comment', value: 'not' },
    { type: 'empty' },
    { type: 'property', key: 'hermesEnabled', value: 'true' },
  ];
  const ours = { type: 'property', key: 'expo.android.cmakeObjectPathMax', value: '0' };
  const out = setPathLimit(other);
  assert.deepEqual(out, [...other, ours]);
  assert.deepEqual(setPathLimit(out), out);
  assert.deepEqual(setPathLimit([{ ...ours, value: '1024' }, ...other]), out);
});
