// Ende-zu-Ende: iPhone 13, 390×844, simuliertes GPS in Radebeul.
// node v4/tests/e2e.test.js [abschnitt …]     Server auf :8765 (Repo-Wurzel) oder BASE=…
// Gesucht wird nach sichtbarem Text, Rollen und aria-Namen, nicht nach internen Klassen.
// Claude und Autobahn sind immer vorgetäuscht; jede andere fremde Anfrage ist ein Fehler.
const { chromium, devices } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const BASE = process.env.BASE || 'http://localhost:8765';
const APP = BASE + '/v4/';
const SHOTS = process.env.SHOTS || '/tmp/claude-0/s/720919250798/scratchpad/tests';
const GPS = { latitude: 51.10443, longitude: 13.64281, accuracy: 12 };
const KEY = 'sk-ant-test-E2EGEHEIM', PIN = '246813';
const OWN = 'Zzgeheimhof', NOTE = 'Torcode 90817';
/** Genauer Standort (mehr als 2 Nachkommastellen) und private Zeichenfolgen dürfen nirgends hinaus */
const PRECISE = /51\.104\d|13\.642\d/;
const only = process.argv.slice(2);

let browser;
const leaks = [];                       // Datenschutz-Wächter über alle Abschnitte

// ---------- Gerüst ----------
async function session({ welcome = true, gps = true, sw = false, scheme = 'dark', ctxOpts = {}, init } = {}) {
  const ctx = await browser.newContext({
    ...devices['iPhone 13'], viewport: { width: 390, height: 844 }, locale: 'de-DE', colorScheme: scheme,
    serviceWorkers: sw ? 'allow' : 'block', acceptDownloads: true,
    ...(gps ? { geolocation: GPS, permissions: ['geolocation'] } : {}), ...ctxOpts,
  });
  ctx.setDefaultTimeout(5000);
  const s = { ctx, errors: [], navs: [], opened: [], api: [], secrets: [KEY, OWN, NOTE], mock: null, offline: false };
  await ctx.route(u => new URL(u).origin !== new URL(BASE).origin && !/^(data|blob):/.test(u.href || u), async route => {
    const r = route.request(), u = new URL(r.url()), body = r.postData() || '';
    s.api.push({ url: r.url(), host: u.host, body, headers: r.headers() });
    if (u.host === 'verkehr.autobahn.de') return route.fulfill({ json: s.mock?.autobahn?.(u) ?? { roadworks: [], closure: [], warning: [] } });
    if (u.host === 'api.anthropic.com') {
      if (s.mock?.claude) return route.fulfill(s.mock.claude(JSON.parse(body || '{}')));
      leaks.push(`${s.name}: Claude-Anfrage ohne Vortäuschung`); return route.abort();
    }
    leaks.push(`${s.name}: fremder Host ${u.host}`); return route.abort();
  });
  ctx.on('request', r => {
    const u = new URL(r.url()), text = decodeURIComponent(u.pathname + u.search) + ' ' + (r.postData() || '');
    if (!/^https?:/.test(u.protocol)) return;
    const own = u.origin === new URL(BASE).origin;
    if (PRECISE.test(text)) leaks.push(`${s.name}: genaue Position in Anfrage an ${u.host}${u.pathname}`);
    for (const w of s.secrets) if (text.includes(w) && !(w === KEY && u.host === 'api.anthropic.com' && !(r.postData() || '').includes(KEY) && !u.href.includes(KEY)))
      leaks.push(`${s.name}: „${w}“ in Anfrage an ${own ? 'eigene Origin' : u.host}${u.pathname}`);
  });
  await ctx.addInitScript(({ welcome }) => {
    window.__opened = []; window.open = u => { window.__opened.push(String(u)); return null; };
    if (welcome && location.pathname.startsWith('/v4/')) localStorage.setItem('rd4.welcome', 'true');
  }, { welcome });
  if (init) await ctx.addInitScript(init);
  s.page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(s.page);
  await cdp.send('Page.enable');
  cdp.on('Page.frameRequestedNavigation', e => { if (!/^https?:/.test(e.url)) s.navs.push(e.url); });
  s.cdp = cdp;
  s.page.on('pageerror', e => s.errors.push('pageerror: ' + e.message));
  s.page.on('console', m => {
    const t = m.text();
    if (PRECISE.test(t) || t.includes(KEY)) leaks.push(`${s.name}: private Daten im Konsolenlog: ${t.slice(0, 120)}`);
    if (m.type() !== 'error' || /comgooglemaps|claude:\/\/|scheme does not have a registered handler/.test(t)) return;
    if (s.offline && /Failed to load resource|ERR_INTERNET_DISCONNECTED|Failed to fetch/.test(t)) return;
    s.errors.push(t + (m.location().url ? ' @ ' + m.location().url.replace(BASE, '') : ''));
  });
  return s;
}

