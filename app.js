'use strict';
/* RD Anfahrt Sachsen – Offline-PWA. Keine Server, keine Analyse. */
const APP_VERSION = '1.1.0';

// ---------- Kategorien ----------
const CATS = {
  kh:  {n:'Krankenhaus', i:'🏥', c:'#c62828', on:true},
  zna: {n:'Notaufnahme-Zufahrt', i:'🚑', c:'#d84315', on:true},
  rw:  {n:'Rettungswache', i:'🚨', c:'#e65100', on:true},
  hub: {n:'Hubschrauber', i:'🚁', c:'#6a1b9a', on:true},
  rp:  {n:'Rettungspunkt', i:'🌲', c:'#2e7d32', on:true},
  pfl: {n:'Pflegeheim', i:'🛏️', c:'#00838f', on:true},
  az:  {n:'Autobahn-AS', i:'🛣️', c:'#1565c0', on:true},
  fw:  {n:'Feuerwehr', i:'🚒', c:'#b71c1c', on:false},
  pol: {n:'Polizei', i:'🚓', c:'#283593', on:false},
  sch: {n:'Schule', i:'🏫', c:'#5d4037', on:false},
  bhf: {n:'Bahnhof', i:'🚉', c:'#455a64', on:false},
  eng: {n:'Engstelle', i:'⚠️', c:'#f9a825', on:false},
  own: {n:'Eigene', i:'⭐', c:'#d4a000', on:true},
};

// ---------- Konstanten Baustellen-Check ----------
const PRICES = { // $ pro 1 Mio Tokens
  'claude-sonnet-5-5': {in:2, out:10, cr:0.10, cw:2.5},
  'claude-haiku-5-5':  {in:0.10, out:0.50, cr:0.01, cw:0.125},
};
const SEARCH_PRICE = 0.01; // $ pro Websuche
const CHECK_TTL = 3*3600*1000;
const DOMAINS = [
 'mdr.de','saechsische.de','freiepresse.de','lvz.de','dnn.de','tag24.de','radiodresden.de','radioleipzig.de',
 'radiochemnitz.de','radiolausitz.de','lausitzwelle.de','wochenkurier.info','blick.de','sachsen-fernsehen.de',
 'dresden-fernsehen.de','leipzig-fernsehen.de','erzgebirge.tv','lausitznews.de','vogtland-anzeiger.de','presseportal.de',
 'sachsen.de','autobahn.de',
 'landkreis-bautzen.de','erzgebirgskreis.de','kreis-goerlitz.de','landkreisleipzig.de','landkreis-meissen.de',
 'landkreis-mittelsachsen.de','landkreis-nordsachsen.de','landratsamt-pirna.de','vogtlandkreis.de','landkreis-zwickau.de',
 'dresden.de','leipzig.de','chemnitz.de','zwickau.de','plauen.de','goerlitz.de','bautzen.de','freiberg.de','pirna.de',
 'riesa.de','hoyerswerda.de','wittich.de'];
const AUTOBAHNEN = ['A4','A13','A14','A17','A38','A72'];

const SYSTEM_PROMPT = `Du prüfst für eine Rettungsdienst-App, ob es auf einer Strecke in Sachsen aktuelle Verkehrsbehinderungen gibt, die in Navigations-Apps oft fehlen: Baustellen, Vollsperrungen, Umleitungen, Brückensperrungen, Veranstaltungen, Unwetter- oder Hochwasserschäden.

Regeln:
- Melde nur, was am angegebenen Datum gilt oder in den nächsten 24 Stunden beginnt. Ignoriere beendete Maßnahmen und Meldungen, deren Zeitraum unklar und älter als 6 Monate ist.
- Suche gezielt: Gemeindename + "Sperrung", "Baustelle" oder "Umleitung". Fasse mehrere Gemeinden in einer Suche zusammen, wenn sinnvoll. Bevorzuge Gemeinde- und Landkreis-Websites, Amtsblätter, MDR und regionale Zeitungen.
- Autobahn-Baustellen, die als "bereits bekannt" aufgeführt sind, nicht erneut suchen oder melden.
- Beachte die angegebenen Fahrzeugmaße: Fahrbahnverengungen oder Höhen-/Breitenbeschränkungen (z. B. in Baustellen), die das Fahrzeug nicht passieren kann, gelten als "sperrung" und gehören mit Maßangabe in "art"/"strasse".
- Liegt etwas nicht auf der wahrscheinlichen Strecke, sondern nur in der Nähe, setze "auf_strecke": false.
- Erfinde nichts. Jede Meldung braucht einen Quellen-Link aus deinen Suchergebnissen. Findest du nichts, ist das ein gültiges Ergebnis.
- Keine Einleitung, keine Ratschläge. Antworte ausschließlich mit diesem JSON (ohne Markdown):
{"ergebnis": "frei" | "hinweise" | "sperrung",
 "meldungen": [{"ort": "", "strasse": "", "art": "Vollsperrung|Baustelle|Umleitung|Sonstiges", "zeitraum": "", "auf_strecke": true, "quelle": "URL"}]}`;

// ---------- Zustand ----------
const S = {
  points: [], places: [], settle: [], pos: null, ref: null,
  q: '', cats: null, limit: 60,
  secure: null,       // {apiKey, own:[], notes:{}} – entschlüsselt im Speicher
  locked: false, cryptoKey: null,
  checks: {},          // laufende Checks: key -> Promise
};
const $ = s => document.querySelector(s);
const LS = {
  get(k, d){ try{ const v = localStorage.getItem('rd.'+k); return v==null ? d : JSON.parse(v);}catch{ return d; } },
  set(k, v){ localStorage.setItem('rd.'+k, JSON.stringify(v)); },
  del(k){ localStorage.removeItem('rd.'+k); },
};
const settings = Object.assign({model:'claude-sonnet-5-5', auto:true, restrict:true, domains:'', vh:3.05, vw:2.70}, LS.get('settings', {}));
const saveSettings = () => LS.set('settings', settings);

// ---------- Hilfen ----------
function toast(msg, ms=2600){ const t=$('#toast'); t.textContent=msg; t.classList.remove('hidden'); clearTimeout(t._h); t._h=setTimeout(()=>t.classList.add('hidden'), ms); }
function esc(s){ return String(s??'').replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function km(a, b, c, d){ const R=6371, r=Math.PI/180; const dp=(c-a)*r, dl=(d-b)*r;
  const x=Math.sin(dp/2)**2+Math.cos(a*r)*Math.cos(c*r)*Math.sin(dl/2)**2; return 2*R*Math.asin(Math.sqrt(x)); }
function bearing(a,b,c,d){ const r=Math.PI/180; const y=Math.sin((d-b)*r)*Math.cos(c*r);
  const x=Math.cos(a*r)*Math.sin(c*r)-Math.sin(a*r)*Math.cos(c*r)*Math.cos((d-b)*r);
  return ['N','NO','O','SO','S','SW','W','NW'][Math.round(((Math.atan2(y,x)/r)+360)%360/45)%8]; }
function fmtKm(d){ return d<1 ? Math.round(d*1000/10)*10+' m' : (d<10? d.toFixed(1).replace('.',',') : Math.round(d))+' km'; }
function norm(s){ return String(s||'').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/ß/g,'ss'); }
function uid(){ return 'u'+Date.now().toString(36)+Math.random().toString(36).slice(2,6); }
function origin(){ return S.ref ? {lat:S.ref.lat, lon:S.ref.lon} : S.pos; }

