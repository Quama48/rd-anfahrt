// Schritte des WebKit-Prüfstands. Start nur über run.sh (Xvfb, Aufräumen). Keine Abhängigkeiten: WebDriver ist schlichtes HTTP.
import { spawn, execFileSync } from 'node:child_process';
import { inflateSync } from 'node:zlib';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url)), V4 = path.resolve(HERE, '../..');
const OUT = process.env.OUT, only = process.argv.slice(2);
const COPY = path.join(OUT, 'kopie'), PROFILE = path.join(OUT, 'profil');
const GPS = '51.10443,13.64281,12', RADEBEUL = 'w478312798', PIN = '246813', OWN = 'Zzgeheimhof', NOTE = 'Torcode 90817';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const t0 = Date.now(), results = [];

// ---------- Kopie der App mit passender Dateiliste ----------
fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(COPY, { recursive: true });
fs.cpSync(V4, path.join(COPY, 'v4'), { recursive: true, filter: f => !/^(tests|tools)$/.test(path.relative(V4, f)) });
console.log('Kopie: ' + execFileSync('python3', [path.join(V4, 'tools/sw_manifest.py'), path.join(COPY, 'v4')], { encoding: 'utf8' }).trim());

// ---------- Server mit Range, abschaltbar ----------
const TYPE = { html: 'text/html; charset=utf-8', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', json: 'application/json', webmanifest: 'application/manifest+json', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', woff2: 'font/woff2' };
let netOn = true, dropped = 0, gone = '';
const PROBE = `<script>setTimeout(()=>{throw new Error('Absicht')},50)</script><!doctype html><meta charset="utf-8"><title>probe</title>${[0, 500, 900, 1200, 1500].map(t => `<p><button id="b${t}" onclick="setTimeout(()=>window.open('https://example.org/p${t}','_blank','noopener'),${t})">${t}</button>`).join('')}`;
const server = http.createServer((q, r) => {
  if (!netOn) { dropped++; q.socket.destroy(); return; }
  const p = decodeURIComponent(new URL(q.url, 'http://x').pathname);
  if (gone && p.endsWith(gone)) { r.writeHead(404); r.end(); return; }
  if (p === '/probe.html') { r.writeHead(200, { 'Content-Type': TYPE.html }); r.end(PROBE); return; }
  const f = path.join(COPY, p.endsWith('/') ? p + 'index.html' : p);
  let st; try { st = f.startsWith(COPY + '/') && fs.statSync(f); } catch { /* fehlt */ }
  if (!st || !st.isFile()) { r.writeHead(404); r.end(); return; }
  const h = { 'Content-Type': TYPE[f.split('.').pop()] || 'application/octet-stream', 'Accept-Ranges': 'bytes', 'Last-Modified': st.mtime.toUTCString(), 'Cache-Control': 'max-age=0' };
  const m = /^bytes=(\d+)-(\d*)$/.exec(q.headers.range || '');
  if (m) {
    const a = +m[1], b = Math.min(m[2] ? +m[2] : Infinity, st.size - 1);
    r.writeHead(206, { ...h, 'Content-Range': `bytes ${a}-${b}/${st.size}`, 'Content-Length': b - a + 1 });
    fs.createReadStream(f, { start: a, end: b }).pipe(r);
  } else { r.writeHead(200, { ...h, 'Content-Length': st.size }); fs.createReadStream(f).pipe(r); }
});
await new Promise(ok => server.listen(0, '127.0.0.1', ok));
const BASE = `http://localhost:${server.address().port}`, APP = BASE + '/v4/';

