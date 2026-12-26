// Baustellen-Check im echten Chromium mit simulierten Diensten: node v4/tests/check.test.js [Namensteil]
// (Server auf :8765 oder BASE=…). Es gibt keinen echten Aufruf an Claude oder die Autobahn GmbH.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const BASE = process.env.BASE || 'http://localhost:8765';
const KEY = 'sk-ant-test-GEHEIM123';
const START = { lat: 51.053217, lon: 13.704389 };
// Route nach Westen auf der A4, zuletzt über die B 173
const ROUTE = { km: 18.4, min: 17, refs: ['A 4', 'B 173'], limits: [], avoided: false, coords: [[51.053217, 13.704389], [51.06, 13.60], [51.06, 13.50], [51.05, 13.45], [51.04, 13.45]] };
const OWN = { name: 'Oma Gertrud Geheim', cat: 'sonst', lat: 51.041234, lon: 13.451234, addr: 'Geheimweg 7', town: 'Geheimstadt' };
const URL_OK = 'https://www.freiepresse.de/a1';

const today = new Date(), iso = d => new Date(Date.now() + d * 864e5).toLocaleDateString('sv');
const line = (...p) => ({ type: 'LineString', coordinates: p.map(([a, b]) => [b, a]) });
const work = (id, geometry, more = {}) => ({ identifier: id, title: 'A4 | ' + id, subtitle: 'Dresden -> Chemnitz', isBlocked: 'false', future: false, coordinate: { lat: 51.06, long: 13.55 }, description: ['Beginn: 01.12.26 um 09:00 Uhr'], geometry, ...more });
const WEST = line([51.0603, 13.56], [51.0603, 13.54]), EAST = line([51.0603, 13.54], [51.0603, 13.56]);
const sperre = (id, lines, more = {}) => ({ id, art: 'D', was: 'Vollsperrung', kl: 'B', str: 'B 173 Geheimgasse', ort: 'Wilsdruff', lage: '', grund: 'Bau', von: iso(-5), bis: iso(5), lines, ...more });
const AUF = [[51.049, 13.45], [51.045, 13.45]];

const usage = (s = 1, f = 1, more) => ({ input_tokens: 9000, output_tokens: 300, server_tool_use: { web_search_requests: s, web_fetch_requests: f }, ...more });
const found = [{ type: 'web_search_tool_result', content: [{ type: 'web_search_result', url: URL_OK }] }];
const reply = (result, more = {}) => ({ json: { model: 'claude-sonnet-5-6', stop_reason: 'end_turn', usage: usage(), content: [...found, { type: 'text', text: 'Ich suche.' }, { type: 'text', text: JSON.stringify(result) }], ...more } });
const FREI = reply({ ergebnis: 'frei', meldungen: [] });
const fail = (status, message, type = 'invalid_request_error') => ({ status, json: { type: 'error', error: { type, message } } });
const meldung = m => ({ ort: 'Wilsdruff', strasse: 'B 173', art: 'Baustelle', zeitraum: 'bis Januar', auf_strecke: true, quelle: URL_OK, ...m });