// ---------- Krypto (PIN) ----------
const b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = s => Uint8Array.from(atob(s), c=>c.charCodeAt(0));
async function deriveKey(pin, salt){
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({name:'PBKDF2', salt, iterations:310000, hash:'SHA-256'}, base, {name:'AES-GCM', length:256}, false, ['encrypt','decrypt']);
}
async function persistSecure(){
  const data = JSON.stringify(S.secure);
  if (S.cryptoKey){
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await crypto.subtle.encrypt({name:'AES-GCM', iv}, S.cryptoKey, new TextEncoder().encode(data));
    const old = LS.get('enc', null);
    LS.set('enc', {v:1, salt: old.salt, iv: b64(iv), ct: b64(ct)});
    LS.del('plain');
  } else {
    LS.set('plain', S.secure);
  }
}
async function unlock(pin){
  const e = LS.get('enc', null); if (!e) return true;
  try{
    const key = await deriveKey(pin, unb64(e.salt));
    const pt = await crypto.subtle.decrypt({name:'AES-GCM', iv: unb64(e.iv)}, key, unb64(e.ct));
    S.secure = Object.assign({zna:{}}, JSON.parse(new TextDecoder().decode(pt))); S.cryptoKey = key; S.locked = false; return true;
  }catch{ return false; }
}
async function setPin(pin){
  const salt = crypto.getRandomValues(new Uint8Array(16));
  S.cryptoKey = await deriveKey(pin, salt);
  LS.set('enc', {v:1, salt: b64(salt), iv:'', ct:''});
  await persistSecure();
}
async function removePin(){ LS.del('enc'); S.cryptoKey = null; await persistSecure(); }
function lockNow(){ if (!LS.get('enc', null)) return; S.secure = null; S.cryptoKey = null; S.locked = true; render(); }

// ---------- Daten ----------
function ownPoints(){ return (S.secure?.own || []).map(o => [o.id,'own',o.name,o.lat,o.lon,o.ort||'',o.addr||'',CATS[o.cat]?.n||'Eigener Punkt', o.cat]); }
function allPoints(){ return S.points.concat(ownPoints()); }
function findPoint(id){ return allPoints().find(p => p[0]===id); }
function nearestSettle(lat, lon, maxKm=12){
  let best=null, bd=1e9;
  for (const p of S.settle){ if (Math.abs(p[2]-lat)>0.15 || Math.abs(p[3]-lon)>0.25) continue;
    const d=km(lat,lon,p[2],p[3]); if (d<bd){ bd=d; best=p; } }
  return bd<=maxKm ? best : null;
}
function areaLabel(lat, lon){
  const s = nearestSettle(lat, lon);
  let sub = null, sd = 1e9;
  for (const p of S.places){ if (p[1]!=='s' && p[1]!=='q') continue; if (Math.abs(p[2]-lat)>0.05||Math.abs(p[3]-lon)>0.08) continue;
    const d=km(lat,lon,p[2],p[3]); if (d<sd){ sd=d; sub=p; } }
  if (s && sub && sd < 1.5 && sub[0]!==s[0]) return s[0]+'-'+sub[0];
  return s ? s[0] : 'unbekannter Ort';
}
const favs = () => LS.get('favs', []);
function toggleFav(id){ const f = favs(); const i=f.indexOf(id); if (i>=0) f.splice(i,1); else f.push(id); LS.set('favs', f); render(); }

function limitRelevant(l, extra=0.3){ return (l[2]>0 && l[2] < settings.vh+extra) || (l[3]>0 && l[3] < settings.vw+extra); }
function limitText(l){ return [l[2]?'Höhe '+l[2].toFixed(2).replace('.',',')+' m':'', l[3]?'Breite '+l[3].toFixed(2).replace('.',',')+' m':''].filter(Boolean).join(' · '); }
function limitBad(l){ return (l[2]>0 && l[2] < settings.vh+0.05) || (l[3]>0 && l[3] < settings.vw+0.05); }
function addLimitPoints(){
  S.points = S.points.filter(p=>p[1]!=='eng');
  S.limits.forEach((l,i) => { if (limitRelevant(l)) S.points.push(['l'+i,'eng',(limitBad(l)?'⛔ ':'')+limitText(l)+(l[4]?' – '+l[4]:''),l[0],l[1],l[6],l[5]||'', limitBad(l)?'Für dein Fahrzeug zu eng/niedrig':'Knapp für dein Fahrzeug']); });
}

// ---------- Standort ----------
function startGps(){
  if (!('geolocation' in navigator)){ $('#gps').textContent='kein GPS'; return; }
  navigator.geolocation.watchPosition(p => {
    const first = !S.pos;
    S.pos = {lat:p.coords.latitude, lon:p.coords.longitude, acc:p.coords.accuracy, t:Date.now()};
    $('#gps').textContent = 'GPS ±'+Math.round(p.coords.accuracy)+' m';
    if (first || !S._lastRender || Date.now()-S._lastRender > 4000) render();
  }, err => {
    $('#gps').textContent = err.code===1 ? 'GPS verweigert' : 'GPS …';
    if (err.code===1) toast('Standortzugriff verweigert – in iOS-Einstellungen › Datenschutz › Ortungsdienste erlauben.', 5000);
  }, {enableHighAccuracy:true, maximumAge:10000, timeout:30000});
}

// ---------- Liste ----------
function renderChips(){
  const box = $('#chips'); box.innerHTML='';
  for (const [k,c] of Object.entries(CATS)){
    const b = document.createElement('button'); b.className='chip'+(S.cats[k]?' on':''); b.style.setProperty('--c', c.c); b.setAttribute('aria-pressed', !!S.cats[k]);
    b.textContent = c.i+' '+c.n; b.onclick = () => { S.cats[k]=!S.cats[k]; LS.set('cats', S.cats); S.limit=60; renderChips(); render(); };
    box.appendChild(b);
  }
}
function itemHtml(p, o){
  const cat = CATS[p[1]] || CATS.own; const ic = p[1]==='own' ? (CATS[p[8]]?.i||'⭐') : cat.i;
  let dist = '';
  if (o){ const d = km(o.lat,o.lon,p[3],p[4]); dist = `<div class="dist">${fmtKm(d)}<small>${bearing(o.lat,o.lon,p[3],p[4])}</small></div>`; }
  const fav = favs().includes(p[0]);
  const sub = [p[1]==='own' ? 'Eigener Punkt' : cat.n, p[5], S.kliniken?.[p[0]] ? '🗺 Plan' : ''].filter(Boolean).join(' · ');
  return `<div class="item" data-id="${esc(p[0])}"><div class="tag" style="background:${cat.c}22">${ic}</div>
    <div class="mid"><div class="nm">${esc(p[2])}</div><div class="sub">${esc(sub)}</div></div>${dist}
    <button class="star" data-fav="${esc(p[0])}" aria-label="Favorit">${fav?'★':'☆'}</button></div>`;
}
function render(){
  S._lastRender = Date.now();
  const o = origin();
  const q = norm(S.q).trim(); const words = q ? q.split(/\s+/) : [];
  const fset = new Set(favs());
  const match = p => {
    if (!words.length) return true;
    const h = norm(p[2]+' '+p[5]+' '+p[6]+' '+(CATS[p[1]]?.n||''));
    return words.every(w => h.includes(w));
  };
  const all = allPoints();
  let favList = all.filter(p => fset.has(p[0]) && match(p));
  let rest = all.filter(p => !fset.has(p[0]) && (S.cats[p[1]] ?? true) && match(p));
  if (o){
    const byDist = arr => arr.map(p=>[km(o.lat,o.lon,p[3],p[4]),p]).sort((a,b)=>a[0]-b[0]).map(x=>x[1]);
    favList = byDist(favList); rest = byDist(rest);
  }
  else { rest.sort((a,b)=>a[2].localeCompare(b[2],'de')); }
  let h = '';
  if (favList.length) h += `<div class="sec">Favoriten</div>` + favList.map(p=>itemHtml(p,o)).join('');
  const lockedFavs = S.locked ? favs().filter(id=>id.startsWith('u')).length : 0;
  if (lockedFavs) h += `<div class="hint" style="margin:4px">🔒 ${lockedFavs} eigene Favoriten gesperrt</div>`;
  h += `<div class="sec">${o ? (S.ref ? 'Nächste ab Bezugspunkt' : 'In der Nähe') : (words.length ? 'Treffer' : 'Alle (Standort wird gesucht …)')}</div>`;
  h += rest.slice(0, S.limit).map(p=>itemHtml(p,o)).join('') || '<p class="hint">Nichts gefunden. Filter oben prüfen.</p>';
  if (rest.length > S.limit) h += `<button class="more" id="more">Weitere ${Math.min(60, rest.length-S.limit)} anzeigen (${rest.length-S.limit} übrig)</button>`;
  $('#list').innerHTML = h;
  const m = $('#more'); if (m) m.onclick = () => { S.limit += 60; render(); };
  // Banner
  const rb = $('#refBanner');
  if (S.ref){ rb.innerHTML = `<span class="grow">📌 Sortiert ab: <b>${esc(S.ref.name)}</b></span><button class="btn" id="refOff">Zurück zu GPS</button>`; rb.classList.remove('hidden');
    $('#refOff').onclick = () => { S.ref=null; render(); }; } else rb.classList.add('hidden');
  const lb = $('#lockBanner');
  if (S.locked){ lb.innerHTML = `<span class="grow">🔒 Eigene Punkte &amp; Baustellen-Check gesperrt</span><button class="btn" id="unl">Entsperren</button>`; lb.classList.remove('hidden');
    $('#unl').onclick = () => askPin('unlock'); } else lb.classList.add('hidden');
  renderCheckBanner();
}
$('#list').addEventListener('click', e => {
  const f = e.target.closest('[data-fav]'); if (f){ e.stopPropagation(); toggleFav(f.dataset.fav); return; }
  const it = e.target.closest('.item'); if (it) openDetail(it.dataset.id);
});
$('#search').addEventListener('input', e => { S.q = e.target.value; S.limit=60; render(); });