// ---------- WebDriver ----------
class Browser {
  constructor(name, profile, env) { Object.assign(this, { name, profile, env }); }
  async open() {
    fs.mkdirSync(this.profile, { recursive: true });
    this.port = 20000 + Math.floor(Math.random() * 20000);
    this.drv = spawn('WebKitWebDriver', ['-p', String(this.port)], { stdio: 'ignore', env: { ...process.env, RD_PROFILE: this.profile, LANG: 'C.UTF-8', ...this.env } });
    this.evMark = this.events().length;
    for (let i = 0; ; i++) { await sleep(200); try { await this.wd('GET', '/status'); break; } catch (e) { if (i > 40) throw e; } }
    const s = await this.wd('POST', '/session', { capabilities: { alwaysMatch: { 'webkitgtk:browserOptions': { binary: path.join(HERE, 'browser.py'), args: ['--automation'] } } } }, 40000);
    this.version = s.capabilities.browserVersion; this.base = '/session/' + s.sessionId;
    await this.wd('POST', this.base + '/timeouts', { script: 90000, pageLoad: 60000, implicit: 0 });
    return this;
  }
  async wd(method, url, body, ms = 100000) {
    const r = await fetch(`http://127.0.0.1:${this.port}${url}`, { method, body: body && JSON.stringify(body), signal: AbortSignal.timeout(ms) }), j = await r.json();
    if (j.value?.error) throw new Error(j.value.error + ': ' + (j.value.message || '').split('\n')[0]);
    return j.value;
  }
  goto(u) { return this.wd('POST', this.base + '/url', { url: u }); }
  reload() { return this.wd('POST', this.base + '/refresh', {}); }
  /** fn läuft in der Seite, darf async sein; m = Module der laufenden App */
  async js(fn, arg = null) {
    const src = `const [src,arg,cb]=[arguments[0],arguments[1],arguments[arguments.length-1]];(async()=>{
      const m=async()=>{const [a,b,c,d,e,f]=await Promise.all(['data/catalog.js','data/vault.js','core/state.js','ui/shell.js','route/router.js','core/offline.js'].map(p=>import('/v4/js/'+p)));return{catalog:a.catalog,vault:b.vault,state:c,shell:d,router:e.router,offline:f.offline}};
      const res=await (${fn})(arg,m);return res===undefined?null:res})().then(v=>cb({v}),e=>cb({e:String(e&&e.message||e)}))`;
    const r = await this.wd('POST', this.base + '/execute/async', { script: src, args: ['', arg] });
    if (r?.e) throw new Error('in der Seite: ' + r.e); return r?.v;
  }
  async find(css) { const e = await this.wd('POST', this.base + '/element', { using: 'css selector', value: css }); return Object.values(e)[0]; }
  /** Echter Klick mit Nutzergeste */
  async click(css) { await this.wd('POST', `${this.base}/element/${await this.find(css)}/click`, {}); }
  /** Klick auf sichtbaren Knopf mit passendem Text oder aria-Namen */
  async tap(re, root = 'body') {
    await until(() => this.js(([s, f, root], m) => {
      document.querySelectorAll('[data-pruef]').forEach(e => e.removeAttribute('data-pruef'));
      const rx = new RegExp(s, f), list = [...document.querySelectorAll(root)].flatMap(x => [...x.querySelectorAll('button,a,summary')]);
      const b = list.find(e => e.getClientRects().length && !e.disabled && rx.test((e.getAttribute('aria-label') || e.innerText).replace(/\u00ad/g, '').trim()));
      if (!b) return false; if (b.closest('.view-body') && document.querySelector('#app').dataset.snap !== 'full') { m().then(x => x.shell.sheet.snap('full', { instant: true })); return false; }
      b.scrollIntoView({ block: 'center' }); b.setAttribute('data-pruef', ''); return true;
    }, [re.source, re.flags, root]), 'Knopf ' + re);
    // Erst tippen, wenn sich darüber nichts mehr verschiebt
    let old = ''; await until(async () => { const r = await this.js(() => { const b = document.querySelector('[data-pruef]')?.getBoundingClientRect(); return b ? b.x + ',' + b.y : ''; }), ok = r && r === old; old = r; return ok; }, 'Knopf ' + re + ' steht still', 5000);
    await this.click('[data-pruef]');
  }
  async type(css, text) { const id = await this.find(css); await this.wd('POST', `${this.base}/element/${id}/clear`, {}).catch(() => {}); await this.wd('POST', `${this.base}/element/${id}/value`, { text }); }
  text(css = 'body') { return this.js(c => [...document.querySelectorAll(c)].map(e => e.innerText).join('\n').replace(/\u00ad/g, ''), css); }
  go(name, params = {}) { return this.js(async ([n, p], m) => { (await m()).shell.go(n, p); }, [name, params]); }
  async shot(name) { const b = Buffer.from(await this.wd('GET', this.base + '/screenshot'), 'base64'); fs.writeFileSync(path.join(OUT, name + '.png'), b); return b; }
  log(f) { try { return fs.readFileSync(path.join(this.profile, f), 'utf8'); } catch { return ''; } }
  events() { return this.log('events.jsonl').split('\n').filter(Boolean).map(l => JSON.parse(l)); }
  /** Neue Fehler und Warnungen der Seite seit dem letzten Aufruf */
  errors() {
    const all = this.events(), out = all.slice(this.evMark).filter(e => e.kind === 'console').map(e => e.text); this.evMark = all.length;
    return [...new Set(out)];
  }
  async close() {
    if (this.base) await this.wd('DELETE', this.base, undefined, 6000).catch(() => {});
    this.drv?.kill(); await sleep(400);
    // Der eigene Browser beendet sich beim Sitzungsende selbst (browser.py); falls nicht, räumt run.sh seine Prozessgruppe ab
  }
}

