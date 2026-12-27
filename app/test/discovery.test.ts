import assert from 'node:assert/strict';
import { test } from 'node:test';
import { movedHost, parseBeacon, usbVote } from '../src/beacon';
import { parseCamlinkQr, parsePairQr } from '../src/pair';
import { parseObsQr } from '../src/qr';

test('parseCamlinkQr masaüstünün QR biçimini okur', () => {
  assert.deepEqual(parseCamlinkQr('camlink://pair?host=192.168.1.5&name=Ev%20PC%C4%B0&ctl=4468&srt=9100'), { host: '192.168.1.5', name: 'Ev PCİ', ctl: 4468, srt: 9100 });
  assert.deepEqual(parseCamlinkQr('camlink://pair?host=pc.local'), { host: 'pc.local', name: 'pc.local', ctl: 4468, srt: 9100 });
  assert.equal(parseCamlinkQr('camlink://pair?host=a&name=%ZZ')?.name, '%ZZ'); // bozuk yüzde dizisi taramayı düşürmez
});

test('parseCamlinkQr kötü adres ve portu reddeder', () => {
  for (const q of ['', 'host=', 'host=evil.com/x', 'host=a:80', 'host=a%40b', 'host=a&ctl=0', 'host=a&srt=65536', 'host=a&ctl=4e3'])
    assert.equal(parseCamlinkQr(`camlink://pair?${q}`), null, q);
  assert.equal(parseCamlinkQr('https://pair?host=a'), null);
});

test('StudioHub ve OBS QR kodları', () => {
  assert.deepEqual(parsePairQr('studiohub://pair?host=10.0.0.2&pass=x'), { host: '10.0.0.2', name: '10.0.0.2', obsPort: 4455, obsPassword: 'x' });
  assert.equal(parsePairQr('studiohub://pair?name=x'), null);
  assert.deepEqual(parseObsQr('obsws://10.0.0.2:4455/a%2Fb'), { host: '10.0.0.2', port: 4455, password: 'a/b' });
  assert.equal(parseObsQr('http://10.0.0.2:4455'), null);
});

test('parseBeacon masaüstü: Wi‑Fi SRT, USB RTMP portu; bozuk port varsayılana döner', () => {
  const b = JSON.stringify({ app: 'camlink-desktop', name: 'PC', srt: 9200, rtmp: 'x', ctl: 70000, busy: true });
  const wifi = parseBeacon('10.0.0.2', b, 5).targets[0];
  assert.deepEqual([wifi.port, wifi.ctl, wifi.busy, wifi.seenAt], [9200, 4468, true, 5]);
  assert.equal(parseBeacon('127.0.0.1', b, 5, 'usb').targets[0].port, 9101);
});

test('parseBeacon OBS kaynaklarını süzer; çöp veride düşmez', () => {
  const t = parseBeacon('10.0.0.3', JSON.stringify({ app: 'camlink-obs', cams: [{ port: 9000, name: 'Ön' }, null, { port: 'x' }] })).targets;
  assert.deepEqual(t.map((x) => [x.port, x.label]), [[9000, 'Ön']]);
  for (const d of ['', 'null', '[]', '{"app":"baska"}', '{"app":"camlink-obs","cams":5}']) assert.deepEqual(parseBeacon('a', d).targets, []);
});

test('usbVote tek hatada düşmez, ikincide düşer', () => {
  const one = usbVote({ on: true, fails: 0 }, false);
  assert.equal(one.on, true);
  assert.equal(usbVote(one, false).on, false);
  assert.deepEqual(usbVote({ on: false, fails: 7 }, true), { on: true, fails: 0 });
});

test('movedHost yalnız kayıtlı adres artık görünmüyorsa yeni adresi verir', () => {
  const at = (ip: string) => parseBeacon(ip, '{"app":"camlink-desktop","name":"PC"}').targets[0];
  const saved = { kind: 'webcam' as const, host: '10.0.0.2', pcName: 'PC', port: 9100 };
  assert.equal(movedHost([at('10.0.0.9')], saved), '10.0.0.9');
  assert.equal(movedHost([at('10.0.0.9'), at('10.0.0.2')], saved), null);
  assert.equal(movedHost([], saved), null);
});
