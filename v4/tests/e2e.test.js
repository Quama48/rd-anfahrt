// Ende-zu-Ende: iPhone 13, 390×844, simuliertes GPS in Radebeul.
// node v4/tests/e2e.test.js [abschnitt …]     Server auf :8765 (Repo-Wurzel) oder BASE=…
// Gesucht wird nach sichtbarem Text, Rollen und aria-Namen, nicht nach internen Klassen.
// Claude und Autobahn sind immer vorgetäuscht; jede andere fremde Anfrage ist ein Fehler.
const { chromium, devices } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const BASE = process.env.BASE || 'http://localhost:8765';
const APP = BASE + '/v4/';
const SHOTS = process.env.SHOTS || '/tmp/claude-0/s/720919250798/scratchpad/tests';
const GPS = { latitude: 51.10443, longitude: 13.64281, accuracy: 12 };
const KEY = 'sk-ant-test-E2EGEHEIM', PIN = '246813';
const OWN = 'Zzgeheimhof', NOTE = 'Torcode 90817';
/** Genauer Standort (mehr als 2 Nachkommastellen) und private Zeichenfolgen dürfen nirgends hinaus */
const PRECISE = /51\.104\d|13\.642\d/;
/** Der gewählte Bedarf (sagt etwas über den Patienten) darf in keiner Anfrage stehen */
const NEED = /schlaganfall|stroke|thrombekt|herzkatheter|traumazentrum|kinderklinik|kreisssaal|kreißsaal|[?&#"](need|bedarf)\b/i;
/** Suchtexte unabhängig von Groß- und Kleinschreibung und Schreibweise des Leerzeichens finden */
const flat = s => s.toLowerCase().replace(/\+/g, ' ');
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
  const s = { ctx, errors: [], navs: [], opened: [], api: [], secrets: [KEY, OWN, NOTE], mock: null, offline: false, apple: null };
  await ctx.route(u => new URL(u).origin !== new URL(BASE).origin && !/^(data|blob):/.test(u.href || u), async route => {
    const r = route.request(), u = new URL(r.url()), body = r.postData() || '';
    s.api.push({ url: r.url(), host: u.host, body, headers: r.headers() });
    if (u.host === 'verkehr.autobahn.de') return route.fulfill({ json: s.mock?.autobahn?.(u) ?? { roadworks: [], closure: [], warning: [] } });
    if (u.host === 'api.anthropic.com') {
      if (s.mock?.claude) return route.fulfill(s.mock.claude(JSON.parse(body || '{}')));
      leaks.push(`${s.name}: Claude-Anfrage ohne Vortäuschung`); return route.abort();
    }
    // Apple Karten ist ein gewöhnlicher Link: nur als Sprung der ganzen Seite und nur, wo der Abschnitt ihn erwartet. 204 lässt die App stehen.
    if (u.host === 'maps.apple.com' && s.apple && r.isNavigationRequest()) { s.apple.push(r.url()); return route.fulfill({ status: 204 }); }
    leaks.push(`${s.name}: fremder Host ${u.host}`); return route.abort();
  });
  ctx.on('request', r => {
    const u = new URL(r.url()), text = decodeURIComponent(u.pathname + u.search) + ' ' + (r.postData() || '');
    if (!/^https?:/.test(u.protocol)) return;
    const own = u.origin === new URL(BASE).origin;
    if (NEED.test(text)) leaks.push(`${s.name}: Bedarf „${NEED.exec(text)[0]}“ in Anfrage an ${u.host}${u.pathname}`);
    if (PRECISE.test(text)) leaks.push(`${s.name}: genaue Position in Anfrage an ${u.host}${u.pathname}`);
    for (const w of s.secrets) if (flat(text).includes(flat(w)) && !(w === KEY && u.host === 'api.anthropic.com' && !(r.postData() || '').includes(KEY) && !u.href.includes(KEY)))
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
  cdp.on('Page.frameRequestedNavigation', e => { 
    if (/^https?:/.test(e.url)) return;
    s.navs.push(e.url);
    const t = flat(decodeURIComponent(e.url));                          // auch der Sprung zu Claude oder Maps verlässt die App
    for (const w of s.secrets) if (t.includes(flat(w))) leaks.push(`${s.name}: „${w}“ im Sprung zu ${e.url.split(':')[0]}`);
    if (NEED.test(t)) leaks.push(`${s.name}: Bedarf im Sprung zu ${e.url.split(':')[0]}`);
  });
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
const modules = v => (page, fn, arg) => page.evaluate(`(async (arg) => {
  const [{ catalog }, { vault }, state, shell] = await Promise.all(['data/catalog.js','data/vault.js','core/state.js','ui/shell.js'].map(p => import('/${v}/js/' + p)));
  return (${fn})({ catalog, vault, state, shell }, arg);
})(${JSON.stringify(arg ?? null)})`);
const M = modules('v4'), M3 = modules('_alt/v3');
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
/** Angezeigte Fahrzeit „ca. 18 min“ oder „ca. 1:05 h“ in Minuten */
const mins = t => { const m = /ca\.\s*(\d+)(?::(\d+))?\s*(min|h)/.exec(t); return m && (m[3] === 'h' ? +m[1] * 60 + +(m[2] || 0) : +m[1]); };
/** Rote Meldungen auf dem Bildschirm */
const red = async page => (await page.locator('.banner.sperrung').filter({ visible: true }).allInnerTexts()).map(t => t.replace(/\s+/g, ' ').trim());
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
  const nav = p.getByRole('radiogroup', { name: 'Navigation mit' });
  assert.deepEqual(await nav.getByRole('radio').evaluateAll(a => a.map(e => [e.labels[0].innerText.trim(), e.checked])), [['Google Maps', true], ['Apple Karten', false]], 'Wahl der Karten-App');
  await nav.getByText('Apple Karten', { exact: true }).click();
  assert.ok(await nav.getByRole('radio', { name: 'Apple Karten' }).isChecked(), 'Apple Karten lässt sich nicht wählen');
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
  // Der allererste Tipp auf den Wegweiser geht schon zu Apple Karten
  s.apple = []; await sign(p).click();
  const url = await until(() => s.apple[0], 'Sprung zu maps.apple.com', 5000), to = await M(p, ({ catalog }) => catalog.target('w478312798'));
  assert.ok(dest(url) && close(dest(url), to, 0.005), `Ziel falsch: ${url} statt ${to.lat},${to.lon}`);
  await p.waitForTimeout(1500);
  assert.ok(!s.navs.some(u => /^comgooglemaps:/.test(u)), 'springt trotz Wahl zu Google Maps');
  assert.equal(await button(p, /Im Browser öffnen/).count(), 0, 'Hinweis auf Google Maps trotz Apple Karten');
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

section('suche', 'Uniklinik, Rettungspunkt-Nummer, Tippfehler, Umlaute, kein Treffer, Bedarf, Autobahn, Orte, Enter, Filter', async (s, p) => {
  await start(s);
  const q = async (input, want) => { await search(p).fill(input); await until(async () => want.test(await text(p)), `Suche „${input}“ zeigt ${want}`, 6000); };
  await q('Uniklinik', /Carl Gustav Carus|Universitätsklinikum/);
  await q('2046', /Zeughausweg/);
  await q('Universitätsklinkum', /Universitätsklinikum/);
  await q('Fridrichstadt', /Friedrichstadt/);
  await q('Görlitz', /Görlitz/);
  await q('goerlitz', /Görlitz/);
  await q('Elbland Radebeul', /Elblandklinikum Radebeul/);
  await q('qqzxqj', /kein|nichts/i);

  // Bedarf eingetippt: genau die Häuser, die ihn decken, nach Fahrzeit
  await until(() => M(p, ({ state }) => state.state.times?.size > 0), 'Fahrzeiten', 20000);
  /** Zeilen unter einer Überschrift: [{id, text}], erst wenn alle eine Fahrzeit haben */
  const under = async (input, head) => {
    await search(p).fill(input); const h = vis(p.getByRole('heading', { name: head })); await h.waitFor({ timeout: 10000 });
    return until(async () => {
      const rows = await p.locator('section').filter({ has: h }).last().locator('button[data-id]').filter({ visible: true }).evaluateAll(a => a.map(e => ({ id: e.dataset.id, text: e.innerText.replace(/\u00ad/g, '') })));
      return rows.length && rows.slice(0, 5).every(r => mins(r.text)) && rows;
    }, `Treffer mit Fahrzeit für „${input}“`, 10000);
  };
  const rising = (rows, what) => { const t = rows.map(r => mins(r.text)).filter(Boolean); assert.deepEqual(t, [...t].sort((a, b) => a - b), what + ': nicht nach Fahrzeit sortiert'); };
  const stroke = await under('Schlaganfall', 'Stroke Unit: Häuser nach Fahrzeit');
  assert.ok(stroke.some(r => /Städtisches Klinikum Dresden-Friedrichstadt/.test(r.text)), 'Friedrichstadt fehlt bei „Schlaganfall“: ' + stroke.map(r => r.text.split('\n')[0]));
  assert.ok(!/St\. Joseph-Stift/.test(await text(p)), 'St. Joseph-Stift hat keine Stroke Unit, steht aber bei „Schlaganfall“');
  assert.deepEqual(await M(p, ({ catalog }, ids) => ids.filter(id => !catalog.suits(catalog.get(id), 'stroke')), stroke.map(r => r.id)), [], 'Häuser ohne Stroke Unit bei „Schlaganfall“');
  rising(stroke, 'Schlaganfall'); await shot(s, 'suche-bedarf');
  const birth = await under('Kreißsaal', /^Kreißsaal: Häuser nach Fahrzeit$/);
  assert.match(birth[0].text, /Dresden-Neustadt/, 'erster Treffer für „Kreißsaal“'); rising(birth, 'Kreißsaal');
  assert.deepEqual(await M(p, ({ catalog }, ids) => ids.filter(id => !catalog.suits(catalog.get(id), 'geburt')), birth.map(r => r.id)), [], 'Häuser ohne Geburtshilfe bei „Kreißsaal“');

  // Autobahn: Anschlussstellen, egal wie geschrieben
  const a4 = [];
  for (const input of ['A4', 'a 4']) {
    const rows = await under(input, 'Anschlüsse A 4, nach Fahrzeit'); rising(rows, input); a4.push(rows.map(r => r.id).join());
    assert.deepEqual(await M(p, ({ catalog }, ids) => ids.map(id => catalog.get(id)).filter(x => x.cat !== 'az' || !/(^|\D)A ?4(\D|$)/.test(x.road)).map(x => x.name), rows.map(r => r.id)), [], `„${input}“ zeigt anderes als Anschlussstellen der A 4`);
  }
  assert.equal(a4[0], a4[1], '„A4“ und „a 4“ zeigen Verschiedenes');

  // Ort: eigene Gruppe, Tipp zeigt den Punkt auf der Karte
  const MORITZ = { lat: 51.16, lon: 13.68 }, atTown = async how => {
    await vis(p.getByRole('heading', { name: 'Moritzburg', exact: true })).waitFor({ timeout: 10000 }); await button(p, /Von hier aus suchen/).waitFor(); await navButton(p).waitFor();
    const at = await M(p, ({ shell }) => shell.app.view.name === 'spot' && shell.app.view.params);
    assert.ok(at && close(at, MORITZ, 2.5), `${how}: Punkt liegt nicht in Moritzburg: ${JSON.stringify(at)}`);
  };
  await search(p).fill('Moritzburg'); await vis(p.getByRole('heading', { name: 'Orte', exact: true })).waitFor({ timeout: 10000 });
  await vis(p.locator('div').filter({ has: p.getByRole('heading', { name: 'Orte', exact: true }) }).last().locator('..').getByRole('button', { name: /^\s*Moritzburg/ })).click();
  await atTown('Tipp auf den Ort'); await see(p, /ca\.\s*\d+\s*min/, 10000); await shot(s, 'suche-ort');
  await tap(p, /^Zurück/); await search(p).waitFor();

  // Enter öffnet den obersten Treffer, auch wenn Orte und Straßen beim Tippen noch nicht da sind
  await search(p).fill(''); await search(p).fill('Moritzburg'); await search(p).press('Enter'); await atTown('Enter');
  await tap(p, /^Zurück/); await search(p).waitFor();
  const top = (await under('Schlaganfall', 'Stroke Unit: Häuser nach Fahrzeit'))[0];
  await search(p).press('Enter'); await navButton(p).waitFor({ timeout: 10000 });
  assert.equal(await M(p, ({ shell }) => shell.app.view.name === 'detail' && shell.app.view.params.id), top.id, 'Enter öffnet nicht den obersten Treffer');
  await tap(p, /^Zurück/); await search(p).waitFor();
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
  await p.goto(BASE + '/_alt/v2/');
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
      if (name === 'home') {                                            // beide Kartenknöpfe frei tippbar, keiner unter dem anderen oder unter dem Wegweiser
        const box = {}; for (const n of ['Einstellungen', 'Zu meinem Standort']) {
          const e = vis(p.getByRole('button', { name: n, exact: true })); assert.equal(await e.count(), 1, `${w}×${h}: „${n}“ fehlt`);
          const k = box[n] = await e.boundingBox();
          assert.ok(k.x >= 0 && k.y >= 0 && k.x + k.width <= w && k.y + k.height <= h, `${w}×${h}: „${n}“ nicht ganz im Bild ${JSON.stringify(k)}`);
          assert.ok(await e.evaluate(b => { const r = b.getBoundingClientRect(); return [[.5, .5], [.2, .2], [.8, .2], [.2, .8], [.8, .8]].every(([x, y]) => b.contains(document.elementFromPoint(r.x + r.width * x, r.y + r.height * y))); }), `${w}×${h}: „${n}“ ist verdeckt`);
        }
        const over = (a, c) => a.x < c.x + c.width && c.x < a.x + a.width && a.y < c.y + c.height && c.y < a.y + a.height, [e, l] = Object.values(box);
        assert.ok(!over(e, l) && !over(e, b) && !over(l, b), `${w}×${h}: Knöpfe überdecken sich ${JSON.stringify([e, l, b])}`);
      }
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

// ---------- Neu in Version 4 ----------
const chip = (p, name) => vis(p.getByRole('group', { name: 'Bedarf' }).getByRole('button', { name, exact: true }));
const ONDISK = /schlaganfall|stroke|thrombekt|herzkatheter|traumazentrum|kinderklinik|kreißsaal|need|bedarf/i;
/** Über die Suche öffnen wie von Hand */
async function openHit(p, q, name = q) {
  await search(p).fill(q); await hit(p, name); await navButton(p).waitFor(); await see(p, rx(name)); await full(p);
}
/** Haus auf dem Wegweiser (data-nav) und die weiteren darunter, sobald sie zu Bedarf, Startpunkt und Fahrzeiten passen */
const shown = (p, need) => until(() => M(p, ({ catalog, state }, need) => {
  const o = state.origin(), t = state.state.times, want = o && t && catalog.nextFor(need, o, t, 4);
  const id = document.querySelector('[data-nav]')?.dataset.nav, more = [...document.querySelectorAll('[aria-label="Weitere Häuser"] > li')].map(li => li.dataset.key);
  return want?.length && want[0].min != null && want[0].point.id === id && { id, more, target: want[0].target, name: want[0].point.name };
}, need), `Wegweiser für „${need}“ mit Fahrzeit`, 15000);

section('bedarf', 'Bedarf: Tasten ändern Kopfzeile und Ziel, fällt nach dem Losfahren zurück, bleibt im Arbeitsspeicher', async (s, p) => {
  await start(s); await sign(p).waitFor({ timeout: 20000 });
  await see(p, /Nächste Notaufnahme/);
  assert.equal(await chip(p, 'Notaufnahme').getAttribute('aria-pressed'), 'true', 'Standard ist nicht Notaufnahme');
  // Belegte Fähigkeiten unabhängig von der App aus der Datendatei
  const raw = await p.evaluate(async () => (await (await fetch('/v4/data/profile.json')).json()).h);
  const seen = new Set();
  for (const [key, name, head] of [['stroke', 'Schlaganfall', 'Nächste Stroke Unit'], ['herz', 'Herz', 'Nächster Herzkatheter'], ['trauma', 'Trauma', 'Nächstes Traumazentrum'], ['kind', 'Kind', 'Nächste Kinderklinik'], ['geburt', 'Geburt', 'Nächster Kreißsaal']]) {
    await chip(p, name).click();
    await until(async () => (await sign(p).innerText()).includes(head), `Kopfzeile „${head}“`);
    assert.equal(await chip(p, name).getAttribute('aria-pressed'), 'true');
    assert.equal(await chip(p, 'Notaufnahme').getAttribute('aria-pressed'), 'false');
    const r = await shown(p, key); seen.add(r.id);
    assert.ok((await sign(p).getAttribute('aria-label')).includes(head), 'Vorlesetext nennt den Bedarf nicht');
    assert.ok(rx(r.name).test(await sign(p).innerText()), 'Wegweiser zeigt anderen Namen als sein Ziel');
    assert.ok(r.more.length >= 1 && r.more.length <= 3, 'weitere Häuser: ' + r.more.length);
    for (const id of [r.id, ...r.more]) {
      const f = await M(p, ({ catalog }, a) => ({ suits: catalog.suits(catalog.get(a.id), a.key), cap: !!catalog.profile(a.id)?.caps.some(c => c.key === a.key && c.src.length) }), { id, key });
      assert.ok(f.suits && f.cap && raw[id]?.caps?.[key], `${name}: ${id} ohne belegte Fähigkeit als Ziel`);
    }
    if (key === 'trauma') {                                              // Nächstes Haus ist nur ein lokales Zentrum: höhere Stufen stehen gleich darunter
      const step = {}; for (const [w, re] of [['Höhere', /Höhere Stufe: \S/], ['Höchste', /Höchste Stufe: Überregionales Traumazentrum/]]) {
        const e = button(p, re); await e.waitFor({ timeout: 6000 }).catch(() => { throw new Error(`Trauma: Zeile „${w} Stufe“ fehlt`); });
        step[w] = { id: await e.getAttribute('data-id'), y: (await e.boundingBox()).y, min: mins(await e.innerText()) };
      }
      const rank = id => ['ltz', 'rtz', 'uetz'].indexOf(raw[id].caps.trauma[0]), g = await sign(p).boundingBox();
      assert.ok(rank(step.Höhere.id) > rank(r.id) && rank(step.Höchste.id) === 2, `Traumastufen stimmen nicht: ${JSON.stringify([r.id, step])}`);
      assert.ok(g.y + g.height <= step.Höhere.y && step.Höhere.y < step.Höchste.y, 'Stufen stehen nicht unter dem Wegweiser');
      assert.ok(step.Höhere.min && step.Höchste.min >= step.Höhere.min, 'Stufen ohne Fahrzeit: ' + JSON.stringify(step));
      await shot(s, 'bedarf-trauma');
    }
  }
  assert.ok(seen.size >= 2, 'alle Bedarfe zeigen dasselbe Haus');
  await shot(s, 'bedarf');

  // Neben jedem Haus mit reiner Telemedizin: nie Ziel, auch nicht in der Liste darunter
  await chip(p, 'Schlaganfall').click();
  const tele = await M(p, ({ catalog }, ids) => ids.map(id => catalog.get(id)).filter(Boolean).map(q => ({ id: q.id, lat: q.lat, lon: q.lon, name: q.name })), Object.keys(raw).filter(id => raw[id].caps?.stroke?.[0] === 'tele'));
  assert.ok(tele.length >= 5, 'keine Häuser mit reiner Telemedizin in den Daten');
  let warned = 0;
  for (const t of tele) {
    await M(p, ({ state }, t) => { window.__old = state.state.times; state.set({ ref: { lat: t.lat, lon: t.lon, name: 'Test' } }); }, t);
    await until(() => M(p, ({ state }) => state.state.times && state.state.times !== window.__old), 'Fahrzeiten ab ' + t.name, 10000);
    const r = await shown(p, 'stroke');
    for (const id of [r.id, ...r.more]) assert.ok(!tele.some(x => x.id === id), `${t.name}: Haus mit reiner Telemedizin (${id}) unter „Nächste Stroke Unit“`);
    if (/Näher, aber[^\n]*Telemedizin/.test(await text(p))) warned++;
  }
  assert.ok(warned > 0, 'näheres Haus mit Telemedizin wird nirgends als Hinweis genannt');
  await tap(p, /Startpunkt entfernen/);

  // „Mehr“
  await chip(p, 'Mehr').click();
  const dlg = vis(p.getByRole('dialog')); await dlg.waitFor();
  assert.ok(await dlg.getByRole('button').count() >= 5, 'unter „Mehr“ fehlen Bedarfe');
  await dlg.getByRole('button', { name: 'Thrombektomie', exact: true }).click();
  await until(async () => /Nächste Thrombektomie/.test(await sign(p).innerText()), 'Kopfzeile Thrombektomie');
  assert.equal(await chip(p, 'Thrombektomie').getAttribute('aria-pressed'), 'true', 'Bedarf aus „Mehr“ ist nicht als gewählt zu sehen');
  assert.ok(raw[(await shown(p, 'tx')).id].caps.stroke.includes('tx', 2), 'Ziel ohne belegte Thrombektomie');

  // Weder Speicher noch Adresse noch Anfrage an Claude kennen den Bedarf
  const quiet = async where => { const d = decodeURIComponent((await disk(p)).replace(/%(?![0-9a-f]{2})/gi, '')); assert.ok(!ONDISK.test(d), `${where}: Bedarf liegt auf dem Gerät: ${ONDISK.exec(d)}`); };
  await quiet('Start');
  await tap(p, /^Ziel ansehen/); await navButton(p).waitFor(); await see(p, /passt zu „Thrombektomie“/i);
  await quiet('Ziel');
  await M(p, ({ vault }, k) => vault.change(d => { d.apiKey = k; }), KEY);
  s.mock = { claude: body => answer(body.model, 'frei', []) };
  await full(p); await checkButton(p).click();
  await until(() => s.api.some(a => a.host === 'api.anthropic.com'), 'Prüfung gestartet', 10000);   // was darin steht, prüft der Wächter
  await until(() => !p.isClosed() && button(p, /(Erneut|Neu) prüfen/).isVisible(), 'Prüfung fertig', 10000);
  await quiet('Prüfung');
  await tap(p, /^Zurück/); await sign(p).waitFor();
  assert.match(await sign(p).innerText(), /Nächste Thrombektomie/, 'Bedarf geht schon beim Ansehen des Ziels verloren');

  // Losfahren setzt zurück
  await chip(p, 'Kind').click(); const kind = await shown(p, 'kind');
  const url = await navigated(s, () => sign(p).click());
  assert.ok(close(dest(url), kind.target, 0.005), 'Navigation führt nicht zum Eingang für Kinder: ' + url);
  // Ging die Karten-App nicht auf, bleibt der Bedarf: Der zweite Tipp muss dasselbe Haus treffen
  await p.waitForTimeout(400); assert.match(await sign(p).innerText(), /Nächste Kinderklinik/, 'Bedarf fällt zurück, obwohl die Karten-App nicht aufging');
  // Erst wenn die App wirklich verlassen wurde (Seite verdeckt kurz nach dem Tipp), gilt wieder Notaufnahme
  await navigated(s, () => sign(p).click());
  await p.evaluate(() => { const flip = v => { Object.defineProperty(document, 'hidden', { value: v, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }; flip(true); flip(false); });
  await until(async () => /Nächste Notaufnahme/.test(await sign(p).innerText()), 'nach dem Losfahren wieder Notaufnahme');
  assert.equal(await chip(p, 'Notaufnahme').getAttribute('aria-pressed'), 'true');
  // … und 10 Minuten im Hintergrund auch, 5 Minuten nicht
  const away = min => p.evaluate(min => {
    const flip = v => { Object.defineProperty(document, 'hidden', { value: v, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); };
    const now = Date.now; flip(true); Date.now = () => now() + min * 60e3; flip(false); Date.now = now;
  }, min);
  await chip(p, 'Trauma').click(); await see(p, /Nächstes Traumazentrum/);
  await away(5); await p.waitForTimeout(300); assert.match(await sign(p).innerText(), /Nächstes Traumazentrum/, 'Bedarf fällt schon nach 5 min zurück');
  await away(11); await until(async () => /Nächste Notaufnahme/.test(await sign(p).innerText()), 'nach 11 min im Hintergrund wieder Notaufnahme');
  await chip(p, 'Trauma').click(); await p.reload(); await start(s); await sign(p).waitFor({ timeout: 20000 });
  assert.match(await sign(p).innerText(), /Nächste Notaufnahme/, 'Bedarf übersteht das Neuladen');
});

/** Abschnitt „Ausstattung“ der Zielansicht */
const brief = async p => { const b = vis(p.locator('section').filter({ has: p.getByRole('heading', { name: 'Ausstattung' }) })); await b.waitFor(); return (await b.innerText()).replace(/\u00ad/g, ''); };
const calls = p => p.locator('a[href^="tel:"]').filter({ visible: true });

section('steckbrief', 'Steckbrief: Fähigkeiten, Stufe, Quellen, Anrufen; Lücken heißen Lücken', async (s, p) => {
  await start(s); await sign(p).waitFor({ timeout: 20000 });
  await openHit(p, 'Uniklinik Dresden', 'Universitätsklinikum Carl Gustav Carus');
  let t = await brief(p);
  const f = await M(p, ({ catalog }) => catalog.profile('r6205279'));
  assert.ok(f.caps.length >= 5 && f.stufe === 3, 'Steckbrief der Uniklinik ist leer');
  for (const c of f.caps) { assert.ok(t.includes(c.label), 'Fähigkeit fehlt: ' + c.label); assert.ok(!c.detail || t.includes(c.detail), 'Einzelheit fehlt: ' + c.detail); assert.ok(c.src.length, 'ohne Quelle: ' + c.label); }
  for (const re of [/Stroke Unit, überregional/, /Thrombektomie/, /Überregionales Traumazentrum/, /Umfassende Notfallversorgung \(Stufe 3\)/, /Stand \d\d\.\d\d\.20\d\d/, /Übersicht ohne Gewähr/, /Die Zuweisung macht die Leitstelle/]) assert.match(t, re);
  await vis(p.getByText(/^Quellen \(\d+\)/)).click();
  const src = await p.getByRole('link', { name: /^Quelle öffnen/ }).filter({ visible: true }).evaluateAll(a => a.map(x => [x.href, x.innerText, x.rel]));
  assert.ok(src.length >= 2, 'keine Quellen'); for (const [href, txt, rel] of src) { assert.match(href, /^https?:\/\/[^/]+\.\w+/); assert.match(txt, /Belegt: \S/); assert.match(rel, /noreferrer/); }
  await shot(s, 'steckbrief');
  const tel = await calls(p).evaluateAll(a => a.map(x => [x.getAttribute('href'), x.innerText, x.getBoundingClientRect().height]));
  assert.ok(tel.length, 'kein Anrufen-Knopf');
  assert.match(tel[0][1], /Notaufnahme anrufen/); assert.match(tel[0][0], /^tel:\+49351\d{3,8}$/, 'Nummer unplausibel: ' + tel[0][0]);
  assert.deepEqual(tel.map(x => x[0]).sort(), f.tel.map(x => 'tel:+' + x.nr.replace(/\D/g, '')).sort(), 'Nummern weichen vom Steckbrief ab');
  for (const n of ['Chirurgische', 'Internistische']) assert.equal(tel.filter(x => new RegExp(n + ' Notaufnahme anrufen').test(x[1].replace(/\u00ad/g, ''))).length, 1, `kein eigener Anrufen-Knopf für die ${n} Notaufnahme`);
  assert.equal(new Set(tel.map(x => x[0])).size, tel.length, 'zwei Anrufen-Knöpfe wählen dieselbe Nummer');
  assert.ok(tel.every(x => x[2] >= 44), 'Anrufen-Knopf zu niedrig');
  const odd = await M(p, ({ catalog }) => catalog.points.flatMap(k => (catalog.profile(k.id)?.tel || []).map(x => [k.name, x.nr])).filter(([, nr]) => !/^\+49[1-9]\d{5,12}$/.test(nr.replace(/[\s()\/-]/g, ''))));
  assert.deepEqual(odd, [], 'unplausible Telefonnummern');
  // Arbeitsnotizen aus der Recherche gehören in keinen Steckbrief: erst alle Texte, dann alle Häuser mit Anmerkung so, wie sie dastehen
  const WORK = /ungeprüft|gegen(zu)?prüf|Suchmaschine|nachprüfen|\bTODO\b/i;
  const all = await M(p, ({ catalog }) => catalog.points.map(k => [k.id, k.name, catalog.profile(k.id)]).filter(x => x[2]));
  assert.ok(all.length > 100, 'nur ' + all.length + ' Steckbriefe');
  assert.deepEqual(all.filter(x => WORK.test(JSON.stringify(x[2]))).map(x => x[1] + ': ' + WORK.exec(JSON.stringify(x[2]))[0]), [], 'Arbeitsnotizen im Steckbrief');
  assert.ok(!WORK.test(await text(p)), 'Arbeitsnotiz in der Zielansicht');

  // Ohne Notaufnahme, und mit einem Bedarf, den das Haus nicht deckt
  await tap(p, /^Zurück/); await endSearch(p); await chip(p, 'Schlaganfall').click(); await see(p, /Nächste Stroke Unit/);
  await openHit(p, 'Fachkrankenhaus Coswig');
  t = await brief(p);
  assert.match(t, /Keine allgemeine Notaufnahme/); assert.match(t, /Schlaganfall: in den Quellen nicht belegt/); assert.match(t, /Frag vor der Anfahrt die Leitstelle/);
  assert.match(await text(p), /Keine allgemeine Notaufnahme verzeichnet/, 'Kopf der Zielansicht verschweigt die fehlende Notaufnahme');
  assert.ok(!/passt zu/i.test(t), 'behauptet, dass das Haus passt');
  await tap(p, /^Zurück/);
  await openHit(p, 'St. Joseph-Stift Dresden', 'Krankenhaus St. Joseph-Stift');
  t = await brief(p); assert.match(t, /Schlaganfall: nur eingeschränkt|Schlaganfall: in den Quellen nicht belegt/); assert.match(t, /keine eigene Stroke Unit/); assert.ok(!/passt zu/i.test(t));

  // Ohne Steckbrief
  await tap(p, /^Zurück/);
  const none = await M(p, ({ catalog }) => catalog.profile('w28975167')); assert.equal(none, null, 'Testhaus hat inzwischen einen Steckbrief, anderes wählen');
  await openHit(p, 'Diakoniekrankenhaus Halle', 'Diakoniekrankenhaus Halle (Saale)');
  t = await brief(p); assert.match(t, /Keine Angaben zur Ausstattung/); assert.match(t, /Leitstelle/);
  assert.ok(!/Stufe \d|Stroke|Traumazentrum|Herzkatheter|Kinderklinik|Kreißsaal|Quellen|passt zu/i.test(t), 'täuscht Angaben vor: ' + t);
  assert.equal(await calls(p).count(), 0, 'Anrufen-Knopf ohne belegte Nummer');
});

section('wache', 'Meine Wache: festlegen, Zeile auf dem Start, Navigieren, gesperrt unsichtbar, entfernen', async (s, p) => {
  const W = 'Rettungswache Radebeul', row = () => button(p, /^(?!.*navigieren).*Zur Wache/i), nav = () => button(p, /^Zur Wache navigieren/);
  await start(s); await sign(p).waitFor({ timeout: 20000 });
  assert.equal(await row().count(), 0, 'Zeile „Zur Wache“ ohne Wache');
  await openHit(p, W); await tap(p, /Als meine Wache festlegen/);
  await see(p, /Deine Wache/); await button(p, /Nicht mehr meine Wache/).waitFor();
  const w = await M(p, ({ catalog, vault }) => { const b = catalog.get(vault.data.base); return b && { id: b.id, name: b.name, cat: b.cat, ...(({ lat, lon }) => ({ lat, lon }))(catalog.target(b.id)) }; });
  assert.ok(w?.cat === 'rw' && w.name === W, 'falsche Wache gespeichert: ' + JSON.stringify(w));
  await tap(p, /^Zurück/); await endSearch(p); await full(p);
  await until(async () => /ca\.\s*\d+\s*min/.test(await row().innerText()), 'Fahrzeit in der Zeile „Zur Wache“', 15000);
  assert.ok((await row().innerText()).replace(/\u00ad/g, '').includes(W)); assert.match(await nav().getAttribute('aria-label'), /ca\. \d+ Minuten/);
  await shot(s, 'wache');
  const url = await navigated(s, () => nav().click());
  assert.ok(close(dest(url), w, 0.005), `Navigation zur Wache falsch: ${url} statt ${w.lat},${w.lon}`);
  await p.reload(); await start(s); await until(() => row().count(), 'Wache übersteht das Neuladen');

  assert.ok(await M(p, ({ vault }, pin) => vault.setPin(pin), PIN), 'PIN gesetzt');
  await go(p, 'settings'); await tap(p, /(Jetzt )?sperren/i); await until(() => M(p, ({ vault }) => vault.status === 'locked'), 'gesperrt');
  const traces = [];                                                    // erst am Ende werten, damit der Rest des Abschnitts trotzdem läuft
  const hidden = async when => {
    await full(p); const t = await text(p);
    assert.ok(!/Zur Wache/.test(t) && !await nav().count(), when + ': Zeile „Zur Wache“ trotz Sperre sichtbar');
    if (t.includes(W)) traces.push(`${when}: Start nennt „${W}“ (${t.split('\n').filter((l, i, a) => a[i + 1]?.includes(W)).join('; ')})`);
    const keys = await p.evaluate(id => Object.keys(localStorage).filter(k => localStorage[k].includes(id)), w.id);
    if (keys.length) traces.push(`${when}: ID der Wache lesbar im localStorage (${keys.join(', ')})`);
  };
  await go(p, 'home'); await sign(p).waitFor(); await hidden('nach dem Sperren');
  await p.reload(); await start(s); await sign(p).waitFor({ timeout: 20000 }); await hidden('nach dem Neuladen');
  assert.ok(!/"?base"?/.test(await p.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify(history.state))), 'Wache liegt außerhalb des Tresors');
  // Gesperrt sagt der Start, warum die Wache fehlt; ein Tipp fragt nach der PIN
  const shut = () => button(p, /Eigene Orte und Wache gesperrt/);
  await shut().waitFor(); await shot(s, 'wache-gesperrt'); await shut().click();
  const dlg = vis(p.getByRole('dialog')); await dlg.waitFor(); assert.match(await dlg.innerText(), /PIN/, 'Tipp auf die gesperrte Zeile fragt nicht nach der PIN');
  await dlg.locator('input').first().fill(PIN); await dlg.getByRole('button', { name: /^Entsperren/ }).click();
  await until(() => M(p, ({ vault }) => vault.status === 'open'), 'entsperrt'); await full(p); await row().waitFor();
  assert.equal(await shut().count(), 0, 'Zeile „gesperrt“ bleibt nach dem Entsperren stehen');

  await row().click(); await navButton(p).waitFor(); await full(p); await tap(p, /Nicht mehr meine Wache/);
  await button(p, /Als meine Wache festlegen/).waitFor(); await tap(p, /^Zurück/); await sign(p).waitFor();
  await until(async () => !await row().count() && !await nav().count(), 'Zeile „Zur Wache“ verschwindet');
  assert.deepEqual(traces, [], 'Spuren der eigenen Wache bei gesperrtem Tresor');
});

section('standort', 'Mein Standort: Straße, Ort, drei Schreibweisen, Kopieren; ohne Standort klare Meldung', async (s, p) => {
  await start(s); await sign(p).waitFor({ timeout: 20000 }); await full(p);
  await tap(p, /Mein Standort/); await vis(p.getByRole('heading', { name: 'Mein Standort' })).waitFor();
  await see(p, /UTM/); await until(() => M(p, ({ catalog }) => catalog.town(51.1044, 13.6428) === 'Radebeul'), 'Gemeinde Radebeul');
  const road = await until(() => p.evaluate(async () => (await import('/v4/js/route/router.js')).router.nearestRoad({ lat: 51.1044, lon: 13.6428 })), 'nächste Straße', 10000);
  await see(p, rx(road.name || road.ref)); await full(p);
  const t = await text(p);
  assert.match(t, /Radebeul/); assert.match(t, /±12 m/); assert.match(t, /gemessen um \d\d:\d\d:\d\d Uhr/);
  await shot(s, 'standort');
  for (const [name, want] of [['Dezimalgrad', '51.10440, 13.64280'], ['Grad und Minuten', 'N 51° 06,264′ E 013° 38,568′'], ['UTM', '33U 404982 5662311']]) {
    const b = button(p, new RegExp('^' + name + ' kopieren'));
    assert.ok((await b.innerText()).includes(want), `${name}: ${await b.innerText()} statt ${want}`);
    await b.click();
    await until(async () => await p.evaluate(() => navigator.clipboard.readText()) === want, `${name}: Zwischenablage gleich Anzeige`, 3000);
    await see(p, new RegExp(name + ' kopiert'));
  }
  const d = await disk(p); assert.ok(!PRECISE.test(d) && !d.includes('404982'), 'genauer Standort liegt auf dem Gerät');
  await s.ctx.clearPermissions(); await p.reload(); await start(s);
  await see(p, /Standort (ist gesperrt|fehlt)/, 10000);
  if (await search(p).isVisible().catch(() => false)) { await full(p); await tap(p, /Mein Standort/); }
  await see(p, /Standort ist gesperrt/); await see(p, /Erlaube ihn in den Einstellungen/);
  assert.ok(!/UTM/.test(await text(p)), 'Koordinaten ohne Standort');
}, { ctxOpts: { geolocation: { latitude: 51.1044, longitude: 13.6428, accuracy: 12 }, permissions: ['geolocation', 'clipboard-read', 'clipboard-write'] } });

section('strassen', 'Straßen suchen: Gruppe mit Ort, Fahrzeit, von hier aus, als Ort speichern, nichts gespeichert', async (s, p) => {
  s.secrets.push('Meißner Str', 'Meissner', 'bahnhofstr', 'Bahnhofstraße');   // Suchtexte und Treffer dürfen das Gerät nicht verlassen
  const streetHit = re => vis(p.locator('div').filter({ has: p.getByRole('heading', { name: 'Straßen', exact: true }) }).last().locator('..').getByRole('button', { name: re }));
  const quiet = async where => { const d = await disk(p) + decodeURIComponent(p.url()); for (const w of ['eißner', 'eissner', 'ahnhofstr']) assert.ok(!d.includes(w), `${where}: Suchtext „${w}“ liegt auf dem Gerät`); };
  await start(s); await sign(p).waitFor({ timeout: 20000 });
  await search(p).fill('Meißner Straße'); await vis(p.getByRole('heading', { name: 'Straßen', exact: true })).waitFor({ timeout: 10000 });
  await until(async () => /ca\./.test(await streetHit(/Meißner Straße.*Radebeul/s).innerText()), 'Treffer Meißner Straße, Radebeul mit Fahrzeit');
  const y = async n => (await vis(p.getByRole('heading', { name: n, exact: true })).boundingBox())?.y;
  if (await p.getByRole('heading', { name: 'Treffer', exact: true }).filter({ visible: true }).count()) assert.ok(await y('Straßen') < await y('Treffer'), 'bei Eingabe eines Straßennamens stehen die Straßen nicht oben');
  await quiet('Suche');
  await search(p).fill('bahnhofstr pirna');
  const row = streetHit(/Bahnhofstraße.*Pirna/s); await row.waitFor({ timeout: 10000 }); await shot(s, 'strassen');
  await row.click();
  await vis(p.getByRole('heading', { name: 'Bahnhofstraße' })).waitFor(); await see(p, /ca\.\s*\d+(:\d+)?\s*(min|h)/, 10000); await see(p, /Pirna/); await see(p, /\d+(,\d+)?\s*km/);
  await quiet('Punkt');
  const at = dest(await navigated(s, () => navButton(p).click()));
  assert.equal(await M(p, ({ catalog }, a) => catalog.town(a.lat, a.lon), at), 'Pirna', 'Straße liegt nicht in Pirna');
  await p.waitForTimeout(300); await full(p);

  // Als Ort speichern
  await tap(p, /Als Ort speichern/); await vis(p.getByRole('heading', { name: 'Neuer Ort' })).waitFor();
  const pos = await until(async () => /(5\d\.\d{5}), (1\d\.\d{5})/.exec(await text(p)), 'Lage auf „Neuer Ort“');
  assert.ok(close({ lat: +pos[1], lon: +pos[2] }, at, 0.005), `Neuer Ort liegt woanders: ${pos[0]} statt ${at.lat}, ${at.lon}`);
  const name = vis(p.getByRole('textbox', { name: /^Name/ })); assert.match(await name.inputValue(), /Bahnhofstraße/);
  await p.waitForTimeout(1500);                                         // Kartenflug darf die Lage nicht verschieben
  await name.fill(OWN); await tap(p, /Ort speichern/);
  const o = await until(() => M(p, ({ vault }, n) => vault.data.own.find(o => o.name === n), OWN), 'Ort im Tresor');
  assert.ok(close(o, at, 0.01), `gespeicherte Lage weicht ab: ${o.lat}, ${o.lon} statt ${at.lat}, ${at.lon}`);
  await quiet('Ort gespeichert');

  // Von hier aus suchen
  await go(p, 'home'); if (!await search(p).inputValue()) await search(p).fill('bahnhofstr pirna');
  await row.click(); await navButton(p).waitFor(); await full(p); await tap(p, /Von hier aus suchen/);
  await see(p, /Start:\s*Bahnhofstraße, Pirna/);
  const r = await until(async () => { const r = await shown(p, 'zna'); return r.name === 'Klinikum Pirna' && r; }, 'nächste Notaufnahme ab Pirna', 15000);
  assert.match(await sign(p).innerText(), /Klinikum Pirna/); assert.match(await sign(p).getAttribute('aria-label'), /ca\. \d+ Minuten/);
  assert.ok(await M(p, ({ state }, a) => Math.abs(state.state.ref.lat - a.lat) < 1e-4 && Math.abs(state.state.ref.lon - a.lon) < 1e-4, at), 'Startpunkt liegt nicht an der Straße');
  assert.ok(r.more.length >= 1); await quiet('Startpunkt');
  await tap(p, /Startpunkt entfernen/); await until(async () => /Radebeul/.test(await sign(p).innerText()), 'wieder ab eigenem Standort');

  // Nach dem Neuladen auf der Punktansicht ist der Punkt weg, und das steht da
  await search(p).fill('bahnhofstr pirna'); await row.click(); await navButton(p).waitFor();
  await p.reload(); await start(s); await see(p, /Diesen Punkt gibt es nicht mehr|Nächste Notaufnahme/, 15000); await quiet('Neuladen');
});

// ---------- Sperrungen umfahren ----------
const SPERR = path.join(__dirname, '../data/sperrungen.json'), KOETZ = 'Kötzschenbrodaer Straße', FRIED = 'w23411134', FRIEDN = 'Städtisches Klinikum Dresden-Friedrichstadt';
const iso = days => { const d = new Date(Date.now() - days * 864e5), z = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`; };
/** Kleinster Abstand der Linie zum Punkt in Metern */
const lineDist = (line, [lat, lon]) => {
  const xy = ([a, o]) => [(o - lon) * 111320 * Math.cos(lat * Math.PI / 180), (a - lat) * 111320]; let best = Infinity;
  for (let i = 1; i < line.length; i++) { const [ax, ay] = xy(line[i - 1]), [bx, by] = xy(line[i]), dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1))); best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy)); }
  return best;
};
section('umfahren', 'Vollsperrung umfahren: Hinweis mit Straße und Mehrzeit, nichts rot, gleiche Fahrzeit überall; alte Daten umfahren nichts', async (s, p) => {
  const data = JSON.parse(fs.readFileSync(SPERR, 'utf8')), today = iso(0);
  const shut = data.items.find(w => w.art === 'D' && w.str === KOETZ && w.ort === 'Radebeul' && w.von.slice(0, 10) <= today && (!w.bis || w.bis.slice(0, 10) > today));
  if (!shut) { s.skip = `keine aktive Vollsperrung der ${KOETZ} in data/sperrungen.json (Stand ${data.stand}). Anderes Beispiel eintragen.`; return; }
  let stand = data.stand < iso(1) ? today : data.stand, served = 0;     // liegt die Datei schon länger, zählt sie hier trotzdem als frisch
  await p.route('**/data/sperrungen.json', r => { served++; return r.fulfill({ json: { ...data, stand } }); });
  const l = shut.lines[0], n = l.length >> 1, mid = l.length > 2 ? l[n] : [(l[0][0] + l[1][0]) / 2, (l[0][1] + l[1][1]) / 2];
  const open = async () => {
    await start(s); await sign(p).waitFor({ timeout: 20000 });
    await M(p, ({ shell }) => { const f = shell.app.map.showRoute; shell.app.map.showRoute = (c, o) => { if (c?.length) window.__line = c; return f(c, o); }; });
    await full(p);
  };
  const line = () => until(() => p.evaluate(() => window.__line), 'Route auf der Karte', 15000);
  const listed = () => until(async () => mins(await vis(p.getByRole('list', { name: 'Weitere Häuser' }).getByRole('button', { name: rx(FRIEDN) })).innerText()), 'Friedrichstadt mit Fahrzeit in der Liste', 15000);
  const there = async () => { await navButton(p).waitFor(); await see(p, rx(FRIEDN)); await full(p); const m = await until(async () => mins(await text(p)), 'Fahrzeit in der Zielansicht', 15000); await line(); return m; };

  // Aus der Liste auf dem Start
  await open(); assert.ok(served, 'Sperrdaten nicht geladen');
  const inList = await listed();
  await hit(p, FRIEDN); await there();
  await see(p, /Umfährt (die Sperrung|\d+ Sperrungen)/, 15000);
  const around = (await p.locator('.banner').filter({ hasText: 'Umfährt', visible: true }).first().innerText()).replace(/\u00ad/g, '');
  assert.ok(around.includes(KOETZ), 'Hinweis nennt die Straße nicht: ' + around);
  assert.match(around, /ca\. \d+ min länger|kaum länger/, 'Hinweis nennt die Mehrzeit nicht: ' + around);
  const inDetail = mins(await text(p)), fresh = await line();
  assert.equal(inList, inDetail, 'Fahrzeit in der Liste auf dem Start und in der Zielansicht verschieden');
  assert.ok(lineDist(fresh, mid) > 20, 'Route führt trotz „Umfährt“ durch die Sperrung');
  await until(() => button(p, /(Erneut|Neu) prüfen/).isVisible(), 'Prüfung fertig', 15000); await p.waitForTimeout(500);
  assert.deepEqual(await red(p), [], 'rote Meldung, obwohl die Route die Sperrung umfährt'); await shot(s, 'umfahren');
  await tap(p, /^Zurück/); await sign(p).waitFor(); assert.equal(await listed(), inDetail, 'Fahrzeit springt nach dem Ansehen');

  // Vom Wegweiser: Bedarf, für den Friedrichstadt das nächste Haus ist
  await full(p); await chip(p, 'Schlaganfall').click(); const r = await shown(p, 'stroke');
  if (r.id === FRIED) {
    const onSign = mins(await sign(p).innerText()); await tap(p, /^Ziel ansehen/); await there(); await see(p, /Umfährt/, 15000);
    assert.equal(mins(await text(p)), onSign, 'Fahrzeit im Wegweiser und in der Zielansicht verschieden');
    await tap(p, /^Zurück/); await sign(p).waitFor();
  }

  // Sperrdaten vier Tage alt: nichts umfahren, und die Prüfung sagt es
  stand = iso(4); await p.evaluate(() => { window.__line = null; }); await open();
  const oldList = await listed(); await hit(p, FRIEDN); const oldTime = await there();
  await full(p); await checkButton(p).click();
  await see(p, /Sperrungen des Freistaats sind alt \(Stand [\d.]+\)/, 15000); await shot(s, 'umfahren-alt');
  assert.ok((await text(p)).includes(stand.split('-').reverse().join('.')), 'Alter der Sperrdaten falsch genannt');
  assert.ok(!/Umfährt/.test(await text(p)), 'umfährt Sperrungen aus veralteten Daten');
  assert.ok(lineDist(await line(), mid) < 20, 'Route weicht trotz veralteter Daten aus');
  assert.ok(oldTime <= inDetail && oldList === oldTime, `Fahrzeiten mit alten Daten: Liste ${oldList}, Ziel ${oldTime}, umfahren ${inDetail}`);
  // Diese Prüfung sah eine Sperrung, aber auf dem Weg zu einem anderen Haus als dem im Wegweiser
  await tap(p, /^Zurück/); await sign(p).waitFor(); await p.waitForTimeout(1500);
  assert.deepEqual(await red(p), [], 'rote Meldung auf dem Start für ein nur angesehenes Haus');
});

section('ruhig', 'Ansehen und Zurück: der Start bleibt ohne rote Meldung, „Sperrung gemeldet“ gibt es nicht mehr', async (s, p) => {
  const js = []; const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory()) walk(f); else if (/\.js$/.test(f)) js.push(f); } };
  walk(path.join(__dirname, '../js')); assert.ok(js.length > 20);
  assert.deepEqual([...js, path.join(__dirname, '../index.html')].filter(f => /Sperrung\s+gemeldet/i.test(fs.readFileSync(f, 'utf8'))), [], 'alter Wortlaut im Programmtext');
  await start(s); await sign(p).waitFor({ timeout: 20000 }); await full(p); await p.waitForTimeout(2000);
  assert.deepEqual(await red(p), [], 'Start schon vor dem Ansehen rot (gibt es wirklich eine Sperrung auf dem Weg zum nächsten Haus?)');
  for (const name of [FRIEDN, 'Universitätsklinikum Carl Gustav Carus', 'Elblandklinikum Radebeul']) {
    await openHit(p, name); await until(() => button(p, /(Erneut|Neu) prüfen/).isVisible(), 'Prüfung fertig: ' + name, 15000);
    assert.ok(!/Sperrung gemeldet/i.test(await text(p)), name + ': alter Wortlaut in der Zielansicht');
    await tap(p, /^Zurück/); await search(p).waitFor(); if (await button(p, /Suche beenden/).isVisible().catch(() => false)) await endSearch(p);
    await sign(p).waitFor(); await full(p); await p.waitForTimeout(1200);
    assert.deepEqual(await red(p), [], `rote Meldung auf dem Start nach dem Ansehen von ${name}`);
    assert.ok(!/Sperrung gemeldet/i.test(await text(p)), name + ': alter Wortlaut auf dem Start');
  }
  await shot(s, 'ruhig');
});

/** Alles von Version 3 auf dem Gerät: localStorage rd3.* und die Datenbank rd3, Binärdaten als Zahlen */
const v3disk = p => p.evaluate(async () => {
  const db = await new Promise((ok, no) => { const r = indexedDB.open('rd3'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const out = [Object.entries(localStorage).filter(([k]) => k.startsWith('rd3.')).sort(), db.version];
  for (const st of [...db.objectStoreNames].sort()) for (const q of ['getAllKeys', 'getAll']) out.push(st, await new Promise(ok => { const r = db.transaction(st).objectStore(st)[q](); r.onsuccess = () => ok(r.result); }));
  db.close();
  return JSON.stringify(out, (k, v) => v instanceof ArrayBuffer ? [...new Uint8Array(v)] : ArrayBuffer.isView(v) ? [...new Uint8Array(v.buffer, v.byteOffset, v.byteLength)] : v instanceof CryptoKey ? `Schlüssel ${v.type} ${v.algorithm.name} ${v.extractable} ${v.usages}` : v);
});
async function fromV3(s, p, pin) {
  await p.goto(BASE + '/_alt/v3/');
  await vis(p.getByLabel('Fahrzeughöhe')).fill('3,20'); await tap(p, /Standort erlauben/);
  await sign(p).waitFor({ timeout: 20000 });
  await search(p).fill('Elblandklinikum Radebeul'); await hit(p, 'Elblandklinikum Radebeul'); await navButton(p).waitFor();
  await tap(p, /^Favorit/); await until(async () => await button(p, /^Favorit/).getAttribute('aria-pressed') === 'true', 'v3: Favorit');
  await M3(p, ({ shell }) => shell.go('place'));
  await tap(p, /^Link$/); await vis(p.getByLabel(/Koordinaten/)).fill('51.11317, 13.66243');
  await vis(p.getByRole('textbox', { name: /^Name/ })).fill(OWN); await vis(p.getByRole('textbox', { name: /Notiz/ })).fill(NOTE);
  await tap(p, /^Ort speichern/);
  await until(() => M3(p, ({ vault }, n) => vault.data.own.some(o => o.name === n) && vault.data.favs.length === 1, OWN), 'v3: Ort gespeichert');
  if (pin) {
    await M3(p, ({ shell }) => shell.go('settings')); await tap(p, /PIN (festlegen|setzen|einrichten|aktivieren)|Mit PIN schützen/i);
    const f = p.locator('input[type=password]').filter({ visible: true }); await f.first().waitFor();
    for (let i = 0; i < await f.count(); i++) await f.nth(i).fill(pin);
    await tap(p, /PIN speichern/); await until(() => M3(p, ({ vault }) => vault.mode === 'pin'), 'v3: PIN aktiv');
  }
  await p.waitForTimeout(500);
  await p.goto(BASE + '/v4/css/base.css');                             // gleiche Origin, aber keine App: v3 ist zu
  const before = await v3disk(p);
  assert.match(before, /rd3\.settings.*3\.2/); assert.equal(/"pin":\{/.test(before), !!pin, 'v3-Tresor nicht wie erwartet geschützt');

  await p.goto(APP); await see(p, /richtigen Zufahrt/i, 10000);
  await tap(p, /Aus Version 3 übernehmen/);
  if (pin) {
    const dlg = vis(p.getByRole('dialog')), field = dlg.locator('input'), ok = () => dlg.getByRole('button', { name: /^Übernehmen/ }).click();
    await field.fill('000000'); await ok(); await see(p, /Falsche PIN/);
    assert.equal(await M(p, ({ vault }) => vault.data.own.length), 0, 'falsche PIN übernimmt Daten');
    await field.fill(pin); await ok(); await tap(p, /^Ohne PIN/);
  }
  const o = await until(() => M(p, ({ vault }, n) => vault.data.own.find(o => o.name === n), OWN), 'eigener Ort übernommen', 15000);
  assert.ok(close(o, { lat: 51.11317, lon: 13.66243 }, 0.002), 'Lage des Orts verändert');
  assert.equal(await v3disk(p), before, 'Daten von Version 3 wurden verändert');
  await until(async () => await vis(p.getByLabel('Fahrzeughöhe')).inputValue() === '3,20', 'Fahrzeughöhe übernommen');
  assert.equal(await button(p, /Aus Version \d übernehmen/).count(), 0, 'bietet die Übernahme nach Erfolg noch einmal an');

  // Zu sehen auf der Oberfläche, auch nach dem Neuladen
  await tap(p, /Standort erlauben/); await sign(p).waitFor({ timeout: 20000 });
  await p.reload(); await start(s); await sign(p).waitFor({ timeout: 20000 });
  await full(p); await see(p, /Favoriten[\s\S]*Elblandklinikum Radebeul/);
  await openHit(p, OWN); await see(p, new RegExp(NOTE));
  assert.ok(close(dest(await navigated(s, () => navButton(p).click())), { lat: 51.11317, lon: 13.66243 }, 0.005), 'Navigation zum übernommenen Ort falsch');
  for (const w of [OWN, NOTE]) assert.ok(!(await disk(p)).includes(w), 'lesbar auf dem Gerät: ' + w);
  assert.equal(await v3disk(p), before, 'Daten von Version 3 wurden nachträglich verändert');
}
section('uebernahme3', 'Übernahme aus echtem v3-Stand ohne PIN, v3 bleibt unverändert', (s, p) => fromV3(s, p), { welcome: false });
section('uebernahme3p', 'Übernahme aus echtem v3-Stand mit PIN, falsche PIN übernimmt nichts, v3 bleibt unverändert', (s, p) => fromV3(s, p, PIN), { welcome: false });

// ---------- Lauf ----------
(async () => {
  const run = sections.filter(x => !only.length || only.includes(x.name));
  if (!run.length) { console.error('Abschnitte: ' + sections.map(x => x.name).join(' ')); process.exit(2); }
  fs.mkdirSync(SHOTS, { recursive: true });
  browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const failed = [], skipped = [], t0 = Date.now();
  for (const { name, title, fn, opt } of run) {
    const t = Date.now(); let s, err, timer;
    try {
      s = await session(opt); s.name = name;
      await Promise.race([fn(s, s.page), new Promise((_, no) => { timer = setTimeout(() => no(new Error('Abschnitt dauert länger als 60 s')), 60000); })]);
    } catch (e) { err = e.message.split('\n').slice(0, 30).join('\n     '); if (s) await shot(s, 'FEHLER-' + name); }
    clearTimeout(timer);
    const logs = s ? [...new Set(s.errors)].slice(0, 6) : [];
    if (err || logs.length) failed.push(name); else if (s.skip) skipped.push(name);
    console.log(`${err || logs.length ? 'FAIL' : s.skip ? '--  ' : 'ok  '} ${name.padEnd(11)} ${title} (${((Date.now() - t) / 1000).toFixed(1)} s)`);
    if (err) console.log('     ' + err); else if (s.skip) console.log('     ÜBERSPRUNGEN: ' + s.skip);
    for (const l of logs) console.log('     Konsole: ' + l.slice(0, 220));
    await s?.ctx.close().catch(() => {});
  }
  await browser.close();
  const l = [...new Set(leaks)];
  console.log(`${l.length ? 'FAIL' : 'ok  '} datenschutz Wächter über alle Abschnitte (fremde Hosts, genaue Position, private Namen, Suchtexte, Bedarf)`);
  for (const x of l) console.log('     ' + x);
  console.log(`\n${run.length - failed.length - skipped.length}/${run.length} Abschnitte bestanden${skipped.length ? `, ${skipped.length} übersprungen (${skipped.join(' ')})` : ''} in ${((Date.now() - t0) / 1000).toFixed(0)} s${failed.length ? '; rot: ' + failed.join(' ') : ''}`);
  process.exit(failed.length || l.length ? 1 : 0);
})();