// ---------- Detail ----------
function mapsLinks(lat, lon){
  const ll = (+lat).toFixed(6)+','+(+lon).toFixed(6);
  return { g: 'https://www.google.com/maps/dir/?api=1&destination='+ll+'&travelmode=driving',
           gapp: 'comgooglemaps://?daddr='+ll+'&directionsmode=driving',
           a: 'https://maps.apple.com/?daddr='+ll+'&dirflg=d' };
}
function openDetail(id){
  const p = findPoint(id); if (!p) return;
  const cat = CATS[p[1]]; const o = origin(); const own = p[1]==='own';
  const note = S.secure?.notes?.[id] || (own ? (S.secure.own.find(x=>x.id===id)?.note||'') : '');
  const d = o ? km(o.lat,o.lon,p[3],p[4]) : null;
  const K = S.kliniken?.[id]; const zt = K ? znaTarget(id, K) : null;
  $('#detail').innerHTML = `
    <h2>${own ? (CATS[p[8]]?.i||'⭐') : cat.i} ${esc(p[2])}</h2>
    <div class="kv"><span>Art:</span> ${esc(own ? 'Eigener Punkt · '+(CATS[p[8]]?.n||'') : cat.n)}</div>
    ${p[5]?`<div class="kv"><span>Ort:</span> ${esc(p[5])}</div>`:''}
    ${p[6]?`<div class="kv"><span>Adresse:</span> ${esc(p[6])}</div>`:''}
    ${p[7]&&!own?`<div class="kv"><span>Info:</span> ${esc(p[7])}</div>`:''}
    <div class="kv"><span>Koordinaten:</span> ${p[3].toFixed(5)}, ${p[4].toFixed(5)}</div>
    ${d!=null?`<div class="kv"><span>Luftlinie:</span> ${fmtKm(d)} ${bearing(o.lat,o.lon,p[3],p[4])}${S.ref?' (ab Bezugspunkt)':''}</div>`:''}
    ${note?`<div class="note">${esc(note)}</div>`:''}
    <div class="row" style="margin-top:14px"><button class="btn nav" id="dNav">${zt ? 'Navigation zur Notaufnahme' : 'Navigation (Google Maps)'}</button></div>
    ${zt ? `<p class="hint">Ziel: ${esc(zt.label)}${zt.mine?' (deine Markierung)':''} · <a href="#" id="dNavMain">stattdessen zum Klinikgelände</a></p>` : ''}
    <div class="row" style="margin-top:8px">
      <button class="btn big" id="dApple">Apple Karten</button>
      <button class="btn big" id="dCheck">🚧 Baustellen prüfen</button>
    </div>
    <div class="row" style="margin-top:8px">
      <button class="btn big" id="dFav">${favs().includes(id)?'★ Favorit':'☆ Favorit'}</button>
      <button class="btn big" id="dRef">📌 Von hier sortieren</button>
    </div>
    <div class="row" style="margin-top:8px">
      ${own ? '<button class="btn big" id="dEdit">Bearbeiten</button>' : (S.locked ? '' : '<button class="btn big" id="dNote">Notiz</button>')}
      <button class="btn big" id="dCopy">Koordinaten kopieren</button>
    </div>
    <div id="dResult"></div>
    ${K ? '<div id="dPlan"></div>' : ''}
    ${!own?'<p class="hint">Daten aus OpenStreetMap – vor Ort Zufahrt prüfen. Fehler? Eigenen Punkt mit Notiz anlegen.</p>':''}`;
  $('#sheet').classList.remove('hidden');
  const L = zt ? mapsLinks(zt.lat, zt.lon) : mapsLinks(p[3], p[4]);
  $('#dNav').onclick = () => { if (settings.auto) runCheck(p, {silent:true}); openExternal(L.gapp, L.g); };
  if ($('#dNavMain')) $('#dNavMain').onclick = e => { e.preventDefault(); const M = mapsLinks(p[3], p[4]); if (settings.auto) runCheck(p, {silent:true}); openExternal(M.gapp, M.g); };
  if (K) renderPlan(id, K);
  $('#dApple').onclick = () => { if (settings.auto) runCheck(p, {silent:true}); location.href = L.a; };
  $('#dCheck').onclick = () => runCheck(p, {force:false});
  $('#dFav').onclick = () => { toggleFav(id); openDetail(id); };
  $('#dRef').onclick = () => { S.ref = {lat:p[3], lon:p[4], name:p[2]}; S.limit=60; closeSheets(); render(); window.scrollTo(0,0); };
  $('#dCopy').onclick = () => { navigator.clipboard?.writeText(p[3].toFixed(5)+', '+p[4].toFixed(5)).then(()=>toast('Kopiert')); };
  if ($('#dEdit')) $('#dEdit').onclick = () => openEdit(id);
  if ($('#dNote')) $('#dNote').onclick = () => editNote(id);
  showCheckResult(p);
}
function openExternal(appUrl, webUrl){
  // Google-Maps-App direkt öffnen; falls nicht installiert → Web-Link (öffnet App über Universal Link oder Browser)
  let left = false; const onHide = () => { left = true; };
  document.addEventListener('visibilitychange', onHide, {once:true});
  location.href = appUrl;
  setTimeout(() => { document.removeEventListener('visibilitychange', onHide); if (!left && !document.hidden) window.open(webUrl, '_blank'); }, 1200);
}
async function editNote(id){
  if (!S.secure) return;
  const cur = S.secure.notes[id] || '';
  const t = prompt('Notiz (z. B. Zufahrt, Tor-Code). Wird nur auf diesem Gerät gespeichert'+(S.cryptoKey?' (verschlüsselt).':'.'), cur);
  if (t === null) return;
  if (t.trim()) S.secure.notes[id] = t.trim(); else delete S.secure.notes[id];
  await persistSecure(); openDetail(id);
}
function closeSheets(){ document.querySelectorAll('.sheet').forEach(s=>s.classList.add('hidden')); }
document.querySelectorAll('[data-close]').forEach(b => b.onclick = () => $('#'+b.dataset.close).classList.add('hidden'));
document.querySelectorAll('.sheet').forEach(s => s.addEventListener('click', e => { if (e.target===s && s.id!=='pinSheet') s.classList.add('hidden'); }));

