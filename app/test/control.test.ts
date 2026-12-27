import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildState,
  nextRetry,
  retryAfterFailure,
  shouldIdleOut,
  shouldLeaveUsb,
  streamAction,
  streamsAudio,
  stuckTick,
  validateSet,
  type Caps,
} from '../src/control';

const caps: Caps = {
  lenses: [{ id: '0', label: '1×', facing: 'back' }],
  filters: [{ id: 'none', label: 'Yok' }],
  torch: true,
  exposure: { min: -12, max: 12 },
  wb: ['auto', 'cloudy'],
  stabilization: true,
  qualities: ['720p30', '1080p30'],
};
const set = (key: unknown, value: unknown) => validateSet({ t: 'set', key, value }, caps, { min: 1, max: 8 });

test('validateSet geçerli komutları geçirir', () => {
  for (const [k, v] of [['lens', '0'], ['filter', 'none'], ['wb', 'cloudy'], ['quality', '1080p30'], ['zoom', 8], ['exposure', -12], ['filterValue', 0], ['mic', false]] as const)
    assert.deepEqual(set(k, v), { key: k, value: v });
});

test('validateSet liste/aralık/tür dışını ve kalıtılmış adları reddeder', () => {
  for (const [k, v] of [['lens', '9'], ['quality', '2160p30'], ['zoom', 8.1], ['zoom', NaN], ['zoom', '2'], ['exposure', Infinity], ['filterValue', -0.1], ['mic', 1], ['__proto__', true], ['constructor', true], [5, true]] as const)
    assert.equal(set(k, v), null, `${String(k)}=${String(v)}`);
  for (const m of [null, 'x', {}, { t: 'start', key: 'mic', value: true }]) assert.equal(validateSet(m, caps, { min: 1, max: 8 }), null);
});

test('buildState yalnız sözleşmedeki alanları yollar', () => {
  const s = buildState({ lens: '0', obsPassword: 'gizli' } as any);
  assert.equal(s.t, 'state');
  assert.ok(!('obsPassword' in s));
});

test('nextRetry: 4009 önce sessiz, 8 sn sonra meşgul; diğer kopuş 10 sn sonra bulunamadı', () => {
  assert.deepEqual(nextRetry(4009, 1000, undefined, 0), { delay: 2000, busySince: 1000, busy: false, notFound: false });
  assert.deepEqual(nextRetry(4009, 9000, 1000, 0), { delay: 10_000, busySince: 1000, busy: true, notFound: false });
  assert.equal(nextRetry(1006, 9999, undefined, 0).notFound, false);
  assert.equal(nextRetry(1006, 10_000, 1000, 0).notFound, true);
  assert.equal(nextRetry(1006, 10_000, 1000, 0).busySince, undefined);
});

test('retryAfterFailure 2, 5, 10 sn', () => assert.deepEqual([1, 2, 3, 9].map(retryAfterFailure), [2000, 5000, 10_000, 10_000]));

test('stuckTick adres değişince ve canlıya geçince sıfırlanır', () => {
  assert.deepEqual(stuckTick({ since: 100, url: 'a' }, 'retrying', 'a', 500), { since: 100, url: 'a' });
  assert.deepEqual(stuckTick({ since: 100, url: 'a' }, 'connecting', 'b', 500), { since: 500, url: 'b' });
  assert.equal(stuckTick({ since: 100, url: 'a' }, 'live', 'a', 500).since, undefined);
});

test('shouldLeaveUsb yalnız USB 10 sn takılınca ve Wi‑Fi adresi varken', () => {
  const p = { state: 'retrying' as const, activeUrl: 'rtmp://127.0.0.1:9101/camlink', notLiveSince: 0, now: 10_000, wifiHost: '192.168.1.2' };
  assert.equal(shouldLeaveUsb(p), true);
  assert.equal(shouldLeaveUsb({ ...p, now: 9999 }), false);
  assert.equal(shouldLeaveUsb({ ...p, wifiHost: '127.0.0.1' }), false);
  assert.equal(shouldLeaveUsb({ ...p, activeUrl: 'srt://x' }), false);
  assert.equal(shouldLeaveUsb({ ...p, state: 'live' }), false);
});

test('shouldIdleOut yalnız arkada, yayındayken ve 2 dk sonra', () => {
  const p = { background: true, streaming: true, lostSince: 0, now: 120_000 };
  assert.equal(shouldIdleOut(p), true);
  assert.equal(shouldIdleOut({ ...p, now: 119_999 }), false);
  assert.equal(shouldIdleOut({ ...p, background: false }), false);
  assert.equal(shouldIdleOut({ ...p, lostSince: undefined }), false);
});

test('streamAction: başlat, kopuksa hemen taşı, canlıysa 4 sn bekleyip taşı', () => {
  const p = { state: 'live' as const, wantLive: true, url: 'b', activeUrl: 'a', now: 1000 };
  assert.deepEqual(streamAction({ ...p, state: 'idle' }), { action: 'start' });
  assert.deepEqual(streamAction({ ...p, state: 'retrying' }), { action: 'restart' });
  assert.deepEqual(streamAction(p), { action: 'none', mismatchSince: 1000 });
  assert.deepEqual(streamAction({ ...p, mismatchSince: 1000, now: 5000 }), { action: 'restart' });
  assert.deepEqual(streamAction({ ...p, activeUrl: 'b' }), { action: 'none' });
  assert.deepEqual(streamAction({ ...p, state: 'idle', wantLive: false }), { action: 'none' });
  assert.deepEqual(streamAction({ ...p, state: 'idle', url: null }), { action: 'none' });
});

test('streamsAudio yalnız masaüstü "ses yok" deyince kapanır', () => {
  assert.equal(streamsAudio('webcam', false), false);
  assert.equal(streamsAudio('webcam', undefined), true);
  assert.equal(streamsAudio('obs', false), true);
});
