// node v3/tests/offline.test.js – eigener Testserver mit Platzhalterdaten; nutzt das echte sw.js, offline.js und map/tiles.js.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), http = require('node:http');
const { execFileSync } = require('node:child_process');

const V3 = path.join(__dirname, '..');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rd3-offline-'));
const site = path.join(dir, 'v3');
const write = (p, c) => { fs.mkdirSync(path.dirname(path.join(site, p)), { recursive: true }); fs.writeFileSync(path.join(site, p), c); };
const tool = (...a) => execFileSync('python3', [path.join(V3, 'tools/sw_manifest.py'), ...a], { stdio: 'pipe' });
const MB = 1024 * 1024;
const bytes = n => { const b = Buffer.alloc(n); for (let i = 0; i + 4 <= n; i += 4) b.writeUInt32LE(i, i); return b; };

for (const p of ['sw.js', 'js/core/offline.js', 'js/core/state.js', 'js/map/tiles.js']) write(p, fs.readFileSync(path.join(V3, p)));
write('index.html', `<!doctype html><meta charset=utf-8><h1 id=v>eins</h1><script type=module>
import {offline} from './js/core/offline.js'; import {on} from './js/core/state.js';
window.offline = offline; window.updates = 0; on('update', () => window.updates++); offline.init();</script>`);
write('data/points.json', '[1]');
write('data/roads.bin', bytes(9 * MB));
write('data/map.pmtiles', bytes(3 * MB));
write('data/kh/a.jpg', Buffer.alloc(3000, 1));
write('data/sperrungen.json', '["alt"]');
tool(site);
assert.ok(!fs.readFileSync(path.join(site, 'sw.js'), 'utf8').includes('["data/sperrungen.json"'));

