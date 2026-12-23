// Prüfergebnis: Abschnitt in der Zielansicht (mountCheck) und eigene Ansicht „check“.
// Meldungen sind Fremdtext: nur über html`` ausgeben, Links nur http(s).
import { $, html, raw, render, toast, on as delegate } from '../core/dom.js';
import { fmtM } from '../core/geo.js';
import { on, origin, state } from '../core/state.js';
import { catalog } from '../data/catalog.js';
import { vault } from '../data/vault.js';
import { check } from '../check/check.js';
import { icon } from './icons.js';
import { go, modal, view } from './shell.js';

const ico = n => raw(icon(n));
const hasKey = () => vault.status === 'open' && !!vault.data.apiKey;

/** Beim Losfahren im Hintergrund prüfen, falls eingeschaltet */
export function autoCheck(p) { if (state.settings.autoCheck && origin()) check.run(p); }

/** Frage in der Claude-App öffnen. Direkt aus dem Tipp aufrufen. */
export async function askClaude(p) {
  if (!origin()) { toast('Erst Standort abwarten oder einen Startpunkt wählen.', 5000); return; }
  const { opened, copied } = await check.openInClaude(p);
  if (opened) { if (copied) toast('Die Frage ist auch kopiert. Ist das Feld in Claude leer, füg sie dort ein.', 8000); return; }
  const share = check.canShare();
  await modal({
    title: 'Claude ist nicht aufgegangen',
    body: copied ? 'Die Frage ist kopiert. Öffne Claude selbst und füg sie dort ein.' : share ? 'Du kannst die Frage stattdessen teilen.' : 'Prüf, ob die Claude-App installiert ist.',
    actions: [{ label: 'Schließen', value: null, kind: 'linie' }, ...(share ? [{ label: 'Frage teilen', value: () => check.share(p).then(() => true), kind: 'stark' }] : [])],
  });
}

const safeUrl = u => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x : null; } catch { return null; } };
const link = (u, text) => { const x = safeUrl(u); return x && html`<a href="${x.href}" target="_blank" rel="noopener noreferrer">${text || x.hostname.replace(/^www\./, '')}</a>`; };
const row = ({ bad, sign, head, lines = [], url }) => html`<li class="meldung${bad ? ' zu' : ''}">${ico(sign || (bad ? 'closed' : 'works'))}<div><b>${head}</b>${lines.filter(Boolean).map(t => html`<p>${t}</p>`)}${link(url)}</div></li>`;
const official = w => row({
  bad: w.blocked || w.narrow, sign: w.narrow && !w.blocked ? 'width' : '',
  head: (w.blocked && !/sperr/i.test(w.title + w.sub) ? 'Gesperrt: ' : '') + (w.road && !w.title.startsWith(w.road) ? w.road + ' ' : '') + w.title,
  lines: [w.narrow && `Nur ${fmtM(w.narrow)} breit, dein Fahrzeug braucht ${fmtM(state.settings.vw)}.`, w.sub, w.text, w.zeitraum],
});
/** „Durchfahrt 3,20 m hoch“ */
export const limitText = l => 'Durchfahrt ' + [l.h && fmtM(l.h) + ' hoch', l.w && fmtM(l.w) + ' breit'].filter(Boolean).join(', ');
const limit = l => row({ bad: l.bad, sign: l.h ? 'height' : 'width', head: limitText(l), lines: [l.name, l.bad ? 'Dein Fahrzeug passt nicht durch.' : 'Das wird knapp.'] });
const group = (name, items) => items?.length ? html`<h3>${name}</h3><ul class="meldungen">${items}</ul>` : '';