/** Module der laufenden App (gleiche Instanz wie die Oberfläche) */
const M = (page, fn, arg) => page.evaluate(`(async (arg) => {
  const [{ catalog }, { vault }, state, shell] = await Promise.all(['data/catalog.js','data/vault.js','core/state.js','ui/shell.js'].map(p => import('/v4/js/' + p)));
  return (${fn})({ catalog, vault, state, shell }, arg);
})(${JSON.stringify(arg ?? null)})`);
const until = async (fn, what, ms = 8000) => {
  const end = Date.now() + ms; let last;
  for (;;) {
    try { const v = await fn(); if (v) return v; } catch (e) { last = e; }
    if (Date.now() > end) throw new Error('Zeitüberschreitung: ' + what + (last ? ' (' + last.message.split('\n')[0] + ')' : ''));
    await new Promise(r => setTimeout(r, 100));
  }
};
async function start(s, path = '') {
  await s.page.goto(APP + path);
  await until(() => M(s.page, ({ catalog, vault }) => catalog.points?.length > 100 && vault.status !== 'init'), 'Katalog und Tresor geladen', 12000);
}
const vis = loc => loc.filter({ visible: true }).first();
const button = (page, name) => vis(page.getByRole('button', { name }).or(page.getByRole('link', { name })).or(page.getByRole('radio', { name })).or(page.getByRole('tab', { name })));
/** Namen dürfen weiche Trennstellen enthalten */
const rx = name => new RegExp([...name].map(c => c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\u00ad?'));
const see = (page, re, ms = 6000) => until(async () => re.test(await text(page)), `Text ${re} sichtbar`, ms);
const hit = (page, name) => vis(page.getByRole('button', { name: rx(name) }).or(page.getByRole('link', { name: rx(name) }))).click();
const tap = (page, name) => button(page, name).click();
const go = (page, name, params) => M(page, ({ shell }, a) => { shell.go(a.name, a.params); }, { name, params: params || {} });
const search = page => vis(page.getByRole('searchbox').or(page.getByRole('textbox', { name: /such/i })));
const text = async page => (await page.locator('body').innerText()).replace(/\u00ad/g, '');
const shot = (s, n) => s.page.screenshot({ path: `${SHOTS}/${n}.png` }).catch(() => {});
const navButton = page => vis(page.getByRole('button', { name: /^\s*Navigieren\s*$/ }));
/** Der große Wegweiser auf der Startseite (aria-Name „Navigieren: Ziel, Zufahrt, ca. N Minuten“) */
const sign = page => vis(page.getByRole('button', { name: /^Navigieren: / }));
const dest = url => { const m = /(?:daddr|destination)=([\d.]+)(?:,|%2C)([\d.]+)/.exec(url); return m && { lat: +m[1], lon: +m[2] }; };
const close = (a, b, m = 0.02) => Math.hypot((a.lat - b.lat) * 111, (a.lon - b.lon) * 70) < m;
async function navigated(s, act) {
  const n = s.navs.length; await act();
  return until(() => s.navs.slice(n).find(u => /^comgooglemaps:/.test(u)), 'Sprung zu Google Maps (comgooglemaps://)', 4000);
}
/** Finger lange halten (Langdruck auf der Karte) */
async function press(s, x, y, ms = 750) {
  await s.cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  await s.page.waitForTimeout(ms);
  await s.cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}
async function pinch(s, x, y, from = 30, to = 130) {
  const pts = d => [{ x: x - d, y, id: 1 }, { x: x + d, y, id: 2 }];
  await s.cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pts(from) });
  for (let i = 1; i <= 8; i++) await s.cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pts(from + (to - from) * i / 8) });
  await s.cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}