let browser, bad = 0, ran = 0;
/** Seite mit echten Modulen; nur Netz und Routenberechnung sind gestellt */
async function setup({ claude = [FREI], works = [], land = [], stand = iso(0), route = ROUTE, key = KEY, abFail = false } = {}) {
  const ctx = await browser.newContext(), p = await ctx.newPage(), sent = [], hosts = new Set();
  await p.route('**/*', r => {
    const u = new URL(r.request().url()); hosts.add(u.host);
    if (u.host === 'api.anthropic.com') {
      sent.push({ body: r.request().postData(), headers: r.request().headers() });
      const a = claude[Math.min(sent.length, claude.length) - 1];
      if (a === 'offline') return r.abort('internetdisconnected');
      return setTimeout(() => r.fulfill({ status: a.status || 200, json: a.json, headers: { 'access-control-allow-origin': '*' } }), a.delay || 0);
    }
    if (u.host === 'verkehr.autobahn.de') {
      const [, , , road, , svc] = u.pathname.split('/');
      return abFail && road === 'A17' ? r.abort() : r.fulfill({ json: { [svc]: road === 'A4' && svc === 'roadworks' ? works : [] }, headers: { 'access-control-allow-origin': '*' } });
    }
    if (u.pathname.endsWith('/sperrungen.json')) return land === null ? r.fulfill({ status: 404 }) : r.fulfill({ json: { stand, items: [sperre('weit weg', [[[50.5, 12.1], [50.51, 12.1]]]), ...land] } });
    if (u.host !== new URL(BASE).host) return r.abort();
    return r.continue();
  });
  const boot = async () => {
    await p.goto(BASE + '/v4/_leer.html');
    await p.evaluate(async ({ START, route, key }) => {
      const s = await import('/v4/js/core/state.js'), { vault } = await import('/v4/js/data/vault.js'), { catalog } = await import('/v4/js/data/catalog.js'), { router } = await import('/v4/js/route/router.js');
      await catalog.load(); await vault.open();
      if (key && !vault.data.apiKey) await vault.change(d => { d.apiKey = key; });
      Object.defineProperty(router, 'ready', { value: Promise.resolve(!!route) }); router.route = async () => route;
      s.set({ pos: { ...START } });
      Object.assign(window, { ...s, vault, catalog }, await import('/v4/js/check/check.js'));
      window.kh = catalog.points.find(x => x.cat === 'kh' && /Meißen/.test(x.town + x.name));
    }, { START, route, key });
  };
  await boot();
  const run = opt => p.evaluate(async o => { const rec = await check.run(kh, o); return { rec, level: check.level(rec), title: check.title(rec) }; }, opt);
  return { ctx, p, sent, hosts, run, boot };
}
async function test(name, opt, fn) {
  if (process.argv[2] && !name.includes(process.argv[2])) return;
  ran++; let t;
  try { t = await setup(opt); await fn(t); console.log('ok   ' + name); } catch (e) { bad++; console.log('FEHL ' + name + '\n     ' + String(e.stack || e).slice(0, 900)); }
  await t?.ctx.close();
}