// ---------- Schritte ----------
class Missing extends Error {}
const must = (v, what) => { if (!v) throw new Error(what); return v; };
async function until(fn, what, ms = 10000) {
  const end = Date.now() + ms; let last;
  for (;;) {
    try { const v = await fn(); if (v) return v; last = null; } catch (e) { last = e; }
    if (Date.now() > end) throw new Error('nicht eingetreten: ' + what + (last ? ` (${last.message})` : ''));
    await sleep(250);
  }
}
let br;
async function step(name, fn) {
  const t = Date.now(); let mark = 'ok  ', note = '';
  try { note = await fn() || ''; } catch (e) {
    mark = e instanceof Missing ? 'fehlt' : 'FAIL'; note = e.message;
    if (mark === 'FAIL') await br?.shot('FEHLER-' + name.replace(/\W+/g, '-')).catch(() => {});
  }
  results.push({ name, mark });
  console.log(`${mark.padEnd(5)} ${name.padEnd(30)} ${((Date.now() - t) / 1000).toFixed(1).padStart(5)} s  ${note}`);
}
const ready = () => until(() => br.js(async (a, m) => { const { catalog, vault } = await m(); return catalog.points?.length > 100 && vault.status !== 'init'; }), 'Katalog und Tresor geladen', 25000);
const signReady = () => until(() => br.js(() => { const l = document.querySelector('.wegweiser.gross')?.getAttribute('aria-label') || ''; return /ca\. \d+ Minuten/.test(l) && l; }), 'Wegweiser mit Fahrzeit', 40000);
const noErrors = () => { const e = br.errors(); must(!e.length, 'Konsole: ' + e.slice(0, 4).join(' | ')); };
/** Anzahl deutlich verschiedener Farben im Streifen y0…y1 (Kartenfläche) */
function colours(png, y0, y1) {
  let w = 0, bpp = 3, idat = [];
  for (let o = 8; o < png.length;) { const n = png.readUInt32BE(o), t = png.toString('latin1', o + 4, o + 8), d = png.subarray(o + 8, o + 8 + n); if (t === 'IHDR') { w = d.readUInt32BE(0); bpp = d[9] === 6 ? 4 : 3; } if (t === 'IDAT') idat.push(d); o += n + 12; }
  const raw = inflateSync(Buffer.concat(idat)), line = w * bpp; let prev = Buffer.alloc(line); const count = new Map();
  for (let y = 0; y < y1; y++) {
    const f = raw[y * (line + 1)], cur = Buffer.from(raw.subarray(y * (line + 1) + 1, (y + 1) * (line + 1)));
    for (let x = 0; x < line; x++) {
      const a = x >= bpp ? cur[x - bpp] : 0, b = prev[x], c = x >= bpp ? prev[x - bpp] : 0, p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
      cur[x] = cur[x] + [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][f];
    }
    if (y >= y0) for (let x = 0; x < line; x += bpp) { const k = (cur[x] >> 3) << 10 | (cur[x + 1] >> 3) << 5 | cur[x + 2] >> 3; count.set(k, (count.get(k) || 0) + 1); }
    prev = cur;
  }
  return [...count.values()].filter(n => n > 15).length;
}
const newEvents = async (n, test, what, ms = 4000) => until(() => br.events().slice(n).find(test), what, ms);

async function common() {   // in jeder App-Sitzung gleich
  await step('Karte zeichnet', async () => {
    let n = 0; await until(async () => (n = colours(await br.shot('karte-' + br.name), 70, 330)) > 45, 'Karte zeigt Kacheln, nicht nur Marken', 25000);
    must(await br.js(() => !document.documentElement.classList.contains('ohne-karte')), 'App läuft ohne Karte'); return n + ' Farbtöne in der Kartenfläche';
  });
}