/** Alles, was lesbar auf dem Gerät liegt */
const disk = page => page.evaluate(async () => {
  let out = JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }) + JSON.stringify(history.state) + location.href;
  for (const { name } of await indexedDB.databases()) {
    const db = await new Promise(ok => { const r = indexedDB.open(name); r.onsuccess = () => ok(r.result); });
    for (const st of db.objectStoreNames) {
      const all = await new Promise(ok => { const r = db.transaction(st).objectStore(st).getAll(); r.onsuccess = () => ok(r.result); });
      out += JSON.stringify(all, (k, v) => v instanceof Uint8Array || v instanceof ArrayBuffer ? new TextDecoder('latin1').decode(v) : v);
    }
    db.close();
  }
  for (const n of await caches.keys()) for (const r of await (await caches.open(n)).keys()) out += r.url;
  return out;
});
/** Namen und Tippflächen aller sichtbaren Bedienelemente, dazu Textkontrast */
const audit = page => page.evaluate(() => {
  const bad = [], seen = new Set();
  const visible = e => { const r = e.getBoundingClientRect(), c = getComputedStyle(e); return r.width > 1 && r.height > 1 && c.visibility !== 'hidden' && !e.closest('[hidden],[inert],.maplibregl-map') && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth; };
  const label = e => (e.getAttribute('aria-label') || e.getAttribute('aria-labelledby') && document.getElementById(e.getAttribute('aria-labelledby'))?.textContent || e.labels?.[0]?.textContent || e.innerText || e.getAttribute('title') || e.getAttribute('placeholder') || e.querySelector('img[alt]')?.alt || '').trim();
  for (const e of document.querySelectorAll('button, a[href], input:not([type=hidden]), select, textarea, [role=button], summary')) {
    if (!visible(e) || e.matches('.map-credit')) continue;
    let r = e.getBoundingClientRect();
    if (e.matches('input[type=checkbox],input[type=radio],input[type=file]') && e.closest('label')) r = e.closest('label').getBoundingClientRect();
    const n = label(e), id = n || e.outerHTML.slice(0, 80);
    if (!n) bad.push('ohne Namen: ' + id);
    const hits = (dx, dy) => e.contains(document.elementFromPoint(r.x + r.width / 2 + dx, r.y + r.height / 2 + dy));
    const span = (x, y) => { let n = 1; for (const d of [-1, 1]) for (let i = 1; i < 44 && hits(x * d * i, y * d * i); i++) n++; return n; };
    const wide = r.width >= 44 || span(1, 0) >= 44, high = r.height >= 44 || span(0, 1) >= 44;
    if (!wide || !high) bad.push(`Tippfläche ${Math.round(r.width)}×${Math.round(r.height)}: „${id.slice(0, 40)}“`);
  }
  const rgb = s => { const c = document.createElement('canvas').getContext('2d'); c.canvas.width = c.canvas.height = 1; c.fillStyle = s; c.fillRect(0, 0, 1, 1); const d = c.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const lum = ([r, g, b]) => [r, g, b].map(v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((a, v, i) => a + v * [.2126, .7152, .0722][i], 0);
  const ground = e => { for (; e; e = e.parentElement) { const c = rgb(getComputedStyle(e).backgroundColor); if (c[3] > .9) return c; } return rgb(getComputedStyle(document.body).backgroundColor); };
  for (const e of document.querySelectorAll('#app *, dialog *')) {
    const own = [...e.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent.trim()).join('');
    if (e instanceof SVGElement || own.length < 2 || !visible(e) || e.closest('button:disabled') || seen.size > 150) continue;
    const c = getComputedStyle(e), a = lum(rgb(c.color)), b = lum(ground(e)), k = (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
    const big = parseFloat(c.fontSize) >= 24 || parseFloat(c.fontSize) >= 18.6 && +c.fontWeight >= 700;
    const key = c.color + ground(e); if (k < (big ? 3 : 4.5) && !seen.has(key)) { seen.add(key); bad.push(`Kontrast ${k.toFixed(1)}: „${own.slice(0, 30)}“`); }
  }
  return bad;
});
/** Erste Klinik mit Plan und mindestens n Zufahrten */
async function clinic(page, n = 0) {
  return page.evaluate(async n => {
    const { catalog } = await import('/v4/js/data/catalog.js');
    for (const p of catalog.points) if (p.plan) { const plan = await catalog.plan(p.id); if (plan && (plan.routes || []).length >= n) return { id: p.id, name: p.name, lat: p.lat, lon: p.lon, plan }; }
  }, n);
}
const endSearch = async page => { await search(page).fill(''); await tap(page, /Suche beenden/); };
const full = async page => { await M(page, ({ shell }) => shell.sheet.snap('full', { instant: true })); await page.waitForTimeout(200); };
const addOwn = page => M(page, ({ vault }, a) => vault.change(d => {
  d.own.push({ id: 'ue2e1', name: a.OWN, cat: 'pfl', lat: 51.11317, lon: 13.66243, addr: 'Privatweg 7', town: 'Radebeul' }); d.notes.ue2e1 = a.NOTE; d.favs.push('ue2e1');
}), { OWN, NOTE });

// ---------- Abschnitte ----------
const sections = [];
const section = (name, title, fn, opt) => sections.push({ name, title, fn, opt });

section('erststart', 'Erststart → Standort → nächste Notaufnahme mit Fahrzeit', async (s, p) => {
  await p.goto(APP);
  await see(p, /richtigen Zufahrt/i, 10000);
  assert.ok(!/PIN (festlegen|setzen)/.test(await text(p)), 'Erststart verlangt eine PIN');
  await shot(s, 'erststart');
  await tap(p, /Standort erlauben/);
  await sign(p).waitFor({ timeout: 20000 });
  await until(async () => /ca\. \d+ Minuten/.test(await sign(p).getAttribute('aria-label')), 'Fahrzeit „ca. N Minuten“ statt Luftlinie', 15000);
  const t = await sign(p).innerText();
  assert.match(t, /Radebeul/i, 'nicht die nächste Notaufnahme: ' + t);
  assert.match(t, /ca\./, 'Fahrzeit ohne „ca.“: ' + t);
  assert.ok((await sign(p).boundingBox()).height >= 60, 'Wegweiser zu niedrig');
  const b = await sign(p).boundingBox(); assert.ok(b.y + b.height <= 844, 'Wegweiser nicht im ersten Bild');
  await shot(s, 'start-dunkel');
  await p.reload(); await sign(p).waitFor({ timeout: 20000 });
  assert.equal(await p.getByText(/richtigen Zufahrt/i).filter({ visible: true }).count(), 0, 'Erststart erscheint erneut');
}, { welcome: false });

section('ohnegps', 'Standort abgelehnt blockiert nichts, Startpunkt wählbar und aufhebbar', async (s, p) => {
  await start(s);
  await see(p, /Standort fehlt|Standort ist gesperrt|Kein Standort|Standort wird gesucht/, 10000);
  await search(p).fill('Radebeul'); await see(p, /Elbland/);
  await endSearch(p);
  await go(p, 'detail', { id: 'w478312798' });
  await navButton(p).waitFor(); await full(p);
  await button(p, /Von hier starten/).click();
  await until(() => M(p, ({ state }) => !!state.state.ref), 'Startpunkt gesetzt');
  await go(p, 'home');
  await see(p, /Start:/);
  await tap(p, /Startpunkt entfernen/);
  await until(() => M(p, ({ state }) => !state.state.ref), 'Startpunkt aufgehoben');
}, { gps: false });

section('navigieren', 'ein Tipp navigiert mit richtigem Ziel; Weblink nur ohne App', async (s, p) => {
  await start(s); await sign(p).waitFor({ timeout: 20000 });
  const url = await navigated(s, () => sign(p).click());
  const t = await M(p, ({ catalog }) => catalog.target('w478312798'));
  assert.ok(dest(url) && close(dest(url), t), `Ziel falsch: ${url} statt ${t.lat},${t.lon}`);
  // Safari blockt ein spät geöffnetes Fenster: der Weblink kommt nicht von selbst, sondern als Hinweis mit eigenem Tipp
  await button(p, /Im Browser öffnen/).waitFor({ timeout: 4000 });
  assert.deepEqual(await p.evaluate(() => window.__opened), [], 'Weblink öffnet sich ohne eigenen Tipp');
  await button(p, /Im Browser öffnen/).click();
  await until(() => p.evaluate(() => window.__opened.length === 1), 'Weblink nach Tipp', 3000);
  assert.match(await p.evaluate(() => window.__opened[0]), /^https:\/\/www\.google\.com\/maps\/dir/);
  await p.evaluate(() => { window.__opened = []; });
  await p.waitForTimeout(500);
  await navigated(s, () => sign(p).click());
  await p.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
  await p.evaluate(() => { Object.defineProperty(document, 'hidden', { value: false, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
  await p.waitForTimeout(1600);
  assert.deepEqual(await p.evaluate(() => window.__opened), [], 'nach Rückkehr aus Maps folgt ein zweiter Sprung');
  assert.equal(await button(p, /Im Browser öffnen/).count(), 0, 'nach Rückkehr aus Maps erscheint der Weblink-Hinweis');
});

section('suche', 'Uniklinik, Rettungspunkt-Nummer, Tippfehler, Umlaute, kein Treffer, Filter', async (s, p) => {
  await start(s);
  const q = async (input, want) => { await search(p).fill(input); await until(async () => want.test(await text(p)), `Suche „${input}“ zeigt ${want}`, 4000); };
  await q('Uniklinik', /Carl Gustav Carus|Universitätsklinikum/);
  await q('2046', /Zeughausweg/);
  await q('Universitätsklinkum', /Universitätsklinikum/);
  await q('Fridrichstadt', /Friedrichstadt/);
  await q('Görlitz', /Görlitz/);
  await q('goerlitz', /Görlitz/);
  await q('Elbland Radebeul', /Elblandklinikum Radebeul/);
  await q('qqzxqj', /kein|nichts/i);
  await endSearch(p); await full(p);
  await tap(p, /Pflegeheime/);
  assert.equal(await button(p, /Pflegeheime/).getAttribute('aria-pressed'), 'true');
  await p.reload(); await start(s);
  assert.equal(await button(p, /Pflegeheime/).getAttribute('aria-pressed'), 'true', 'Kategorienfilter nicht gespeichert');
});

section('ziel', 'Ziel öffnen: Fahrzeit, Route auf der Karte, weitere Eingänge, unbekannte Zufahrt', async (s, p) => {
  await start(s); await sign(p).waitFor({ timeout: 20000 });
  await M(p, ({ shell }) => { window.__routes = []; const f = shell.app.map.showRoute; shell.app.map.showRoute = (c, o) => { window.__routes.push(c?.length || 0); return f(c, o); }; });
  const c = await clinic(p, 2);
  assert.ok(c, 'keine Klinik mit mehreren Eingängen');
  await search(p).fill(c.name);
  await hit(p, c.name);
  await navButton(p).waitFor();
  await see(p, rx(c.name));
  await until(() => p.evaluate(() => window.__routes.some(n => n > 2)), 'Route auf der Karte (showRoute)', 15000);
  await until(async () => /ca\.\s*\d+(:\d+)?\s*(min|h)/.test(await text(p)), 'Fahrzeit „ca. … min“ oder „ca. … h“');
  const t = await text(p);
  assert.match(t, /\d+(,\d+)?\s*km/);
  for (const r of c.plan.routes.slice(0, 3)) assert.ok(t.includes(r.zna), 'Eingang fehlt: ' + r.zna);
  await shot(s, 'ziel-dunkel');
  let url = await navigated(s, () => navButton(p).click());
  assert.ok(close(dest(url), c.plan.routes[0]), 'Navigieren trifft nicht die erste Zufahrt');
  await p.waitForTimeout(1400); await full(p);
  url = await navigated(s, () => hit(p, 'Navigieren: ' + c.plan.routes[1].zna));
  assert.ok(close(dest(url), c.plan.routes[1], 0.005), 'zweiter Eingang navigiert falsch: ' + url);
  await go(p, 'detail', { id: 'ue2e-gibtsnicht' });
  await see(p, /gibt es nicht|nicht gefunden/i);
});

section('plan', 'Klinikplan öffnen, zoomen, markieren → Navigation führt zur Markierung', async (s, p) => {
  await start(s);
  const c = await clinic(p, 1);
  await go(p, 'detail', { id: c.id });
  await tap(p, /Klinikplan|Lageplan|Plan (öffnen|groß|ansehen)/i);
  const area = vis(p.getByRole('application', { name: /Luftbild/ })), img = area.locator('img');
  await area.waitFor();
  await until(() => img.evaluate(e => e.complete && e.naturalWidth > 0), 'Luftbild geladen');
  await p.waitForTimeout(400);
  const w0 = (await img.boundingBox()).width;
  await pinch(s, 195, 400);
  await until(async () => (await img.boundingBox()).width > w0 * 1.3, 'Pinch-Zoom vergrößert den Plan', 3000);
  await shot(s, 'plan');
  await tap(p, /^Markieren|Notaufnahme markieren/);
  await p.waitForTimeout(400);
  const a = await area.boundingBox(), y = a.y + a.height / 2;           // Luftbild unter dem Kreuz wegschieben
  await s.cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 195, y }] });
  for (let i = 1; i <= 8; i++) await s.cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 195 + i * 6, y: y + i * 6 }] });
  await s.cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await tap(p, /^Hier halten/);
  const m = await until(() => M(p, ({ vault }, id) => vault.data.marks[id], c.id), 'Markierung gespeichert');
  assert.ok(close(m, c, 1.5), 'Markierung liegt weit neben der Klinik');
  await p.goBack(); await navButton(p).waitFor();
  const url = await navigated(s, () => navButton(p).click());
  const t = await M(p, ({ catalog }, id) => catalog.target(id), c.id);
  assert.equal(t.mine, true); assert.ok(close(dest(url), t, 0.005), 'Navigation führt nicht zur Markierung: ' + url);
  await tap(p, /Klinikplan|Lageplan|Plan (öffnen|groß|ansehen)/i);
  await tap(p, /Markierung löschen/);
  await vis(p.getByRole('dialog')).getByRole('button', { name: /^Löschen/ }).click();
  await until(() => M(p, ({ vault }, id) => !vault.data.marks[id], c.id), 'Markierung gelöscht');
});