// ---------- Klinik-Plan ----------
function n2ll(K, q){ const b = K.bbox; return {lon: b[0]+q[0]*(b[2]-b[0]), lat: b[3]-q[1]*(b[3]-b[1])}; }
function znaTarget(id, K){
  const mine = S.secure?.zna?.[id];
  if (mine){ const ll = n2ll(K, mine); return {...ll, label:'Notaufnahme', mine:true}; }
  const r = K.routes[0]; return r ? {lat:r.lat, lon:r.lon, label:r.zna} : null;
}
function planSvg(id, K){
  const W = K.iw, H = K.ih, X = q => (q[0]*W).toFixed(1), Y = q => (q[1]*H).toFixed(1);
  const pts = a => a.map(q => X(q)+','+Y(q)).join(' ');
  const u = W/1100; // Strichstärken relativ zur Bildgröße
  let g = `<image href="${K.img}" width="${W}" height="${H}"/>`;
  g += K.outline.map(r => `<polyline points="${pts(r)}" fill="none" stroke="#fff" stroke-width="${3*u}" stroke-dasharray="${10*u} ${7*u}" opacity=".85"/>`).join('');
  K.routes.slice().reverse().forEach((r,i,arr) => { const main = i===arr.length-1;
    g += `<polyline points="${pts(r.pts)}" fill="none" stroke="${main?'#ff1744':'#ff9100'}" stroke-width="${(main?9:5)*u}" stroke-linejoin="round" stroke-linecap="round" opacity=".95"/>`; });
  for (const l of K.labels) g += `<text x="${X(l.p)}" y="${Y(l.p)}" transform="rotate(${l.a} ${X(l.p)} ${Y(l.p)})" class="pl-lbl" font-size="${20*u}">${esc(l.n)}</text>`;
  for (const q of K.gates) g += `<circle cx="${X(q.p)}" cy="${Y(q.p)}" r="${10*u}" fill="#1a73e8" stroke="#fff" stroke-width="${3*u}"/>`;
  for (const q of K.heli) g += `<g><circle cx="${X(q)}" cy="${Y(q)}" r="${16*u}" fill="#6a1b9a" stroke="#fff" stroke-width="${3*u}"/><text x="${X(q)}" y="${Y(q)}" class="pl-sym" font-size="${18*u}">H</text></g>`;
  for (const q of K.limits) g += `<text x="${X(q.p)}" y="${Y(q.p)}" class="pl-lbl warn" font-size="${18*u}">⚠ ${q.h?q.h.toFixed(1)+' m':''}${q.w?' ↔'+q.w.toFixed(1)+' m':''}</text>`;
  K.routes.forEach((r,i) => { const z = r.pts[r.pts.length-1]; const main = i===0;
    g += `<circle cx="${X(r.entry)}" cy="${Y(r.entry)}" r="${(main?13:9)*u}" fill="#00c853" stroke="#fff" stroke-width="${3*u}"/>`;
    g += `<g><circle cx="${X(z)}" cy="${Y(z)}" r="${(main?20:13)*u}" fill="${main?'#ff1744':'#ff9100'}" stroke="#fff" stroke-width="${4*u}"/><text x="${X(z)}" y="${Y(z)}" class="pl-sym" font-size="${(main?24:16)*u}">+</text></g>`; });
  const mine = S.secure?.zna?.[id];
  if (mine) g += `<g><circle cx="${X(mine)}" cy="${Y(mine)}" r="${22*u}" fill="#d500f9" stroke="#fff" stroke-width="${4*u}"/><text x="${X(mine)}" y="${Y(mine)}" class="pl-sym" font-size="${24*u}">+</text></g>`;
  // Nordpfeil, Maßstab, Quelle
  const sb = 50 / K.m_per_img * W;
  g += `<g transform="translate(${40*u} ${55*u})"><path d="M0 ${-30*u} L${14*u} ${12*u} L0 ${4*u} L${-14*u} ${12*u}Z" fill="#fff" stroke="#000" stroke-width="${2*u}"/><text y="${40*u}" class="pl-sym" font-size="${20*u}" fill="#fff">N</text></g>`;
  g += `<g transform="translate(${20*u} ${H-24*u})"><rect width="${sb}" height="${7*u}" fill="#fff" stroke="#000" stroke-width="${1.5*u}"/><text x="${sb+8*u}" y="${8*u}" class="pl-lbl" font-size="${18*u}" text-anchor="start">50 m</text></g>`;
  g += `<text x="${W-10*u}" y="${H-10*u}" class="pl-lbl" font-size="${13*u}" text-anchor="end">Luftbild © GeoSN, dl-de/by-2-0 · Karte © OSM</text>`;
  return `<svg viewBox="0 0 ${W} ${H}" class="plan-svg" role="img" aria-label="Luftbild ${esc(K.name)} mit Notaufnahme-Zufahrt">${g}</svg>`;
}
function renderPlan(id, K){
  const el = $('#dPlan'); if (!el) return;
  const mine = S.secure?.zna?.[id];
  const src = mine ? 'Deine Markierung.' : K.src==='osm' ? 'Quelle: OpenStreetMap-Eintrag – beim ersten Besuch bestätigen.' : 'Nicht verzeichnet – bitte vor Ort prüfen und markieren.';
  el.innerHTML = `<h3>Klinik-Plan</h3>
    <button class="plan-btn" id="planOpen" aria-label="Plan vergrößern">${planSvg(id, K)}</button>
    <div class="legend"><span><i style="background:#ff1744"></i>Notaufnahme</span><span><i style="background:#00c853"></i>Einfahrt</span><span><i style="background:#1a73e8"></i>Zufahrt Gelände</span>${mine?'<span><i style="background:#d500f9"></i>Deine Markierung</span>':''}</div>
    ${K.text.map(t=>`<p class="kv">${esc(t)}</p>`).join('')}
    <p class="kv"><span>Straßen ringsum:</span> ${Object.entries(K.adj).map(([d,a])=>`<b>${d}:</b> ${esc(a.join(', '))}`).join(' · ')}</p>
    <p class="hint">${src} Einbahnstraßen und Schranken sind nicht berücksichtigt.</p>`;
  $('#planOpen').onclick = () => openPlanFull(id, K);
}
let markMode = false;
function openPlanFull(id, K){
  markMode = false;
  $('#planFullBody').innerHTML = planSvg(id, K);
  $('#planMark').textContent = S.secure?.zna?.[id] ? 'Markierung ändern' : 'Notaufnahme markieren';
  $('#planUnmark').classList.toggle('hidden', !S.secure?.zna?.[id]);
  $('#planHint').textContent = 'Zum Zoomen mit zwei Fingern ziehen.';
  $('#planFull').classList.remove('hidden');
  $('#planMark').onclick = () => {
    if (S.locked){ askPin('unlock'); return; }
    markMode = true; $('#planHint').textContent = 'Tippe jetzt auf die Stelle, an der der RTW zur Notaufnahme hält.';
  };
  $('#planUnmark').onclick = async () => { delete S.secure.zna[id]; await persistSecure(); openPlanFull(id, K); openDetail(id); };
  $('#planFullBody').onclick = async e => {
    if (!markMode) return;
    const r = $('#planFullBody svg').getBoundingClientRect();
    const q = [+(((e.clientX-r.left)/r.width).toFixed(4)), +(((e.clientY-r.top)/r.height).toFixed(4))];
    if (q.some(v=>v<0||v>1)) return;
    S.secure.zna[id] = q; await persistSecure(); toast('Notaufnahme markiert – Navigation führt jetzt dorthin');
    openPlanFull(id, K); openDetail(id);
  };
}

