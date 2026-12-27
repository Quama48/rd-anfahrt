// Einstellungen, dazu die Tresor-Dialoge (entsperren, PIN, Übernahme), die auch Erststart und „Ort anlegen“ nutzen.
import { view, modal, confirm } from './shell.js';
import { $, $$, html, render, raw, toast } from '../core/dom.js';
import { state, setSettings } from '../core/state.js';
import { vault } from '../data/vault.js';
import { catalog } from '../data/catalog.js';
import { offline } from '../core/offline.js';
import { icon } from './icons.js';

const VERSION = '4';
const count = (n, one, many) => n + ' ' + (n === 1 ? one : many);
const day = iso => iso.split('-').reverse().join('.');
/** Vom Home-Bildschirm gestartet: dort hat jede installierte Version ihren eigenen Speicher */
const installed = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
// Typische Werte inkl. Spiegel; das eigene Fahrzeug kann abweichen, darum steht der Hinweis dabei.
const PRESETS = [['RTW', 3.05, 2.70], ['KTW', 2.65, 2.45], ['NEF', 1.95, 2.25]];
export const metres = v => v.toFixed(2).replace('.', ',');
/** "3,05" → 3.05 ; null außerhalb 1,5–5 m */
export const parseMetres = s => { const t = String(s).trim().replace(',', '.'), v = Number(t); return t && v >= 1.5 && v <= 5 ? Math.round(v * 100) / 100 : null; };

/* ---------- Tresor-Dialoge ---------- */
const BROKEN = {
  key: 'Der Geräteschlüssel passt nicht mehr zu deinen Daten.',
  data: 'Deine gespeicherten Daten sind beschädigt.',
  version: 'Deine Daten stammen aus einer neueren Version. Lade die App neu.',
  storage: 'Der Speicher des Browsers antwortet nicht. Lade die App neu oder beende den privaten Modus.',
};
export const brokenText = () => BROKEN[vault.problem] || BROKEN.data;

/** Meldung für ein false aus dem Tresor */
export const vaultError = () => ({
  save: 'Speichern fehlgeschlagen. Ist der Speicher voll?', locked: 'Erst entsperren.', broken: brokenText(), format: 'Die PIN braucht 6 bis 12 Ziffern.',
  cancel: 'Abgebrochen.', unsupported: 'Dieses Gerät kann das nicht.', pin: 'Dafür braucht es zuerst eine PIN.',
}[vault.error] || 'Das hat nicht geklappt. Es wurde nichts geändert.')
  // Beim Versuch entstand ein Passkey, der hier nichts nützt: sagen, wo man ihn wieder los wird
  + (vault.leftover ? ' Den dabei angelegten Passkey „RD Anfahrt“ kannst du in den iPhone-Einstellungen unter „Passwörter“ löschen.' : '');

/** Entsperren, falls nötig. → true, wenn der Tresor offen ist. Von überall aus einem Tipp aufrufbar. */
export async function askUnlock() {
  if (vault.status === 'init') await vault.open();
  if (vault.status === 'open') return true;
  if (vault.status === 'broken') { toast(brokenText() + ' Mehr in den Einstellungen.', 5000); return false; }
  const byPin = async d => {
    const input = $('input', d);
    if (await vault.unlock(input.value)) return true;
    input.value = ''; input.focus();
    throw new Error(vault.error === 'pin' ? 'Falsche PIN. Versuch es noch einmal.' : vaultError());
  };
  // „PIN vergessen“ liegt im Dialog-Inhalt: Er schließt den Dialog und merkt sich die Absicht.
  const body = document.createElement('div');
  render(body, html`<label class="feld"><span>PIN</span><input type="password" inputmode="numeric" autocomplete="off" maxlength="12"></label>
    <button type="button" class="btn linie breit set-gap" data-forgot>PIN vergessen</button>`);
  let forgotten = false;
  $('[data-forgot]', body).onclick = e => { forgotten = true; e.target.closest('dialog').dispatchEvent(new Event('cancel', { cancelable: true })); };
  const r = await modal({
    title: 'Entsperren', body,
    actions: [
      { label: 'Abbrechen', value: null, kind: 'linie' },
      // Face ID muss direkt aus dem Tipp kommen
      ...(vault.mode === 'pin+bio' ? [{ label: 'Face ID', kind: 'linie', value: async () => { if (await vault.unlockBio()) return true; throw new Error('Face ID hat nicht geklappt. Gib die PIN ein.'); } }] : []),
      { label: 'Entsperren', kind: 'stark', value: byPin },
    ],
  });
  if (forgotten) return forgot();
  return r === true;
}