section('ort', 'eigener Ort per Langdruck anlegen, bearbeiten, löschen', async (s, p) => {
  await start(s); await sign(p).waitFor({ timeout: 20000 });
  await M(p, ({ shell }) => shell.sheet.snap('peek'));
  await p.waitForTimeout(1200);
  await press(s, 120, 220);
  const name = vis(p.getByRole('textbox', { name: /^Name/ }));
  await name.waitFor();
  await name.fill(OWN);
  const note = p.getByRole('textbox', { name: /Notiz/ }).filter({ visible: true });
  if (await note.count()) await note.first().fill(NOTE);
  await shot(s, 'ort-anlegen');
  await tap(p, /Ort speichern|^Speichern/);
  const o = await until(() => M(p, ({ vault }, n) => vault.data.own.find(o => o.name === n), OWN), 'Ort im Tresor');
  assert.ok(close(o, { lat: GPS.latitude, lon: GPS.longitude }, 30), 'Langdruck liefert unsinnige Koordinaten');
  await p.reload(); await start(s);
  await search(p).fill(OWN); await hit(p, OWN);
  await navButton(p).waitFor();
  const url = await navigated(s, () => navButton(p).click());
  assert.ok(close(dest(url), o, 0.005), 'Navigation zum eigenen Ort falsch: ' + url);
  await full(p); await tap(p, /^Bearbeiten/);
  await name.waitFor(); await name.fill(OWN + ' neu'); await tap(p, /Ort speichern|^Speichern/);
  await until(() => M(p, ({ vault }, id) => vault.data.own.find(o => o.id === id)?.name.endsWith(' neu'), o.id), 'Name geändert');
  await go(p, 'detail', { id: o.id }); await navButton(p).waitFor(); await full(p); await tap(p, /^Bearbeiten/);
  await full(p); await tap(p, /(Ort )?löschen/i);
  const dlg = p.getByRole('dialog').filter({ visible: true });
  await dlg.first().waitFor();                                       // Rückfrage ist Pflicht
  await dlg.first().getByRole('button', { name: /löschen/i }).click();
  await until(() => M(p, ({ vault }, id) => !vault.data.own.some(o => o.id === id), o.id), 'Ort gelöscht');
  assert.ok(!(await disk(p)).includes(OWN), 'Name des eigenen Orts liegt lesbar auf dem Gerät');
});