// ---------- Eigene Punkte ----------
function parseCoords(s){
  s = String(s||'').trim(); if (!s) return null;
  try { s = decodeURIComponent(s); } catch {}
  const pats = [/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/, /@(-?\d+\.\d+),\s*(-?\d+\.\d+)/, /[?&](?:q|ll|query|destination|daddr|center)=(-?\d+\.\d+),\s*(-?\d+\.\d+)/, /(-?\d{1,2}[.,]\d{3,})\s*[,; ]\s*(-?\d{1,3}[.,]\d{3,})/];
  for (const re of pats){ const m = s.match(re); if (m){ const a=parseFloat(m[1].replace(',','.')), b=parseFloat(m[2].replace(',','.'));
    if (a>47&&a<56&&b>5&&b<16) return {lat:a, lon:b}; if (b>47&&b<56&&a>5&&a<16) return {lat:b, lon:a}; } }
  return null;
}
let editing = null;
function openEdit(id){
  if (S.locked){ askPin('unlock'); return; }
  closeSheets(); editing = id || null;
  const o = id ? S.secure.own.find(x=>x.id===id) : null;
  $('#editTitle').textContent = o ? 'Standort bearbeiten' : 'Eigener Standort';
  $('#eCat').innerHTML = Object.entries(CATS).filter(([k])=>k!=='own').map(([k,c])=>`<option value="${k}">${c.i} ${c.n}</option>`).join('') + '<option value="sonst">📍 Sonstiges</option>';
  $('#eName').value = o?.name || ''; $('#eCat').value = o?.cat || 'sonst';
  $('#eCoord').value = o ? o.lat.toFixed(6)+', '+o.lon.toFixed(6) : '';
  $('#eAddr').value = o?.addr || ''; $('#eNote').value = o?.note || '';
  $('#eDelete').classList.toggle('hidden', !o);
  $('#editSheet').classList.remove('hidden');
}
$('#btnAdd').onclick = () => openEdit(null);
$('#eHere').onclick = () => {
  if (!S.pos){ toast('Noch kein GPS-Standort'); return; }
  $('#eCoord').value = S.pos.lat.toFixed(6)+', '+S.pos.lon.toFixed(6); toast('Standort übernommen (±'+Math.round(S.pos.acc)+' m)');
};
$('#eSave').onclick = async () => {
  const name = $('#eName').value.trim(); const c = parseCoords($('#eCoord').value);
  if (!name){ toast('Bitte Namen eingeben'); return; }
  if (!c){ toast('Koordinaten nicht erkannt (Beispiel: 51.0504, 13.7373)', 4000); return; }
  const rec = {id: editing || uid(), name, cat: $('#eCat').value, lat:c.lat, lon:c.lon,
    addr: $('#eAddr').value.trim(), note: $('#eNote').value.trim(), ort: (nearestSettle(c.lat,c.lon)||[''])[0]};
  const i = S.secure.own.findIndex(x=>x.id===rec.id); if (i>=0) S.secure.own[i]=rec; else S.secure.own.push(rec);
  await persistSecure(); closeSheets(); render(); toast('Gespeichert');
};
$('#eDelete').onclick = async () => {
  if (!editing || !confirm('Diesen Standort löschen?')) return;
  S.secure.own = S.secure.own.filter(x=>x.id!==editing); LS.set('favs', favs().filter(f=>f!==editing));
  await persistSecure(); closeSheets(); render(); toast('Gelöscht');
};

