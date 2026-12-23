// Tresor im echten Chromium: node v3/tests/vault.test.js   (Server auf :8765 oder BASE=…)
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const BASE = process.env.BASE || 'http://localhost:8765';
const KEY = 'sk-ant-test-GEHEIM123', PIN = '123456';
const only = process.argv[2];
let browser, bad = 0, ran = 0;

/** Leere Seite auf derselben Origin mit geladenem Tresor als window.vault */
async function tab(ctx, open = true) {
  const p = await ctx.newPage();
  await p.goto(BASE + '/v3/_leer.html'); await boot(p, open); return p;
}
async function boot(p, open = true) {
  await p.evaluate(async open => {
    const s = await import('/v3/js/core/state.js'); window.vault = (await import('/v3/js/data/vault.js')).vault;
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
  const db = await new Promise(ok => { const r = indexedDB.open('rd3'); r.onsuccess = () => ok(r.result); });
  const all = await new Promise(ok => { const r = db.transaction('vault').objectStore('vault').getAll(); r.onsuccess = () => ok(r.result); }); db.close();
  const keys = [];
  const txt = JSON.stringify(all, (k, v) => v instanceof CryptoKey ? (keys.push({ ex: v.extractable, use: v.usages }), 'KEY') : v instanceof Uint8Array ? new TextDecoder('latin1').decode(v) : v);
  return { txt, keys, ls: JSON.stringify({ ...localStorage }), recs: all.length, ivs: all.map(r => [...r.iv].join()), wraps: all.map(r => Object.keys(r.wraps)) };
});
const rec = (p, change) => p.evaluate(async src => {       // Datensatz gezielt beschädigen
  const db = await new Promise(ok => { const r = indexedDB.open('rd3'); r.onsuccess = () => ok(r.result); });
  const s = db.transaction('vault', 'readwrite').objectStore('vault');
  await new Promise(ok => { const r = s.get('main'); r.onsuccess = () => { const v = r.result; if (src === 'delete') s.delete('main').onsuccess = ok; else { new Function('r', src)(v); s.put(v, 'main').onsuccess = ok; } }; }); db.close();
}, change);
const hide = (p, h) => p.evaluate(h => { Object.defineProperty(document, 'hidden', { value: h, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }, h);
const snap = (p, re) => p.evaluate(re => JSON.stringify(Object.entries(localStorage).filter(([k]) => new RegExp(re).test(k)).sort()), re);
const throws = (p, fn, arg) => p.evaluate(`(async()=>{try{await (${fn})(${JSON.stringify(arg)});return ''}catch(e){return e.message}})()`);

async function test(name, fn, opt) {
  if (only && !name.includes(only)) return; ran++;
  const ctx = await browser.newContext({ serviceWorkers: 'block', ...opt });
  await ctx.route('**/v3/_leer.html', r => r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>t</title>' }));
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
    assert.deepEqual([s.status, s.mode], ['locked', 'pin']); assert.deepEqual(s.data, { own: [], notes: {}, marks: {}, favs: ['r6205279'], apiKey: '' });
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
    const p = await ctx.newPage(); await p.clock.install(); await p.goto(BASE + '/v3/_leer.html'); await boot(p); await fill(p);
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
      await b.goto(BASE + '/v3/_leer.html'); await fill(a); await boot(b); assert.equal((await st(b)).data.apiKey, KEY);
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
    await q.goto(BASE + '/v3/_leer.html'); await boot(q); assert.deepEqual([(await st(q)).status, (await st(q)).problem], ['broken', 'storage']);
  });

  await test('Übernahme aus echtem v2- und v1-Stand', async ctx => {
    // v2 mit seinem eigenen Code füllen
    const old = await ctx.newPage(); await old.goto(BASE + '/v2/'); await old.waitForFunction(() => S.points.length && S.kliniken);
    const want = await old.evaluate(async ({ KEY, PIN }) => {
      await setPin(PIN, { apiKey: KEY, own: [{ id: 'uv2a', name: 'Wache <b>X</b>', cat: 'rw', lat: 51.1, lon: 13.8, addr: 'A', note: 'n1', ort: 'Dresden' }, { id: 'uv2b', name: 'Sonst', cat: 'sonst', lat: 51, lon: 13, addr: '', note: '', ort: '' }],
        notes: { w23411134: 'Schranke' }, zna: { w23411134: [0.25, 0.7], n1956477879: [0.5, 0.1] } });
      LS.set('favs', ['w23411134', 'uv2a', 'n2198154310']); settings.vh = 3.4; settings.auto = false; saveSettings();
      return Object.fromEntries(Object.entries(S.secure.zna).map(([id, q]) => [id, n2ll(S.kliniken[id], q)]));
    }, { KEY, PIN });
    // v1 mit seinem eigenen Code, erst offen, dann mit PIN
    await old.goto(BASE + '/'); await old.waitForFunction(() => S.points.length && S.secure);
    await old.evaluate(async () => { S.secure.own.push({ id: 'uv1', name: 'Alt', cat: 'pfl', lat: 50.9, lon: 13.3, addr: '', note: 'v1', ort: '' }); S.secure.notes.w23411134 = 'aus v1'; S.secure.notes.n1 = 'nur v1'; await persistSecure(); LS.set('favs', ['n1', 'uv1']); });
    const p = await tab(ctx); const re = '^rd2?\\.', before = await snap(p, re); assert.ok(before.includes('rd.plain') && before.includes('rd2.enc'));
    assert.deepEqual(await p.evaluate(() => vault.legacy()), { v1: true, v2: true, needsPin: true, pin: { v1: false, v2: true }, done: { v1: false, v2: false } });
    assert.equal(await throws(p, '() => vault.importLegacy("v2","000000")'), 'Falsche PIN oder beschädigte Daten.'); assert.equal((await st(p)).data.own.length, 0);
    assert.deepEqual(await p.evaluate(x => vault.importLegacy('v2', x), PIN), { own: 2, notes: 2, marks: 2, favs: 3, apiKey: true, skipped: 0 });
    let d = (await st(p)).data;
    for (const id in want) for (const k of ['lat', 'lon']) assert.ok(Math.abs(d.marks[id][k] - want[id][k]) < 1e-6, id);
    assert.deepEqual([d.apiKey, d.notes.uv2a, d.own[0].town, d.own[1].cat, d.own[0].cat], [KEY, 'n1', 'Dresden', 'own', 'rw']); assert.deepEqual(d.favs, ['w23411134', 'uv2a', 'r5378217']);
    assert.deepEqual(await p.evaluate(() => { const s = JSON.parse(localStorage['rd3.settings']); return [s.vh, s.autoCheck]; }), [3.4, false]);
    assert.deepEqual(await p.evaluate(() => vault.importLegacy('v1')), { own: 1, notes: 2, marks: 0, favs: 2, apiKey: false, skipped: 0 });
    assert.equal((await st(p)).data.notes.w23411134, 'Schranke');
    for (const v of ['v1', 'v2']) { const n = await p.evaluate(([v, x]) => vault.importLegacy(v, x), [v, PIN]); assert.deepEqual([n.own, n.notes, n.marks, n.favs, n.apiKey], [0, 0, 0, 0, false]); }
    assert.equal(await snap(p, re), before); await restart(p); d = (await st(p)).data; assert.equal(d.own.length, 3);
    assert.deepEqual((await p.evaluate(() => vault.legacy())).done, { v1: true, v2: true });
    // v1 mit PIN
    await old.bringToFront(); await old.evaluate(() => setPin('777888')); const q = await tab(await fresh(ctx, await ctx.storageState()));
    assert.equal(await throws(q, '() => vault.importLegacy("v1","123456")'), 'Falsche PIN oder beschädigte Daten.');
    assert.equal((await q.evaluate(() => vault.importLegacy('v1', '777888'))).own, 1); await q.context().close();
  });

  await test('Export/Import', async ctx => {
    const p = await tab(ctx); await fill(p); const out = await p.evaluate(() => vault.exportData());
    assert.ok(!out.includes(KEY) && !/apiKey/i.test(out)); assert.equal(JSON.parse(out).v, 3);
    const c2 = await fresh(ctx), q = await tab(c2);
    assert.deepEqual(await q.evaluate(x => vault.importData(x), out), { own: 1, notes: 2, marks: 1, favs: 2, apiKey: false, skipped: 0 });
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
    assert.match(await throws(q, 'x => vault.importData(x)', '{"app":"rd-anfahrt","v":4}'), /neueren Version/);
    await q.evaluate(x => vault.importData(x), JSON.stringify({ app: 'rd-anfahrt', v: 3, marks: { n1: { lat: 0, lon: 0 }, n2: { lat: 51, lon: 13, x: 1 } } }));
    assert.deepEqual([(await st(q)).data.marks.n1, (await st(q)).data.marks.n2], [undefined, { lat: 51, lon: 13 }]);
    await c2.close();
  });

  await test('Face ID (PRF)', async ctx => {
    const p = await tab(ctx), cdp = await ctx.newCDPSession(p); await cdp.send('WebAuthn.enable');
    const add = prf => cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', ctap2Version: 'ctap2_1', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, hasPrf: prf, automaticPresenceSimulation: true } });
    let a = await add(false); await fill(p);
    assert.equal(await p.evaluate(() => vault.enableBio()), false); assert.equal((await st(p)).error, 'pin');
    await p.evaluate(x => vault.setPin(x), PIN); assert.equal(await p.evaluate(() => vault.enableBio()), false); assert.deepEqual([(await st(p)).error, (await st(p)).mode], ['unsupported', 'pin']);
    await cdp.send('WebAuthn.removeVirtualAuthenticator', a); a = await add(true); assert.equal(await p.evaluate(() => vault.bioAvailable()), true);
    assert.equal(await p.evaluate(() => vault.enableBio()), true, (await st(p)).error); assert.equal((await st(p)).mode, 'pin+bio');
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
  await c.route('**/v3/_leer.html', r => r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>t</title>' })); return c;
}
