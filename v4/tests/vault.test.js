// Tresor im echten Chromium: node v4/tests/vault.test.js   (Server auf :8765 oder BASE=…)
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const BASE = process.env.BASE || 'http://localhost:8765';
const KEY = 'sk-ant-test-GEHEIM123', PIN = '123456';
const only = process.argv[2];
let browser, bad = 0, ran = 0;

/** Leere Seite auf derselben Origin mit geladenem Tresor als window.vault */
async function tab(ctx, open = true) {
  const p = await ctx.newPage();
  await p.goto(BASE + '/v4/_leer.html'); await boot(p, open); return p;
}
async function boot(p, open = true) {
  await p.evaluate(async open => {
    const s = await import('/v4/js/core/state.js'); window.vault = (await import('/v4/js/data/vault.js')).vault;
    window.events = 0; s.on('vault', () => window.events++); if (open) await vault.open();
  }, open);
}
const restart = async (p, open) => { await p.reload(); await boot(p, open); };
const st = p => p.evaluate(() => ({ status: vault.status, mode: vault.mode, problem: vault.problem, error: vault.error, data: vault.data }));
const fill = p => p.evaluate(KEY => vault.change(d => {
  d.own.push({ id: 'utest1', name: 'Geheimort', cat: 'own', lat: 51.05, lon: 13.73, addr: 'Weg 1', town: 'Dresden' });
  d.notes.r6205279 = 'Torcode 4711'; d.notes.utest1 = 'Hund'; d.marks.r6205279 = { lat: 51.0512, lon: 13.7598 }; d.favs.push('r6205279', 'utest1'); d.apiKey = KEY;
}), KEY);
/** Alles, was lesbar auf der Platte liegt (Bytes auch als Text) */
const disk = p => p.evaluate(async () => {
  const db = await new Promise(ok => { const r = indexedDB.open('rd4'); r.onsuccess = () => ok(r.result); });
  const all = await new Promise(ok => { const r = db.transaction('vault').objectStore('vault').getAll(); r.onsuccess = () => ok(r.result); }); db.close();
  const keys = [];
  const txt = JSON.stringify(all, (k, v) => v instanceof CryptoKey ? (keys.push({ ex: v.extractable, use: v.usages }), 'KEY') : v instanceof Uint8Array ? new TextDecoder('latin1').decode(v) : v);
  return { txt, keys, ls: JSON.stringify({ ...localStorage }), recs: all.length, ivs: all.map(r => [...r.iv].join()), wraps: all.map(r => Object.keys(r.wraps)) };
});
const rec = (p, change) => p.evaluate(async src => {       // Datensatz gezielt beschädigen
  const db = await new Promise(ok => { const r = indexedDB.open('rd4'); r.onsuccess = () => ok(r.result); });
  const s = db.transaction('vault', 'readwrite').objectStore('vault');
  await new Promise(ok => { const r = s.get('main'); r.onsuccess = () => { const v = r.result; if (src === 'delete') s.delete('main').onsuccess = ok; else { new Function('r', src)(v); s.put(v, 'main').onsuccess = ok; } }; }); db.close();
}, change);
const hide = (p, h) => p.evaluate(h => { Object.defineProperty(document, 'hidden', { value: h, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }, h);
const snap = (p, re) => p.evaluate(re => JSON.stringify(Object.entries(localStorage).filter(([k]) => new RegExp(re).test(k)).sort()), re);
const throws = (p, fn, arg) => p.evaluate(`(async()=>{try{await (${fn})(${JSON.stringify(arg)});return ''}catch(e){return e.message}})()`);

async function test(name, fn, opt) {
  if (only && !name.includes(only)) return; ran++;
  const ctx = await browser.newContext({ serviceWorkers: 'block', ...opt });
  await ctx.route('**/v4/_leer.html', r => r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>t</title>' }));
  try { await fn(ctx); console.log('ok   ' + name); } catch (e) { bad++; console.log('FAIL ' + name + '\n' + e.stack); }
  await ctx.close();
}

(async () => {
  browser = await chromium.launch();

  await test('Gerät: Neustart, verschlüsselt, frische IV', async ctx => {
    const p = await tab(ctx);
    assert.deepEqual([(await st(p)).status, (await st(p)).mode], ['open', 'device']);
    assert.equal(await fill(p), true); assert.ok(await p.evaluate(() => events) >= 2);
    const a = await disk(p); await p.evaluate(() => vault.toggleFav('n1')); const b = await disk(p);
    assert.notEqual(a.ivs[0], b.ivs[0]); assert.deepEqual(b.keys, [{ ex: false, use: ['wrapKey', 'unwrapKey'] }]);
    for (const w of [KEY, 'Geheimort', 'Torcode', '51.0512', 'utest1']) assert.ok(!(b.txt + b.ls).includes(w), w);
    await restart(p); const s = await st(p);
    assert.equal(s.data.apiKey, KEY); assert.equal(s.data.notes.r6205279, 'Torcode 4711'); assert.deepEqual(s.data.favs, ['r6205279', 'utest1', 'n1']);
    assert.ok(await throws(p, '() => { "use strict"; vault.data.favs.push("x") }'));
    await p.evaluate(() => vault.change(d => { d.own = []; })); const d = (await st(p)).data;
    assert.deepEqual([d.notes.utest1, d.favs], [undefined, ['r6205279', 'n1']]);
    assert.equal(await p.evaluate(() => vault.lock()), false);
  });

  await test('PIN: setzen, falsch, ändern, entfernen, gesperrte Sicht', async ctx => {
    const p = await tab(ctx); await fill(p);
    assert.equal(await p.evaluate(() => vault.setPin('12345')), false); assert.equal((await st(p)).error, 'format');
    assert.equal(await p.evaluate(x => vault.setPin(x), PIN), true);
    const d = await disk(p); assert.deepEqual(d.keys, []); assert.deepEqual(d.wraps, [['pin']]);
    await restart(p); let s = await st(p);
    assert.deepEqual([s.status, s.mode], ['locked', 'pin']); assert.deepEqual(s.data, { own: [], notes: {}, marks: {}, favs: ['r6205279'], base: '', apiKey: '' });
    assert.equal(await p.evaluate(() => vault.change(d => { d.apiKey = 'x'; })), false);
    assert.equal(await p.evaluate(() => vault.setPin('999999')), false); assert.equal(await p.evaluate(() => vault.removePin()), false);
    assert.equal(await throws(p, '() => vault.exportData()'), 'Erst entsperren.');
    const before = await disk(p);
    assert.equal(await p.evaluate(() => vault.unlock('654321')), false); assert.equal((await st(p)).error, 'pin'); assert.deepEqual(await disk(p), before);
    assert.equal(await p.evaluate(x => vault.unlock(x), PIN), true); assert.equal((await st(p)).data.apiKey, KEY);
    assert.equal(await p.evaluate(() => vault.setPin('111222333')), true);
    assert.equal(await p.evaluate(() => vault.lock()), true); assert.equal((await st(p)).data.apiKey, '');
    assert.equal(await p.evaluate(x => vault.unlock(x), PIN), false); assert.equal(await p.evaluate(() => vault.unlock('111222333')), true);
    assert.equal(await p.evaluate(() => vault.removePin()), true); await restart(p); s = await st(p);
    assert.deepEqual([s.status, s.mode, s.data.apiKey], ['open', 'device', KEY]);
  });

  await test('Moduswechsel übersteht Abbruch', async ctx => {
    const p = await tab(ctx); await fill(p); let locked = 0;
    for (let i = 0; i < 24; i++) {
      await p.evaluate(({ x, dev }) => { dev ? vault.setPin(x) : vault.removePin(); }, { x: PIN, dev: (await st(p)).mode === 'device' });
      await p.waitForTimeout(i % 2 ? i * 12 : i); await restart(p);
      if ((await st(p)).status === 'locked') { locked++; assert.equal(await p.evaluate(x => vault.unlock(x), PIN), true); }
      const s = await st(p); assert.equal(s.data.apiKey, KEY); assert.equal(s.data.own.length, 1);
    }
    assert.ok(locked > 0 && locked < 24, 'beide Stände kamen vor: ' + locked);
  });

  await test('Auto-Sperre nach 30 min nur mit PIN', async ctx => {
    const p = await ctx.newPage(); await p.clock.install(); await p.goto(BASE + '/v4/_leer.html'); await boot(p); await fill(p);
    await hide(p, true); await p.clock.runFor(31 * 60e3); await hide(p, false); assert.equal((await st(p)).status, 'open');
    await p.evaluate(x => vault.setPin(x), PIN);
    await hide(p, true); await p.clock.runFor(29 * 60e3); await hide(p, false); assert.equal((await st(p)).status, 'open');
    await hide(p, true); await p.clock.runFor(30 * 60e3 + 10); assert.equal((await st(p)).status, 'locked');
    await p.evaluate(x => vault.unlock(x), PIN);
    await hide(p, true); await p.clock.setSystemTime(Date.now() + 9e7); await hide(p, false);   // iOS: Zeitgeber eingefroren
    await p.evaluate(() => vault.unlock('')); assert.equal((await st(p)).status, 'locked');
  });

  await test('Zwei Tabs: nichts geht verloren', async ctx => {
    const a = await tab(ctx), b = await tab(ctx);
    const many = (p, c) => p.evaluate(async c => (await Promise.all(Array.from({ length: 15 }, (_, i) => vault.change(d => { d.favs.push(c + i); })))).every(Boolean), c);
    assert.deepEqual(await Promise.all([many(a, 'n10'), many(b, 'w20')]), [true, true]);
    await a.waitForTimeout(200);
    for (const p of [a, b]) assert.equal((await st(p)).data.favs.length, 30);
    // PIN in A: B hat den neuen Schlüssel nicht und muss entsperren
    await a.evaluate(x => vault.setPin(x), PIN); await b.waitForTimeout(200); assert.equal((await st(b)).status, 'locked');
    await b.evaluate(x => vault.unlock(x), PIN); await b.evaluate(() => vault.toggleFav('r7')); await a.waitForTimeout(200);
    assert.ok((await st(a)).data.favs.includes('r7'));
    await a.evaluate(() => vault.lock()); await b.waitForTimeout(200); assert.equal((await st(b)).status, 'locked');
    await a.evaluate(async x => { await vault.unlock(x); await vault.removePin(); }, PIN); await b.waitForTimeout(300);
    const s = await st(b); assert.deepEqual([s.status, s.mode, s.data.favs.length], ['open', 'device', 31]);
  });

  await test('Reset in einem Tab: der andere schreibt nichts zurück', async ctx => {
    for (const deaf of [false, true]) {                       // deaf: Tab B bekommt keine Nachricht (eingefroren)
      const a = await tab(ctx), b = await ctx.newPage();
      if (deaf) await b.addInitScript(() => { delete window.BroadcastChannel; });
      await b.goto(BASE + '/v4/_leer.html'); await fill(a); await boot(b); assert.equal((await st(b)).data.apiKey, KEY);
      assert.equal(await a.evaluate(() => vault.reset()), true); await b.waitForTimeout(200);
      if (!deaf) assert.equal((await st(b)).data.apiKey, '');
      assert.equal(await b.evaluate(() => vault.toggleFav('n1')), true);
      await restart(a); const d = (await st(a)).data; assert.deepEqual([d.apiKey, d.own, d.notes, d.marks], ['', [], {}, {}]); assert.ok(d.favs.includes('n1'));
      await a.evaluate(() => vault.reset()); await a.evaluate(() => vault.change(x => { x.favs = []; })); await a.close(); await b.close();
    }
    // Vom Browser gelöscht: der offene Tab behält und sichert seinen Stand
    const p = await tab(ctx); await fill(p); await rec(p, 'delete');
    assert.equal(await p.evaluate(() => vault.toggleFav('n2')), true); await restart(p); assert.equal((await st(p)).data.apiKey, KEY);
  });

  await test('Schreibfehler: false, alter Stand bleibt', async ctx => {
    const p = await tab(ctx); await fill(p);
    const r = await p.evaluate(async () => {
      const put = IDBObjectStore.prototype.put, out = [];
      IDBObjectStore.prototype.put = () => { throw new DOMException('voll', 'QuotaExceededError'); };
      out.push(await vault.change(d => { d.apiKey = 'neu-neu-neu'; }), vault.error, vault.data.apiKey, await vault.setPin('123456'), vault.mode);
      IDBObjectStore.prototype.put = function (...a) { const q = put.apply(this, a); setTimeout(() => {}, 0); q.addEventListener('success', () => this.transaction.abort()); return q; };
      out.push(await vault.change(d => { d.apiKey = 'neu-neu-neu'; }), vault.data.apiKey);
      IDBObjectStore.prototype.put = put; return out;
    });
    assert.deepEqual(r, [false, 'save', KEY, false, 'device', false, KEY]);
    assert.equal(await throws(p, '() => vault.change(() => { throw new Error("bug") })'), 'bug');
    assert.equal(await p.evaluate(() => vault.toggleFav('n5')), true); await restart(p); assert.equal((await st(p)).data.apiKey, KEY);
  });

  await test('Beschädigt und fehlend: klarer Zustand, nichts gelöscht', async ctx => {
    const p = await tab(ctx); await fill(p);
    for (const [src, why] of [['delete r.wraps.device.key', 'key'], ['r.ct[5]^=1', 'data'], ['r.v=9', 'version']]) {
      await rec(p, src); await restart(p); let s = await st(p); const d = await disk(p);
      assert.deepEqual([s.status, s.problem], ['broken', why]); assert.ok(s.data.favs.includes('r6205279'));
      assert.equal(await p.evaluate(() => vault.toggleFav('n1')), false); assert.deepEqual(await disk(p), d);
      assert.equal(await p.evaluate(() => vault.reset()), true); assert.equal(await fill(p), true);
    }
    assert.equal((await disk(p)).recs, 4);
    await rec(p, 'delete'); await restart(p); const s = await st(p); assert.deepEqual([s.status, s.problem], ['open', 'missing']);
    await p.evaluate(() => { localStorage.clear(); }); await fill(p); await p.evaluate(() => { localStorage.clear(); }); await restart(p); assert.equal((await st(p)).data.apiKey, KEY);
    await p.evaluate(() => { Object.defineProperty(window, 'indexedDB', { value: { open() { throw new Error('x'); } } }); });
    const q = await ctx.newPage(); await q.addInitScript(() => { IDBFactory.prototype.open = () => { throw new DOMException('x', 'SecurityError'); }; });
    await q.goto(BASE + '/v4/_leer.html'); await boot(q); assert.deepEqual([(await st(q)).status, (await st(q)).problem], ['broken', 'storage']);
  });

  await test('Übernahme aus echtem v2- und v1-Stand', async ctx => {
    // v2 mit seinem eigenen Code füllen
    const old = await ctx.newPage(); await old.goto(BASE + '/_alt/v2/'); await old.waitForFunction(() => S.points.length && S.kliniken);
    const want = await old.evaluate(async ({ KEY, PIN }) => {
      await setPin(PIN, { apiKey: KEY, own: [{ id: 'uv2a', name: 'Wache <b>X</b>', cat: 'rw', lat: 51.1, lon: 13.8, addr: 'A', note: 'n1', ort: 'Dresden' }, { id: 'uv2b', name: 'Sonst', cat: 'sonst', lat: 51, lon: 13, addr: '', note: '', ort: '' }],
        notes: { w23411134: 'Schranke' }, zna: { w23411134: [0.25, 0.7], n1956477879: [0.5, 0.1] } });
      LS.set('favs', ['w23411134', 'uv2a', 'n2198154310']); settings.vh = 3.4; settings.auto = false; saveSettings();
      return Object.fromEntries(Object.entries(S.secure.zna).map(([id, q]) => [id, n2ll(S.kliniken[id], q)]));
    }, { KEY, PIN });
    // v1 mit seinem eigenen Code, erst offen, dann mit PIN
    await old.goto(BASE + '/_alt/'); await old.waitForFunction(() => S.points.length && S.secure);
    await old.evaluate(async () => { S.secure.own.push({ id: 'uv1', name: 'Alt', cat: 'pfl', lat: 50.9, lon: 13.3, addr: '', note: 'v1', ort: '' }); S.secure.notes.w23411134 = 'aus v1'; S.secure.notes.n1 = 'nur v1'; await persistSecure(); LS.set('favs', ['n1', 'uv1']); });
    const p = await tab(ctx); const re = '^rd2?\\.', before = await snap(p, re); assert.ok(before.includes('rd.plain') && before.includes('rd2.enc'));
    assert.deepEqual(await p.evaluate(() => vault.legacy()), { v1: true, v2: true, v3: false, needsPin: true, pin: { v1: false, v2: true, v3: false }, bio: { v3: false }, blocked: { v3: false }, done: { v1: false, v2: false, v3: false } });
    assert.equal(await throws(p, '() => vault.importLegacy("v2","000000")'), 'Falsche PIN oder beschädigte Daten.'); assert.equal((await st(p)).data.own.length, 0);
    assert.deepEqual(await p.evaluate(x => vault.importLegacy('v2', x), PIN), { own: 2, notes: 2, marks: 2, favs: 3, base: false, apiKey: true, skipped: 0 });
    let d = (await st(p)).data;
    for (const id in want) for (const k of ['lat', 'lon']) assert.ok(Math.abs(d.marks[id][k] - want[id][k]) < 1e-6, id);
    assert.deepEqual([d.apiKey, d.notes.uv2a, d.own[0].town, d.own[1].cat, d.own[0].cat], [KEY, 'n1', 'Dresden', 'own', 'rw']); assert.deepEqual(d.favs, ['w23411134', 'uv2a', 'r5378217']);
    assert.deepEqual(await p.evaluate(() => { const s = JSON.parse(localStorage['rd4.settings']); return [s.vh, s.autoCheck]; }), [3.4, false]);
    assert.deepEqual(await p.evaluate(() => vault.importLegacy('v1')), { own: 1, notes: 2, marks: 0, favs: 2, base: false, apiKey: false, skipped: 0 });
    assert.equal((await st(p)).data.notes.w23411134, 'Schranke');
    for (const v of ['v1', 'v2']) { const n = await p.evaluate(([v, x]) => vault.importLegacy(v, x), [v, PIN]); assert.deepEqual([n.own, n.notes, n.marks, n.favs, n.apiKey], [0, 0, 0, 0, false]); }
    assert.equal(await snap(p, re), before); await restart(p); d = (await st(p)).data; assert.equal(d.own.length, 3);
    assert.deepEqual((await p.evaluate(() => vault.legacy())).done, { v1: true, v2: true, v3: false });
    // v1 mit PIN
    await old.bringToFront(); await old.evaluate(() => setPin('777888')); const q = await tab(await fresh(ctx, await ctx.storageState()));
    assert.equal(await throws(q, '() => vault.importLegacy("v1","123456")'), 'Falsche PIN oder beschädigte Daten.');
    assert.equal((await q.evaluate(() => vault.importLegacy('v1', '777888'))).own, 1); await q.context().close();
  });

  await test('Export/Import', async ctx => {
    const p = await tab(ctx); await fill(p); const out = await p.evaluate(() => vault.exportData());
    assert.ok(!out.includes(KEY) && !/apiKey/i.test(out)); assert.equal(JSON.parse(out).v, 4);
    const c2 = await fresh(ctx), q = await tab(c2);
    assert.deepEqual(await q.evaluate(x => vault.importData(x), out), { own: 1, notes: 2, marks: 1, favs: 2, base: false, apiKey: false, skipped: 0 });
    assert.deepEqual({ ...(await st(q)).data, apiKey: KEY }, (await st(p)).data);
    // v2-Datei mit Müll
    const evil = { app: 'rd-anfahrt', v: 1, apiKey: 'sk-ant-untergeschoben', favs: ['w23411134', 5, '__proto__', 'ufehlt', 'x"><img>'],
      own: [{ id: 'ugut', name: ' Gut\u0000 ', cat: '__proto__', lat: 51, lon: 13, note: 'x'.repeat(9999), extra: 1 }, { id: '"><i', name: 'Neue ID', lat: 51, lon: 13 }, { id: 'u1', name: 'weit', lat: 951, lon: 13 }, { id: 'u2', name: { a: 1 }, lat: 1, lon: 1 }, null, { id: 'ugut', name: 'doppelt', lat: 51, lon: 13 }, { id: 'u3', name: 'Text', lat: '51', lon: 13 }],
      notes: { w23411134: 'ok', n5: 7, constructor: 'x', ufehlt: 'x' }, zna: { w23411134: [0.5, 0.5], n1956477879: [2, 0], n4: [0, 0], constructor: [0, 0] } };
    const n = await q.evaluate(x => vault.importData(x), JSON.stringify(evil)); const d = (await st(q)).data;
    assert.deepEqual([n.own, n.notes, n.marks, n.favs, n.apiKey, n.skipped], [3, 2, 1, 1, false, 4 + 3 + 3 + 4]);
    const g = d.own.find(o => o.id === 'ugut'); assert.deepEqual(g, { id: 'ugut', name: 'Gut', cat: 'own', lat: 51, lon: 13, addr: '', town: '' });
    assert.equal(d.notes.ugut.length, 4000); assert.equal(d.apiKey, ''); assert.ok(d.own.every(o => /^u[\w-]+$/.test(o.id)));
    for (const x of ['', '{', '[]', '{"app":"anders"}', 'null']) assert.equal(await throws(q, 'x => vault.importData(x)', x), 'Das ist keine RD-Anfahrt-Datei.');
    assert.match(await throws(q, 'x => vault.importData(x)', '{"app":"rd-anfahrt","v":5}'), /neueren Version/);
    await q.evaluate(x => vault.importData(x), JSON.stringify({ app: 'rd-anfahrt', v: 3, marks: { n1: { lat: 0, lon: 0 }, n2: { lat: 51, lon: 13, x: 1 } } }));
    assert.deepEqual([(await st(q)).data.marks.n1, (await st(q)).data.marks.n2], [undefined, { lat: 51, lon: 13 }]);
    await c2.close();
  });

  await test('Meine Wache: im Tresor, in Export und Import, geprüft', async ctx => {
    const p = await tab(ctx); await fill(p);
    assert.equal((await st(p)).data.base, '');
    assert.equal(await p.evaluate(() => vault.change(d => { d.base = 'n4711'; })), true);
    assert.ok(!(await disk(p)).ls.includes('n4711') && !(await disk(p)).txt.includes('n4711'), 'Wache steht nur verschlüsselt auf der Platte');
    await restart(p); assert.equal((await st(p)).data.base, 'n4711');
    const out = JSON.parse(await p.evaluate(() => vault.exportData())); assert.equal(out.base, 'n4711');
    // Vorhandenes gewinnt, Unsinn fällt weg
    for (const base of ['n1', 5, '"><img>', 'ufehlt']) await p.evaluate(x => vault.importData(x), JSON.stringify({ app: 'rd-anfahrt', v: 4, base }));
    assert.equal((await st(p)).data.base, 'n4711');
    const c2 = await fresh(ctx), q = await tab(c2);
    for (const [base, ok, skipped] of [[5, false, 0], ['"><img>', false, 1], ['ufehlt', false, 1], ['__proto__', false, 1]]) {
      const n = await q.evaluate(x => vault.importData(x), JSON.stringify({ app: 'rd-anfahrt', v: 4, base }));
      assert.deepEqual([n.base, n.skipped, (await st(q)).data.base], [ok, skipped, ''], String(base));
    }
    // eigener Ort als Wache: kommt mit dem Ort, geht mit dem Ort
    const own = { app: 'rd-anfahrt', v: 4, base: 'uwache', own: [{ id: 'uwache', name: 'Wache Nord', cat: 'rw', lat: 51.1, lon: 13.7 }] };
    assert.equal((await q.evaluate(x => vault.importData(x), JSON.stringify(own))).base, true); assert.equal((await st(q)).data.base, 'uwache');
    await q.evaluate(() => vault.change(d => { d.own = []; })); assert.equal((await st(q)).data.base, '');
    assert.equal((await q.evaluate(x => vault.importData(x), JSON.stringify(out))).base, true); assert.equal((await st(q)).data.base, 'n4711');
    // gesperrt ist die Wache nicht zu sehen
    await q.evaluate(x => vault.setPin(x), PIN); await q.evaluate(() => vault.lock()); assert.equal((await st(q)).data.base, '');
    await c2.close();
  });

  /** Seite mit dem echten v3-Tresor als window.v3 und dessen Einstellungen als window.s3 */
  const v3tab = async ctx => {
    const p = await ctx.newPage(); await p.goto(BASE + '/_alt/v3/_leer.html');
    await p.evaluate(async () => { window.s3 = await import('/_alt/v3/js/core/state.js'); window.v3 = (await import('/_alt/v3/js/data/vault.js')).vault; await v3.open(); });
    return p;
  };
  const fill3 = (p, KEY) => p.evaluate(async KEY => {
    await v3.change(d => {
      d.own.push({ id: 'uv3a', name: 'Wache Süd', cat: 'rw', lat: 51.01, lon: 13.7, addr: 'Hof 2', town: 'Dresden' });
      d.notes.w23411134 = 'Schranke links'; d.notes.uv3a = 'Tor 3'; d.marks.r6205279 = { lat: 51.0562, lon: 13.7822 }; d.favs.push('w23411134', 'uv3a'); d.apiKey = KEY;
    });
    s3.setSettings({ vh: 3.3, theme: 'dark', navApp: 'apple', autoCheck: false });
  }, KEY);
  /** Alles, was v3 gespeichert hat: darf sich durch v4 nie ändern */
  const disk3 = p => p.evaluate(async () => {
    const names = (await indexedDB.databases()).map(d => d.name + '@' + d.version).filter(n => n.startsWith('rd3')), ls = Object.entries(localStorage).filter(([k]) => k.startsWith('rd3.')).sort();
    if (!names.length) return JSON.stringify({ names, ls });
    const db = await new Promise(ok => { const r = indexedDB.open('rd3'); r.onsuccess = () => ok(r.result); });
    const st = db.transaction('vault').objectStore('vault'), get = r => new Promise(ok => { r.onsuccess = () => ok(r.result); });
    const keys = await get(st.getAllKeys()), all = await get(st.getAll()); db.close();
    return JSON.stringify({ names, ls, keys, all }, (k, v) => v instanceof CryptoKey ? 'KEY' : v instanceof Uint8Array ? [...v].join() : v);
  });
  const WANT3 = { own: 1, notes: 2, marks: 1, favs: 2, base: false, apiKey: true, skipped: 0 };
  const L3 = (o = {}) => ({ v1: false, v2: false, v3: true, needsPin: false, pin: { v1: false, v2: false, v3: false }, bio: { v3: false }, blocked: { v3: false }, done: { v1: false, v2: false, v3: false }, ...o });
  const code = (p, pin) => p.evaluate(async pin => { try { await vault.importLegacy('v3', pin); return ''; } catch (e) { return e.code + ': ' + e.message; } }, pin);

  await test('Übernahme aus echtem v3-Stand: Geräteschlüssel', async ctx => {
    await ctx.route('**/v3/_leer.html', r => r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>t</title>' }));
    // Ohne v3 wird dort nichts angelegt
    const p = await tab(ctx);
    assert.deepEqual(await p.evaluate(() => vault.legacy()), L3({ v3: false }));
    assert.deepEqual(await p.evaluate(() => vault.importLegacy('v3')), { ...WANT3, own: 0, notes: 0, marks: 0, favs: 0, apiKey: false });
    assert.equal(await p.evaluate(async () => (await indexedDB.databases()).some(d => d.name === 'rd3') || Object.keys(localStorage).some(k => k.startsWith('rd3.'))), false);
    await p.evaluate(() => { localStorage.removeItem('rd4.legacyDone'); });
    const old = await v3tab(ctx); await fill3(old, KEY); const before = await disk3(old);
    assert.ok(before.includes('rd3@') && before.includes('rd3.settings'));
    await restart(p);
    assert.deepEqual(await p.evaluate(() => vault.legacy()), L3());
    assert.deepEqual(await p.evaluate(() => vault.importLegacy('v3')), WANT3);
    const d = (await st(p)).data;
    assert.deepEqual(d.own, [{ id: 'uv3a', name: 'Wache Süd', cat: 'rw', lat: 51.01, lon: 13.7, addr: 'Hof 2', town: 'Dresden' }]);
    assert.deepEqual([d.notes, d.marks, d.favs, d.apiKey], [{ w23411134: 'Schranke links', uv3a: 'Tor 3' }, { r6205279: { lat: 51.0562, lon: 13.7822 } }, ['w23411134', 'uv3a'], KEY]);
    assert.deepEqual(await p.evaluate(() => { const s = JSON.parse(localStorage['rd4.settings']); return [s.vh, s.theme, s.navApp, s.autoCheck]; }), [3.3, 'dark', 'apple', false]);
    // zweites Mal: nichts doppelt; Vorhandenes und selbst Eingestelltes gewinnt
    await p.evaluate(async () => { (await import('/v4/js/core/state.js')).setSettings({ vh: 2.9 }); await vault.change(d => { d.notes.w23411134 = 'meins'; }); });
    assert.deepEqual(await p.evaluate(() => vault.importLegacy('v3')), { ...WANT3, own: 0, notes: 0, marks: 0, favs: 0, apiKey: false });
    assert.deepEqual(await p.evaluate(() => [JSON.parse(localStorage['rd4.settings']).vh, vault.data.notes.w23411134]), [2.9, 'meins']);
    assert.equal((await p.evaluate(() => vault.legacy())).done.v3, true);
    assert.equal(await disk3(old), before, 'v3-Speicher unverändert');
    // v3 läuft danach weiter
    await old.reload(); await old.evaluate(async () => { window.v3 = (await import('/_alt/v3/js/data/vault.js')).vault; await v3.open(); });
    assert.deepEqual(await old.evaluate(() => [v3.status, v3.data.apiKey.length > 5, v3.data.own.length]), ['open', true, 1]);
    // Browser ohne indexedDB.databases(): Merker in localStorage entscheidet, auch dann wird nichts angelegt
    const c2 = await fresh(ctx, await ctx.storageState({ indexedDB: true })); await c2.addInitScript(() => { delete IDBFactory.prototype.databases; });
    const q = await tab(c2); assert.equal((await q.evaluate(() => vault.legacy())).v3, true); await c2.close();
    const c3 = await fresh(ctx); await c3.addInitScript(() => { window.dbs = IDBFactory.prototype.databases; delete IDBFactory.prototype.databases; });
    const r = await tab(c3); assert.equal((await r.evaluate(() => vault.legacy())).v3, false);
    assert.equal(await r.evaluate(async () => (await dbs.call(indexedDB)).some(d => d.name === 'rd3')), false); await c3.close();
  });

  await test('Übernahme aus v3: PIN, Face ID, nicht lesbar, nur Favoriten', async ctx => {
    await ctx.route('**/v3/_leer.html', r => r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>t</title>' }));
    const old = await v3tab(ctx), cdp = await ctx.newCDPSession(old); await cdp.send('WebAuthn.enable');
    const auth = await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', ctap2Version: 'ctap2_1', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, hasPrf: true, automaticPresenceSimulation: true } });
    await fill3(old, KEY); assert.equal(await old.evaluate(x => v3.setPin(x), PIN), true);
    let before = await disk3(old);
    const p = await tab(ctx);
    assert.deepEqual(await p.evaluate(() => vault.legacy()), L3({ needsPin: true, pin: { v1: false, v2: false, v3: true } }));
    assert.match(await code(p), /^pin: Gib die PIN/); assert.equal(await code(p, '000000'), 'pin: Falsche PIN oder beschädigte Daten.');
    assert.equal((await st(p)).data.own.length, 0); assert.equal((await p.evaluate(() => vault.legacy())).done.v3, false);
    assert.deepEqual(await p.evaluate(x => vault.importLegacy('v3', x), PIN), WANT3); assert.equal((await st(p)).data.apiKey, KEY);
    assert.equal(await disk3(old), before); await p.close();
    // Face ID: in derselben Seite, weil der Test-Authenticator am Tab hängt
    assert.equal(await old.evaluate(() => v3.enableBio()), true, await old.evaluate(() => v3.error)); before = await disk3(old);
    await old.goto(BASE + '/v4/_leer.html'); await boot(old); await old.evaluate(() => vault.reset());
    assert.deepEqual(await old.evaluate(() => vault.legacy()), L3({ needsPin: true, pin: { v1: false, v2: false, v3: true }, bio: { v3: true }, done: { v1: false, v2: false, v3: true } }));
    // (der öffentliche Favorit hat das Zurücksetzen überlebt, deshalb nur einer neu)
    assert.deepEqual(await old.evaluate(() => vault.importLegacy('v3')), { ...WANT3, favs: 1 }); assert.equal((await st(old)).data.notes.uv3a, 'Tor 3');
    assert.equal(await disk3(old), before);
    await cdp.send('WebAuthn.setUserVerified', { ...auth, isUserVerified: false }); await old.evaluate(() => vault.reset());
    assert.match(await code(old), /^cancel: Face ID/); assert.equal((await st(old)).data.own.length, 0);
    await old.close();

    // Geräteschlüssel kaputt: eigener Zustand, Verweis auf die Exportdatei
    const c2 = await fresh(ctx); await c2.route('**/v3/_leer.html', r => r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>t</title>' }));
    const o2 = await v3tab(c2); await fill3(o2, KEY);
    await o2.evaluate(async () => {
      const db = await new Promise(ok => { const r = indexedDB.open('rd3'); r.onsuccess = () => ok(r.result); }), s = db.transaction('vault', 'readwrite').objectStore('vault');
      await new Promise(ok => { const r = s.get('main'); r.onsuccess = () => { delete r.result.wraps.device.key; s.put(r.result, 'main').onsuccess = ok; }; }); db.close();
    });
    const q = await tab(c2), l = await q.evaluate(() => vault.legacy());
    assert.deepEqual([l.v3, l.blocked.v3, l.pin.v3], [true, true, false]);
    assert.match(await code(q), /^unreadable: .*Datei/); assert.equal((await st(q)).data.favs.length, 0); assert.equal((await q.evaluate(() => vault.legacy())).done.v3, false);
    // … und die Exportdatei aus v3 lässt sich einlesen
    const file = JSON.stringify({ app: 'rd-anfahrt', v: 3, exported: 'x', own: [{ id: 'uv3a', name: 'Wache Süd', cat: 'rw', lat: 51.01, lon: 13.7, addr: 'Hof 2', town: 'Dresden' }],
      notes: { w23411134: 'Schranke links', uv3a: 'Tor 3' }, marks: { r6205279: { lat: 51.0562, lon: 13.7822 } }, favs: ['w23411134', 'uv3a'] });
    assert.deepEqual(await q.evaluate(x => vault.importData(x), file), { ...WANT3, apiKey: false });
    await c2.close();

    // Nur offene Favoriten und Einstellungen (Datenbank vom Browser gelöscht)
    const c3 = await fresh(ctx); const r = await c3.newPage(); await r.goto(BASE + '/v4/_leer.html');
    await r.evaluate(() => { localStorage['rd3.favs'] = '["w23411134","n1"]'; localStorage['rd3.vault'] = 'true'; });
    await boot(r); assert.deepEqual(await r.evaluate(() => vault.legacy()), L3());
    assert.deepEqual(await r.evaluate(() => vault.importLegacy('v3')), { ...WANT3, own: 0, notes: 0, marks: 0, apiKey: false });
    assert.equal(await r.evaluate(async () => (await indexedDB.databases()).some(d => d.name === 'rd3')), false);
    await c3.close();
  });

  await test('Zusammengelegte Ziele: Favorit, Notiz und Wache ziehen auf die gültige ID um', async ctx => {
    const p = await tab(ctx);
    // r10999088 ist seit v3 ein Alias von w233304989
    await p.evaluate(() => vault.change(d => { d.favs.push('r10999088', 'n1', 'w233304989'); d.notes.r10999088 = 'alt'; d.notes.w233304989 = 'neu'; d.marks.r10999088 = { lat: 51, lon: 13 }; d.base = 'r10999088'; }));
    await p.evaluate(async () => { await (await import('/v4/js/data/catalog.js')).catalog.load(); await vault.change(() => {}); });
    const d = (await st(p)).data;
    assert.deepEqual([d.favs, d.notes, d.marks, d.base], [['w233304989', 'n1'], { w233304989: 'neu\nalt' }, { w233304989: { lat: 51, lon: 13 } }, 'w233304989']);
  });

  await test('Face ID (PRF)', async ctx => {
    const p = await tab(ctx), cdp = await ctx.newCDPSession(p); await cdp.send('WebAuthn.enable');
    const add = prf => cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', ctap2Version: 'ctap2_1', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, hasPrf: prf, automaticPresenceSimulation: true } });
    let a = await add(false); await fill(p);
    assert.equal(await p.evaluate(() => vault.enableBio()), false); assert.equal((await st(p)).error, 'pin');
    await p.evaluate(x => vault.setPin(x), PIN); assert.equal(await p.evaluate(() => vault.enableBio()), false); assert.deepEqual([(await st(p)).error, (await st(p)).mode], ['unsupported', 'pin']);
    assert.equal(await p.evaluate(() => vault.leftover), true, 'Passkey ohne PRF bleibt übrig: Die Oberfläche muss es sagen');
    await cdp.send('WebAuthn.removeVirtualAuthenticator', a); a = await add(true);
    // Face ID wird nur angeboten, wenn der Browser PRF ausdrücklich meldet; fehlt die Auskunft, gilt nein
    const caps = v => p.evaluate(async v => {
      const P = PublicKeyCredential, old = Object.getOwnPropertyDescriptor(P, 'getClientCapabilities');
      if (v === 'none') delete P.getClientCapabilities; else Object.defineProperty(P, 'getClientCapabilities', { value: async () => v, configurable: true });
      try { return await vault.bioAvailable(); } finally { if (old) Object.defineProperty(P, 'getClientCapabilities', old); else delete P.getClientCapabilities; }
    }, v);
    assert.deepEqual([await caps('none'), await caps({}), await caps({ 'extension:prf': false }), await caps({ 'extension:prf': true })], [false, false, false, true]);
    assert.equal(await p.evaluate(() => vault.enableBio()), true, (await st(p)).error); assert.equal((await st(p)).mode, 'pin+bio'); assert.equal(await p.evaluate(() => vault.leftover), false);
    assert.deepEqual((await disk(p)).keys, []);
    await p.evaluate(() => vault.lock()); assert.equal(await p.evaluate(() => vault.unlockBio()), true, (await st(p)).error); assert.equal((await st(p)).data.apiKey, KEY);
    await p.evaluate(() => vault.setPin('222333')); await p.evaluate(() => vault.toggleFav('n9')); await p.evaluate(() => vault.lock());
    assert.equal(await p.evaluate(() => vault.unlockBio()), true); assert.ok((await st(p)).data.favs.includes('n9'));
    await p.evaluate(() => vault.lock()); await cdp.send('WebAuthn.setUserVerified', { ...a, isUserVerified: false });
    assert.equal(await p.evaluate(() => vault.unlockBio()), false); assert.equal((await st(p)).error, 'cancel');
    assert.equal(await p.evaluate(x => vault.unlock(x), PIN), false); assert.equal(await p.evaluate(() => vault.unlock('222333')), true);
    assert.equal(await p.evaluate(() => vault.disableBio()), true); assert.equal((await st(p)).mode, 'pin');
    await p.evaluate(() => vault.removePin()); await restart(p); assert.deepEqual([(await st(p)).mode, (await st(p)).data.apiKey], ['device', KEY]);
  });

  await browser.close(); console.log(`${ran - bad}/${ran} bestanden`); process.exit(bad ? 1 : 0);
})().catch(async e => { console.error(e); await browser?.close(); process.exit(1); });

async function fresh(ctx, storageState) {
  const c = await browser.newContext({ serviceWorkers: 'block', storageState });
  await c.route('**/v4/_leer.html', r => r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>t</title>' })); return c;
}
