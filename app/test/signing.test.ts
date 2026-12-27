import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const { patch, versionCodeOf } = createRequire(import.meta.url)('../plugins/withReleaseSigning.js');

test('versionCode release.ps1 ile aynı formül', () => {
  assert.equal(versionCodeOf('1.0.0'), 10000);
  assert.equal(versionCodeOf('1.2.3'), 10203);
  for (const v of ['1.0', '1.100.0', undefined]) assert.throws(() => versionCodeOf(v));
});

test('imza yaması bir kez uygulanır, tanınmayan gradle hata verir', () => {
  const src = `signingConfigs {
        debug { storeFile file('debug.keystore') }
    }
    buildTypes {
        debug { signingConfig signingConfigs.debug }
        release { signingConfig signingConfigs.debug }
    }`;
  const out = patch(src);
  assert.match(out, /signingConfigs\.release\.storeFile \? signingConfigs\.release : signingConfigs\.debug/);
  assert.match(out, /debug \{ signingConfig signingConfigs\.debug \}/);
  assert.equal(patch(out), out);
  assert.throws(() => patch('android {}'));
});