const sessions = {
  // ---------- Durchgang mit Netz ----------
  async app() {
    br = await new Browser('app', PROFILE, { RD_GEO: GPS, RD_DARK: '1' }).open();
    console.log('WebKitGTK ' + br.version);
    await step('Seite lädt ohne Skriptfehler', async () => {
      await br.goto(APP); await until(async () => /Standort erlauben/.test(await br.text()), 'Erststart sichtbar', 20000); await sleep(1500);
      const s = await br.js(() => ({ w: innerWidth, h: innerHeight, ua: navigator.userAgent, dark: matchMedia('(prefers-color-scheme: dark)').matches })); must(s.w === 390 && s.h === 844, 'Fenster ' + s.w + '×' + s.h);
      await br.shot('erststart'); noErrors(); await still(); return `${s.w}×${s.h}, dunkel ${s.dark}`;
    });
    await step('Erststart bis Start', async () => { await br.tap(/Standort erlauben/); const l = await signReady(); must(/Radebeul/.test(l), 'falsches Haus: ' + l); return l; });
    await common();
    await step('Schrift und Formen', async () => {
      const s = await br.js(async () => { await document.fonts.ready; const w = document.querySelector('.wegweiser.gross'); return { fonts: [...document.fonts].filter(f => f.status === 'loaded').map(f => f.family.replace(/["']/g, '') + ' ' + f.weight), clip: getComputedStyle(w).clipPath, wide: document.documentElement.scrollWidth, bottom: w.getBoundingClientRect().bottom }; });
      must(s.fonts.some(f => /Semi Condensed 700/.test(f)) && s.fonts.some(f => /^Barlow \d/.test(f)), 'Barlow nicht geladen: ' + s.fonts); must(/polygon/.test(s.clip), 'Wegweiser ohne Spitze: ' + s.clip); must(s.wide <= 390, 'Seite breiter als das Fenster: ' + s.wide); must(s.bottom <= 844, 'Wegweiser ragt unten heraus');
      await sleep(600); await br.shot('start'); return s.fonts.length + ' Schnitte geladen';
    });
    await step('Fahrzeit aus dem Worker', async () => {
      must(!await notbetrieb(), 'Notbetrieb: Der Hauptthread hat das Straßennetz selbst geladen, der Modul-Worker läuft nicht');
      const n = await br.js(async (a, m) => { const { router } = await m(); return await router.ready && router.date; }); return 'Modul-Worker, Straßendaten ' + n;
    });
    await step('Bedarf wählen', async () => {
      const needs = await br.js(async (a, m) => ((await m()).catalog.NEEDS || []).map(n => [n.key, n.sign]));
      if (needs.length < 2) throw new Missing('noch nicht vorhanden (catalog.NEEDS hat ' + needs.length + ' Eintrag)');
      const seen = [];
      for (const [key, sign] of needs.slice(1, 4)) {
        if (!await br.js(k => !!document.querySelector(`[data-need="${k}"]`), key)) continue;
        await br.js(k => document.querySelector(`[data-need="${k}"]`).scrollIntoView({ inline: 'center', block: 'nearest' }), key); await sleep(300);
        await br.click(`[data-need="${key}"]`);
        await until(async () => (await br.text('.er')).includes(sign) || /kein Haus in Reichweite/.test(await br.text('.er')), 'Schild zeigt „' + sign + '“', 5000); seen.push(sign);
        if (seen.length === 1) { await sleep(500); await br.shot('bedarf'); }
      }
      must(seen.length, 'keine Bedarfs-Taste auf dem Start'); await br.js(async (a, m) => { (await m()).state.set({ need: 'zna' }); }); return seen.join(', ');
    });
    await step('Suche', async () => {
      await br.click('.suche input');
      for (const [q, re] of [['Uniklinik', /Universitätsklinikum|Carus/], ['Fridrichstadt', /Friedrichstadt/], ['Görlitz', /Görlitz/]]) { await br.type('.suche input', q); await until(async () => re.test(await br.text('.liste')), `„${q}“ zeigt ${re}`, 6000); }
      await br.shot('suche'); return 'Uniklinik, Tippfehler, Umlaut';
    });
    await step('Straßen suchen', async () => {
      if (!await br.js(async (a, m) => typeof (await m()).router.streets === 'function')) throw new Missing('noch nicht vorhanden (router.streets)');
      await br.type('.suche input', 'Meißner Straße');
      await until(() => br.js(() => document.querySelectorAll('[data-street]').length), 'Straßentreffer', 15000); await sleep(400); await br.shot('strassen');
      const t = (await br.text('.strassen')).split('\n').slice(0, 4).join(' / '); await br.tap(/Meißner Straße/, '.strassen');
      await until(() => br.js(() => document.querySelector('.view-spot .spot-zeit .zeit') && true), 'Ansicht „Punkt auf der Karte“ mit Fahrzeit', 15000); await sleep(700); await br.shot('punkt'); return t;
    });
    await step('Mein Standort', async () => {
      if (!await br.js(async (a, m) => { const { shell } = await m(); return shell.preload('here'); })) throw new Missing('noch nicht vorhanden');
      await br.go('here'); await until(() => br.js(() => document.querySelectorAll('.view-here .hier-wert').length), 'Koordinaten', 10000); await sleep(900); await br.shot('standort');
      const v = await br.js(() => [...document.querySelectorAll('.hier-wert')].map(e => e.innerText)), road = await br.text('.hier-strasse');
      if (v.some(x => !x)) throw new Missing('teilweise vorhanden: leere Schreibweise, ' + JSON.stringify(v)); return `${road} | ${v.join(' | ')}`;
    });
    await step('Zielansicht mit Route', async () => {
      await br.go('detail', { id: RADEBEUL }); await until(async () => /ca\.\s*\d+\s*min/.test(await br.text('.view-detail .d-zeit')), 'Fahrzeit', 20000);
      const r = await br.js(async (id, m) => { const { router, state, catalog } = await m(); const x = await router.route(state.origin(), catalog.target(id), {}); return x && { km: x.km, min: x.min, n: x.coords.length }; }, RADEBEUL);
      must(r?.n > 2, 'keine Route'); await sleep(1500); await br.shot('ziel'); return `${r.km.toFixed(1)} km, ${r.min.toFixed(0)} min, ${r.n} Punkte`;
    });
    await step('Klinik-Steckbrief', async () => {
      const has = await br.js(async (a, m) => { const { catalog } = await m(); return catalog.points.filter(p => p.cat === 'kh' && catalog.profile?.(p.id)).map(p => p.id); });
      if (!has.length) throw new Missing('noch nicht vorhanden (kein Haus hat ein Profil)');
      await br.go('detail', { id: has[0] }); await until(async () => /Zuweisung macht die Leitstelle/.test(await br.text('.d-steckbrief')), 'Steckbrief', 8000);
      await br.js(async (a, m) => { (await m()).shell.sheet.snap('full', { instant: true }); document.querySelector('.d-steckbrief').scrollIntoView(); }); await sleep(400); await br.shot('steckbrief'); return has.length + ' Häuser mit Profil';
    });
    await step('Klinikplan', async () => {
      const id = await br.js(async (a, m) => { const { catalog } = await m(); await catalog.load(); for (const p of catalog.points) if (p.plan && ((await catalog.plan(p.id))?.routes || []).length > 1) return p.id; });
      must(id, 'keine Klinik mit Plan'); await br.go('detail', { id }); await br.tap(/Klinikplan groß ansehen/);
      await until(() => br.js(() => { const i = document.querySelector('.plan-voll .plan-bild'); return i?.complete && i.naturalWidth > 200; }), 'Luftbild geladen', 10000); await sleep(600); await br.shot('klinikplan');
      const w = () => br.js(() => document.querySelector('.plan-voll .plan-bild').getBoundingClientRect().width), a = await w(); await br.click('[data-a="zoom"]'); await sleep(700); const b = await w(); must(Math.abs(a - b) > 5, 'Zoom-Knopf ändert nichts');
      await br.click('.plan-voll .pille[data-i="1"]'); await until(() => br.js(() => document.querySelector('.plan-voll .pille[data-i="1"]').getAttribute('aria-pressed') === 'true'), 'zweiter Eingang gewählt'); return `Bildbreite ${a.toFixed(0)} → ${b.toFixed(0)} px`;
    });
    await step('Navigieren öffnet Google Maps', async () => {
      // Zurück zum Start läuft über den Verlauf und kommt verzögert an: erst abwarten, sonst schließt er die Zielansicht wieder
      await br.go('home'); await until(() => br.js(() => location.hash === '#/' || location.hash === ''), 'Start', 5000); await sleep(300); await br.go('detail', { id: RADEBEUL }); await until(() => br.js(() => !!document.querySelector('.foot-detail .wegweiser')?.getClientRects().length), 'Knopf Navigieren'); const n = br.events().length; await br.click('.foot-detail .wegweiser');
      const e = await newEvents(n, e => e.kind === 'nav' && /^comgooglemaps:/.test(e.uri), 'Sprung zu comgooglemaps://'); must(e.gesture, 'Sprung ohne Nutzergeste'); return e.uri.slice(0, 60);
    });
    await step('Ohne Google Maps: Hinweis mit Knopf, Weblink nach eigenem Tipp', async () => {
      // WebKit blockt ein Fenster, das später als etwa 1 s nach dem Tipp aufgeht. Deshalb bietet die App den Weblink als Hinweis mit Knopf an.
      const n = br.events().length; await br.click('.foot-detail .wegweiser'); await sleep(2500);
      must(!br.events().slice(n).some(e => /google\.com\/maps\/dir/.test(e.uri || '')), 'Weblink ging ohne eigenen Tipp auf');
      must(await br.js(() => /Im Browser öffnen/.test(document.querySelector('#hinweise')?.innerText || '')), 'Hinweis „Im Browser öffnen“ fehlt: Ohne Google Maps passiert nach dem Tipp nichts');
      const k = br.events().length; await br.tap(/Im Browser öffnen/, '#hinweise'); await sleep(1500);
      const e = br.events().slice(k).find(e => /google\.com\/maps\/dir/.test(e.uri || '')); must(e, 'Weblink kam auch nach eigenem Tipp nicht durch'); return `Geste ${e.gesture}`;
    });
    await step('In Claude fragen', async () => {
      const n = br.events().length; await br.tap(/In Claude fragen/, '.view-detail');
      const e = await newEvents(n, e => e.kind === 'nav' && /^claude:/.test(e.uri), 'Sprung zu claude://', 5000); await sleep(1800); if (await br.js(() => !!document.querySelector('dialog[open]'))) await br.tap(/Schließen/, 'dialog');
      must(e.gesture, 'Sprung ohne Nutzergeste'); return 'mit Nutzergeste';
    });
    await step('Tresor: speichern, neu laden', async () => {
      must(await br.js(async (a, m) => (await m()).vault.change(d => { d.own.push({ id: 'uwk1', name: a[0], cat: 'own', lat: 51.11317, lon: 13.66243 }); d.notes.uwk1 = a[1]; d.favs.push('uwk1'); d.apiKey = 'sk-ant-test-WEBKIT'; }), [OWN, NOTE]), 'vault.change meldet false: ' + await br.js(async (a, m) => (await m()).vault.error));
      await br.reload(); await ready(); const r = await vaultState(); must(r.status === 'open' && r.own, 'nach Neuladen weg: ' + JSON.stringify(r));
      const k = await br.js(rawKey); must(k.key === 'CryptoKey' && k.extractable === false, 'Geräteschlüssel: ' + JSON.stringify(k)); must(!k.plain, 'Klartext in IndexedDB'); return 'Geräteschlüssel in IndexedDB, nicht exportierbar';
    });
    await step('Export', async () => {
      await br.go('settings'); await br.tap(/^Exportieren$/, '.view-settings'); await br.tap(/^Exportieren$/, 'dialog');
      const e = await newEvents(0, e => e.kind === 'download-finished', 'Datei heruntergeladen', 8000), f = decodeURIComponent((e.path || '').replace('file://', '')) || fs.readdirSync(path.join(PROFILE, 'downloads')).map(x => path.join(PROFILE, 'downloads', x))[0];
      const t = fs.readFileSync(f, 'utf8'); must(t.includes(OWN) && !t.includes('sk-ant-'), 'Inhalt falsch oder mit API-Key'); exported = f; return path.basename(f) + ' (über Download, Teilen-Menü gibt es hier nicht)';
    });
    await step('Import', async () => {
      must(exported, 'kein Export vorhanden'); await br.js(async (a, m) => (await m()).vault.change(d => { d.own = []; d.notes = {}; d.favs = []; }));
      let how = 'Dateifeld';
      try { await br.type('.view-settings .btns [data-import]', exported); } catch (e) {
        how = 'Datei per Skript ins Feld gelegt, Treiber kann es nicht: ' + e.message.slice(0, 60);
        await br.js(t => { const i = document.querySelector('.view-settings .btns [data-import]'), d = new DataTransfer(); d.items.add(new File([t], 'x.json', { type: 'application/json' })); i.files = d.files; i.dispatchEvent(new Event('change', { bubbles: true })); }, fs.readFileSync(exported, 'utf8'));
      }
      await until(async () => { const r = await vaultState(); return r.own && r.note; }, 'Ort und Notiz wieder da', 8000); return how;
    });
    await step('PIN setzen, sperren, entsperren', async () => {
      await br.go('settings'); await br.tap(/^PIN festlegen$/, '.view-settings'); await br.type('dialog [name=a]', PIN); await br.type('dialog [name=b]', PIN); let t = Date.now(); await br.tap(/^PIN speichern$/, 'dialog');
      await until(async () => (await vaultState()).mode === 'pin', 'PIN aktiv', 30000); const set = Date.now() - t; await sleep(400); await br.tap(/^Jetzt sperren$/, '.view-settings'); await until(async () => (await vaultState()).status === 'locked', 'gesperrt');
      await br.reload(); await ready(); must((await vaultState()).status === 'locked', 'nach Neuladen offen'); must(!(await br.text()).includes(OWN), 'privater Name trotz Sperre sichtbar'); must((await br.js(rawKey)).key === null, 'Geräteschlüssel liegt trotz PIN noch da');
      await br.go('settings'); await br.tap(/^Entsperren$/, '.view-settings'); await br.type('dialog input', '000000'); await br.tap(/^Entsperren$/, 'dialog'); await until(async () => /Falsche PIN/.test(await br.text('dialog')), 'falsche PIN abgelehnt', 20000);
      await br.type('dialog input', PIN); t = Date.now(); await br.tap(/^Entsperren$/, 'dialog'); await until(async () => { const r = await vaultState(); return r.status === 'open' && r.own && r.note; }, 'entsperrt, Daten da', 20000); return `setzen ${set} ms, entsperren ${Date.now() - t} ms`;
    });
    await step('Service Worker, Offline-Paket', async () => {
      await until(() => br.js(async () => !!(await navigator.serviceWorker.getRegistration('/v4/'))?.active && !!navigator.serviceWorker.controller), 'Service Worker aktiv und steuert die Seite', 40000);
      await br.js(async (a, m) => { (await m()).offline.start(); }); let s; await until(async () => (s = await br.js(async (a, m) => (await m()).offline.status())).ready, 'Paket vollständig', 90000).catch(e => { throw new Error(e.message + ' ' + JSON.stringify(s)); });
      const e = await br.js(async () => navigator.storage?.estimate?.()); packed = true; return `${s.done}/${s.total} Teile, ${(s.bytes / 1048576).toFixed(0)} MB${e?.quota ? ', Kontingent ' + (e.quota / 1048576).toFixed(0) + ' MB' : ''}`;
    });
    await step('Konsole über den Durchgang', async () => { noErrors(); must(!br.events().some(e => e.kind === 'web-process-terminated'), 'Web-Prozess abgestürzt'); });
    await br.close();
  },
  // ---------- Kaltstart ohne Netz: neuer Browserprozess, gleiches Profil, Server antwortet nicht ----------
  async offline() {
    if (!packed) { await step('Kaltstart ohne Netz', async () => { throw new Error('Offline-Paket fehlt (Sitzung „app“ muss vorher laufen)'); }); return; }
    netOn = false; server.closeAllConnections();
    br = await new Browser('offline', PROFILE, { RD_GEO: GPS, RD_DARK: '1' }).open();
    await step('Kaltstart ohne Netz', async () => { await br.goto(APP); await ready(); const l = await signReady(); return `${l} (${dropped} Anfragen ins Leere)`; });
    await common();
    await step('Ohne Netz: Suche, Plan, Worker', async () => {
      await br.type('.suche input', 'Uniklinik'); await until(async () => /Universitätsklinikum/.test(await br.text('.liste')), 'Suchtreffer'); await br.go('home');
      await br.go('plan', { id: RADEBEUL }); await until(() => br.js(() => { const i = document.querySelector('.plan-voll .plan-bild'); return i?.complete && i.naturalWidth > 200; }), 'Luftbild aus dem Speicher', 8000);
      let n = 0; await until(async () => (n = colours(await br.shot('offline-plan'), 130, 600)) > 300, 'Luftbild auch gezeichnet', 6000);
      must(!await notbetrieb(), 'Notbetrieb statt Worker'); return `Luftbild mit ${n} Farbtönen`;
    });
    await step('Tresor nach Browser-Neustart', async () => {
      must((await vaultState()).status === 'locked', 'nicht gesperrt: ' + JSON.stringify(await vaultState())); const ok = await br.js(async (pin, m) => { const { vault } = await m(); return await vault.unlock(pin) && await vault.removePin(); }, PIN); must(ok && (await vaultState()).own, 'PIN öffnet nicht'); await br.close();
      br = await new Browser('offline2', PROFILE, { RD_GEO: GPS, RD_DARK: '1' }).open(); await br.goto(APP); await ready(); const r = await vaultState(); must(r.status === 'open' && r.own, 'Geräteschlüssel übersteht den Neustart nicht: ' + JSON.stringify(r)); return 'mit PIN und mit Geräteschlüssel';
    });
    await br.close(); netOn = true;
  },
  // ---------- Hell, Standort abgelehnt ----------
  async hell() {
    br = await new Browser('hell', path.join(OUT, 'profil-hell'), { RD_GEO: 'deny' }).open();
    await step('Standort abgelehnt', async () => {
      await br.goto(APP); await br.tap(/Standort erlauben/); await until(async () => /Standort fehlt/.test(await br.text('.er')), 'Hinweis „Standort fehlt“', 15000); await ready(); await still();
      await br.js(async (a, m) => { (await m()).state.set({ ref: { lat: 51.10443, lon: 13.64281, name: 'Radebeul' } }); }); return signReady();
    });
    await step('Bilder in Hell', async () => {
      await sleep(1500); await br.shot('hell-start'); await br.go('detail', { id: RADEBEUL }); await until(async () => /ca\.\s*\d+\s*min/.test(await br.text('.d-zeit')), 'Fahrzeit', 15000); await sleep(1500); await br.shot('hell-ziel');
      await br.go('settings'); await sleep(700); await br.shot('hell-einstellungen'); noErrors();
    });
    await br.close();
  },
  // ---------- Merkt der Prüfstand überhaupt, wenn etwas kaputt ist? ----------
  async selbst() {
    br = await new Browser('selbst', path.join(OUT, 'profil-selbst'), { RD_GEO: GPS }).open();
    await step('Gegenprobe: Fehler wird gemeldet', async () => { await br.goto(BASE + '/probe.html'); await until(() => br.errors().some(e => /Absicht/.test(e)), 'absichtlicher Skriptfehler im Protokoll', 5000); });
    await step('Gegenprobe: Worker fehlt', async () => {
      gone = 'router.worker.js'; await br.goto(APP); await br.tap(/Standort erlauben/); await signReady();
      must(await notbetrieb(), 'Notbetrieb nicht erkannt'); return 'Notbetrieb im Hauptthread erkannt, Fahrzeit kommt trotzdem';
    });
    gone = ''; await br.close();
  },
  // ---------- Wie lange nach dem Tipp darf window.open() noch? ----------
  async popup() {
    br = await new Browser('popup', path.join(OUT, 'profil-popup'), {}).open();
    await step('window.open nach dem Tipp', async () => {
      await br.goto(BASE + '/probe.html'); const out = [];
      for (const t of [0, 500, 900, 1200, 1500]) { const n = br.events().length; await br.click('#b' + t); await sleep(t + 700); out.push(`${t} ms ${br.events().slice(n).some(e => (e.uri || '').endsWith('/p' + t)) ? 'geht' : 'geblockt'}`); }
      return out.join(', ');
    });
    await br.close();
  },
};
/** Keine Anfragen an die Autobahn GmbH aus dem Prüfstand */
const still = () => br.js(async (a, m) => { (await m()).state.setSettings({ autoCheck: false }); });
/** Rechnet der Hauptthread statt des Workers? Nur dann lädt das Fenster engine.js bzw. roads.bin selbst. */
const notbetrieb = () => br.js(() => performance.getEntriesByType('resource').some(e => /js\/route\/engine\.js|data\/roads\.bin$/.test(e.name)));
let exported = '', packed = false;
const vaultState = () => br.js(async (a, m) => { const { vault } = await m(); return { status: vault.status, mode: vault.mode, problem: vault.problem, own: vault.data.own.some(o => o.name === a[0]), note: Object.values(vault.data.notes).includes(a[1]) }; }, [OWN, NOTE]);
/** Rohdaten des Tresors lesen, am Modul vorbei */
const rawKey = async () => {
  const db = await new Promise((ok, no) => { const r = indexedDB.open('rd4'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); let rec, text = '';
  for (const s of db.objectStoreNames) for (const v of await new Promise(ok => { const r = db.transaction(s).objectStore(s).getAll(); r.onsuccess = () => ok(r.result); })) { if (v?.wraps) rec = v; text += JSON.stringify(v, (k, x) => x instanceof Uint8Array ? new TextDecoder('latin1').decode(x) : x); }
  db.close(); const k = rec?.wraps?.device?.key; return { key: k ? k.constructor.name : null, extractable: k?.extractable, plain: /Zzgeheimhof|Torcode|sk-ant/.test(text) };
};

let broken = false;
for (const [name, run] of Object.entries(sessions)) {
  if (only.length && !only.includes(name)) continue;
  console.log('— ' + name);
  try { await run(); } catch (e) { broken = true; console.log('FAIL  Sitzung „' + name + '“ abgebrochen: ' + e.message); await br?.close(); netOn = true; }
}
server.closeAllConnections(); server.close();
fs.rmSync(COPY, { recursive: true, force: true });
const n = m => results.filter(r => r.mark === m), red = n('FAIL');
console.log(`\n${n('ok  ').length} ok, ${red.length} rot, ${n('fehlt').length} noch nicht vorhanden, ${((Date.now() - t0) / 1000).toFixed(0)} s. Bilder: ${OUT}${red.length ? '\nRot: ' + red.map(r => r.name).join('; ') : ''}`);
process.exit(red.length ? 1 : broken ? results.length ? 1 : 2 : 0);
