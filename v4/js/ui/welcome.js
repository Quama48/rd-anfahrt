// Erststart: eine Seite im Sheet über der echten Karte. Standort erst nach dem Tipp.
import { view, go, app } from './shell.js';
import { $, html, render, toast } from '../core/dom.js';
import { LS, state, setSettings } from '../core/state.js';
import { vault } from '../data/vault.js';
import { icon } from './icons.js';
import { takeLegacy, legacyHint, olds, importBlock, bindImport, navSeg, parseMetres, metres } from './settings.js';

// Nur Safari auf iOS: installiert braucht es keinen Hinweis, andere Browser dort haben andere Menüs.
const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const safariTab = ios && !navigator.standalone && !matchMedia('(display-mode: standalone)').matches && !/CriOS|FxiOS|EdgiOS/.test(navigator.userAgent);

view('welcome', {
  head: false,
  snap: 'half',
  peek: 440,
  mount(el, params, ctx) {
    render(el, html`
      <h1 class="w-title">Schnell zur richtigen Zufahrt.</h1>
      <p class="w-lead">Die nächste Notaufnahme mit Fahrzeit, ein Tipp startet die Navigation. Fast alles geht offline.</p>
      <div class="set-dims">${[['vh', 'Fahrzeughöhe'], ['vw', 'Breite mit Spiegeln']].map(([k, l]) => html`<label class="feld"><span>${l}</span>
        <span class="set-dim"><input name="${k}" inputmode="decimal" autocomplete="off" value="${metres(state.settings[k])}"><i>m</i></span></label>`)}</div>
      <p class="set-hint">Typischer RTW, wichtig für Engstellen.</p>
      <div class="w-nav" role="radiogroup" aria-labelledby="w-nav"><b id="w-nav">Navigation mit</b>${navSeg()}</div>
      <div class="w-old"></div>
      ${importBlock()}
      <p class="set-hint">Ersetzt keine Leitstelle. Während der Fahrt bedient nur der Beifahrer.</p>
      ${safariTab ? html`<div class="banner">${icon('share')}<div><b>Wie eine App nutzen</b><p>Teilen-Symbol antippen, dann „Zum Home-Bildschirm“. Dort hat jede Version ihren eigenen Speicher: Vorhandene Daten liest du dort als Datei ein.</p></div></div>` : ''}`);
    render(ctx.foot, html`<button type="button" class="btn stark breit w-go">${icon('locate')}Standort erlauben und loslegen</button>`);

    const old = () => {
      // Die Übernahme bringt evtl. andere Fahrzeugmaße mit
      for (const k of ['vh', 'vw']) { const i = $(`[name=${k}]`, el); if (i !== document.activeElement) i.value = metres(state.settings[k]); }
      if (vault.status !== 'open') return;
      // Nach Version 3 nicht noch nach älteren fragen: Das meiste ist schon dabei, der Rest steht in den Einstellungen
      const l = vault.legacy(), k = l.done.v3 ? null : olds(l)[0];
      render($('.w-old', el), k ? html`<button type="button" class="btn linie breit" data-old="${k}">${icon('download')}Aus Version ${k[1]} übernehmen</button>` : legacyHint(l));
    };
    old(); ctx.on(['vault'], old);
    bindImport(el, old);

    el.addEventListener('change', e => {
      const t = e.target;
      if (t.name === 'navApp') setSettings({ navApp: t.value });
      if (t.name !== 'vh' && t.name !== 'vw') return;
      const v = parseMetres(t.value);
      t.setAttribute('aria-invalid', v == null);
      if (v == null) toast('Bitte zwischen 1,50 und 5,00 m angeben.'); else { setSettings({ [t.name]: v }); t.value = metres(v); }
    });
    el.addEventListener('click', e => { const b = e.target.closest('[data-old]'); if (b) takeLegacy(b.dataset.old).then(old); });
    ctx.foot.addEventListener('click', e => {
      if (!e.target.closest('.w-go')) return;
      app.startGps(); LS.set('welcome', true); go('home', {}, { replace: true });
    });
  },
});