function result(rec) {
  const lvl = check.level(rec), res = rec.result;
  const found = [...(res?.meldungen || [])].sort((a, b) => b.auf_strecke - a.auf_strecke);
  // Ohne API-Key fehlt nur die Websuche: genauer sagen als „unvollständig“
  const only = rec.state === 'done' && !res && rec.exact && rec.warnings.length === 1 && lvl === 'partial' && !hasKey();
  const quiet = !rec.autobahn.length && !rec.land.length && !rec.limits.length;
  const head = only ? (quiet ? 'Amtlich nichts gemeldet' : 'Amtliche Hinweise auf der Strecke') : check.title(rec);
  const sign = { sperrung: 'closed', frei: 'check', hinweise: 'works', partial: only ? (quiet ? 'check' : 'works') : 'warning' }[lvl];
  return html`<div class="banner${lvl === 'sperrung' ? ' sperrung' : lvl === 'frei' ? ' ok' : ''}">${lvl === 'running' ? html`<span class="dreher"></span>` : ico(sign)}<div><b>${head}</b>
      ${rec.start && html`<p>${rec.start} → ${rec.dest}, ${new Date(rec.t).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })} Uhr</p>`}
      ${rec.state === 'running' && html`<p>${lvl === 'running' ? 'Das dauert bis zu einer Minute. Du kannst schon losfahren.' : 'Die Suche läuft noch weiter.'}</p>`}
      ${only && html`<p>Meldungen von Gemeinden und Medien sind nicht dabei. Danach kannst du Claude fragen.</p>`}</div></div>
    ${rec.error && html`<p class="offen">${ico('warning')}<span>${rec.error}</span></p>`}
    ${!only && rec.warnings.map(w => html`<p class="offen">${ico('info')}<span>${w}</span></p>`)}
    ${group('Engstellen', rec.limits.map(limit))}
    ${group('Autobahn GmbH', rec.autobahn.map(official))}
    ${group('Freistaat Sachsen', rec.land.map(official))}
    ${group('Von Claude gefunden', found.map(m => row({ bad: m.art === 'Vollsperrung' && m.auf_strecke, head: [m.art, [m.strasse, m.ort].filter(Boolean).join(', ')].filter(Boolean).join(': '),
      lines: [m.zeitraum, !m.auf_strecke && 'Nur in der Umgebung, nicht auf deiner Strecke.', !safeUrl(m.url) && 'Quelle nicht bestätigt.'], url: m.url })))}
    ${res && !found.length && !rec.error && html`<p class="fein">Claude hat keine Meldungen von Gemeinden oder Medien gefunden.</p>`}`;
}
const decode = s => { try { return decodeURIComponent(s); } catch { return s; } };
function small(rec) {
  const c = rec.cost, urls = [...new Set(rec.citations || [])].map(safeUrl).filter(Boolean);
  return html`${urls.length > 0 && html`<details class="quellen"><summary>${urls.length === 1 ? '1 Quelle' : urls.length + ' Quellen'}</summary>${urls.map(u => link(u.href, u.hostname.replace(/^www\./, '') + (u.pathname.length > 1 ? decode(u.pathname).slice(0, 60) : '')))}</details>`}
    <p class="fein">${check.HINT}</p>
    ${(rec.landStand || rec.land.length > 0) && html`<p class="fein">Amtliche Sperrungen: ${rec.landStand && 'Stand ' + rec.landStand + ', '}${link(check.QUELLE_URL, check.QUELLE) || check.QUELLE}</p>`}
    ${c && html`<p class="fein">Kosten dieser Prüfung: ${c.unknown ? 'nicht vollständig erfasst' : 'ca. ' + (c.usd * 100).toFixed(1).replace('.', ',') + ' US-Cent'}, ${c.searches === 1 ? '1 Suche' : c.searches + ' Suchen'}.</p>`}`;
}

/**
 * Prüfergebnis samt Knöpfen in ein Element setzen; hält sich selbst aktuell.
 * @param {HTMLElement} el
 * @param {object} p Ziel
 * @param {object} ctx Kontext der Ansicht
 */
export function mountCheck(el, p, ctx) {
  const draw = () => {
    const rec = check.get(p), run = rec?.state === 'running', from = !!origin(), open = $('.quellen', el)?.open;
    render(el, html`<div aria-live="polite">${rec ? result(rec) : html`<p class="fein">${!from ? 'Für die Prüfung braucht die App deinen Standort oder einen Startpunkt.' : hasKey() ? 'Amtliche Meldungen und Websuche mit Claude. Das dauert bis zu einer Minute.' : 'Amtliche Meldungen der Autobahn und des Freistaats, abgeglichen mit deiner Route.'}</p>`}</div>
      <div class="btns"><button type="button" class="btn linie" data-check="run" ${run || !from ? raw('disabled') : ''}>${ico(rec ? 'refresh' : 'works')}${run ? 'Prüft …' : rec ? 'Neu prüfen' : 'Strecke prüfen'}</button>
        <button type="button" class="btn linie" data-check="ask">${ico('claude-neutral')}In Claude fragen</button></div>
      ${rec && small(rec)}`);
    if (open && $('.quellen', el)) $('.quellen', el).open = true;
  };
  draw();
  ctx.on(['check', 'settings'], draw);
  let had = !!origin(); ctx.on(['pos', 'ref'], c => { if (c.has('ref') || had !== !!origin()) { had = !!origin(); draw(); } });
  // Beim Sperren sofort, nicht erst nach der Berührung: Ergebnisse zu eigenen Orten verschwinden
  const off = on('vault', draw); ctx.signal.addEventListener('abort', off);
  delegate(el, 'click', '[data-check]', (e, b) => { if (b.dataset.check === 'ask') askClaude(p); else check.run(p, { force: true }); });
}

view('check', {
  title: 'Strecke prüfen', snap: 'full',
  async mount(el, { id }, ctx) {
    await catalog.load();
    if (vault.status === 'init') await vault.open();
    if (ctx.signal.aborted) return;
    const p = catalog.get(id);
    if (!p) { render(el, html`<p>Dieses Ziel ist gerade nicht verfügbar.</p>`); return; }
    render(el, html`<p class="pruef-ziel">${p.name}</p><div class="pruefung"></div><div class="btns"><button type="button" class="btn breit" data-go>${ico('own')}Ziel ansehen</button></div>`);
    check.prepare(p); mountCheck($('.pruefung', el), p, ctx);
    delegate(el, 'click', '[data-go]', () => go('detail', { id }));
    return on('vault', () => { if (!catalog.get(id)) go('home'); });   // Name eines eigenen Orts nicht stehen lassen
  },
});