async function forgot() {
  if (!await confirm({
    title: 'PIN vergessen?', danger: true, ok: 'Neu beginnen',
    body: 'Die PIN lässt sich nicht zurücksetzen. Eigene Orte, Notizen, Markierungen und der Claude-Schlüssel sind dann verloren. Die alten Daten bleiben verschlüsselt liegen.',
  })) return false;
  const ok = await vault.reset();
  toast(ok ? 'Neu begonnen. Du kannst jetzt eine Sicherung einlesen.' : vaultError(), 4500);
  return ok;
}

/** PIN setzen oder ändern → true bei Erfolg */
export async function pinDialog(title = 'PIN festlegen') {
  if (!await askUnlock()) return false;
  const ok = await modal({
    title,
    body: html`<p>6 bis 12 Ziffern. Vergisst du die PIN, sind deine privaten Daten weg.</p>
      <label class="feld"><span>Neue PIN</span><input type="password" inputmode="numeric" autocomplete="off" maxlength="12" name="a"></label>
      <label class="feld"><span>Wiederholen</span><input type="password" inputmode="numeric" autocomplete="off" maxlength="12" name="b"></label>`,
    actions: [{ label: 'Abbrechen', value: null, kind: 'linie' }, { label: 'PIN speichern', kind: 'stark', value: async d => {
      const a = $('[name=a]', d).value, b = $('[name=b]', d).value;
      if (!/^\d{6,12}$/.test(a)) throw new Error('Die PIN braucht 6 bis 12 Ziffern.');
      if (a !== b) throw new Error('Die beiden Eingaben sind verschieden.');
      if (!await vault.setPin(a)) throw new Error(vaultError());
      return true;
    } }],
  });
  if (ok) toast('PIN gespeichert.');
  return ok === true;
}

function summary(n) {
  const list = [[n.own, 'eigener Ort', 'eigene Orte'], [n.notes, 'Notiz', 'Notizen'], [n.marks, 'Markierung', 'Markierungen'], [n.favs, 'Favorit', 'Favoriten']]
    .filter(x => x[0]).map(x => count(...x));
  if (n.base) list.push('deine Wache');
  if (n.apiKey) list.push('Claude-Schlüssel');
  return (list.length ? 'Übernommen: ' + list.join(', ') + '.' : 'Nichts Neues gefunden.') + (n.skipped ? ` ${count(n.skipped, 'Eintrag', 'Einträge')} übersprungen.` : '');
}

/** Hinweis statt einer vergeblichen Suche: Der Stand der Vorversion ist da, aber von hier nicht zu öffnen, oder er liegt im Speicher einer anderen App. */
export const legacyHint = l => l.blocked.v3 && !l.done.v3
  ? html`<div class="banner">${icon('lock')}<div><b>Daten aus Version 3 gefunden</b><p>Sie lassen sich von hier nicht öffnen. Exportiere sie in Version 3 und lies die Datei hier ein.</p></div></div>`
  : installed && !l.v3 && !l.v2 && !l.v1 ? html`<div class="banner">${icon('info')}<div><b>Daten aus Version 3 oder 2?</b><p>Diese App sieht sie nicht: Auf dem Home-Bildschirm hat jede Version ihren eigenen Speicher. Exportiere sie dort und lies die Datei hier ein.</p></div></div>` : '';
/** Ältere Stände, die sich hier mit einem Tipp übernehmen lassen, neueste zuerst */
export const olds = l => ['v3', 'v2', 'v1'].filter(k => l[k] && !l.done[k] && !l.blocked[k]);