(async () => {
  browser = await chromium.launch();
  await test('frei: vollständig, mit Quelle', {}, async ({ run, sent, hosts, p }) => {
    const { rec, level } = await run();
    assert.equal(level, 'frei', JSON.stringify(rec)); assert.equal(rec.exact, true); assert.equal(sent.length, 1);
    const b = JSON.parse(sent[0].body);
    assert.equal(b.model, 'claude-sonnet-5-6'); assert.equal(b.output_config.effort, 'low');
    assert.deepEqual(b.tools.map(t => [t.type, t.max_uses]), [['web_search_20260318', 3], ['web_fetch_20260318', 2]]);
    assert.ok(!b.tools[1].allowed_domains.includes('mdr.de') && b.tools[0].allowed_domains.includes('mdr.de'));
    assert.match(b.messages[0].content, /Straßen auf der Route: A 4, B 173/);
    assert.equal(sent[0].headers['x-api-key'], KEY);
    assert.deepEqual([...hosts].sort(), ['api.anthropic.com', new URL(BASE).host, 'verkehr.autobahn.de'].sort());
    assert.equal((await p.evaluate(() => check.usage())).n, 1);
  });

  await test('Datenschutz: eigener Ort bleibt privat', { claude: [FREI], land: [sperre('p', [AUF])], works: [work('W', WEST)] }, async ({ p, sent }) => {
    const out = await p.evaluate(async own => {
      const { newId } = await import('/v4/js/data/vault.js'); const id = newId();
      await vault.change(d => { d.own.push({ id, ...own }); d.notes[id] = 'Notiz Schlüsselkasten 4711'; });
      const pt = catalog.get(id) || { ...own, id, own: true };
      set({ settings: { ...state.settings } });
      const rec = await check.run(pt);
      return { own: pt.own, rec, q: check.question(pt), ls: JSON.stringify(localStorage), log: JSON.stringify(check.diagnosis()), id };
    }, OWN);
    assert.equal(out.own, true); assert.equal(out.rec.land.length, 1);
    for (const [wo, text] of [['Anfrage', sent.map(s => s.body).join()], ['Frage', out.q], ['localStorage', out.ls]]) {
      assert.doesNotMatch(text, /Gertrud|Geheim|Notiz|4711/, wo);
      assert.doesNotMatch(text, /51\.0412|13\.4512|51\.0532|13\.7043/, wo + ' genaue Lage');
    }
    for (const text of [sent[0].body, out.q]) for (const n of text.match(/\b(5[01]|1[2-5])\.\d+(?=[, ])/g)) assert.ok(n.split('.')[1].length <= 2, n);
    assert.ok(!out.ls.includes(out.id), 'Id im Verlauf'); assert.match(sent[0].body, /B 173: Vollsperrung/);
    assert.doesNotMatch(out.log, new RegExp(KEY));
  });

  await test('Start auf eigenem Ort: Verlauf bleibt im Arbeitsspeicher', {}, async ({ p, sent }) => {
    const ls = await p.evaluate(async own => {
      await vault.change(d => { d.own.push({ id: 'uabc', ...own }); }); set({ ref: { lat: own.lat, lon: own.lon, name: own.name } });
      await check.run(kh); return JSON.stringify(localStorage);
    }, OWN);
    assert.doesNotMatch(ls, /rd4\.checks[^}]*destId/); assert.doesNotMatch(sent[0].body, /Gertrud|Geheim|51\.0412/);
  });

  await test('Autobahn: nur gleiche Richtung und befahrene Autobahn', { works: [work('hin', WEST), work('gegen', EAST), work('quer', line([51.05, 13.55], [51.07, 13.55])), work('fern', line([50.9, 13.0], [50.9, 12.9])), work('später', WEST, { future: true, description: ['01.01.40 von 10:00 bis 12:00 Uhr'] })] }, async ({ run, p }) => {
    const { rec, level } = await run();
    assert.deepEqual(rec.autobahn.map(w => w.id), ['hin']); assert.equal(level, 'hinweise');
    assert.equal((await p.evaluate(() => check.works())).filter(w => w.src === 'autobahn').length, 4);
  });
  await test('Autobahn gesperrt schlägt „frei“', { works: [work('zu', WEST, { isBlocked: 'true' })] }, async ({ run }) => assert.equal((await run()).level, 'sperrung'));
  await test('Amtstexte lesbar', { works: [work('Uhyst - Oberlausitz', WEST, { subtitle: 'Dresden -> Görlitz', description: ['A4: Dresden -> Görlitz, zwischen 0.6 km hinter AK Chemnitz und 4.3 km vor AK Schkeuditzer Kreuz', 'Länge: 0.36 km | Maximale Durchfahrtsbreite: 3.25 m', 'A4-West, FBE zw. AS Ohorn bis AS Burkau, RiFa Görlitz', 'GST, BM'] })] }, async ({ run }) => {
    const [w] = (await run()).rec.autobahn;
    assert.deepEqual([w.title, w.sub], ['A4: Uhyst – Oberlausitz', 'Dresden → Görlitz']);
    assert.equal(w.text, 'zwischen 0,6 km hinter Autobahnkreuz Chemnitz und 4,3 km vor Schkeuditzer Kreuz · Länge: 0,36 km, Maximale Durchfahrtsbreite: 3,25 m · A4-West, Fahrbahnerneuerung zwischen Anschlussstelle Ohorn bis Anschlussstelle Burkau, Richtungsfahrbahn Görlitz · GST, BM');
  });
  await test('Durchfahrt zu schmal', { works: [work('eng', WEST, { description: ['Länge: 1 km | Maximale Durchfahrtsbreite: 2.5 m'] })] }, async ({ run }) => {
    const r = await run(); assert.equal(r.level, 'sperrung'); assert.equal(r.title, 'Fahrzeug passt nicht durch'); assert.equal(r.rec.autobahn[0].narrow, 2.5);
  });
  await test('Engstelle auf der Route', { route: { ...ROUTE, limits: [{ h: 2.8, w: 0, name: 'Brücke', lat: 51.05, lon: 13.45, bad: true }] } }, async ({ run }) => assert.equal((await run()).level, 'sperrung'));

  await test('Landesdaten: nur gültig und wirklich auf der Route', { land: [sperre('auf', [AUF]), sperre('quer', [[[51.045, 13.448], [51.045, 13.452]]]), sperre('vorbei', [AUF], { bis: iso(-1) }), sperre('kommt', [AUF], { von: iso(2) })] }, async ({ run }) => {
    const { rec, level } = await run(); assert.equal(rec.land.length, 1); assert.match(rec.land[0].id, /auf/); assert.equal(level, 'sperrung');
  });
  await test('Landesdaten veraltet: unvollständig, Rest läuft', { stand: iso(-4) }, async ({ run, sent }) => {
    const { rec, level } = await run(); assert.equal(level, 'partial'); assert.equal(sent.length, 1); assert.equal(rec.result.ergebnis, 'frei');
    assert.equal(rec.warnings.length, 1); assert.match(rec.warnings[0], /^Amtliche Sperrungen des Freistaats sind alt \(Stand \d\d\.\d\d\.\d{4}\)\. Die Route umfährt deshalb keine Sperrungen\.$/);
  });
  await test('Landesdaten fehlen', { land: null }, async ({ run }) => { const r = await run(); assert.equal(r.level, 'partial'); assert.equal(r.rec.warnings[0], 'Amtliche Sperrungen des Freistaats konnten nicht geladen werden.'); });
  await test('Autobahn teilweise nicht erreichbar', { abFail: true }, async ({ run }) => { const r = await run(); assert.equal(r.level, 'partial'); assert.equal(r.rec.warnings[0], 'Autobahn-Meldungen fehlen für A 17: Der Dienst hat nicht geantwortet.'); });
  // M11: Ohne Netz muss dastehen, dass Meldungen fehlen oder von wann sie sind
  await test('ohne Netz: Autobahn-Meldungen aus dem Speicher stehen mit Uhrzeit da', { key: '', works: [work('hin', WEST)] }, async ({ run, p }) => {
    await run(); await p.evaluate(() => set({ online: false }));
    const r = await run({ force: true });
    assert.equal(r.rec.autobahn.length, 1); assert.equal(r.title, 'Prüfung unvollständig');
    assert.match(r.rec.warnings.join('|'), /Kein Netz: Autobahn-Meldungen sind von \d\d:\d\d Uhr, neuere fehlen\./);
  });
  await test('ohne Netz: nichts geladen, beides steht im Ergebnis', { key: '', abFail: true, land: null }, async ({ run, p }) => {
    await p.evaluate(() => set({ online: false }));
    const r = await run(); assert.equal(r.title, 'Prüfung unvollständig');
    assert.deepEqual(r.rec.warnings.slice(0, 2), ['Kein Netz: Autobahn-Meldungen konnten nicht geladen werden.', 'Kein Netz: Amtliche Sperrungen des Freistaats konnten nicht geladen werden.']);
  });
  await test('Autobahn: Rampe neben der Gegenfahrbahn zählt nicht, doppelte Meldung steht einmal', {
    route: { ...ROUTE, coords: [[51.053217, 13.704389], [51.06, 13.60], [51.06, 13.50], [51.0605, 13.5008], [51.063, 13.5008], [51.05, 13.45]] },
    works: [work('gegen', line([51.0603, 13.48], [51.0603, 13.52])), work('a', WEST, { title: 'A4 | X - Y', description: ['Länge: 1 km | Maximale Durchfahrtsbreite: 5 m'] }), work('b', WEST, { title: 'A4 | X - Y', description: ['Länge: 1 km | Maximale Durchfahrtsbreite: 2.5 m'] })],
  }, async ({ run }) => {
    const { rec } = await run(); assert.deepEqual(rec.autobahn.map(w => [w.id, w.narrow]), [['b', 2.5]]);
  });
  await test('Umfahrene Sperrung steht nicht auf der Strecke', { land: [sperre('auf', [AUF]), sperre('durch', [[[51.06, 13.58], [51.06, 13.56]]])], route: { ...ROUTE, clear: ['auf', 'weit weg'] } }, async ({ run }) => {
    const { rec, title } = await run(); assert.deepEqual(rec.land.map(w => w.title), ['B 173 Geheimgasse, Wilsdruff']); assert.match(rec.land[0].id, /durch/); assert.equal(title, 'Straße auf der Strecke gesperrt');
  });
  await test('ohne Router: Luftlinie, gekennzeichnet', { route: null }, async ({ run, sent }) => {
    const r = await run(); assert.equal(r.level, 'partial'); assert.equal(r.rec.exact, false); assert.match(sent[0].body, /Luftlinie: ca\./); assert.match(r.rec.warnings[0], /Luftlinie/);
  });
  await test('ohne Key: Amtliches ja, Claude nein', { key: '', works: [work('hin', WEST)] }, async ({ run, sent, p }) => {
    const r = await run(); assert.equal(r.level, 'partial'); assert.equal(r.rec.autobahn.length, 1); assert.equal(sent.length, 0);
    await p.evaluate(k => vault.change(d => { d.apiKey = k; }), KEY);
    await run(); assert.equal(sent.length, 1, 'mit Key nachholen');
  });

  await test('Claude: Sperrung, Hinweis, fremder Link', { claude: [reply({ ergebnis: 'sperrung', meldungen: [meldung({ art: 'Vollsperrung' }), meldung({ quelle: 'javascript:alert(1)' }), meldung({ quelle: 'https://erfunden.de/x' })] })] }, async ({ run }) => {
    const r = await run(); assert.equal(r.level, 'sperrung'); assert.equal(r.title, 'Straße auf der Strecke gesperrt');
    assert.deepEqual(r.rec.result.meldungen.map(m => m.url), [URL_OK, '', '']); assert.match(r.rec.warnings.join(), /ohne bestätigten/);
  });
  await test('Claude: „frei“ ohne Suche oder Quelle zählt nicht', { claude: [reply({ ergebnis: 'frei', meldungen: [] }, { usage: usage(0, 0), content: [{ type: 'text', text: '{"ergebnis":"frei","meldungen":[]}' }] })] }, async ({ run }) => assert.equal((await run()).level, 'partial'));
  await test('pause_turn: eine Fortsetzung', { claude: [{ json: { ...FREI.json, stop_reason: 'pause_turn', container: { id: 'c1' }, content: found, usage: usage(3) } }, FREI] }, async ({ run, sent }) => {
    const r = await run(); assert.equal(r.level, 'frei'); assert.equal(sent.length, 2);
    const b = JSON.parse(sent[1].body); assert.deepEqual(b.messages[1], { role: 'assistant', content: found }); assert.equal(b.messages.length, 2); assert.equal(b.container, 'c1'); assert.equal(b.max_tokens, 1500);
    assert.equal(r.rec.cost.searches, 4);
  });
  await test('pause_turn: zweimal → Schluss', { claude: [{ json: { ...FREI.json, stop_reason: 'pause_turn', content: found, usage: usage(3) } }] }, async ({ run, sent }) => { const r = await run(); assert.equal(sent.length, 2); assert.equal(r.level, 'partial'); assert.match(r.rec.error, /angehalten/); });
  await test('pause_turn: 10-ct-Bremse', { claude: [{ json: { ...FREI.json, stop_reason: 'pause_turn', content: found, usage: usage(1, 1, { input_tokens: 40000 }) } }] }, async ({ run, sent }) => { const r = await run(); assert.equal(sent.length, 1); assert.match(r.rec.error, /angehalten/); });

  await test('400 gesperrte Domain: kostenloser Neuversuch, gemerkt', { claude: [fail(400, "The following domains are not accessible to our user agent: ['blick.de']."), FREI] }, async ({ run, sent, p }) => {
    const r = await run(); assert.equal(r.level, 'frei'); assert.equal(sent.length, 2);
    assert.ok(JSON.parse(sent[0].body).tools[1].allowed_domains.includes('blick.de')); assert.ok(!JSON.parse(sent[1].body).tools[1].allowed_domains.includes('blick.de'));
    assert.equal(await p.evaluate(() => localStorage['rd4.noFetch']), '["blick.de"]');
  });
  await test('400 festes Format abgelehnt: ohne weiter', { claude: [fail(400, 'output_config.format: not supported'), FREI] }, async ({ run, sent }) => { assert.equal((await run()).level, 'frei'); assert.equal(JSON.parse(sent[1].body).output_config.format, undefined); });
  for (const [status, msg, re] of [[401, 'invalid x-api-key ' + KEY, /Schlüssel ist ungültig/], [429, 'rate limit', /limit erreicht/], [400, 'Your credit balance is too low', /Guthaben/], [529, 'Overloaded', /überlastet/]])
    await test(`HTTP ${status}: ${msg.slice(0, 18)}`, { claude: [fail(status, msg)] }, async ({ run, sent, p }) => {
      const r = await run(); assert.equal(sent.length, 1); assert.equal(r.level, 'partial'); assert.match(r.rec.error, re);
      assert.ok(!(await p.evaluate(() => JSON.stringify([check.diagnosis(), localStorage]))).includes(KEY), 'Key sichtbar');
    });
  await test('abgeschnitten: nicht auswerten', { claude: [{ json: { ...FREI.json, stop_reason: 'max_tokens' } }] }, async ({ run, sent }) => {
    const r = await run(); assert.equal(r.rec.result, undefined); assert.match(r.rec.error, /abgeschnitten/); assert.equal(r.level, 'partial');
    await run(); assert.equal(sent.length, 1, 'bezahlt: nicht von selbst wiederholen'); await run({ force: true }); assert.equal(sent.length, 2);
  });
  await test('Verbindung bricht ab', { claude: ['offline'] }, async ({ run, sent }) => { const r = await run(); assert.match(r.rec.error, /Verbindung unterbrochen/); await run(); assert.equal(sent.length, 1); });
  await test('offline: Claude wird nicht gefragt', {}, async ({ run, sent, p }) => { await p.evaluate(() => set({ online: false })); const r = await run(); assert.match(r.rec.error, /Kein Netz/); assert.equal(sent.length, 0); assert.equal(r.level, 'partial'); });

  await test('Speicher: Doppeltipp, 3 h, unterwegs, erzwungen', { claude: [{ ...FREI, delay: 150 }] }, async ({ run, sent, p }) => {
    await p.evaluate(() => Promise.all([check.run(kh), check.run(kh), check.run(kh, { force: true })])); assert.equal(sent.length, 1);
    await run(); assert.equal(sent.length, 1);
    await p.evaluate(() => set({ pos: { lat: 51.0601, lon: 13.55 } })); assert.equal((await run()).level, 'frei'); assert.equal(sent.length, 1, 'auf der Route');
    await p.evaluate(() => set({ pos: { lat: 51.2, lon: 13.55 } })); assert.equal(await p.evaluate(() => check.get(kh)), null);
    await p.evaluate(s => set({ pos: s }), START); await run({ force: true }); assert.equal(sent.length, 2);
  });
  await test('App während der Prüfung geschlossen', { claude: [{ ...FREI, delay: 3000 }] }, async ({ p, sent, boot }) => {
    await p.evaluate(() => { check.run(kh); }); await p.waitForFunction(() => check.get(kh).landStand); await new Promise(r => setTimeout(r, 200));
    // Beim echten Beenden läuft kein Code mehr: Stand von vor dem Neuladen wiederherstellen
    const ls = await p.evaluate(() => localStorage['rd4.checks']); await boot(); await p.evaluate(v => { localStorage['rd4.checks'] = v; }, ls);
    await boot(); const r = await p.evaluate(() => check.latest());
    assert.equal(r.rec.state, 'error'); assert.match(r.rec.error, /geschlossen/); assert.equal(sent.length, 1);
  });
  await test('Sperren vergisst private Verläufe', {}, async ({ p }) => {
    const r = await p.evaluate(async own => {
      await vault.change(d => { d.own.push({ id: 'uabc', ...own }); }); const pt = { ...own, id: 'uabc', own: true };
      await check.run(pt); const vor = !!check.get(pt); await vault.setPin('123456'); await vault.lock(); await new Promise(r => setTimeout(r, 50)); return [vor, check.get(pt)];
    }, OWN);
    assert.deepEqual(r, [true, null]);
  });
  await test('In Claude fragen: claude://, vorher kopiert', {}, async ({ p, ctx, sent }) => {
    await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
    const nav = []; p.on('request', r => nav.push(r.url()));
    const cdp = await ctx.newCDPSession(p); await cdp.send('Page.enable'); cdp.on('Page.frameRequestedNavigation', e => nav.push(e.url));
    const r = await p.evaluate(async () => { await check.prepare(kh); const o = await check.openInClaude(kh); return { o, q: check.question(kh), clip: await navigator.clipboard.readText() }; });
    assert.equal(r.o.copied, true); assert.equal(r.clip, r.q); assert.match(r.q, /B 173/);
    assert.ok(nav.some(u => u.startsWith('claude://claude.ai/new?q=')), nav.join()); assert.ok(!nav.some(u => u.startsWith('https://claude.ai'))); assert.equal(sent.length, 0);
  });
  await browser.close();
  console.log(`${ran - bad} von ${ran} bestanden`); process.exit(bad ? 1 : 0);
})();