// ---------- Baustellen-Check ----------
function corridor(a, b){
  // Gemeinden im Korridor (2,5 km beidseits der Luftlinie), geordnet von Start nach Ziel
  const L = km(a.lat,a.lon,b.lat,b.lon); const n = Math.max(2, Math.ceil(L/1));
  const found = new Map();
  for (let i=0;i<=n;i++){
    const t=i/n, lat=a.lat+(b.lat-a.lat)*t, lon=a.lon+(b.lon-a.lon)*t;
    for (const p of S.settle){ if (Math.abs(p[2]-lat)>0.04||Math.abs(p[3]-lon)>0.06) continue;
      if (km(lat,lon,p[2],p[3])<=2.5 && !found.has(p[0])) found.set(p[0], t); }
  }
  // Stadtfahrten: Stadtteile ergänzen (z. B. Dresden-Striesen), damit Claude gezielter suchen kann
  if (found.size < 4){
    for (let i=0;i<=n;i++){
      const t=i/n, lat=a.lat+(b.lat-a.lat)*t, lon=a.lon+(b.lon-a.lon)*t;
      for (const p of S.places){ if ((p[1]!=='s'&&p[1]!=='q') || Math.abs(p[2]-lat)>0.02||Math.abs(p[3]-lon)>0.03) continue;
        if (km(lat,lon,p[2],p[3])<=1.2){ const s = nearestSettle(p[2],p[3]); const nm = (s && s[0]!==p[0] ? s[0]+'-' : '')+p[0];
          if (!found.has(nm) && found.size < 14) found.set(nm, t); } }
    }
  }
  let list = [...found.entries()].sort((x,y)=>x[1]-y[1]).map(x=>x[0]);
  if (list.length > 15){ const step = list.length/15; list = Array.from({length:15},(_,i)=>list[Math.floor(i*step)]); }
  return {list, km:L};
}
function distToSeg(p, a, b){ // km, flache Näherung
  const kx = 111.32*Math.cos(a.lat*Math.PI/180), ky = 110.57;
  const ax=a.lon*kx, ay=a.lat*ky, bx=b.lon*kx, by=b.lat*ky, px=p.lon*kx, py=p.lat*ky;
  const dx=bx-ax, dy=by-ay; const t = Math.max(0, Math.min(1, ((px-ax)*dx+(py-ay)*dy)/((dx*dx+dy*dy)||1)));
  return Math.hypot(px-(ax+t*dx), py-(ay+t*dy));
}
async function autobahnWorks(a, b){
  const cache = LS.get('abCache', null);
  let items;
  if (cache && Date.now()-cache.t < 30*60*1000) items = cache.items;
  else {
    items = [];
    await Promise.all(AUTOBAHNEN.map(async r => { for (const svc of ['roadworks','closure']) {
      try{ const res = await fetch(`https://verkehr.autobahn.de/o/autobahn/${r}/services/${svc}`); if (!res.ok) continue;
        const j = await res.json();
        for (const w of (j[svc]||[])){
          const pts = (w.geometry?.coordinates||[]).filter((_,i,arr)=>i%5===0||i===arr.length-1).map(c=>[+c[1],+c[0]]);
          if (w.coordinate) pts.push([+w.coordinate.lat, +w.coordinate.long]);
          if (!pts.some(p=>p[0]>50.1&&p[0]<51.75&&p[1]>11.8&&p[1]<15.1)) continue;
          items.push({road:r, title:w.title||'', sub:w.subtitle||'', blocked: w.isBlocked==='true'||w.isBlocked===true, future: !!w.future,
            desc:(w.description||[]).filter(Boolean).slice(0,4).join(' · '), pts});
        } }catch{} } }));
    LS.set('abCache', {t:Date.now(), items});
  }
  return items.filter(w => !w.future && w.pts.some(p => distToSeg({lat:p[0],lon:p[1]}, a, b) <= 3));
}
function checkKey(start, p){ return Math.round(start.lat*100)+'_'+Math.round(start.lon*100)+'_'+p[0]; }
function costOf(model, usage){
  const pr = PRICES[model] || PRICES['claude-sonnet-5-5'];
  const inp = (usage.input_tokens||0)*pr.in + (usage.cache_read_input_tokens||0)*pr.cr + (usage.cache_creation_input_tokens||0)*pr.cw;
  const out = (usage.output_tokens||0)*pr.out;
  const searches = usage.server_tool_use?.web_search_requests || 0;
  return {usd: (inp+out)/1e6 + searches*SEARCH_PRICE, searches};
}
function addUsage(usd, searches){
  const m = new Date().toISOString().slice(0,7); const u = LS.get('usage', {});
  if (u.month !== m){ u.month = m; u.n = 0; u.usd = 0; u.searches = 0; }
  u.n++; u.usd += usd; u.searches += searches; LS.set('usage', u);
}
function parseJson(txt){
  const a = txt.indexOf('{'), b = txt.lastIndexOf('}'); if (a<0||b<a) return null;
  try{ return JSON.parse(txt.slice(a,b+1)); }catch{ return null; }
}
async function callClaude(userMsg){
  const model = settings.model; const sonnet = model.includes('sonnet');
  const tool = {type:'web_search_20260318', name:'web_search', max_uses:3,
    user_location:{type:'approximate', country:'DE', region:'Sachsen', timezone:'Europe/Berlin'}};
  if (settings.restrict){
    const extra = settings.domains.split(/[\s,;]+/).map(d=>d.trim().replace(/^https?:\/\//,'').replace(/\/.*$/,'').replace(/^www\./,'')).filter(d=>/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(d));
    tool.allowed_domains = [...new Set(DOMAINS.concat(extra))].slice(0,64);
  }
  const body = { model, max_tokens:4000, output_config:{effort: sonnet ? 'low' : 'medium'},
    system: SYSTEM_PROMPT, tools:[tool], messages:[{role:'user', content:userMsg}] };
  const headers = {'content-type':'application/json', 'x-api-key': S.secure.apiKey,
    'anthropic-version':'2026-10-21', 'anthropic-dangerous-direct-browser-access':'true'};
  if (sonnet){ body.fallbacks = 'default'; headers['anthropic-beta'] = 'server-side-fallback-2026-07-01'; }
  let total = {usd:0, searches:0}, text = '', container = null, citations = [];
  for (let round=0; round<4; round++){
    if (container) body.container = container;
    const res = await fetch('https://api.anthropic.com/v1/messages', {method:'POST', headers, body: JSON.stringify(body)});
    const j = await res.json().catch(()=>({}));
    if (!res.ok){
      const msg = j?.error?.message || '';
      if (res.status===401) throw new Error('API-Key ungültig – in den Einstellungen prüfen.');
      if (res.status===400 && /credit|balance/i.test(msg)) throw new Error('Guthaben aufgebraucht – in der Anthropic Console aufladen.');
      if (res.status===429) throw new Error('Limit erreicht (Rate-Limit oder Ausgabenlimit). Später erneut versuchen.');
      if (res.status===529 || res.status>=500) throw new Error('Claude gerade überlastet – später erneut versuchen.');
      throw new Error('Fehler '+res.status+': '+msg.slice(0,200));
    }
    const c = costOf(j.model || model, j.usage||{}); total.usd += c.usd; total.searches += c.searches;
    if (j.container?.id) container = j.container.id;
    for (const b of j.content||[]){
      if (b.type==='text'){ text += b.text; for (const ci of b.citations||[]) if (ci.url) citations.push(ci.url); }
    }
    if (j.stop_reason==='refusal') throw new Error('Anfrage wurde abgelehnt.');
    if (j.stop_reason!=='pause_turn') break;
    body.messages.push({role:'assistant', content:j.content}); text = '';
  }
  addUsage(total.usd, total.searches);
  return {json: parseJson(text), raw: text, cost: total, citations:[...new Set(citations)]};
}
async function runCheck(p, {silent=false, force=false}={}){
  if (S.locked){ if (!silent) askPin('unlock'); return; }
  const start = S.pos || (S.ref ? {lat:S.ref.lat, lon:S.ref.lon} : null);
  if (!start){ if (!silent) toast('Kein Standort – GPS abwarten.'); return; }
  const key = checkKey(start, p);
  const cache = LS.get('checks', {});
  for (const k in cache) if (Date.now()-cache[k].t > CHECK_TTL) delete cache[k];
  LS.set('checks', cache);
  if (!force && cache[key] && cache[key].state==='done'){ LS.set('lastCheck', key); showCheckResult(p); renderCheckBanner(); if (!silent) toast('Ergebnis von '+new Date(cache[key].t).toLocaleTimeString('de-DE',{hour:'2-digit',minute:'2-digit'})+' (gespeichert, kostenlos)'); return; }
  if (S.checks[key]) return;
  const own = p[1]==='own';
  const startLabel = areaLabel(start.lat, start.lon);
  const destLabel = own ? 'Bereich '+areaLabel(p[3], p[4]) : p[2]+(p[5]?', '+p[5]:'');
  const a = {lat:+start.lat.toFixed(2), lon:+start.lon.toFixed(2)};
  const b = own ? {lat:+p[3].toFixed(2), lon:+p[4].toFixed(2)} : {lat:p[3], lon:p[4]};
  const corr = corridor(a, b);
  const rec = {t:Date.now(), state:'running', start:startLabel, dest:destLabel, destId:p[0], destName:p[2]};
  cache[key] = rec; LS.set('checks', cache); LS.set('lastCheck', key);
  showCheckResult(p); renderCheckBanner();
  S.checks[key] = (async () => {
    try{
      const ab = await autobahnWorks(a, b).catch(()=>[]);
      rec.autobahn = ab.map(w=>({road:w.road, title:w.title, sub:w.sub, blocked:w.blocked, desc:w.desc}));
      rec.veh = settings.vh.toFixed(2).replace('.',',')+' × '+settings.vw.toFixed(2).replace('.',',')+' m';
      rec.eng = (S.limits||[]).filter(l => limitRelevant(l, 0.2) && distToSeg({lat:l[0],lon:l[1]}, start, {lat:p[3],lon:p[4]}) <= 0.3)
        .sort((x,y)=>limitBad(y)-limitBad(x)).map(l=>({t:limitText(l), n:l[4], k:l[6], bad:limitBad(l), lat:l[0], lon:l[1]}))
        .filter((x,i,a)=>a.findIndex(y=>y.t===x.t&&y.n===x.n)===i).slice(0,5);
      if (!S.secure?.apiKey){ rec.state='nokey'; }
      else {
        const today = new Date().toLocaleDateString('de-DE',{weekday:'long', day:'2-digit', month:'2-digit', year:'numeric'});
        const known = rec.autobahn.length ? rec.autobahn.map(w=>`${w.road} ${w.title} ${w.sub}`.trim()).join('; ') : 'keine';
        const msg = `Datum: ${today}\nStart: Bereich ${startLabel} (ca. ${a.lat.toFixed(2)}, ${a.lon.toFixed(2)}, ±1 km)\nZiel: ${destLabel}${own?' (ca. '+b.lat.toFixed(2)+', '+b.lon.toFixed(2)+', ±1 km)':''}\nLuftlinie: ${Math.round(corr.km)} km\nGemeinden im Korridor: ${corr.list.join(', ') || startLabel}\nFahrzeug: Rettungswagen, Höhe ${settings.vh.toFixed(2)} m, Breite ${settings.vw.toFixed(2)} m inkl. Spiegel\nBereits bekannt (Autobahn GmbH): ${known}`;
        const r = await callClaude(msg);
        rec.result = r.json; rec.raw = r.json ? null : r.raw.slice(0, 1500); rec.cost = r.cost; rec.citations = r.citations.slice(0,8);
        rec.state = 'done';
      }
      if (rec.state==='nokey') rec.state='done';
    }catch(e){
      rec.state = (document.hidden || /Failed to fetch|NetworkError|Load failed|aborted/i.test(e.message)) ? 'interrupted' : 'error';
      rec.error = e.message;
    }
    rec.t = Date.now();
    const c = LS.get('checks', {}); c[key] = rec; LS.set('checks', c);
    delete S.checks[key];
    renderCheckBanner(); if (!$('#sheet').classList.contains('hidden')) { const cur = findPoint(rec.destId); if (cur) showCheckResult(cur); }
    if (!silent && rec.state==='done') toast('Baustellen-Check fertig');
  })();
}
function resultHtml(rec){
  if (!rec) return '';
  if (rec.state==='running') return `<div class="result"><h4><span class="spin">⏳</span> Prüfe Strecke ab ${esc(rec.start)} …</h4><p class="hint">Dauert ca. 20–60 s. Du kannst schon losfahren – Ergebnis erscheint hier und oben in der Liste, sobald du zurück in die App wechselst.</p></div>`;
  if (rec.state==='interrupted') return `<div class="result hinweise"><h4>⏸ Check unterbrochen</h4><p class="hint">Die App war im Hintergrund. Wird beim Zurückkehren automatisch neu gestartet.</p></div>`;
  if (rec.state==='error') return `<div class="result sperrung"><h4>⚠️ Check fehlgeschlagen</h4><p>${esc(rec.error)}</p></div>`;
  let h = '';
  const r = rec.result; const ab = rec.autobahn || [];
  const lvl = r?.ergebnis || (ab.some(w=>w.blocked) ? 'sperrung' : ab.length ? 'hinweise' : 'frei');
  const title = {frei:'🟢 Keine Hinweise gefunden', hinweise:'🟡 Hinweise auf der Strecke', sperrung:'🔴 Sperrung gemeldet'}[lvl] || '🟡 Ergebnis';
  h += `<div class="result ${lvl}"><h4>${title}</h4><p class="hint">${esc(rec.start)} → ${esc(rec.dest)} · ${new Date(rec.t).toLocaleTimeString('de-DE',{hour:'2-digit',minute:'2-digit'})}</p>`;
  if (rec.eng?.length) h += `<b>Engstellen bis 300 m neben der Luftlinie (Fahrzeug ${esc(rec.veh)}):</b><ul>${rec.eng.map(x=>`<li>${x.bad?'⛔':'⚠️'} <b>${esc(x.t)}</b> ${esc(x.k)}${x.n?' – '+esc(x.n):''} <a href="https://www.google.com/maps/search/?api=1&query=${x.lat},${x.lon}" target="_blank" rel="noopener">Karte</a></li>`).join('')}</ul><p class="hint">Liegt sie auf deiner Route? Google Maps kennt keine Fahrzeughöhe.</p>`;
  if (ab.length) h += `<b>Autobahn GmbH (amtlich):</b><ul>${ab.map(w=>`<li>${w.blocked?'🔴':'🟡'} <b>${esc(w.road)} ${esc(w.title)}</b> ${esc(w.sub)}<br><span class="hint">${esc(w.desc)}</span></li>`).join('')}</ul>`;
  const m = (r?.meldungen||[]).slice().sort((x,y)=>(y.auf_strecke===true)-(x.auf_strecke===true));
  if (m.length) h += `<b>Lokale Berichte (Claude):</b><ul>${m.map(x=>`<li>${x.art==='Vollsperrung'?'🔴':'🟡'} <b>${esc(x.art||'')}</b> ${esc(x.ort||'')}${x.strasse?', '+esc(x.strasse):''}${x.auf_strecke===false?' <i>(nur Umgebung)</i>':''}<br>${x.zeitraum?`<span class="hint">${esc(x.zeitraum)}</span><br>`:''}${x.quelle?`<a href="${esc(x.quelle)}" target="_blank" rel="noopener noreferrer">${esc(x.quelle.replace(/^https?:\/\/(www\.)?/,'').slice(0,60))}</a>`:''}</li>`).join('')}</ul>`;
  else if (rec.result) h += `<p class="hint">Lokale Berichte: nichts Aktuelles gefunden.</p>`;
  if (rec.raw) h += `<p class="hint">Antwort nicht im erwarteten Format:</p><div class="note">${esc(rec.raw)}</div>`;
  if (!rec.result && !rec.raw) h += `<p class="hint">Kein API-Key hinterlegt – nur amtliche Autobahn-Daten geprüft.</p>`;
  if (rec.cost) h += `<p class="hint">Kosten ca. ${(rec.cost.usd*100).toFixed(1).replace('.',',')} ct · ${rec.cost.searches} Suchen</p>`;
  h += `<p class="hint">Ohne Gewähr – Hinweise können fehlen oder veraltet sein.</p></div>`;
  return h;
}
function showCheckResult(p){
  const el = $('#dResult'); if (!el) return;
  const start = S.pos || (S.ref ? {lat:S.ref.lat, lon:S.ref.lon} : null);
  const c = LS.get('checks', {});
  let rec = start ? c[checkKey(start, p)] : null;
  if (!rec){ rec = Object.values(c).filter(r=>r.destId===p[0]).sort((x,y)=>y.t-x.t)[0]; }
  el.innerHTML = resultHtml(rec);
  if (rec && rec.state==='done'){ const bt = document.createElement('button'); bt.className='btn'; bt.textContent='Neu prüfen'; bt.style.marginTop='8px';
    bt.onclick = () => runCheck(p, {force:true}); el.appendChild(bt); }
}
function renderCheckBanner(){
  const key = LS.get('lastCheck', null); const c = LS.get('checks', {}); const rec = key && c[key];
  const el = $('#checkBanner');
  if (!rec || Date.now()-rec.t > CHECK_TTL){ el.classList.add('hidden'); return; }
  const r = rec.result; const ab = rec.autobahn||[];
  const lvl = rec.state!=='done' ? rec.state : (r?.ergebnis || (ab.some(w=>w.blocked)?'sperrung':ab.length?'hinweise':'frei'));
  const icon = {running:'⏳', interrupted:'⏸', error:'⚠️', frei:'🟢', hinweise:'🟡', sperrung:'🔴'}[lvl] || '🟡';
  const txt = {running:'wird geprüft …', interrupted:'unterbrochen', error:'Fehler', frei:'keine Hinweise', hinweise:'Hinweise', sperrung:'Sperrung gemeldet'}[lvl] || lvl;
  el.innerHTML = `<span class="grow">${icon} Baustellen → <b>${esc(rec.destName||rec.dest)}</b>: ${txt}</span><button class="btn" id="cbOpen">Zeigen</button><button class="btn" id="cbX">✕</button>`;
  el.classList.remove('hidden');
  $('#cbOpen').onclick = () => { if (findPoint(rec.destId)) openDetail(rec.destId); };
  $('#cbX').onclick = () => { LS.del('lastCheck'); el.classList.add('hidden'); };
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden){ S._hiddenAt = Date.now(); return; }
  // Auto-Sperre nach 30 min im Hintergrund
  if (S._hiddenAt && Date.now()-S._hiddenAt > 30*60*1000) lockNow();
  // Unterbrochene Checks neu starten
  const key = LS.get('lastCheck', null); const c = LS.get('checks', {}); const rec = key && c[key];
  if (rec && (rec.state==='interrupted' || (rec.state==='running' && !S.checks[key]))){
    const p = findPoint(rec.destId); if (p && !S.locked) runCheck(p, {silent:true, force:true});
  }
  renderCheckBanner();
});