/** Stand aus v3/v2/v1 auf diesem Gerät übernehmen. → true, wenn übernommen */
export async function takeLegacy(which) {
  if (!await askUnlock()) return false;
  const { pin: { [which]: needsPin }, bio: { [which]: byFace } } = vault.legacy();
  const name = 'Version ' + which[1];
  let n;
  const run = async pin => { n = await vault.importLegacy(which, pin); return true; };
  if (needsPin) {
    const ok = await modal({
      title: 'Aus ' + name + ' übernehmen',
      body: html`<p>Gib die PIN ein, die du in ${name} benutzt hast. Die alten Daten bleiben unverändert.</p>
        <label class="feld"><span>Alte PIN</span><input type="password" inputmode="numeric" autocomplete="off"></label>`,
      actions: [{ label: 'Abbrechen', value: null, kind: 'linie' }, 
        // Face ID direkt aus dem Tipp, sonst lehnt iOS ab
        ...(byFace ? [{ label: 'Face ID', kind: 'linie', value: () => run() }] : []),
        { label: 'Übernehmen', kind: 'stark', value: d => { const v = $('input', d).value; if (!v) throw new Error('Gib die PIN ein.'); return run(v); } }],
    });
    if (!ok) return false;
  } else {
    try { await run(); } catch (e) { toast(e.message, 5000); return false; }
  }
  toast(summary(n), 5000);
  // Vorher mit PIN geschützt: sonst läge der Claude-Schlüssel jetzt schwächer als früher.
  if (needsPin && vault.mode === 'device' && await confirm({
    title: 'Wieder mit PIN schützen?', ok: 'PIN festlegen', cancel: 'Ohne PIN',
    body: 'In der alten Version waren deine Daten mit PIN geschützt. Lege hier wieder eine fest.',
  })) await pinDialog();
  return true;
}

/** Exportdatei (v1 bis v4) ergänzen */
export async function importFile(file) {
  if (!file || !await askUnlock()) return false;
  try {
    if (file.size > 2e7) throw new Error('Die Datei ist zu groß.');
    toast(summary(await vault.importData(await file.text())), 5000);
    return true;
  } catch (e) { toast(e.message || 'Die Datei ließ sich nicht lesen.', 6000); return false; }
}

/** Aufklappbare Anleitung mit Dateiwahl. Wo sie steht, braucht es bindImport(el). */
export const importBlock = () => html`<details class="set-more">
  <summary>Sicherung oder ältere Daten einlesen</summary>
  <p>Geht mit Dateien aus Version 4, 3 und 2: Tippe dort in den Einstellungen auf „Exportieren“, sichere die Datei in „Dateien“ und wähle sie hier aus. Auf dem Home-Bildschirm geht es nur so, weil dort jede Version ihren eigenen Speicher hat. Der Claude-Schlüssel ist nicht in der Datei, den gibst du neu ein.</p>
  <label class="btn linie breit set-file">${icon('upload')}Datei wählen<input type="file" accept=".json,application/json" class="sr" data-import></label>
</details>`;
export function bindImport(el, done) {
  el.addEventListener('change', async e => {
    if (!e.target.matches('[data-import]')) return;
    const f = e.target.files[0]; e.target.value = '';
    if (await importFile(f)) done?.();
  });
}

async function doExport() {
  const name = `rd-anfahrt-${new Date().toISOString().slice(0, 10)}.json`;
  const file = new File([vault.exportData()], name, { type: 'application/json' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); } catch (e) { if (e.name !== 'AbortError') throw new Error('Teilen hat nicht geklappt.'); }
  } else {
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: name });
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  }
  return true;
}
async function exportData() {
  if (!await askUnlock()) return;
  await modal({
    title: 'Sicherung ist nicht verschlüsselt',
    body: 'Die Datei enthält eigene Orte, Notizen und Markierungen unverschlüsselt. Der Claude-Schlüssel ist nicht dabei. Gib sie nur an Leute weiter, denen du vertraust.',
    actions: [{ label: 'Abbrechen', value: null, kind: 'linie' }, { label: 'Exportieren', kind: 'stark', value: doExport }],
  });
}

/* ---------- Baustellen-Check: gehört js/check und darf fehlen ---------- */
const checkMod = () => import('../check/check.js').then(m => m.check, () => null);

const usageText = u => u?.n ? `Diesen Monat: ${count(u.n, 'Prüfung', 'Prüfungen')}, ${count(u.searches, 'Suche', 'Suchen')}, ${count(u.fetches, 'Seite', 'Seiten')} gelesen, ${u.unknown ? 'mindestens' : 'ca.'} ${u.usd.toFixed(2).replace('.', ',')} $ (Schätzung, maßgeblich ist die Abrechnung bei Anthropic).` : 'Diesen Monat noch keine Prüfung.';