section('favorit', 'Favorit und Notiz überstehen einen Neustart, nichts liegt im Klartext', async (s, p) => {
  await start(s);
  await go(p, 'detail', { id: 'w478312798' });
  await tap(p, /Favorit|merken/i);
  await until(() => M(p, ({ vault }) => vault.data.favs.includes('w478312798')), 'Favorit gespeichert');
  await full(p); await tap(p, /Notiz hinzufügen/);
  const dlg = vis(p.getByRole('dialog'));
  await dlg.locator('textarea').fill(NOTE); await dlg.getByRole('button', { name: /^Speichern/ }).click();
  await until(() => M(p, ({ vault }, n) => vault.data.notes.w478312798 === n, NOTE), 'Notiz gespeichert');
  await p.reload(); await start(s);
  await see(p, /Favoriten/); await see(p, /Elblandklinikum Radebeul/);
  await go(p, 'detail', { id: 'w478312798' });
  await until(async () => (await text(p)).includes(NOTE), 'Notiz nach Neustart sichtbar');
  assert.ok(!(await disk(p)).includes(NOTE), 'Notiz liegt lesbar auf dem Gerät');
});

section('pin', 'PIN setzen, sperren, neu laden, falsche PIN, entsperren', async (s, p) => {
  await start(s); await addOwn(p);
  await M(p, ({ vault }, k) => vault.change(d => { d.apiKey = k; }), KEY);
  await go(p, 'settings');
  await tap(p, /PIN (festlegen|setzen|einrichten|aktivieren)|Mit PIN schützen/i);
  const fields = () => p.locator('input[type=password], input[inputmode=numeric]').filter({ visible: true });
  const fill = async pin => { await fields().first().waitFor(); for (let i = 0; i < await fields().count(); i++) await fields().nth(i).fill(pin); };
  await fill(PIN);
  await tap(p, /PIN speichern/);
  await until(() => M(p, ({ vault }) => vault.mode.startsWith('pin')), 'PIN aktiv');
  await tap(p, /(Jetzt )?sperren/i);
  await until(() => M(p, ({ vault }) => vault.status === 'locked'), 'gesperrt');
  const gone = async () => { const t = await text(p) + (await p.locator('input,textarea').evaluateAll(a => a.map(e => e.value).join(' '))); for (const w of [OWN, NOTE, KEY]) assert.ok(!t.includes(w), 'nach Sperre noch sichtbar: ' + w); };
  await gone();
  await p.reload(); await start(s); await gone();
  await go(p, 'home'); await search(p).fill('Radebeul'); await see(p, /Elblandklinikum/); await endSearch(p);
  for (const w of [OWN, NOTE, KEY, PIN]) assert.ok(!(await disk(p)).includes(w), 'lesbar auf dem Gerät: ' + w);
  await go(p, 'settings'); await tap(p, /Entsperren/);
  const dlg = vis(p.getByRole('dialog')), unlock = () => dlg.getByRole('button', { name: /^Entsperren/ }).click();
  await fill('000000'); await unlock();
  await see(p, /Falsche PIN|PIN stimmt nicht/);
  await fill(PIN); await unlock();
  await until(() => M(p, ({ vault }, n) => vault.status === 'open' && vault.data.own.some(o => o.name === n), OWN), 'entsperrt, Daten da');
});