let down = false, hang = false, failAt = null;
const log = [];
const server = http.createServer((req, res) => {
  if (down) return req.socket.destroy();
  if (hang && req.url.includes('sperrungen')) return;
  const u = new URL(req.url, 'http://x');
  let f = path.join(dir, u.pathname); if (u.pathname.endsWith('/')) f += 'index.html';
  if (!fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  const body = fs.readFileSync(f), m = /bytes=(\d+)-(\d+)/.exec(req.headers.range || '');
  log.push(u.pathname + (m ? ' ' + m[1] : ''));
  if (failAt !== null && u.pathname.endsWith('roads.bin') && m && +m[1] === failAt) return req.socket.destroy();
  const type = { '.js': 'text/javascript', '.html': 'text/html', '.json': 'application/json' }[path.extname(f)] || 'application/octet-stream';
  const head = { 'Content-Type': type, 'Cache-Control': 'max-age=600' };
  if (m) { res.writeHead(206, { ...head, 'Content-Range': `bytes ${m[1]}-${m[2]}/${body.length}` }); return res.end(body.subarray(+m[1], +m[2] + 1)); }
  res.writeHead(200, { ...head, 'Content-Length': body.length }); res.end(body);
});

(async () => {
  await new Promise(ok => server.listen(0, ok));
  const base = `http://localhost:${server.address().port}/v3/`;
  const browser = await chromium.launch();
  const step = s => console.log('ok', s);
  try {
    const page = await browser.newPage();
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    const status = () => page.evaluate(() => offline.status());
    const until = state => page.waitForFunction(s => window.offline?.status().state === s, state, { timeout: 30000 });
    const byte = (p, at) => page.evaluate(async ([p, at]) => new Uint8Array(await (await fetch(p)).arrayBuffer())[at], [p, at]);

    await page.goto(base);
    await page.evaluate(async () => { const c = await caches.open('rd2.2.3.1'); await c.put('/v2/x', new Response('v2')); });
    await until('ask');
    let s = await status();
    assert.equal(s.done, 2); assert.equal(s.total, 5); assert.ok(s.bytesTotal > 12 * MB + 3003); assert.ok(!s.ready);
    step('Installation: App + Kerndaten, großes Paket wird erfragt');

    failAt = 4 * MB;
    await page.evaluate(() => { offline.start(); });
    await until('offline');
    s = await status();
    assert.equal(s.done, 2); assert.equal(s.bytesTotal - s.bytes, 5 * MB + 3 * MB + 3000);
    step('Abbruch mitten im Straßennetz: zwei Stücke bleiben');

    failAt = null; log.length = 0;
    await page.reload(); await until('ready');
    assert.deepEqual(log.filter(l => l.includes('roads.bin')).map(l => +l.split(' ')[1] / MB), [4, 6, 8]);
    s = await status();
    assert.equal(s.bytes, s.bytesTotal); assert.ok(s.ready);
    const order = log.map(l => l.split(' ')[0].split('/').pop()).filter((f, i, a) => /roads|pmtiles|jpg/.test(f) && a.indexOf(f) === i);
    assert.deepEqual(order, ['roads.bin', 'map.pmtiles', 'a.jpg']);
    step('nach Neustart fortgesetzt, nur fehlende Stücke, Reihenfolge Netz → Karte → Pläne');

    down = true;
    await page.reload(); await until('ready');
    assert.equal(await page.textContent('#v'), 'eins');
    await page.goto(base + '?x=1'); await until('ready');
    assert.equal(await byte('data/roads.bin', 4 * MB), bytes(9 * MB)[4 * MB]);
    assert.equal(await page.evaluate(async () => (await offline.file('data/roads.bin')).size), 9 * MB);
    assert.equal(await page.evaluate(async () => { const { MapSource } = await import('./js/map/tiles.js'); return (await new MapSource().getBytes(1048576, 8)).data.byteLength; }), 8);
    step('offline neu geladen: App, Daten, Karte aus dem Speicher');
    down = false;

    const range = await page.evaluate(async () => (await fetch('data/map.pmtiles', { headers: { Range: 'bytes=4-7' } })).status);
    assert.equal(range, 206);
    step('Range auf map.pmtiles geht am Worker vorbei');

    const sperr = () => page.evaluate(async () => (await fetch('data/sperrungen.json')).text());
    await page.evaluate(() => offline.refresh());
    down = true; assert.equal(await sperr(), '["alt"]'); down = false;
    write('data/sperrungen.json', '["neu"]');   // ohne sw_manifest-Lauf
    assert.equal(await sperr(), '["neu"]');
    hang = true; const t = Date.now(); assert.equal(await sperr(), '["neu"]'); assert.ok(Date.now() - t < 6000); hang = false;
    step('Sperrungen: netz-zuerst, offline und bei lahmem Netz letzte Fassung, ohne Manifest-Lauf');

    await page.evaluate(async () => { const k = (await caches.keys()).find(k => k.startsWith('rd3.app.')); await (await caches.open(k)).delete('js/core/state.js'); });
    down = true; await page.evaluate(() => offline.refresh()); down = false;
    s = await status(); assert.ok(!s.ready); assert.notEqual(s.state, 'ready');
    await page.evaluate(() => offline.refresh()); assert.ok((await status()).ready);
    step('App-Speicher unvollständig: nicht „bereit“, heilt mit Netz');

    // v1 löscht alle Caches der Domain (hier: nur unsere)
    await page.evaluate(async () => { for (const k of await caches.keys()) if (k.startsWith('rd3.')) await caches.delete(k); });
    await page.reload(); await until('ready');
    await page.waitForFunction(async () => { const k = (await caches.keys()).find(k => k.startsWith('rd3.app.')); return k && (await (await caches.open(k)).keys()).length === 4; });
    down = true; await page.reload(); await until('ready'); down = false;
    step('Cache gelöscht: heilt sich, auch Daten und Karte');

    const before = await page.evaluate(async () => (await caches.keys()).find(k => k.startsWith('rd3.app.')));
    write('index.html', fs.readFileSync(path.join(site, 'index.html'), 'utf8').replace('>eins<', '>zwei<'));
    write('data/kh/a.jpg', Buffer.alloc(3000, 9));
    assert.throws(() => tool(site, '--check'));
    tool(site); log.length = 0;
    await page.reload();
    await page.waitForFunction(() => window.updates > 0 && offline.updateReady);
    assert.equal(await page.textContent('#v'), 'eins');
    await Promise.all([page.waitForEvent('load'), page.evaluate(() => offline.apply())]);
    await page.waitForFunction(() => document.querySelector('#v').textContent === 'zwei');
    await until('ready');
    assert.ok(log.some(l => l.includes('a.jpg'))); assert.ok(!log.some(l => /roads|pmtiles/.test(l)));
    const keys = await page.evaluate(() => caches.keys());
    assert.ok(!keys.includes(before)); assert.equal(keys.filter(k => k.startsWith('rd3.app.')).length, 1);
    assert.ok(keys.includes('rd2.2.3.1') && keys.some(k => k.startsWith('rd3.map.')));
    assert.equal(await byte('data/kh/a.jpg', 0), 9);
    step('Update: leise geladen, erst auf Wunsch aktiv, nur Geändertes neu, v2- und Karten-Cache bleiben');

    assert.equal(await sperr(), '["neu"]');   // hat das Aufräumen überlebt
    down = true; assert.equal(await sperr(), '["neu"]'); down = false;

    // Neue Karte laut Manifest, Server liefert noch die alte
    write('data/map.pmtiles', bytes(4 * MB)); tool(site); write('data/map.pmtiles', bytes(3 * MB));
    await page.reload(); await page.waitForFunction(() => window.offline && offline.updateReady);
    await Promise.all([page.waitForEvent('load'), page.evaluate(() => offline.apply())]);
    await until('ask');   // neue Datei, neue Erlaubnis
    await page.evaluate(() => offline.start()); await until('error'); assert.ok(!(await status()).ready);
    write('data/map.pmtiles', bytes(4 * MB));
    await page.evaluate(() => offline.start()); await until('ready');
    step('Alte Karte wird nicht als neue gemerkt');

    down = true;
    assert.equal(await page.evaluate(() => offline.reload()), false);
    down = false;
    await Promise.all([page.waitForEvent('load'), page.evaluate(() => { offline.reload(); })]);
    await until('ready');
    step('App neu laden');

    await page.evaluate(async () => {
      await (await caches.open('rd3.data.1')).delete('data/kh/a.jpg', { ignoreSearch: true });
      const put = Cache.prototype.put; Cache.prototype.put = function () { Cache.prototype.put = put; return Promise.reject(new DOMException('voll', 'QuotaExceededError')); };
      await offline.refresh();
    });
    assert.equal((await status()).state, 'full');
    await page.evaluate(() => offline.start()); await until('ready');
    step('Speicher voll gemeldet, danach Weiter');

    assert.deepEqual(errors, []);
    // Die echte Liste im Repo muss zum Stand der Dateien passen.
    tool('--check');
    step('sw.js ist aktuell');
  } finally {
    await browser.close(); server.close(); server.closeAllConnections();
    fs.rmSync(dir, { recursive: true, force: true });
  }
})().catch(e => { console.error(e.stderr?.toString() || e); process.exit(1); });