// ---------- PIN-Dialog ----------
let pinMode = null;
function askPin(mode){
  pinMode = mode; $('#pinErr').textContent=''; $('#pinIn').value=''; $('#pinIn2').value='';
  const setup = mode==='setup' || mode==='first';
  $('#pinIn2').classList.toggle('hidden', !setup);
  $('#pinSkip').classList.toggle('hidden', mode!=='first');
  $('#pinTitle').textContent = setup ? 'PIN festlegen' : 'Entsperren';
  $('#pinText').textContent = setup
    ? 'Mit PIN werden API-Key, eigene Standorte und Notizen verschlüsselt auf dem iPhone gespeichert. PIN vergessen = diese Daten weg (Export als Sicherung nutzen).'
    : 'PIN eingeben, um eigene Punkte und den Baustellen-Check zu nutzen.';
  $('#pinSheet').classList.remove('hidden'); setTimeout(()=>$('#pinIn').focus(), 100);
}
$('#pinOk').onclick = async () => {
  const a = $('#pinIn').value;
  if (pinMode==='unlock'){
    $('#pinOk').disabled = true; const ok = await unlock(a); $('#pinOk').disabled = false;
    if (!ok){ $('#pinErr').textContent='Falsche PIN.'; return; }
    $('#pinSheet').classList.add('hidden'); render(); toast('Entsperrt'); fillSettings(); return;
  }
  if (!/^\d{6,12}$/.test(a)){ $('#pinErr').textContent='Bitte 6–12 Ziffern.'; return; }
  if (a !== $('#pinIn2').value){ $('#pinErr').textContent='PINs stimmen nicht überein.'; return; }
  await setPin(a); LS.set('pinAsked', true); $('#pinSheet').classList.add('hidden'); fillSettings(); toast('PIN gesetzt – Daten verschlüsselt');
};
$('#pinIn').addEventListener('keydown', e => { if (e.key==='Enter') $('#pinOk').click(); });
$('#pinSkip').onclick = () => { LS.set('pinAsked', true); $('#pinSheet').classList.add('hidden'); };