section('v2', 'Übernahme aus einem echten v2-Stand (mit PIN), v2 bleibt unverändert', async (s, p) => {
  await p.goto(BASE + '/v2/');
  await p.fill('#pinIn', PIN); await p.fill('#pinIn2', PIN); await p.click('#pinOk');
  await p.waitForSelector('#pinSheet', { state: 'hidden' });
  await p.click('#btnAdd'); await p.fill('#eName', OWN); await p.fill('#eCoord', '51.11317, 13.66243'); await p.fill('#eNote', NOTE); await p.click('#eSave');
  await p.fill('#search', 'Elblandklinikum Radebeul');
  await vis(p.getByRole('button', { name: /^Favorit für/ })).click();
  await p.waitForTimeout(400);
  const old = () => p.evaluate(() => JSON.stringify(Object.entries(localStorage).filter(([k]) => /^rd2?\./.test(k)).sort()));
  const before = await old(); assert.match(before, /rd2\.enc/);
  await p.evaluate(() => localStorage.removeItem('rd4.welcome'));
  await p.goto(APP);
  await tap(p, /Aus Version 2 übernehmen|Version 2/);
  const pin = vis(p.locator('input[type=password], input[inputmode=numeric]'));
  await pin.fill(PIN);
  await tap(p, /^Übernehmen/);
  await tap(p, /^Ohne PIN/);
  await until(() => M(p, ({ vault }, a) => vault.data.own.some(o => o.name === a.OWN) && Object.values(vault.data.notes).join().includes(a.NOTE) && vault.data.favs.some(f => f === 'w478312798'), { OWN, NOTE }), 'Orte, Notiz, Favorit übernommen', 15000);
  assert.equal(await old(), before, 'v2-Daten wurden verändert');
}, { welcome: false });

section('sicherung', 'Export ohne Key, Import ergänzt, Fremdtext bleibt Text', async (s, p) => {
  await start(s); await addOwn(p);
  await M(p, ({ vault }, k) => vault.change(d => { d.apiKey = k; }), KEY);
  await go(p, 'settings');
  const dl = p.waitForEvent('download', { timeout: 6000 });
  dl.catch(() => {});
  await tap(p, /^Exportieren/);
  await vis(p.getByRole('dialog')).getByRole('button', { name: /^Exportieren/ }).click();
  const json = fs.readFileSync(await (await dl).path(), 'utf8');
  assert.ok(json.includes(OWN) && !json.includes(KEY), 'Export falsch oder mit API-Key');
  await M(p, ({ vault }) => vault.change(d => { d.own = []; d.notes = {}; d.favs = []; }));
  const evil = JSON.parse(json); evil.own.push({ id: 'uevil', name: '<img src=x onerror=window.__xss=1>Böse', cat: 'own', lat: 51.1, lon: 13.65 });
  const file = `${SHOTS}/export.json`; fs.writeFileSync(file, JSON.stringify(evil));
  await p.locator('input[type=file]').first().setInputFiles(file);
  const ok = vis(p.getByRole('dialog').getByRole('button', { name: /Importieren|Übernehmen|OK|Weiter/i }));
  await p.waitForTimeout(500); if (await ok.isVisible().catch(() => false)) await ok.click();
  await until(() => M(p, ({ vault }, n) => vault.data.own.some(o => o.name === n) && vault.data.favs.includes('ue2e1'), OWN), 'Import ergänzt Ort und Favorit');
  await go(p, 'home'); await search(p).fill('Böse'); await see(p, /Böse/);
  assert.equal(await p.evaluate(() => window.__xss), undefined, 'importierter Text wird als HTML ausgeführt');
  fs.unlinkSync(file);
});

const URLQ = 'https://www.radebeul.de/baustellen';
const answer = (model, ergebnis, meldungen) => ({
  json: { model, stop_reason: 'end_turn', usage: { input_tokens: 4000, output_tokens: 200, server_tool_use: { web_search_requests: 1, web_fetch_requests: 1 } }, content: [
    { type: 'server_tool_use', id: 's1', name: 'web_search', input: { query: 'Baustellen Radebeul' } },
    { type: 'web_search_tool_result', tool_use_id: 's1', content: [{ type: 'web_search_result', url: URLQ, title: 'Radebeul' }] },
    { type: 'server_tool_use', id: 'f1', name: 'web_fetch', input: { url: URLQ } },
    { type: 'web_fetch_tool_result', tool_use_id: 'f1', content: { type: 'web_fetch_result', url: URLQ } },
    { type: 'text', text: JSON.stringify({ ergebnis, meldungen }) },
  ] },
});
const checkButton = p => button(p, /Baustellen(-Check| prüfen)|Strecke prüfen|Jetzt prüfen|(Erneut|Neu) prüfen|^Prüfen/i);
const LOCKED = [{ ort: 'Radebeul', strasse: 'Meißner Straße', art: 'Vollsperrung <b>x</b>', zeitraum: 'heute', auf_strecke: true, gesperrt: true, quelle: URLQ }];

