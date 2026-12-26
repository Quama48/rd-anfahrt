// Kleine DOM-Helfer. html`` maskiert alles automatisch; nur raw() und verschachteltes html`` bleiben Markup.
class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
export const raw = s => new Raw(String(s ?? ''));
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const part = v => v == null || v === false || v === true ? '' : v instanceof Raw ? v.s : Array.isArray(v) ? v.map(part).join('') : esc(v);
/** html`<b>${unsicher}</b>` → Raw */
export const html = (s, ...v) => new Raw(s.reduce((a, x, i) => a + part(v[i - 1]) + x));
export const render = (el, tpl) => { el.innerHTML = part(tpl); return el; };

export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];
/** Ereignis-Delegation: on(el, 'click', '[data-id]', (e, treffer) => …) → Abmelden */
export function on(el, type, sel, fn) {
  const h = e => { const t = e.target.closest?.(sel); if (t && el.contains(t)) fn(e, t); };
  el.addEventListener(type, h); return () => el.removeEventListener(type, h);
}

let toastTimer;
/** Kurze Meldung in #toast (role=status) */
export function toast(msg, ms = 2800) {
  const t = $('#toast'); if (!t) return;
  t.textContent = msg; t.hidden = false;
  // Popover = oberste Ebene, sonst läge die Meldung unter einem offenen <dialog>
  try { t.popover = 'manual'; t.hidePopover(); t.showPopover(); } catch { /* ältere Browser: normale Ebene */ }
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, ms);
}

// „rd:left“ meldet, dass die Karten-App wirklich aufging (die Seite wurde kurz nach dem Tipp verdeckt). Erst dann darf z. B. der
// Bedarf zurückfallen: Ging die App nicht auf, muss der Wegweiser beim zweiten Tipp noch dasselbe Haus zeigen.
let navAt = 0;
globalThis.document?.addEventListener('visibilitychange', () => {
  if (document.hidden && Date.now() - navAt < 5000) { navAt = 0; document.dispatchEvent(new CustomEvent('rd:left')); }
});

/**
 * Karten-Apps öffnen. Google zuerst als App. Geht sie nicht auf, meldet das Ereignis „rd:nomaps“ den Weblink:
 * Safari blockt ein Fenster, das später als etwa 1 s nach dem Tipp geöffnet wird, deshalb braucht der Weblink einen eigenen Tipp
 * (shell.js zeigt dafür einen Hinweis mit Knopf).
 */
export function navigate(app, { lat, lon }) {
  const ll = lat.toFixed(6) + ',' + lon.toFixed(6);
  navAt = Date.now();
  if (app === 'apple') { location.href = 'https://maps.apple.com/?daddr=' + ll + '&dirflg=d'; return; }
  let left = false; const gone = () => { left = true; };
  document.addEventListener('visibilitychange', gone, { once: true });
  location.href = 'comgooglemaps://?daddr=' + ll + '&directionsmode=driving';
  setTimeout(() => {
    document.removeEventListener('visibilitychange', gone);
    if (left || document.hidden) return;
    document.dispatchEvent(new CustomEvent('rd:nomaps', { detail: { url: 'https://www.google.com/maps/dir/?api=1&destination=' + ll + '&travelmode=driving' } }));
  }, 1200);
}