// ---------- Einstellungen ----------
function fillSettings(){
  $('#sKey').value = S.secure?.apiKey || ''; $('#sKey').disabled = S.locked;
  $('#sKey').placeholder = S.locked ? '🔒 gesperrt' : 'sk-ant-…';
  $('#sModel').value = settings.model; $('#sAuto').checked = settings.auto; $('#sRestrict').checked = settings.restrict;
  $('#sDomains').value = settings.domains; $('#sVh').value = settings.vh; $('#sVw').value = settings.vw;
  const hasPin = !!LS.get('enc', null);
  $('#pinState').textContent = hasPin ? '🔒 PIN aktiv – API-Key, eigene Punkte und Notizen sind verschlüsselt (AES-256). Automatische Sperre nach 30 min im Hintergrund.' : '⚠️ Keine PIN – Daten liegen unverschlüsselt im App-Speicher.';
  $('#sPin').textContent = hasPin ? 'PIN ändern' : 'PIN festlegen';
  $('#sPinOff').classList.toggle('hidden', !hasPin); $('#sLock').classList.toggle('hidden', !hasPin);
  const u = LS.get('usage', {}); const m = new Date().toISOString().slice(0,7);
  $('#usage').textContent = (u.month===m && u.n) ? `Diesen Monat: ${u.n} Checks, ${u.searches} Suchen, ca. ${u.usd.toFixed(2).replace('.',',')} $ (Schätzung; maßgeblich ist die Anthropic Console).` : 'Diesen Monat noch keine Checks.';
  $('#dataInfo').textContent = `Version ${APP_VERSION} · ${S.points.length} Punkte (OpenStreetMap, Stand ${S.dataDate||'?'}) · ${(S.secure?.own||[]).length} eigene Punkte`;
}
$('#btnSettings').onclick = () => { fillSettings(); $('#setSheet').classList.remove('hidden'); };
$('#sKey').addEventListener('change', async e => { if (!S.secure) return; S.secure.apiKey = e.target.value.trim(); await persistSecure(); toast('API-Key gespeichert'); });
$('#sModel').onchange = e => { settings.model = e.target.value; saveSettings(); };
$('#sAuto').onchange = e => { settings.auto = e.target.checked; saveSettings(); };
$('#sRestrict').onchange = e => { settings.restrict = e.target.checked; saveSettings(); };
$('#sDomains').onchange = e => { settings.domains = e.target.value; saveSettings(); };
for (const [id, k] of [['#sVh','vh'],['#sVw','vw']]) $(id).onchange = e => { const v = parseFloat(String(e.target.value).replace(',','.')); if (v>1.5 && v<5){ settings[k]=v; saveSettings(); addLimitPoints(); render(); } };
$('#sPin').onclick = () => { if (S.locked){ askPin('unlock'); return; } askPin('setup'); };
$('#sPinOff').onclick = async () => { if (S.locked){ askPin('unlock'); return; } if (confirm('PIN entfernen? Daten werden dann unverschlüsselt gespeichert.')){ await removePin(); fillSettings(); } };
$('#sLock').onclick = () => { lockNow(); closeSheets(); };
$('#sTest').onclick = async () => {
  if (S.locked){ askPin('unlock'); return; }
  if (!S.secure.apiKey){ $('#sTestOut').textContent='Kein Key eingetragen.'; return; }
  $('#sTestOut').textContent='Teste …';
  try{
    const res = await fetch('https://api.anthropic.com/v1/messages', {method:'POST', headers:{'content-type':'application/json','x-api-key':S.secure.apiKey,'anthropic-version':'2026-10-21','anthropic-dangerous-direct-browser-access':'true'},
      body: JSON.stringify({model:'claude-haiku-5-5', max_tokens:16, output_config:{effort:'low'}, messages:[{role:'user', content:'Antworte nur mit OK.'}]})});
    const j = await res.json().catch(()=>({}));
    $('#sTestOut').textContent = res.ok ? '✅ Key funktioniert.' : '❌ '+(res.status===401?'Key ungültig.':(j?.error?.message||res.status));
  }catch(e){ $('#sTestOut').textContent='❌ Keine Verbindung: '+e.message; }
};
$('#sExport').onclick = () => {
  if (S.locked){ askPin('unlock'); return; }
  const data = {app:'rd-anfahrt', v:1, exported:new Date().toISOString(), favs:favs(), own:S.secure.own, notes:S.secure.notes, zna:S.secure.zna};
  const blob = new Blob([JSON.stringify(data, null, 1)], {type:'application/json'});
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'rd-anfahrt-'+new Date().toISOString().slice(0,10)+'.json'; a.click();
  toast('Export enthält eigene Punkte & Notizen – nur an vertrauenswürdige Kollegen weitergeben.', 4500);
};
$('#sImport').onchange = async e => {
  if (S.locked){ askPin('unlock'); return; }
  const f = e.target.files[0]; if (!f) return;
  try{
    const d = JSON.parse(await f.text()); if (d.app!=='rd-anfahrt') throw new Error('Keine RD-Anfahrt-Datei');
    let n=0; for (const o of d.own||[]){ if (typeof o.lat!=='number'||typeof o.lon!=='number'||!o.name) continue;
      if (!S.secure.own.some(x=>x.id===o.id)){ S.secure.own.push({id:o.id||uid(), name:String(o.name).slice(0,80), cat:o.cat||'sonst', lat:o.lat, lon:o.lon, addr:String(o.addr||'').slice(0,120), note:String(o.note||'').slice(0,600), ort:o.ort||''}); n++; } }
    Object.assign(S.secure.notes, d.notes||{});
    for (const [k,v] of Object.entries(d.zna||{})) if (Array.isArray(v) && v.length===2 && v.every(n=>typeof n==='number' && n>=0 && n<=1)) S.secure.zna[k] = v;
    LS.set('favs', [...new Set(favs().concat((d.favs||[]).filter(x=>typeof x==='string')))]);
    await persistSecure(); render(); fillSettings(); toast(n+' Punkte importiert');
  }catch(err){ toast('Import fehlgeschlagen: '+err.message, 4000); }
  e.target.value='';
};
$('#sUpdate').onclick = async () => {
  if ('serviceWorker' in navigator){ const r = await navigator.serviceWorker.getRegistration(); if (r) await r.update(); }
  const keys = await caches.keys(); await Promise.all(keys.map(k=>caches.delete(k))); location.reload();
};

// ---------- Start ----------
async function init(){
  S.cats = Object.assign(Object.fromEntries(Object.entries(CATS).map(([k,c])=>[k,c.on])), LS.get('cats', {}));
  renderChips();
  if (LS.get('enc', null)){ S.locked = true; S.secure = null; }
  else S.secure = Object.assign({apiKey:'', own:[], notes:{}, zna:{}}, LS.get('plain', {}));
  try{
    const [pts, pls] = await Promise.all([fetch('data/points.json').then(r=>r.json()), fetch('data/places.json').then(r=>r.json())]);
    S.points = pts; S.places = pls; S.settle = pls.filter(p=>p[1]==='c'||p[1]==='t'||p[1]==='v');
    const [lim, kl] = await Promise.all([fetch('data/limits.json').then(r=>r.json()), fetch('data/kliniken.json').then(r=>r.json())]);
    S.limits = lim; S.kliniken = kl; addLimitPoints();
    S.dataDate = (await fetch('data/meta.json').then(r=>r.json()).catch(()=>({}))).date;
  }catch(e){ toast('Daten konnten nicht geladen werden: '+e.message, 6000); }
  render(); startGps();
  if (S.locked) askPin('unlock');
  else if (!LS.get('pinAsked', false)) askPin('first');
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(()=>{});
}
init();
