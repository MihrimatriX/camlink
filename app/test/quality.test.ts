import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { labelLenses, lensButtonLabels } from '../src/lenses';
import { LEGACY_QUALITIES, pickSupported, QUALITY_PRESETS, streamQuality, supportedIds } from '../src/quality';

test('supportedIds: yoklama yoksa eski dört mod, hiçbiri geçmediyse 720p30', () => {
  assert.deepEqual(supportedIds(null), [...LEGACY_QUALITIES]);
  assert.deepEqual(supportedIds(QUALITY_PRESETS.map(() => false)), ['720p30']);
  assert.deepEqual(supportedIds([true, false, true]), ['720p30', '1080p30']);
});

test('pickSupported istenenden büyüğe çıkmaz', () => {
  assert.equal(pickSupported('2160p30', ['720p30', '1080p60']), '1080p60');
  assert.equal(pickSupported('720p30', ['1080p30', '1080p60']), '1080p30');
  assert.equal(pickSupported('1080p30', []), '720p30');
  assert.equal(pickSupported('bilinmeyen' as any, ['1080p30', '720p60']), '720p60');
  assert.equal(streamQuality('1440p30', ['1080p30']).bitrate, 8_000_000);
});

test('kalite kimlikleri masaüstündeki Quality.cs ile aynı', () => {
  const cs = readFileSync(new URL('../../desktop/src/CamLink.Desktop.Core/Quality.cs', import.meta.url), 'utf8');
  const ids = new Set([...cs.matchAll(/"(\d+p\d+)"/g)].map((m) => m[1]));
  for (const q of QUALITY_PRESETS) assert.ok(ids.has(q.id), `${q.id} Quality.cs'te yok`);
});

test('lens etiketleri: oranlar, fiziksel kopya birleşir, iki ön kamera ayrışır', () => {
  const l = (id: string, facing: 'back' | 'front', eqMm: number, physical = false) => ({ id, facing, eqMm, physical }) as any;
  const lenses = labelLenses([l('1', 'front', 24), l('5', 'front', 12), l('2', 'back', 24), l('2p', 'back', 24, true), l('3', 'back', 12), l('4', 'back', 72)]);
  assert.deepEqual(lenses.map((x) => x.id), ['3', '2', '4', '5', '1']);
  assert.deepEqual(lensButtonLabels(lenses), ['0,5×', '1×', '3×', 'Ön 0,5×', 'Ön 1×']);
  assert.equal(labelLenses([l('0', 'back', 0)])[0].ratio, 1);
  assert.deepEqual(labelLenses([]), []);
});