/* ---------- Ansicht ---------- */
const MB = b => (b / 1048576).toFixed(b < 10485760 ? 1 : 0).replace('.', ',') + ' MB';
const seg = (name, value, items) => html`<div class="segment">${items.map(([v, label]) =>
  html`<label><input type="radio" name="${name}" value="${v}" ${v === value ? raw('checked') : ''}>${label}</label>`)}</div>`;
const sw = (name, on, label, hint) => html`<label class="schalter"><span>${label}<small>${hint}</small></span><input type="checkbox" role="switch" name="${name}" ${on ? raw('checked') : ''}></label>`;
/** Wahl der Karten-App, auch im Erststart */
export const navSeg = () => seg('navApp', state.settings.navApp, [['google', 'Google Maps'], ['apple', 'Apple Karten']]);

view('settings', {
  title: 'Einstellungen',
  snap: 'full',
  mount(el, params, ctx) {
    const s = () => state.settings;
    let bio = false, keyMsg = '', quelle = null, diag = [], usage = null, meta = '', klinik = null;
    render(el, html`${['fz', 'look', 'offline', 'safe', 'check', 'data', 'about'].map(k => html`<section class="set-sec" data-sec="${k}"></section>`)}`);
    const sec = k => $(`[data-sec="${k}"]`, el);

    const draw = {
      fz() {
        render(sec('fz'), html`<h2>Fahrzeug</h2>
          <div class="set-dims">${[['vh', 'Höhe'], ['vw', 'Breite mit Spiegeln']].map(([k, label]) => html`<label class="feld"><span>${label}</span>
            <span class="set-dim"><input name="${k}" inputmode="decimal" autocomplete="off" value="${metres(s()[k])}"><i>m</i></span></label>`)}</div>
          <p class="set-err" role="alert" hidden>${icon('warning')}Bitte zwischen 1,50 und 5,00 m angeben.</p>
          <div class="pillen set-pills">${PRESETS.map(([n, h, w]) => html`<button type="button" class="pille" data-preset="${n}" aria-pressed="${String(s().vh === h && s().vw === w)}">${n}</button>`)}</div>
          <p class="set-hint">Typische Werte. Miss dein Fahrzeug nach: davon hängt die Warnung vor Engstellen ab.</p>`);
      },
      look() {
        render(sec('look'), html`<h2>Darstellung</h2>${seg('theme', s().theme, [['system', 'System'], ['light', 'Hell'], ['dark', 'Dunkel']])}
          <h2>Navigation mit</h2>${navSeg()}`);
      },
      offline() {
        const o = offline.status();
        const label = { ready: 'Vollständig gespeichert', loading: 'Wird geladen', paused: 'Pausiert', ask: 'Noch nicht vollständig geladen', offline: 'Keine Verbindung', full: 'Speicher voll', error: 'Fehler', idle: 'Wird geprüft', unsupported: 'Auf diesem Gerät nicht möglich' }[o.state] || o.state;
        const pct = o.bytesTotal ? Math.min(100, Math.round(o.bytes / o.bytesTotal * 100)) : 0;
        render(sec('offline'), html`<h2>Offline-Paket</h2>
          <p class="set-state ${o.ready ? 'ok' : ''}">${icon(o.ready ? 'check' : 'offline')}<b>${label}</b></p>
          ${o.bytesTotal ? html`<progress max="100" value="${pct}" aria-label="Offline-Paket">${pct} %</progress><p class="set-hint">${o.ready ? MB(o.bytesTotal) : `${MB(o.bytes)} von ${MB(o.bytesTotal)}`}</p>` : ''}
          ${o.message ? html`<p class="set-hint">${o.message}</p>` : ''}
          <div class="btns">
            ${o.state === 'unsupported' ? '' : o.state === 'loading' ? html`<button type="button" class="btn linie" data-act="pause">Pausieren</button>`
              : o.ready ? '' : html`<button type="button" class="btn stark" data-act="start">${icon('download')}${o.state === 'paused' ? 'Weiter laden' : 'Jetzt laden'}</button>`}
            ${offline.updateReady ? html`<button type="button" class="btn stark" data-act="apply">Neue Version starten</button>` : html`<button type="button" class="btn linie" data-act="reload">${icon('refresh')}App neu laden</button>`}
          </div>`);
      },
      safe() {
        const st = vault.status, pin = vault.mode !== 'device';
        let body;
        if (st === 'broken') body = html`<div class="banner sperrung">${icon('warning')}<div><b>Deine Daten sind nicht lesbar</b><p>${brokenText()}</p>
            ${['key', 'data'].includes(vault.problem) ? html`<button type="button" class="btn linie" data-act="reset">Neu beginnen</button>` : html`<button type="button" class="btn linie" data-act="hardreload">Neu laden</button>`}</div></div>`;
        else if (st === 'locked') body = html`<p class="set-hint">Gesperrt. Eigene Orte, Notizen und Claude-Schlüssel sind verborgen.</p><button type="button" class="btn stark breit" data-act="unlock">${icon('unlock')}Entsperren</button>`;
        else body = html`${vault.problem === 'missing' ? html`<div class="banner">${icon('warning')}<div><b>Der Browser hat deine Daten gelöscht</b><p>Lies unten eine Sicherung ein, wenn du eine hast.</p></div></div>` : ''}
          <p class="set-hint">${pin ? 'PIN aktiv. Die App sperrt nach 30 Minuten im Hintergrund.' : 'Deine Daten sind mit einem Schlüssel dieses Geräts verschlüsselt. Eine PIN ist freiwillig.'} Vergisst du die PIN, sind die privaten Daten weg.</p>
          <div class="btns">
            <button type="button" class="btn linie" data-act="pin">${icon('lock')}${pin ? 'PIN ändern' : 'PIN festlegen'}</button>
            ${pin ? html`<button type="button" class="btn linie" data-act="lock">Jetzt sperren</button><button type="button" class="btn rot" data-act="nopin">PIN entfernen</button>` : ''}
            ${!pin || !bio ? '' : vault.mode === 'pin+bio' ? html`<button type="button" class="btn linie" data-act="nobio">Face ID ausschalten</button>` : html`<button type="button" class="btn linie" data-act="bio">${icon('faceid')}Face ID einschalten</button>`}
          </div>`;
        render(sec('safe'), html`<h2>Schutz</h2>${body}`);
      },
      check() {
        const open = vault.status === 'open', has = !!vault.data.apiKey;
        render(sec('check'), html`<h2>Baustellen-Check</h2>
          <p class="set-hint">Mit einem Claude-Schlüssel sucht die App selbst nach Meldungen. Das kostet Guthaben bei Anthropic, nicht dein Abo. „In Claude fragen“ beim Ziel geht ohne Schlüssel und nutzt dein Claude-Abo.</p>
          ${vault.status === 'broken' ? html`<p class="set-hint">Ein Schlüssel lässt sich erst wieder speichern, wenn deine Daten lesbar sind. Siehe „Schutz“.</p>`
            : !open ? html`<button type="button" class="btn linie breit" data-act="unlock">Für den Schlüssel erst entsperren</button>` : html`
          <label class="feld"><span>Claude-Schlüssel${has ? ' (gespeichert)' : ''}</span><input type="password" name="apiKey" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="${has ? 'Neuer Schlüssel ersetzt den alten' : 'sk-ant-…'}"></label>
          <div class="btns">
            <button type="button" class="btn stark" data-act="savekey">Schlüssel speichern</button>
            ${has ? html`<button type="button" class="btn linie" data-act="testkey">Schlüssel testen</button><button type="button" class="btn rot" data-act="delkey">Entfernen</button>` : ''}
          </div>`}
          <p class="set-msg" role="status">${keyMsg}</p>
          <h3>Modell</h3>${seg('model', s().model, [['claude-sonnet-5-6', 'Sonnet 5.6'], ['claude-opus-5-6', 'Opus 5.6']])}
          <p class="set-hint">Sonnet ist günstiger und reicht meist. Opus sucht gründlicher und kostet mehr.</p>
          ${sw('autoCheck', s().autoCheck, 'Automatisch beim Losfahren', 'Prüft beim Tipp auf „Navigieren“, wenn ein Schlüssel da ist.')}
          ${sw('restrict', s().restrict, 'Quellen einschränken', 'Nur amtliche und regionale Seiten.')}
          <label class="feld" data-domains ${s().restrict ? '' : raw('hidden')}><span>Eigene Internetseiten</span><textarea name="domains" rows="2" autocapitalize="off" spellcheck="false" placeholder="z. B. freiberg.de, radiosachsen.de">${s().domains}</textarea></label>
          <p class="set-hint">${usageText(usage)}</p>
          ${diag.length ? html`<details class="set-more"><summary>Letzte Prüfung, technisch</summary>${diag.map(([t, x]) => html`<h4>${t}</h4><pre>${x}</pre>`)}</details>` : ''}`);
      },
      data() {
        const l = vault.status === 'open' ? vault.legacy() : null;
        const list = l ? olds(l) : [], hint = l ? legacyHint(l) : '';
        // Nur bei Änderung neu zeichnen: Eine offene Dateiauswahl verlöre sonst ihr Feld und die Datei käme nie an
        const key = list.join() + (hint && '|hinweis'); if (sec('data').dataset.olds === key) return; sec('data').dataset.olds = key;
        render(sec('data'), html`<h2>Sichern und Übernehmen</h2>
          <div class="btns">
            <button type="button" class="btn linie" data-act="export">${icon('share')}Exportieren</button>
            <label class="btn linie set-file">${icon('upload')}Importieren<input type="file" accept=".json,application/json" class="sr" data-import></label>
          </div>
          ${hint}
          ${list.map(k => html`<button type="button" class="btn stark breit" data-act="legacy" data-v="${k}">Aus Version ${k[1]} übernehmen</button>`)}
          ${importBlock()}`);
      },
      about() {
        render(sec('about'), html`<h2>Über</h2>
          <dl class="werte"><dt>Version</dt><dd>${VERSION}</dd><dt>Karte und Ziele</dt><dd>${meta ? day(meta) : 'unbekannt'}</dd>${klinik?.stand ? html`<dt>Klinikdaten</dt><dd>${day(klinik.stand)}</dd>` : ''}</dl>
          <p class="set-hint">RD Anfahrt ersetzt keine Leitstelle. Während der Fahrt bedient nur der Beifahrer. Fahrzeiten sind geschätzt.</p>
          <ul class="set-src">
            <li>Karte, Straßen und Orte: © OpenStreetMap-Mitwirkende, ODbL</li>
            <li>Autobahn-Meldungen: Die Autobahn GmbH des Bundes</li>
            <li>Luftbilder: GeoSN, dl-de/by-2-0</li>
            ${quelle ? html`<li><a href="${quelle.url}" target="_blank" rel="noopener">${quelle.text}</a></li>` : ''}
            <li>Kartendarstellung: MapLibre GL JS, BSD-3-Clause</li>
            <li>Schrift: Barlow, SIL Open Font License</li>
          </ul>
          ${klinik?.src.length ? html`<details class="set-more"><summary>Quellen der Klinikdaten (${klinik.src.length})</summary>
            <p>Übersicht ohne Gewähr. Die Zuweisung macht die Leitstelle.</p>
            <ul class="set-src set-links">${klinik.src.map(q => html`<li>${/^https?:/.test(q.url) ? html`<a href="${q.url}" target="_blank" rel="noopener noreferrer" aria-label="Quelle öffnen: ${q.titel}">${q.titel}</a>` : q.titel}</li>`)}</ul></details>` : ''}`);
      },
    };
    Object.values(draw).forEach(f => f());

    vault.bioAvailable().then(v => { bio = v; if (v) draw.safe(); });
    fetch(new URL('../../data/meta.json', import.meta.url)).then(r => r.json()).then(m => { meta = m.date || ''; draw.about(); }).catch(() => {});
    catalog.load().then(() => {
      // Aus den Steckbriefen gesammelt: hier steht genau das, worauf sich die Zielansicht beruft
      const src = new Map(); let stand = '';
      for (const p of catalog.points) {
        const f = p.cat === 'kh' && catalog.profile(p.id); if (!f) continue;
        stand = f.stand;
        for (const q of [...f.erSrc, ...f.caps.flatMap(c => c.src), ...(f.fachSrc || [])]) src.set(q.url || q.titel, q);
      }
      klinik = { stand, src: [...src.values()] }; draw.about();
    }).catch(() => {});
    checkMod().then(c => {
      if (!c) return;
      if (c.QUELLE) { quelle = { text: c.QUELLE, url: c.QUELLE_URL }; draw.about(); }
      try { usage = c.usage?.(); diag = c.diagnosis?.()?.log || []; } catch (e) { console.warn('Check-Info', e); }
      if (!sec('check').contains(document.activeElement)) draw.check();
    });

    // Beim Sperren wird alles neu gezeichnet, damit nichts Privates stehen bleibt.
    ctx.on(['vault'], () => { if (vault.status !== 'open') { keyMsg = ''; diag = []; } draw.safe(); draw.check(); draw.data(); });
    ctx.on(['offline', 'update'], () => draw.offline());

    const say = m => { keyMsg = m; const p = $('.set-msg', el); if (p) p.textContent = m; };

    el.addEventListener('change', e => {
      const t = e.target, n = t.name;
      if (n === 'vh' || n === 'vw') {
        const v = parseMetres(t.value);
        t.setAttribute('aria-invalid', v == null); $('.set-err', el).hidden = v != null;
        if (v == null) return;
        setSettings({ [n]: v }); t.value = metres(v);
        $$('[data-preset]', el).forEach(b => { const p = PRESETS.find(x => x[0] === b.dataset.preset); b.setAttribute('aria-pressed', s().vh === p[1] && s().vw === p[2]); });
        return;
      }
      if (['theme', 'navApp', 'model', 'domains'].includes(n)) setSettings({ [n]: t.value });
      if (n === 'autoCheck' || n === 'restrict') setSettings({ [n]: t.checked });
      if (n === 'restrict') $('[data-domains]', el).hidden = !t.checked;
      if (n === 'model') say('');
    });
    bindImport(el);

    const act = {
      pause: () => offline.pause(),
      start: () => offline.start().catch(() => toast('Laden hat nicht geklappt.')),
      apply: () => offline.apply(),
      reload: async () => { if (!await offline.reload()) toast('Ohne Netz geht das nicht. Es wurde nichts geändert.', 4000); },
      hardreload: () => location.reload(),
      unlock: () => askUnlock(),
      reset: async () => {
        if (!await confirm({ title: 'Neu beginnen?', ok: 'Neu beginnen', danger: true, body: 'Du startest leer. Die alten Daten bleiben verschlüsselt liegen.' })) return;
        toast(await vault.reset() ? 'Neu begonnen.' : vaultError(), 4000);
      },
      pin: () => pinDialog(vault.mode === 'device' ? 'PIN festlegen' : 'PIN ändern'),
      lock: () => { vault.lock(); toast('Gesperrt.'); },
      nopin: async () => {
        if (!await confirm({ title: 'PIN entfernen?', ok: 'Entfernen', danger: true, body: 'Deine Daten bleiben verschlüsselt, aber jeder mit entsperrtem Handy sieht sie. Face ID wird mit ausgeschaltet.' })) return;
        if (!await vault.removePin()) toast(vaultError());
      },
      // ohne await davor: iOS verlangt den direkten Tipp
      bio: () => vault.enableBio().then(ok => toast(ok ? 'Face ID ist an.' : vaultError(), vault.leftover ? 9000 : 4000)),
      nobio: () => vault.disableBio().then(ok => { if (!ok) toast(vaultError()); }),
      savekey: async () => {
        const input = $('[name=apiKey]', el), key = input.value.trim();
        if (!/^[\x21-\x7e]{10,300}$/.test(key)) return say('Das sieht nicht nach einem Claude-Schlüssel aus.');
        const ok = await vault.change(d => { d.apiKey = key; });
        if (ok) { input.value = ''; say('Schlüssel gespeichert.'); toast('Schlüssel gespeichert.'); } else say(vaultError());
      },
      delkey: async () => {
        if (!await confirm({ title: 'Schlüssel entfernen?', ok: 'Entfernen', danger: true })) return;
        if (!await vault.change(d => { d.apiKey = ''; })) say(vaultError());
      },
      testkey: async () => {
        say('Teste …');
        const c = await checkMod();
        if (!c?.testKey) return say('Der Test ist gerade nicht verfügbar.');
        say((await c.testKey(vault.data.apiKey, s().model)).text);
      },
      export: exportData,
      legacy: b => takeLegacy(b.dataset.v).then(ok => { if (ok) draw.data(); }),
    };
    el.addEventListener('click', e => {
      const preset = e.target.closest('[data-preset]');
      if (preset) { const [, vh, vw] = PRESETS.find(p => p[0] === preset.dataset.preset); setSettings({ vh, vw }); draw.fz(); return; }
      const b = e.target.closest('[data-act]'); if (b) act[b.dataset.act]?.(b);
    });
  },
});