section('check', 'Baustellen-Check: ohne Key unvollständig, mit Key vorgetäuscht, ~1 km gerundet, kein Verlauf im Klartext', async (s, p) => {
  await start(s); await addOwn(p); await sign(p).waitFor({ timeout: 20000 });
  await go(p, 'detail', { id: 'ue2e1' });
  await checkButton(p).click();
  await see(p, /unvollständig/i, 10000);
  if (!/unvollständig/i.test(await text(p))) s.errors.push('ABNAHME 25: Ergebnis ohne API-Key heißt nicht „unvollständig“ (Titel: „Amtlich nichts gemeldet/Amtliche Hinweise“)');
  await button(p, /In Claude fragen/).waitFor();
  assert.equal(s.api.filter(a => a.host === 'api.anthropic.com').length, 0, 'ohne Key darf nichts an Claude gehen');
  await M(p, ({ vault }, k) => vault.change(d => { d.apiKey = k; }), KEY);
  let calls = 0;
  s.mock = { claude: body => { calls++; return answer(body.model, 'sperrung', LOCKED); } };
  await M(p, ({ vault }) => vault.change(d => { d.favs.push('w478312798'); }));
  await go(p, 'detail', { id: 'w478312798' });
  await M(p, ({ vault }) => vault.change(d => { d.own.push({ id: 'uref', name: 'Zzgeheimhof Start', cat: 'own', lat: 51.11317, lon: 13.66243 }); d.notes.w478312798 = 'Torcode 90817'; }));
  await checkButton(p).dblclick();
  await see(p, /Meißner Straße/, 10000);
  assert.equal(calls, 1, 'Doppeltipp startet mehrere bezahlte Prüfungen');
  await see(p, /Sperrung|gesperrt/i);
  await shot(s, 'check');
  const req = s.api.find(a => a.host === 'api.anthropic.com');
  assert.ok(!PRECISE.test(req.body) && !/51\.113\d|13\.662\d/.test(req.body), 'genaue Koordinaten im Anfragetext');
  for (const w of [OWN, NOTE, 'Privatweg', KEY]) assert.ok(!req.body.includes(w), 'privat im Anfragetext: ' + w);
  assert.equal(req.headers['x-api-key'], KEY);
  const tools = JSON.parse(req.body).tools || [];
  assert.ok((tools.find(t => t.name === 'web_search')?.max_uses ?? 99) <= 3 && (tools.find(t => t.name === 'web_fetch')?.max_uses ?? 99) <= 2, 'Kostenbremse fehlt');
  await p.reload(); await start(s); await go(p, 'detail', { id: 'w478312798' });
  await see(p, /Meißner Straße/);
  assert.equal(calls, 1, 'gleiche Strecke wird erneut bezahlt statt aus dem Speicher');
  const d = await disk(p);
  for (const w of [OWN, NOTE, KEY, '51.11317', 'ue2e1', 'Privatweg']) assert.ok(!d.includes(w), 'Check-Verlauf/Speicher verrät: ' + w);
  s.mock = { claude: () => ({ status: 401, json: { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key ' + KEY } } }) };
    await go(p, 'detail', { id: 'ue2e1' }); await checkButton(p).click();
  await see(p, /Schlüssel|Key/i, 10000);
  assert.ok(!(await text(p)).includes(KEY), 'API-Key im Fehlertext sichtbar');
  s.errors = s.errors.filter(e => !/status of 401/.test(e));
});

section('claude', '„In Claude fragen“: claude://, ohne genaue Position und private Namen', async (s, p) => {
  await s.ctx.grantPermissions(['geolocation', 'clipboard-read', 'clipboard-write'], { origin: BASE });
  await start(s); await addOwn(p); await sign(p).waitFor({ timeout: 20000 });
  await go(p, 'detail', { id: 'ue2e1' });
  const ask = button(p, /In Claude fragen/);
  const n = s.navs.length;
  await ask.click();
  const yes = vis(p.getByRole('dialog').getByRole('button', { name: /Claude|Öffnen|Weiter|OK/i }));
  await p.waitForTimeout(500); if (await yes.isVisible().catch(() => false)) await yes.click();
  const url = await until(() => s.navs.slice(n).find(u => u.startsWith('claude:')), 'Sprung mit claude://', 4000);
  const all = decodeURIComponent(url) + await p.evaluate(() => navigator.clipboard.readText());
  assert.ok(all.length > 60, 'Frage fehlt in Zwischenablage/Link');
  assert.ok(!PRECISE.test(all) && !/51\.113\d|13\.662\d/.test(all), 'genaue Koordinaten in der Frage');
  for (const w of [OWN, NOTE, 'Privatweg', KEY]) assert.ok(!all.includes(w), 'privat in der Frage: ' + w);
  assert.ok(!(await p.evaluate(() => window.__opened)).some(u => /claude\.ai/.test(u)), 'claude.ai-Weblink geöffnet');
});

section('offline', 'nach erstem Laden im Flugmodus kalt startbar', async (s, p) => {
  await start(s);
  const status = () => p.evaluate(async () => (await import('/v4/js/core/offline.js')).offline.status());
  await until(async () => (await status()).state !== 'idle' && await p.evaluate(async () => !!(await navigator.serviceWorker.getRegistration('/v4/'))?.active), 'Service Worker aktiv', 20000);
  if (!(await status()).ready) await tap(p, /^Laden$/);             // das große Paket lädt erst nach Zustimmung
  await until(async () => (await status()).ready, 'Offline-Paket vollständig', 30000).catch(async e => { throw new Error(e.message + ' ' + JSON.stringify(await status())); });
  await p.waitForTimeout(1500);
  s.offline = true; await s.ctx.setOffline(true);
  const q = await s.ctx.newPage(); q.on('pageerror', e => s.errors.push(e.message));
  await q.goto(APP); await sign(q).waitFor({ timeout: 20000 });
  await until(async () => /ca\. \d+ Minuten/.test(await sign(q).getAttribute('aria-label')), 'offline keine Fahrzeit', 15000);
  await search(q).fill('Uniklinik'); await see(q, /Universitätsklinikum/);
  const c = await clinic(q); await go(q, 'detail', { id: c.id }); await navButton(q).waitFor();
  await until(() => q.evaluate(() => [...document.images].some(i => i.complete && i.naturalWidth > 200)), 'Klinikplan offline sichtbar');
  await shot({ page: q }, 'offline');
}, { sw: true });

section('zurueck', 'Zurück schließt die oberste Ansicht und verlässt die App nicht', async (s, p) => {
  await start(s);
  const c = await clinic(p);
  await search(p).fill(c.name); await hit(p, c.name);
  await navButton(p).waitFor();
  await tap(p, /Klinikplan|Lageplan|Plan (öffnen|groß|ansehen)/i);
  await vis(p.getByRole('application', { name: /Luftbild/ })).waitFor();
  await p.goBack(); await navButton(p).waitFor();
  await p.goBack(); await search(p).waitFor();
  assert.ok(p.url().startsWith(APP));
  await go(p, 'settings'); await see(p, /Einstellungen/);
  await tap(p, /Zurück/); await search(p).waitFor();
  await go(p, 'detail', { id: c.id }); await p.reload(); await start(s);
  if (await button(p, /Zurück/).isVisible()) { await tap(p, /Zurück/); await search(p).waitFor(); assert.ok(p.url().startsWith(APP), 'Zurück nach Neuladen verlässt die App'); }
});

const lum = p => p.evaluate(() => { const c = getComputedStyle(document.querySelector('#sheet')).backgroundColor; const g = document.createElement('canvas').getContext('2d'); g.fillStyle = c; g.fillRect(0, 0, 1, 1); const d = g.getImageData(0, 0, 1, 1).data; return (d[0] + d[1] + d[2]) / 765; });
section('farben', 'hell und dunkel folgen dem System und sind umschaltbar', async (s, p) => {
  await start(s); await sign(p).waitFor({ timeout: 20000 });
  assert.ok(await lum(p) < .35, 'dunkel ist nicht dunkel');
  await p.emulateMedia({ colorScheme: 'light' });
  await until(async () => await lum(p) > .7, 'folgt dem System auf hell', 3000);
  await p.waitForTimeout(800); await shot(s, 'start-hell');
  await go(p, 'settings'); await vis(p.getByText('Dunkel', { exact: true })).click();
  await until(async () => await lum(p) < .35, 'Umschalter auf dunkel', 3000);
  await p.reload(); await start(s);
  assert.ok(await lum(p) < .35, 'Wahl nicht gespeichert');
});

section('bewegung', 'reduzierte Bewegung: keine laufenden Übergänge', async (s, p) => {
  await p.emulateMedia({ reducedMotion: 'reduce' });
  await start(s); await sign(p).waitFor({ timeout: 20000 });
  await go(p, 'detail', { id: 'w478312798' });
  await p.waitForTimeout(60);
  const running = await p.evaluate(() => document.getAnimations().filter(a => a.playState === 'running' && a.effect.getComputedTiming().duration > 20).map(a => (a.effect.target?.className || '') + ' ' + (a.animationName || a.transitionProperty)));
  assert.deepEqual(running, []);
});

section('formate', 'Querformat und 1024 px: nichts ragt heraus, Sheet als Spalte', async (s, p) => {
  await start(s); await sign(p).waitFor({ timeout: 20000 });
  for (const [w, h] of [[844, 390], [1024, 768]]) {
    await p.setViewportSize({ width: w, height: h });
    for (const [name, params] of [['home'], ['detail', { id: 'w478312798' }]]) {
      await go(p, name, params); await p.waitForTimeout(700);
      await shot(s, `${name}-${w}`);
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${w}: Seite breiter als Fenster`);
      const b = await (name === 'home' ? sign(p) : navButton(p)).boundingBox();
      assert.ok(b && b.x >= 0 && b.x + b.width <= w && b.y >= 0 && b.y + b.height <= h + 1, `${name} ${w}×${h}: Hauptknopf nicht vollständig sichtbar ${JSON.stringify(b)}`);
      if (w >= 900) { const sh = await p.locator('#sheet').boundingBox(); assert.ok(sh.x <= 1 && sh.width >= 380 && sh.width <= 460 && sh.height >= h - 2, 'keine linke Spalte: ' + JSON.stringify(sh)); }
    }
  }
});

section('bedienung', 'Tippflächen ≥ 44 px, Namen für alle Knöpfe, Kontrast (Stichprobe), alle Ansichten hell und dunkel', async (s, p) => {
  await start(s); await addOwn(p); await sign(p).waitFor({ timeout: 20000 });
  const bad = [];
  for (const scheme of ['dark', 'light']) {
    await p.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
    for (const [name, params] of [['home'], ['detail', { id: 'w478312798' }], ['plan', { id: 'w478312798' }], ['place'], ['settings'], ['check', { id: 'w478312798' }], ['welcome']]) {
      await go(p, name, params); await p.waitForTimeout(500);
      if (name !== 'home') await M(p, ({ shell }) => shell.sheet.snap('full', { instant: true }));
      await p.waitForTimeout(200);
      await shot(s, `${name}-${scheme === 'dark' ? 'd' : 'h'}`);
      if (/konnte nicht geladen werden/.test(await text(p))) bad.push(`${name}: Ansicht fehlt`);
      else bad.push(...(await audit(p)).map(b => `${scheme} ${name}: ${b}`));
    }
  }
  assert.deepEqual([...new Set(bad)], []);
});

// ---------- Lauf ----------
(async () => {
  const run = sections.filter(x => !only.length || only.includes(x.name));
  if (!run.length) { console.error('Abschnitte: ' + sections.map(x => x.name).join(' ')); process.exit(2); }
  fs.mkdirSync(SHOTS, { recursive: true });
  browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const failed = [], t0 = Date.now();
  for (const { name, title, fn, opt } of run) {
    const t = Date.now(); let s, err, timer;
    try {
      s = await session(opt); s.name = name;
      await Promise.race([fn(s, s.page), new Promise((_, no) => { timer = setTimeout(() => no(new Error('Abschnitt dauert länger als 60 s')), 60000); })]);
    } catch (e) { err = e.message.split('\n').slice(0, 30).join('\n     '); if (s) await shot(s, 'FEHLER-' + name); }
    clearTimeout(timer);
    const logs = s ? [...new Set(s.errors)].slice(0, 6) : [];
    if (err || logs.length) failed.push(name);
    console.log(`${err || logs.length ? 'FAIL' : 'ok  '} ${name.padEnd(11)} ${title} (${((Date.now() - t) / 1000).toFixed(1)} s)`);
    if (err) console.log('     ' + err);
    for (const l of logs) console.log('     Konsole: ' + l.slice(0, 220));
    await s?.ctx.close().catch(() => {});
  }
  await browser.close();
  const l = [...new Set(leaks)];
  console.log(`${l.length ? 'FAIL' : 'ok  '} datenschutz Wächter über alle Abschnitte (fremde Hosts, genaue Position, private Namen)`);
  for (const x of l) console.log('     ' + x);
  console.log(`\n${run.length - failed.length}/${run.length} Abschnitte bestanden in ${((Date.now() - t0) / 1000).toFixed(0)} s${failed.length ? '; rot: ' + failed.join(' ') : ''}`);
  process.exit(failed.length || l.length ? 1 : 0);
})();
