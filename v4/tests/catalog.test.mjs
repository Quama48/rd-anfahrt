// node --test v4/tests/catalog.test.mjs
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { catalog } from '../js/data/catalog.js';

const DD = { lat: 51.0504, lon: 13.7373 };
const names = o => catalog.query({ origin: DD, ...o }).map(r => r.point.name);
const UKD = 'r6205279';
const SHIPPED = JSON.parse(readFileSync(new URL('../data/profile.json', import.meta.url)));
before(() => catalog.load());

test('Laden und Punkte', () => {
  assert.ok(catalog.points.length > 5000);
  const p = catalog.get(UKD);
  assert.equal(p.plan, true); assert.equal(p.er, true); assert.equal(p.own, false);
});

test('alte IDs werden aufgelöst', () => {
  assert.equal(catalog.get('n10312085617').id, UKD);
  // jede ID aus v2 muss auflösbar oder ausdrücklich gestrichen sein
  const read = f => JSON.parse(readFileSync(new URL(f, import.meta.url)));
  const gone = new Set([...read('../data/meta.json').gone || [], ...SHIPPED.weg || []]);   // weg: laut Recherche kein Krankenhaus
  const v2 = read('../../_alt/v2/data/points.json').map(p => p[0]).concat(Object.keys(read('../../_alt/v2/data/kliniken.json')._alias));
  assert.deepEqual(v2.filter(id => !catalog.get(id) && !gone.has(id)), []);
});

test('Suche: Abkürzungen, Tippfehler, Schreibweisen', () => {
  for (const q of ['uniklinik dresden', 'UKD', 'Universitätsklinikum Carl', 'uniklink dresden'])
    assert.equal(catalog.query({ q, origin: DD })[0].point.id, UKD, q);
  assert.equal(catalog.query({ q: 'friedrichstadt', origin: DD })[0].point.id, 'w23411134');
  assert.equal(catalog.query({ q: 'friedrichstat klinikum', origin: DD })[0].point.id, 'w23411134');
  assert.ok(names({ q: '1132' }).some(n => n.includes('1132')), 'Rettungspunkt 1132');
  assert.deepEqual(names({ q: 'fetscherstraße' }), names({ q: 'fetscherstrasse' }));
  assert.ok(catalog.query({ q: 'goerlitz klinikum' })[0].point.town.startsWith('Görlitz'));
  assert.equal(names({ q: 'xqzvw' }).length, 0);
});

test('Gattungsbegriff listet nach Nähe', () => {
  for (const q of ['kh', 'zna']) {
    const r = catalog.query({ q, origin: DD, limit: 10 });
    assert.ok(r.every(x => ['kh', 'zna'].includes(x.point.cat)), q);
    assert.deepEqual(r.map(x => x.km), r.map(x => x.km).sort((a, b) => a - b));
  }
});

test('Kindernotaufnahme findet den Eingang', () => {
  const r = catalog.query({ q: 'kindernotaufnahme', origin: DD }).find(x => x.point.id === UKD);
  assert.equal(r.entrance.label, 'Kindernotaufnahme');
  assert.equal(catalog.target(UKD, 'kindernotaufnahme').label, 'Kindernotaufnahme');
  assert.notEqual(catalog.target(UKD).label, 'Kindernotaufnahme');
  assert.equal(catalog.query({ q: 'uniklinik', origin: DD })[0].entrance, undefined);
});

test('Fahrzeit sortiert vor Luftlinie', () => {
  const times = new Map([[UKD, { km: 9, min: 2 }]]);
  const r = catalog.query({ cats: ['kh'], origin: DD, times });
  assert.equal(r[0].point.id, UKD); assert.equal(r[0].est, false); assert.equal(r[1].est, true); assert.equal(r[1].min, null);
});

test('nächste Notaufnahme: nie Fachklinik ohne Notaufnahme', () => {
  for (let lat = 50.3; lat < 51.6; lat += 0.1) for (let lon = 12.1; lon < 15; lon += 0.15) {
    const r = catalog.nextEr({ lat, lon });
    assert.ok(r && !r.unsure && r.point.er === true && !r.point.cc, r?.point.name);
    assert.doesNotMatch(r.point.name, /psychiatr|reha|augen|tagesklinik|kinder|selbsthilfe/i);
  }
});

test('eigene Orte', () => {
  catalog.setOwn([{ id: 'u1', name: 'Wohnheim Testweg', lat: 51.05, lon: 13.73, ort: 'Dresden', cat: 'pfl' }]);
  assert.equal(catalog.get('u1').own, true);
  assert.equal(catalog.query({ q: 'testweg' })[0].point.id, 'u1');
  catalog.setOwn([]);
  assert.equal(catalog.get('u1'), undefined);
});

test('Ortsangaben entlang der Route', () => {
  assert.match(catalog.areaLabel(DD.lat, DD.lon), /^Dresden/);
  const t = catalog.townsAlong([[51.0504, 13.7373], [50.9119, 13.3428]]);
  assert.ok(t.length > 2 && t.length <= 15, t.join());
  assert.match(t[0], /^Dresden/); assert.match(t.at(-1), /Freiberg/);
});

test('schnell genug je Tastendruck', () => {
  const q = 'uniklinik dresden';
  const t = performance.now();
  for (let i = 1; i <= q.length; i++) catalog.query({ q: q.slice(0, i), origin: DD });
  const ms = (performance.now() - t) / q.length;
  assert.ok(ms < 40, ms.toFixed(1) + ' ms');
});

test('nächste Notaufnahme ab Marktplatz', () => {
  const at = [[51.5600, 13.0033, /Torgau/], [50.8234, 12.5444, /Glauchau/], [51.2680, 14.0933, /Johannes/],
    [50.7087, 12.7784, /Stollberg/], [51.1813, 14.4244, /Oberlausitz-Kliniken|Bautzen/], [50.8961, 14.8071, /Oberlausitzer Bergland/]];
  for (const [lat, lon, name] of at) assert.match(catalog.nextEr({ lat, lon }).point.name, name);
});

test('in Sachsen keine Notaufnahme ohne Beleg', () => {
  const proof = JSON.parse(readFileSync(new URL('../tools/er.json', import.meta.url)));
  const yes = new Set(proof.filter(e => e.er === true).map(e => e.id));
  // seit v4 belegt auch der Steckbrief (er: 1 kommt nur aus der Recherche)
  for (const [id, h] of Object.entries(SHIPPED.h)) if (h.er === 1) yes.add(id); else if (h.er === 0) yes.delete(id);
  const bad = catalog.points.filter(p => p.cat === 'kh' && !p.outside && p.er === true && !yes.has(p.id));
  assert.deepEqual(bad.map(p => p.name), []);
  // auch kein Eingang an geschlossenen oder unklaren Häusern (Zwickau Werdauer Str., Grünau)
  for (const id of ['n3826163670', 'n11610224390']) assert.notEqual(catalog.get(id)?.er, true, id);
  // Rabenstein hat laut Krankenhausplan 2026 wieder eine allgemeine Notaufnahme: Dann fällt auch der alte Zusatz am Eingang weg
  if (SHIPPED.h.w32611814?.er === 1) {
    const rab = catalog.get('n367050929');
    assert.equal(rab.er, true); assert.equal(catalog.target(rab.id).label, 'Notaufnahme'); assert.doesNotMatch(rab.info, /nur Kinder/);
  }
});

test('keine Notaufnahme ohne Beleg auf Karte, in Suche oder als Ziel', () => {
  for (const id of ['n3826163670', 'n11610224390', 'n367050929']) assert.equal(catalog.get(id)?.cat, 'kh', id);
  for (const p of catalog.points.filter(p => p.cat === 'kh' && p.er === false && catalog.target(p.id)))
    assert.doesNotMatch(catalog.target(p.id).label, /^(?!.*\(nur ).*(notaufnahme|notfall)/i, p.name);
});

test('Uniklinikum Leipzig: Ziel ist die Zentrale Notfallaufnahme, nicht Kopfklinik oder Riebeckstraße', () => {
  assert.equal(catalog.target('w402967441').street, 'Paul-List-Straße');
  assert.equal(catalog.nextErs({ lat: 51.32451, lon: 12.40209 }, null, 1)[0].point.id, 'w402967441');
  assert.match(catalog.target('w402967441', 'Kindernotaufnahme').label, /Kinder/);
});

// ---------- v4: Bedarf und Steckbrief ----------
const KHP = 'https://example.org/khp.pdf';
// Erfundene Angaben, nur für den Test: UKD kann alles, Friedrichstadt einiges, Radeberg Katheter ohne 24 h
const DEMO = { stand: '26.12.2026', quellen: [['Krankenhausplan', KHP], ['', 'https://www.example.org/dsg']],
  h: {
    [UKD]: { er: 1, eq: [0], st: 3, tel: [['zna', '+49 351 4580', 1], ['kinder', '+49 351 458 2267', -1]],
      caps: { stroke: ['ueberregional', [1], 'tx'], herz: ['pci24', [0], 'cpu', 'chir'], trauma: ['uetz', [0]], kind: ['klinik', [0], 'zna', 'its'], geburt: ['pnz1', [0]], psych: ['ja', [0], 'kjp'] },
      fach: ['augen', 'hno'], anm: 'Test' },
    w23411134: { er: 1, st: 3, caps: { stroke: ['regional', [1]], herz: ['pci24', [0]], geburt: ['pnz2', [0]] } },
    r7128679: { er: 0, caps: { herz: ['pci', [0]], stroke: ['tele', [0]] } },
    k5068013470: { er: 1, caps: { psych: ['ja', [0]] } },
  },
  neu: [['k5068013470', 'kh', 'Testklinik Neuhausen', 50.68, 13.47, 'Neuhausen', 'Testweg 1', 'Notaufnahme', 0, 1]],
  alias: { w224483705: 'w224483704' } };
const withDemo = fn => { catalog.setProfile(DEMO); try { return fn(); } finally { catalog.setProfile(SHIPPED); } };

test('Bedarf: Tasten nur, wo es ein Haus gibt', () => {
  catalog.setProfile(null);
  assert.deepEqual(catalog.NEEDS.map(n => n.key), ['zna']);
  assert.equal(catalog.profile(UKD), null);
  assert.deepEqual(catalog.nextFor('stroke', DD), []);
  assert.equal(catalog.nextFor('zna', DD, null, 3).length, 3);
  withDemo(() => {
    const keys = catalog.NEEDS.map(n => n.key);
    assert.deepEqual(keys.slice(0, 7), ['zna', 'stroke', 'herz', 'trauma', 'kind', 'geburt', 'psych']);
    assert.ok(catalog.NEEDS.slice(0, 7).every(n => n.main && n.chip && n.sign.startsWith('Nächste')));
    assert.deepEqual(keys.slice(7), ['tx', 'kjp', 'herzchir', 'augen', 'hno']);
    assert.ok(catalog.NEEDS.slice(7).every(n => !n.main));
  });
});

test('Bedarf: nächstes Haus mit belegter Fähigkeit, passender Eingang', () => withDemo(() => {
  const stroke = catalog.nextFor('stroke', DD, null, 4);
  // Radeberg ist nur telemedizinisch angebunden: keine Stroke Unit, nie Ziel
  assert.deepEqual(stroke.map(r => r.point.id), ['w23411134', UKD]);
  assert.deepEqual(stroke[1].cap, { label: 'Stroke Unit, überregional', detail: 'Thrombektomie' });
  const near = catalog.nextFor('stroke', { lat: 51.1234, lon: 13.9305 })[0];
  assert.equal(near.point.id, UKD); assert.equal(near.nearer.point.id, 'r7128679');
  assert.deepEqual(near.nearer.cap, { label: 'Schlaganfall-Telemedizin, keine eigene Stroke Unit', detail: '' });
  assert.ok(!catalog.query({ q: 'stroke unit', limit: 500 }).some(r => r.point.id === 'r7128679'), 'Suche „stroke unit“ findet kein Tele-Haus');
  assert.ok(stroke.every(r => r.target && r.km > 0 && r.est === true && !r.unsure));
  // Fahrzeit schlägt Luftlinie
  assert.equal(catalog.nextFor('stroke', DD, new Map([[UKD, { km: 4, min: 1 }]]))[0].point.id, UKD);
  // Herz: nur 24-h-Katheter zählt; das nähere Haus ohne belegte 24 h wird gemeldet, nicht gewählt
  const rad = { lat: 51.1234, lon: 13.9305 }, herz = catalog.nextFor('herz', rad);
  assert.deepEqual(herz.map(r => r.point.id), [UKD, 'w23411134']);
  assert.equal(herz[0].nearer.point.id, 'r7128679');
  assert.deepEqual(herz[0].nearer.cap, { label: 'Herzkatheter', detail: 'Herzkatheter, 24 h nicht belegt' });
  assert.deepEqual(herz[0].cap, { label: 'Herzkatheter rund um die Uhr', detail: 'Chest Pain Unit · Herzchirurgie' });
  assert.equal(herz[0].target.label, 'Herzzentrum Notaufnahme');
  assert.equal(catalog.nextFor('kind', DD)[0].target.label, 'Kindernotaufnahme');
  assert.deepEqual(catalog.nextFor('geburt', DD).map(r => r.cap.label), ['Perinatalzentrum Level 2', 'Perinatalzentrum Level 1']);
  assert.deepEqual(catalog.nextFor('augen', DD)[0].cap, { label: 'Augenheilkunde', detail: '' });
  assert.equal(catalog.nextFor('tx', DD)[0].point.id, UKD);
  assert.equal(catalog.nextFor('trauma', DD, null, 1)[0].cap.label, 'Überregionales Traumazentrum');
  // unbekannter Bedarf und 'zna' verhalten sich wie nextErs
  for (const n of ['zna', 'gibtsnicht', undefined])
    assert.deepEqual(catalog.nextFor(n, DD, null, 3).map(r => r.point.id), catalog.nextErs(DD, null, 3).map(r => r.point.id));
  assert.equal(catalog.nextFor('zna', DD)[0].cap, null);
  assert.deepEqual(catalog.nextFor('stroke', null), []);
}));

test('Bedarf: suits und query({need})', () => withDemo(() => {
  const p = id => catalog.get(id);
  assert.equal(catalog.suits(p(UKD), 'stroke'), true);
  assert.equal(catalog.suits(p('r7128679'), 'herz'), false, 'Katheter ohne belegte 24 h deckt „Herz“ nicht');
  assert.equal(catalog.suits(p('r7128679'), 'stroke'), false, 'Telemedizin ist keine Stroke Unit');
  assert.equal(catalog.suits(p('w23411134'), 'trauma'), false);
  assert.equal(catalog.suits(p(UKD), 'zna'), true);
  assert.equal(catalog.suits(p('r7128679'), 'zna'), false, 'Steckbrief sagt: keine Notaufnahme');
  assert.equal(catalog.suits(p(UKD), 'unsinn'), false); assert.equal(catalog.suits(null, 'zna'), false);
  assert.deepEqual(catalog.query({ need: 'herz', origin: DD }).map(r => r.point.id), ['w23411134', UKD]);
  assert.deepEqual(catalog.query({ need: 'stroke', q: 'radeberg', origin: DD }), []);
  assert.deepEqual(catalog.query({ need: 'stroke', q: 'friedrichstadt', origin: DD }).map(r => r.point.id), ['w23411134']);
  assert.deepEqual(catalog.query({ need: 'psych', q: 'friedrichstadt' }), []);
  assert.ok(catalog.query({ need: 'zna', origin: DD, limit: 500 }).every(r => r.point.er === true));
  assert.equal(catalog.query({ need: 'unsinn' }).length, 0);
}));

test('Steckbrief: Bezeichnungen, Quellen, Telefon', () => withDemo(() => {
  const s = catalog.profile('n10312085617');   // alte ID
  assert.equal(s.er, true); assert.equal(s.stufe, 3); assert.equal(s.stufeLabel, 'Umfassende Notfallversorgung'); assert.equal(s.stand, '26.12.2026'); assert.equal(s.anm, 'Test');
  assert.deepEqual(s.erSrc, [{ titel: 'Krankenhausplan', url: KHP }]);
  assert.deepEqual(s.tel.map(t => [t.art, t.label, t.nr]), [['zna', 'Notaufnahme', '+49 351 4580'], ['kinder', 'Kindernotaufnahme', '+49 351 458 2267']]);
  assert.deepEqual(s.caps.map(c => [c.key, c.label, c.detail]), [
    ['stroke', 'Stroke Unit, überregional', 'Thrombektomie'], ['herz', 'Herzkatheter rund um die Uhr', 'Chest Pain Unit · Herzchirurgie'],
    ['trauma', 'Überregionales Traumazentrum', ''], ['kind', 'Kinderklinik', 'Kindernotaufnahme · Kinderintensivstation'],
    ['geburt', 'Perinatalzentrum Level 1', ''], ['psych', 'Psychiatrie', 'Kinder- und Jugendpsychiatrie']]);
  assert.deepEqual(s.caps[0].src, [{ titel: 'example.org', url: 'https://www.example.org/dsg' }], 'Quelle ohne Titel zeigt den Rechner');
  assert.ok(s.caps.every(c => c.src.length));
  assert.deepEqual(s.fach, [{ key: 'augen', label: 'Augenheilkunde' }, { key: 'hno', label: 'HNO' }]);
  assert.equal(catalog.profile('w41399504'), null); assert.equal(catalog.profile('gibtsnicht'), null);
}));

test('Steckbrief ersetzt die Notaufnahme-Angabe, legt Dubletten zusammen, ergänzt neue Häuser', () => {
  catalog.setProfile(null);
  const n = catalog.points.length, before = catalog.get('r7128679');
  assert.equal(before.er, true);
  withDemo(() => {
    const rad = catalog.get('r7128679');
    assert.equal(rad.er, false); assert.match(rad.info, /^keine allgemeine Notaufnahme/); assert.doesNotMatch(rad.info, /(^| · )Notaufnahme( · |$)/);
    assert.notEqual(catalog.nextEr({ lat: 51.1234, lon: 13.9305 }).point.id, 'r7128679');
    assert.equal(catalog.target('r7128679').label, rad.name, 'ohne Notaufnahme kein Notaufnahme-Ziel');
    assert.equal(catalog.get('w224483705').id, 'w224483704', 'alte ID der Dublette löst weiter auf');
    assert.equal(catalog.points.filter(p => p.id === 'w224483705').length, 0);
    assert.equal(catalog.points.length, n);     // eine Dublette weg, ein Haus neu
    const neu = catalog.get('k5068013470');
    assert.equal(neu.cat, 'kh'); assert.equal(neu.er, true); assert.equal(neu.outside, false);
    assert.equal(catalog.query({ q: 'testklinik neuhausen' })[0].point.id, neu.id);
    assert.equal(catalog.nextFor('psych', { lat: 50.68, lon: 13.47 })[0].point.id, neu.id);
  });
  assert.equal(catalog.get('r7128679').er, SHIPPED.h.r7128679?.er === 0 ? false : true);
  assert.equal(catalog.get('k5068013470'), undefined);
  // „kein Krankenhaus“: aus der Liste, auch über die Suche nicht mehr als Klinik zu finden
  catalog.setProfile({ ...DEMO, weg: ['w1092857813'] });
  assert.equal(catalog.get('w1092857813'), undefined); assert.equal(catalog.points.length, n - 1);
  catalog.setProfile(SHIPPED);
});

test('Herz: solange kein Haus 24 h belegt, zählen alle Katheterlabore – mit dem Zusatz', () => {
  const only = { ...DEMO, h: { r7128679: DEMO.h.r7128679, w23411134: { caps: { herz: ['pci', [0], 'cpu'] } } } };
  catalog.setProfile(only);
  try {
    assert.ok(catalog.NEEDS.some(n => n.key === 'herz'));
    const r = catalog.nextFor('herz', DD);
    assert.deepEqual(r.map(x => [x.point.id, x.unsure, x.cap.label, x.cap.detail]), [['w23411134', true, 'Herzkatheter', 'Herzkatheter, 24 h nicht belegt · Chest Pain Unit'], ['r7128679', true, 'Herzkatheter', 'Herzkatheter, 24 h nicht belegt']]);
    assert.equal(r[0].nearer, undefined);
    assert.equal(catalog.suits(catalog.get('r7128679'), 'herz'), true);
    assert.equal(catalog.query({ need: 'herz', origin: DD }).length, 2);
  } finally { catalog.setProfile(SHIPPED); }
});

test('Verbrennung: Erwachsene und Kinder sind getrennte Bedarfe', () => {
  const h = { [UKD]: { caps: { brand: ['kinder', [0], 'kinder'] } }, w23411134: { caps: { brand: ['zentrum', [0]] } }, r7128679: { caps: { brand: ['zentrum', [0], 'kinder'] } } };
  catalog.setProfile({ ...DEMO, h });
  try {
    assert.deepEqual(catalog.nextFor('brand', DD).map(r => r.point.id), ['w23411134', 'r7128679']);
    assert.deepEqual(catalog.nextFor('brandkind', DD).map(r => [r.point.id, r.cap.label, r.cap.detail]),
      [[UKD, 'Zentrum für brandverletzte Kinder', 'nur Kinder und Jugendliche'], ['r7128679', 'Zentrum für Schwerbrandverletzte', 'nimmt auch Kinder']]);
    assert.equal(catalog.suits(catalog.get(UKD), 'brand'), false);
    assert.ok(catalog.query({ q: 'schwerbrandverletzte' }).some(r => r.point.id === 'w23411134'), 'Fähigkeiten sind suchbar');
  } finally { catalog.setProfile(SHIPPED); }
});

test('Schlaganfall: zertifizierte Tele-Stroke-Unit zählt, bloße Telemedizin nicht', () => {
  catalog.setProfile({ ...DEMO, h: { r7128679: { caps: { stroke: ['telesu', [0]] } }, w23411134: { caps: { stroke: ['tele', [0]] } }, [UKD]: { caps: { stroke: ['ja', [0]] } } } });
  try {
    const r = catalog.nextFor('stroke', DD);
    assert.deepEqual(r.map(x => [x.point.id, x.cap.label, x.cap.detail]), [[UKD, 'Stroke Unit', 'Stroke Unit, Zertifikat nicht belegt'], ['r7128679', 'Tele-Stroke-Unit, DSG-zertifiziert', '']]);
    assert.equal(r[0].nearer.point.id, 'w23411134'); assert.ok(r.every(x => !x.unsure));
    assert.equal(catalog.profile('w23411134').caps[0].label, 'Schlaganfall-Telemedizin, keine eigene Stroke Unit');
  } finally { catalog.setProfile(SHIPPED); }
});

test('Nachbarn auf einem Gelände bleiben getrennte Häuser', () => {
  const h = { [UKD]: { caps: { herz: ['pci24', [0]] } }, k5105813778: { er: 0, caps: { herz: ['pci24', [0], 'chir'] } } };
  catalog.setProfile({ ...DEMO, h, neu: [['k5105813778', 'kh', 'Herzzentrum Test', 51.05838, 13.77823, 'Dresden', '', '', 0, 0]] });
  try { assert.deepEqual(catalog.nextFor('herz', DD).map(r => r.point.id).sort(), ['k5105813778', UKD]); } finally { catalog.setProfile(SHIPPED); }
});

test('ausgelieferter Steckbrief: jede Angabe mit Quelle, jede ID bekannt', () => {
  const LVL = { stroke: ['ueberregional', 'regional', 'telesu', 'tele', 'ja'], herz: ['pci24', 'pci'], trauma: ['uetz', 'rtz', 'ltz'], kind: ['klinik'],
    geburt: ['pnz1', 'pnz2', 'schwerpunkt', 'klinik'], psych: ['ja'], neurochir: ['ja'], brand: ['zentrum', 'kinder'] };
  const src = i => Number.isInteger(i) && i >= 0 && i < SHIPPED.quellen.length;
  for (const q of SHIPPED.quellen) assert.match(q[1], /^https?:\/\//);
  for (const [id, h] of Object.entries(SHIPPED.h)) {
    const p = catalog.get(id);
    assert.equal(p?.id, id, id); assert.equal(p.cat, 'kh', id);
    if (h.er != null) assert.equal(p.er, !!h.er, p.name);
    for (const [k, c] of Object.entries(h.caps || {})) {
      assert.ok(LVL[k]?.includes(c[0]), `${p.name}: ${k} ${c[0]}`);
      assert.ok(c[1].length && c[1].every(src), `${p.name}: ${k} ohne Quelle`);
    }
    for (const t of h.tel || []) { assert.match(t[1], /^(\+|0)[\d /()-]{5,24}$/, p.name); assert.ok(t[2] === -1 || src(t[2])); }
    const s = catalog.profile(id);
    assert.equal(s.caps.length, Object.keys(h.caps || {}).length, p.name);
    assert.ok(s.caps.every(c => c.label && c.src.length));
  }
  for (const [a, b] of Object.entries(SHIPPED.alias)) { assert.equal(catalog.get(a)?.id, b, a); assert.ok(!catalog.points.some(p => p.id === a)); }
  for (const id of SHIPPED.weg) assert.equal(catalog.get(id), undefined, id);
  for (const row of SHIPPED.neu) { assert.match(row[0], /^k\d{10}$/); assert.equal(catalog.get(row[0]).name, row[2]); assert.ok(SHIPPED.h[row[0]], row[2]); }
  // In Sachsen ist nach der Recherche keine Klinik mehr ohne Aussage zur Notaufnahme
  if (Object.keys(SHIPPED.h).length) assert.deepEqual(catalog.points.filter(p => p.cat === 'kh' && !p.outside && p.er === null).map(p => p.name), []);
  // Jeder angebotene Bedarf führt überall in Sachsen zu einem Haus, das ihn deckt
  for (const n of catalog.NEEDS) for (const o of [DD, { lat: 51.34, lon: 12.37 }, { lat: 50.83, lon: 12.92 }, { lat: 51.15, lon: 14.97 }, { lat: 50.5, lon: 12.14 }]) {
    const r = catalog.nextFor(n.key, o);
    assert.ok(r.length, n.key);
    for (const x of r) { assert.ok(x.unsure || catalog.suits(x.point, n.key), `${n.key}: ${x.point.name}`); assert.ok(x.target?.lat, n.key); if (n.key !== 'zna') assert.ok(x.cap?.label, n.key); }
  }
});

test('Steckbriefe zusammenführen: tools/profile.py', async t => {
  const { execFileSync } = await import('node:child_process'), { mkdtempSync, writeFileSync, rmSync } = await import('node:fs'), { tmpdir } = await import('node:os');
  try { execFileSync('python3', ['--version']); } catch { return t.skip('python3 fehlt'); }
  const dir = mkdtempSync(tmpdir() + '/rd4-profil-'), q = { khp: { titel: 'Plan', url: KHP } };
  const a = { stand: '2026-12-26', quellen: q, offen: ['offen a'], kliniken: [
    { id: UKD, name: 'UKD', er: true, stufe: 3, tel: [{ art: 'zna', nr: '+49 351 4580', q: 'https://example.org/t' }],
      caps: { stroke: { lvl: 'ueberregional', tx: true, q: ['khp'] }, trauma: { lvl: 'uetz', q: 'khp' }, brand: { lvl: 'zentrum' }, herz: { lvl: 'kathet', q: ['khp'] } }, fach: ['augen', 'zahn'] },
    { id: 'w164779980', name: 'Küchwald', er: false, caps: { herz: { lvl: 'pci', q: ['khp'] }, stroke: { lvl: 'ja', q: ['khp'] } } },
    { id: 'n10312085617', name: 'UKD (alte ID)', caps: { neurochir: { lvl: 'ja', q: ['khp'] } } },
    { id: 'w999', name: 'unbekannt', er: true },
    { id: 'neu:test', name: 'Testklinik', ort: 'Neuhausen', lat: 50.68, lon: 13.47, adresse: 'Testweg 1', er: true, caps: { psych: { lvl: 'ja', q: ['khp'] } } }],
    dubletten: [{ ids: ['w224483705', 'w224483704'], behalten: 'w224483704', grund: 'ein Haus' }, { ids: ['w573225362', 'w23411134'], behalten: 'w23411134', grund: 'falsch' }] };
  const b = { stand: '2026-12-27', quellen: { p: { titel: '', url: KHP } }, kliniken: [
    { id: UKD, name: 'Uniklinikum', er: true, stufe: 2, tel: [{ art: 'zna', nr: '0351 4580', q: 'p' }],
      caps: { stroke: { lvl: 'regional', tx: false, q: ['p'] }, trauma: { lvl: 'uetz', q: ['https://example.org/dgu'] }, kind: { lvl: 'klinik', its: true, q: ['p'] } }, fach: ['uro'] },
    { id: 'w164779980', name: 'Küchwald', er: true, caps: { herz: { lvl: 'pci24', cpu: true, q: ['p'] }, stroke: { lvl: 'tele', q: ['p'] } } },
    { id: 'neu:t2', name: 'Test-Klinik', lat: 50.6805, lon: 13.4705, stufe: 1 }] };
  try {
    writeFileSync(dir + '/a.json', JSON.stringify(a)); writeFileSync(dir + '/b.json', JSON.stringify(b));
    const run = () => execFileSync('python3', ['-I', new URL('../tools/profile.py', import.meta.url).pathname, dir, '--out', dir + '/p.json', '--bericht', dir + '/w.md']);
    run();
    const p = JSON.parse(readFileSync(dir + '/p.json')), md = readFileSync(dir + '/w.md', 'utf8'), u = p.h[UKD], url = i => p.quellen[i][1];
    assert.equal(p.stand, '27.12.2026');
    assert.equal(u.er, 1); assert.equal(u.st, undefined, 'widersprüchliche Stufe gilt als nicht belegt');
    assert.deepEqual(u.caps.stroke.slice(0, 1).concat(u.caps.stroke.slice(2)), ['regional'], 'niedrigere Stufe, Thrombektomie entfällt');
    assert.deepEqual(u.caps.trauma[1].map(url).sort(), ['https://example.org/dgu', KHP], 'Quellen beider Recherchen');
    assert.equal(u.caps.brand, undefined, 'ohne Quelle keine Fähigkeit'); assert.equal(u.caps.herz, undefined, 'unbekannte Stufe');
    assert.deepEqual(u.caps.neurochir, ['ja', [p.quellen.findIndex(x => x[1] === KHP)]], 'alte ID zählt zum selben Haus');
    assert.deepEqual(u.caps.kind.slice(2), ['its']); assert.deepEqual(u.fach, ['augen', 'uro']);
    assert.equal(u.tel.length, 1, 'gleiche Nummer in zwei Schreibweisen');
    assert.equal(p.quellen.find(x => x[1] === KHP)[0], 'Plan');
    assert.equal(p.h.w164779980.er, undefined, 'Widerspruch: bisheriger Stand bleibt');
    assert.deepEqual(p.h.w164779980.caps.herz.filter((_, i) => i !== 1), ['pci24', 'cpu'], 'genauere Stufe ist kein Widerspruch');
    assert.equal(p.h.w164779980.caps.stroke[0], 'ja', 'Stroke Unit laut Plan schlägt bloße Telemedizin');
    assert.deepEqual(p.alias, { w224483705: 'w224483704' }, 'weit entfernte „Dublette“ bleibt getrennt');
    assert.equal(p.neu.length, 1); assert.match(p.neu[0][0], /^k\d{10}$/); assert.equal(p.neu[0][8], 0); assert.equal(p.neu[0][9], 1);
    assert.equal(p.h[p.neu[0][0]].st, 1, 'a und b meinen dasselbe neue Haus');
    for (const w of [/Notfallstufe \| a: `3` · b: `2` \| nicht belegt/, /stroke \| a: `"ueberregional"` · b: `"regional"` \| `regional`/, /stroke\.tx .* entfällt/, /Küchwald.*Notaufnahme \| a: `false` · b: `true`/,
      /unbekannte ID `w999`/, /`brand` ohne gültige Quelle/, /`zahn`/, /NICHT zusammengelegt/, /offen a/]) assert.match(md, w);
    // Entscheidung gewinnt und räumt den Widerspruch ab
    writeFileSync(dir + '/entscheid.json', JSON.stringify({ quellen: q, kliniken: [{ id: 'w164779980', er: true, caps: { herz: null, stroke: { lvl: 'telesu', q: ['khp'] } } },
      { id: UKD, stufe: 3, tel: [], fach: ['hno'], anm: '', caps: { stroke: { lvl: 'ueberregional', tx: true, q: ['khp'] }, trauma: { lvl: 'rtz', q: ['khp'] } } }, { id: 'w23411134', er: null }],
      dubletten: [{ ids: ['w224483705', 'w224483704'], trennen: true }, { ids: ['w1092857813'], behalten: null }] }));
    run();
    const p2 = JSON.parse(readFileSync(dir + '/p.json')), md2 = readFileSync(dir + '/w.md', 'utf8');
    assert.equal(p2.h.w164779980.er, 1); assert.equal(p2.h[UKD].st, 3); assert.deepEqual(p2.h[UKD].caps.stroke.slice(2), ['tx']); assert.equal(p2.h[UKD].caps.stroke[0], 'ueberregional');
    assert.match(md2, /Widersprüche zwischen den Recherchen \(0\)/);
    // zurücknehmen, entfernen, zurückstufen, Listen ersetzen
    assert.equal(p2.h.w164779980.caps.herz, undefined, 'Fähigkeit entfernt'); assert.equal(p2.h.w164779980.caps.stroke[0], 'telesu');
    assert.equal(p2.h[UKD].caps.trauma[0], 'rtz', 'zurückgestuft'); assert.equal(p2.h[UKD].tel, undefined); assert.deepEqual(p2.h[UKD].fach, ['hno']); assert.equal(p2.h[UKD].anm, undefined);
    assert.ok('er' in p2.h.w23411134 && p2.h.w23411134.er === null, 'Notaufnahme ausdrücklich zurückgenommen');
    assert.deepEqual(p2.alias, {}, 'Zusammenlegen verhindert'); assert.deepEqual(p2.weg, ['w1092857813']);
    // und der Katalog kann das Ergebnis lesen
    catalog.setProfile(p2);
    assert.equal(catalog.get('w164779980').er, true); assert.equal(catalog.profile(UKD).caps[0].detail, 'Thrombektomie');
    assert.equal(catalog.get('w23411134').er, null, 'zurückgenommen gilt auch gegen die alte Zielliste');
  } finally { catalog.setProfile(SHIPPED); rmSync(dir, { recursive: true, force: true }); }
});

// ---------- v4: Ortsangabe aus Gemeindegrenzen ----------
test('Ortsangabe: Gemeinde aus der Grenze, Ortsteil nur aus derselben Gemeinde', () => {
  const at = [
    [51.1040, 13.6290, 'Radebeul-Kötzschenbroda'],      // hieß „Friedewald-Kötzschenbroda“
    [51.1160, 13.6020, 'Radebeul-Zitzschewig'],         // hieß „Coswig-Zitzschewig“
    [51.0880, 13.6300, 'Dresden-Cossebaude'],           // hieß „Merbitz-Cossebaude“
    [51.0620, 13.8500, 'Dresden-Bühlau'],
    [51.3150, 12.2800, /^Leipzig-.*Grünau/],
    [50.8300, 12.8300, 'Chemnitz-Rabenstein'],
    [51.0630, 13.5200, 'Klipphausen-Sachsdorf'],        // Dorf einer Landgemeinde
    [51.1813, 14.4244, 'Bautzen'],                      // Kernort: kein Ortsteil
    [50.7087, 12.7784, 'Stollberg/Erzgebirge'],
    [51.0504, 13.7373, 'Dresden-Innere Altstadt'],      // Großstadt: immer mit Stadtteil
    // je 150 m beiderseits der Grenze (aus den ungekürzten OSM-Grenzen bestimmt)
    [51.08966, 13.69829, /^Dresden/], [51.09218, 13.69987, /^Radebeul/],
    [51.02506, 13.66201, /^Freital/], [51.02522, 13.66629, /^Dresden/],
    [51.26978, 12.32944, /^Markkleeberg/], [51.27248, 12.32980, /^Leipzig/],
    [51.4800, 11.9700, /^Halle \(Saale\)/],              // Sachsen-Anhalt, Grenze im Auszug vollständig
    [50.6500, 14.0500, 'unbekannter Ort'],              // Tschechien (Ústí): keine Grenze, kein Ort in den Daten
    [51.1500, 15.0200, 'Zgorzelec'],                    // Polen: nächster Ort dort, nie ein sächsischer Ortsteil
    [49.0000, 13.0000, 'unbekannter Ort'],
  ];
  for (const [lat, lon, want] of at) {
    const got = catalog.areaLabel(lat, lon);
    if (want instanceof RegExp) assert.match(got, want, `${lat}, ${lon}`); else assert.equal(got, want, `${lat}, ${lon}`);
  }
  assert.equal(catalog.town(51.1040, 13.6290), 'Radebeul'); assert.equal(catalog.town(50.65, 14.05), '');
  // Nie ein Ortsteil aus der Nachbargemeinde: Jede Ortsangabe beginnt mit der Gemeinde, in der der Punkt liegt
  for (let lat = 50.4; lat < 51.6; lat += 0.037) for (let lon = 12.0; lon < 15.0; lon += 0.053) {
    const g = catalog.town(lat, lon), l = catalog.areaLabel(lat, lon);
    if (g) assert.ok(l.startsWith(g), `${lat.toFixed(3)}, ${lon.toFixed(3)}: ${l} in ${g}`);
  }
});

test('Ortsangabe ist schnell genug für den Baustellen-Check', () => {
  // gemessen vor der Umstellung (nächste Ortspunkte): areaLabel 17 µs, townsAlong für diese Linie 16,7 ms
  const line = []; for (let i = 0; i <= 400; i++) line.push([51.05 + 0.1 * Math.sin(i / 30), 12.4 + i * 0.0065]);
  catalog.townsAlong(line);
  let t = performance.now(); for (let k = 0; k < 10; k++) catalog.townsAlong(line);
  const route = (performance.now() - t) / 10;
  t = performance.now(); for (let i = 0; i < 20000; i++) catalog.areaLabel(50.4 + (i % 141) * 0.008, 12.0 + (i % 199) * 0.015);
  const one = (performance.now() - t) / 20;
  assert.ok(route < 17, `townsAlong ${route.toFixed(1)} ms`); assert.ok(one < 17, `areaLabel ${one.toFixed(1)} µs`);
  const towns = catalog.townsAlong(line);
  assert.ok(towns.length > 5 && towns.length <= 15); assert.ok(towns.some(t => /^Dresden/.test(t)), towns.join());
});

// ---------- Abnahme Runde 0: Bedarfssuche, Orte, Autobahn, Doppeleinträge ----------
const RB = { lat: 51.1044, lon: 13.6428 };   // Radebeul
const ids = rows => rows.map(r => r.point.id);

test('M1: Bedarfswörter im Suchfeld führen zur Liste der Bedarfstaste', () => {
  const same = { stroke: ['Schlaganfall', 'schlaganfal', 'stroke', 'Stroke Unit', 'apoplex'], herz: ['herz', 'Herzinfarkt', 'infarkt', 'STEMI', 'herzkatheter'],
    trauma: ['trauma', 'Polytrauma', 'schockraum', 'schwerverletzt'], kind: ['kind', 'kinder', 'Kinderklinik', 'kindernotaufnahme'],
    geburt: ['geburt', 'Kreißsaal', 'kreissaal', 'kreissal', 'entbindung'], psych: ['psychiatrie', 'psych'], brand: ['verbrennung', 'brandverletzt'],
    neurochir: ['neurochirurgie'], tx: ['thrombektomie'], brandkind: ['verbrennung kind'], kjp: ['Kinderpsychiatrie', 'kinder psychiatrie'],
    herzchir: ['herzchirurgie'], kinderchir: ['kinderchirurgie'], gefaess: ['Gefäßchirurgie', 'gefaesschirurgie'], neuro: ['neurologie'], gyn: ['gynäkologie'],
    uro: ['urologie'], augen: ['augen', 'augenklinik'], hno: ['HNO'], mkg: ['mkg'], haut: ['haut', 'dermatologie'] };
  for (const [key, words] of Object.entries(same)) for (const q of words) for (const o of [RB, DD, { lat: 51.34, lon: 12.37 }]) {
    assert.equal(catalog.needOf(q), key, q);
    const want = catalog.nextFor(key, o, null, 4), got = catalog.query({ q, origin: o, limit: 4 });
    assert.deepEqual(ids(got), ids(want), `„${q}“: dieselben Häuser in derselben Reihenfolge`);
    for (const [i, r] of got.entries()) {
      assert.equal(r.need, key); assert.deepEqual(r.cap, want[i].cap); assert.ok(r.cap.label); assert.deepEqual(r.target, want[i].target);
      assert.ok(catalog.suits(r.point, key), `„${q}“: ${r.point.name}`);
    }
  }
  // Genau der gemeldete Fall: ab Radebeul nie ein Haus ohne Stroke Unit, die drei Stroke Units stehen vorn
  const stroke = catalog.query({ q: 'Schlaganfall', origin: RB, limit: 500 });
  for (const name of ['Städtisches Klinikum Dresden-Friedrichstadt', 'Universitätsklinikum Carl Gustav Carus', 'Elblandklinikum Meißen']) assert.ok(stroke.slice(0, 4).some(r => r.point.name === name), name);
  for (const r of stroke) assert.notEqual(SHIPPED.h[r.point.id].caps.stroke[0], 'tele', r.point.name);
  assert.equal(catalog.query({ q: 'kreißsaal', origin: RB })[0].point.name, 'Städtisches Klinikum Dresden-Neustadt');
  // Mit Ort oder Klinikname: eingegrenzt
  const le = catalog.query({ q: 'schlaganfall leipzig', origin: RB });
  assert.ok(le.length >= 2 && le.every(r => r.point.town === 'Leipzig' && r.need === 'stroke'));
  assert.deepEqual(ids(catalog.query({ q: 'kreißsaal neustadt', origin: RB })), ['w364588888']);
  assert.equal(catalog.needOf('schlaganfall moritzburg'), null, 'kein passendes Haus in dem Ort: kein Bedarf');
  // Kein Bedarf: gewöhnliche Suche
  for (const q of ['uniklinik dresden', 'friedrichstadt', 'kinderhaus', 'brand', 'herzzentrum', 'kh', 'zna', '', 'xqzvw']) assert.equal(catalog.needOf(q), null, q);
  assert.equal(catalog.query({ q: 'uniklinik dresden', origin: DD })[0].need, undefined);
});

test('M1: einschränkende Steckbrieftexte lösen keinen Treffer aus', () => {
  // Jedes Wort, mit dem ein Haus über seine Fähigkeiten gefunden wird, muss zu einer Fähigkeit gehören, die es wirklich hat
  const tele = Object.keys(SHIPPED.h).filter(id => SHIPPED.h[id].caps?.stroke?.[0] === 'tele'), weak = Object.keys(SHIPPED.h).filter(id => SHIPPED.h[id].caps?.herz?.[0] === 'pci');
  assert.ok(tele.length > 5 && weak.length > 0);
  for (const q of ['stroke', 'stroke unit', 'schlaganfall', 'telemedizin', 'schlaganfall telemedizin', 'unit']) {
    const hit = new Set(ids(catalog.query({ q, limit: 9999 })));
    for (const id of tele) assert.ok(!hit.has(id), `„${q}“ findet ${catalog.get(id).name} (nur Telemedizin)`);
  }
  for (const q of ['herzkatheter', 'katheter', 'herz', 'belegt', 'nicht']) {
    const hit = new Set(ids(catalog.query({ q, limit: 9999 })));
    for (const id of weak) assert.ok(!hit.has(id) || /herz/i.test(catalog.get(id).name), `„${q}“ findet ${catalog.get(id).name} (24 h nicht belegt)`);
  }
  // Was ein Haus hat, bleibt auch als Freitext suchbar
  assert.ok(ids(catalog.query({ q: 'chest pain', origin: DD })).includes('w23411134'));
  // „keine allgemeine Notaufnahme“ ist kein Treffer für „Notaufnahme …“
  for (const q of ['notaufnahme coswig', 'notaufnahme dresden', 'Notaufnahme Leipzig', 'zna chemnitz', 'notfallaufnahme']) {
    const no = catalog.query({ q, limit: 9999 }).filter(r => r.point.cat === 'kh' && r.point.er !== true && !/notaufnahme|notfall/i.test(r.point.name) && !r.entrance);
    assert.deepEqual(no.map(r => r.point.name), [], q);
  }
  assert.ok(ids(catalog.query({ q: 'notaufnahme dresden', origin: DD })).includes(UKD));
  assert.ok(ids(catalog.query({ q: 'klinik coswig', origin: DD })).includes('w182939282'), 'über Name und Art weiter zu finden');
});

test('M4/M5: Steckbrief-Angaben nach der Abnahme', () => {
  const cap = (id, key) => catalog.profile(id).caps.find(c => c.key === key);
  assert.equal(cap('w232633239', 'geburt').label, 'Perinataler Schwerpunkt', 'St. Joseph-Stift');
  assert.equal(cap('w627275751', 'geburt').label, 'Perinataler Schwerpunkt', 'Pleißental-Klinik Werdau');
  // Anmerkungen: Text für den Nutzer, ein bis zwei Sätze, nichts Zusammengehängtes, keine Recherche-Vorbehalte
  for (const [id, h] of Object.entries(SHIPPED.h)) if (h.anm) {
    const name = catalog.get(id).name;
    assert.doesNotMatch(h.anm, / \/ |Suchmaschine|gegenprüfen|ungeprüft|zweitbestätigt|abrufbar|Abruftag|https?:|DSG:|Modul Stufe|daher nicht geführt/i, name);
    assert.ok(h.anm.length <= 220, `${name}: ${h.anm.length} Zeichen`);
    assert.ok((h.anm.match(/[.!?](?=\s+[A-ZÄÖÜ„]|$)/g) || []).length <= 2, `${name}: mehr als zwei Sätze`);
    assert.match(h.anm, /[.!?]$/, name);
  }
  // Uniklinikum Leipzig: nur, was sich belegen ließ
  assert.deepEqual(catalog.profile('w402967441').tel.map(t => t.art), ['zentrale']);
  // Uniklinikum Dresden: zwei Notaufnahmen, unterscheidbar beschriftet
  const tel = catalog.profile(UKD).tel;
  assert.deepEqual(tel.filter(t => t.art === 'zna').map(t => [t.label, t.nr]), [['Chirurgische Notaufnahme', '+49 351 458-7050'], ['Internistische Notaufnahme', '+49 351 458-2221']]);
  assert.equal(new Set(tel.map(t => t.label)).size, tel.length, 'jeder Knopf heißt anders'); assert.ok(tel.every(t => t.src?.url));
  // Überall: zwei Nummern derselben Art nur mit eigener Beschriftung
  for (const id of Object.keys(SHIPPED.h)) { const t = catalog.profile(id).tel; assert.equal(new Set(t.map(x => x.label)).size, t.length, catalog.get(id).name); }
});

test('M6: Stufe in Bedarfslisten ist ohne Überschrift verständlich', () => {
  for (const n of catalog.NEEDS) if (n.key !== 'zna') for (const r of catalog.query({ need: n.key }).map(r => r.point)) {
    const cap = catalog.nextFor(n.key, r, null, 1)[0].cap;
    assert.doesNotMatch(cap.detail, /^(Zertifikat|24 h|kein |nicht |auch )/, `${n.key}: ${cap.label} · ${cap.detail}`);
  }
  const demo = { ...DEMO, h: { [UKD]: { caps: { stroke: ['ja', [0], 'tx'], geburt: ['klinik', [0]] } }, w23411134: { caps: { herz: ['pci', [0]] } } } };
  catalog.setProfile(demo);
  try {
    assert.equal(catalog.nextFor('stroke', DD)[0].cap.detail, 'Stroke Unit, Zertifikat nicht belegt · Thrombektomie');
    assert.equal(catalog.nextFor('geburt', DD)[0].cap.detail, 'Kreißsaal, kein Perinatalzentrum');
    assert.equal(catalog.nextFor('herz', DD)[0].cap.detail, 'Herzkatheter, 24 h nicht belegt');
    // Im Steckbrief steht die Überschrift daneben, dort bleibt es kurz
    assert.deepEqual(catalog.profile(UKD).caps.map(c => c.detail), ['Zertifikat nicht belegt · Thrombektomie', 'kein Perinatalzentrum']);
  } finally { catalog.setProfile(SHIPPED); }
});

test('M8: Orte suchen', () => {
  const first = (q, o = RB) => catalog.places(q, o)[0];
  assert.deepEqual((({ name, label, type }) => ({ name, label, type }))(first('Moritzburg')), { name: 'Moritzburg', label: 'Moritzburg', type: 'Ort' });
  assert.ok(Math.abs(first('Moritzburg').km - 6.7) < 0.5 && Math.abs(first('Moritzburg').lat - 51.16) < 0.02);
  assert.equal(first('Zwönitz').label, 'Zwönitz'); assert.equal(first('zwoenitz').name, 'Zwönitz'); assert.equal(first('Zwönitz').type, 'Stadt');
  assert.equal(first('Wahnsdorf').label, 'Radebeul-Wahnsdorf'); assert.equal(first('wahnsd').name, 'Wahnsdorf');
  assert.equal(first('Moritzbrug').name, 'Moritzburg', 'Buchstabendreher'); assert.equal(first('wansdorf').name, 'Wahnsdorf', 'Tippfehler');
  assert.equal(first('bad schandau').name, 'Bad Schandau'); assert.equal(first('schandau').name, 'Bad Schandau');
  assert.equal(first('Leipzig').label, 'Leipzig', 'die Stadt selbst vor näheren Namensvettern'); assert.equal(first('dresden').type, 'Stadt');
  assert.match(first('neustadt').label, /^Dresden-/, 'ab Radebeul zuerst die Dresdner Neustadt');
  // Gleichnamige Orte stehen getrennt, mit Gemeinde, Nähe zuerst
  const n = catalog.places('Naundorf', RB, 8);
  assert.equal(n[0].label, 'Radebeul-Naundorf'); assert.equal(new Set(n.map(p => p.label)).size, n.length); assert.ok(n.every(p => p.name === 'Naundorf'));
  assert.deepEqual(n.map(p => p.km), n.map(p => p.km).sort((a, b) => a - b));
  assert.equal(catalog.places('Naundorf', RB).length, 5, 'Vorgabe: fünf'); assert.equal(catalog.places('Naundorf', RB, 2).length, 2);
  assert.equal(catalog.places('Dresden')[0].km, null, 'ohne Standort keine Entfernung');
  for (const q of ['', 'x', 'xqzvw', 'A4', '12']) assert.deepEqual(catalog.places(q, RB), [], q);
  // Jede Ortsangabe passt zu areaLabel an derselben Stelle
  for (const q of ['Moritzburg', 'Wahnsdorf', 'Kötzschenbroda', 'Bautzen', 'Zwönitz']) { const p = first(q); assert.equal(p.label, catalog.areaLabel(p.lat, p.lon), q); }
  let t = performance.now(); for (const q of ['neu', 'dorf', 'ober', 'moritzbrug', 'wansdorf', 'leipzig']) catalog.places(q, RB);
  assert.ok(performance.now() - t < 300, 'schnell genug zum Tippen');
});

test('M8: Autobahn findet ihre Anschlussstellen nach Nähe', () => {
  const az = catalog.points.filter(p => p.cat === 'az');
  assert.ok(az.filter(p => p.road).length >= az.length - 3, 'fast jede Anschlussstelle kennt ihre Straße');
  assert.ok(az.filter(p => p.road === 'A 4').length > 40);
  for (const q of ['A4', 'a 4', 'A 4', 'autobahn 4', 'BAB 4']) {
    const r = catalog.query({ q, origin: RB, limit: 8 });
    assert.equal(r.length, 8, q); assert.ok(r.every(x => x.point.cat === 'az' && x.point.road === 'A 4'), q);
    assert.deepEqual(r.map(x => x.km), r.map(x => x.km).sort((a, b) => a - b), q);
    assert.match(r[0].point.name, /Dresden/, q);
  }
  for (const q of ['A 4 Wilsdruff', 'a4 wilsdruff', 'A4 Wilsdruf']) assert.deepEqual(catalog.query({ q, origin: RB }).map(r => r.point.name), ['AS Wilsdruff (77a)'], q);
  assert.ok(catalog.query({ q: 'A 17', origin: RB }).every(r => r.point.road === 'A 17'));
  assert.deepEqual(catalog.query({ q: 'A 99', origin: RB }), [], 'unbekannte Autobahn: nichts statt Unsinn');
  // Kreuze, Dreiecke und Rastanlagen heißen nicht „AS“
  assert.deepEqual(az.filter(p => /^AS (Dreieck|Kreuz|Rast|Parkplatz)|^AS .* Kreuz\b/.test(p.name)).map(p => p.name), []);
  assert.ok(catalog.query({ q: 'wilsdruff', origin: RB, limit: 30 }).some(r => r.point.name === 'AS Wilsdruff (77a)'), 'und weiter über den Namen');
});

test('M9: keine Doppeleinträge, alte IDs lösen auf', () => {
  const seen = new Map(), twice = [];
  for (const p of catalog.points) {
    if (p.cat === 'kh' || p.cat === 'az' || p.own) continue;
    const key = p.cat + '|' + p.name.toLowerCase(), max = p.cat === 'hub' ? 0.5 : 0.3;
    for (const q of seen.get(key) || []) { const d = Math.hypot((p.lat - q.lat) * 110.54, (p.lon - q.lon) * 111.32 * Math.cos(p.lat * Math.PI / 180)); if (d <= max) twice.push(`${p.name} (${p.id}, ${q.id})`); }
    seen.set(key, [...seen.get(key) || [], p]);
  }
  assert.deepEqual(twice, []);
  for (const [q, cat] of [['Rettungswache Coswig', 'rw'], ['Universitätsklinikum Dresden', 'hub'], ['Landeplatz Universitätsklinikum Halle', 'hub'], ['Notaufnahme-Zufahrt Frauen- und Kinderklinik', 'zna']])
    assert.equal(catalog.query({ q, limit: 500 }).filter(r => r.point.cat === cat && r.point.name.startsWith(q)).length, 1, q);
  // Favoriten und Notizen an der gestrichenen ID bleiben gültig
  for (const [old, now] of [['w1497740546', 'w715552058'], ['w1245852470', 'w789758700'], ['w665420060', 'w941199241'], ['n1095941698', 'w262128292']]) assert.equal(catalog.get(old)?.id, now, old);
  const meta = JSON.parse(readFileSync(new URL('../data/meta.json', import.meta.url)));
  for (const a of Object.keys(meta.alias)) { assert.ok(catalog.get(a), a); assert.ok(!catalog.points.some(p => p.id === a), a + ' ist Alias und Punkt zugleich'); }
});

test('M14: Trauma nennt das nächste Haus einer höheren Stufe', () => {
  const r = catalog.nextFor('trauma', RB);
  assert.equal(r[0].point.name, 'Elblandklinikum Radebeul'); assert.equal(r[0].cap.label, 'Lokales Traumazentrum');
  assert.equal(r[0].higher.point.name, 'Städtisches Klinikum Dresden-Neustadt'); assert.equal(r[0].higher.cap.label, 'Regionales Traumazentrum');
  assert.ok(r[0].higher.km > r[0].km && 'min' in r[0].higher); assert.ok(r.slice(1).every(x => !x.higher));
  // Mit Fahrzeiten zählt die Fahrzeit
  const far = catalog.nextFor('trauma', RB, new Map([['w364588888', { km: 40, min: 50 }], ['w23411134', { km: 9, min: 11 }]]));
  assert.equal(far[0].higher.point.id, 'w23411134'); assert.equal(far[0].higher.min, 11);
  // Schon überregional: nichts Höheres
  const top = catalog.nextFor('trauma', DD);
  assert.equal(top[0].cap.label, 'Überregionales Traumazentrum'); assert.equal(top[0].higher, undefined);
  for (const key of ['stroke', 'herz', 'zna']) assert.equal(catalog.nextFor(key, RB)[0].higher, undefined, key);
  // Regional vorn: höher ist nur überregional
  const demo = { ...DEMO, h: { r7128679: { er: 1, caps: { trauma: ['rtz', [0]] } }, w23411134: { er: 1, caps: { trauma: ['ltz', [0]] } }, [UKD]: { er: 1, caps: { trauma: ['uetz', [0]] } } } };
  catalog.setProfile(demo);
  try { const x = catalog.nextFor('trauma', { lat: 51.1234, lon: 13.9305 }); assert.equal(x[0].point.id, 'r7128679'); assert.equal(x[0].higher.point.id, UKD); } finally { catalog.setProfile(SHIPPED); }
});

test('profile.py: Anmerkungen nie zusammenhängen, Telefon mit eigener Beschriftung', async t => {
  const { execFileSync } = await import('node:child_process'), { mkdtempSync, writeFileSync, rmSync } = await import('node:fs'), { tmpdir } = await import('node:os');
  try { execFileSync('python3', ['--version']); } catch { return t.skip('python3 fehlt'); }
  const dir = mkdtempSync(tmpdir() + '/rd4-anm-'), q = { khp: { titel: 'Plan', url: KHP } };
  const a = { stand: '2026-12-26', quellen: q, kliniken: [
    { id: UKD, name: 'UKD', er: true, anm: 'Kreißsaal in Haus 21. Im Krankenhausplan als Traumazentrum ausgewiesen. Notfallversorgung Kinder: Modul Stufe 3.' },
    { id: 'w23411134', name: 'Friedrichstadt', er: true, anm: 'Im Krankenhausplan als Traumazentrum ausgewiesen. Als Belegabteilung: MKG.' },
    { id: 'w164779980', name: 'Küchwald', er: false, anm: 'Notfallversorgung Kinder: Modul Stufe 1.' }] };
  const b = { stand: '2026-12-26', quellen: q, kliniken: [
    { id: UKD, name: 'UKD', er: true, anm: 'Nummern nur über Suchmaschinen-Auszüge gelesen, vor Nutzung gegenprüfen' },
    { id: 'r7128679', name: 'Radeberg', er: true, anm: 'Zentrale nur über Suchmaschinen-Auszug gelesen' }] };
  try {
    writeFileSync(dir + '/a.json', JSON.stringify(a)); writeFileSync(dir + '/b.json', JSON.stringify(b));
    const run = () => execFileSync('python3', ['-I', new URL('../tools/profile.py', import.meta.url).pathname, dir, '--out', dir + '/p.json', '--bericht', dir + '/w.md']);
    run();
    const p = JSON.parse(readFileSync(dir + '/p.json')), md = readFileSync(dir + '/w.md', 'utf8');
    assert.equal(p.h[UKD].anm, 'Kreißsaal in Haus 21.', 'a gilt, Plansprache entfällt, b wird nicht angehängt');
    assert.equal(p.h.w23411134.anm, 'Nur als Belegabteilung: MKG.'); assert.equal(p.h.w164779980.anm, undefined, 'nichts übrig: keine Anmerkung');
    assert.match(md, /r6205279[^\n]*nicht übernommen: „Nummern nur über Suchmaschinen/);
    assert.match(md, /Anmerkungen prüfen[^\n]*\(1\)\n\n- [^\n]*r7128679[^\n]*Arbeitsnotiz/, 'Arbeitsnotiz aus nur einer Recherche wird gemeldet');
    writeFileSync(dir + '/entscheid.json', JSON.stringify({ quellen: q, kliniken: [{ id: 'r7128679', anm: '' }, { id: UKD, anm: 'Notaufnahme Haus 32.',
      tel: [{ art: 'zna', nr: '+49 351 458-7050', q: 'khp', label: 'Chirurgische Notaufnahme' }, { art: 'zentrale', nr: '+49 351 458-0', q: 'khp' }, { art: 'zna', nr: '+49 351 458-2221', q: 'khp', label: 'Internistische Notaufnahme' }] }] }));
    run();
    const p2 = JSON.parse(readFileSync(dir + '/p.json')), k = p2.quellen.findIndex(x => x[1] === KHP);
    assert.equal(p2.h[UKD].anm, 'Notaufnahme Haus 32.'); assert.equal(p2.h.r7128679.anm, undefined);
    assert.deepEqual(p2.h[UKD].tel, [['zna', '+49 351 458-7050', k, 'Chirurgische Notaufnahme'], ['zna', '+49 351 458-2221', k, 'Internistische Notaufnahme'], ['zentrale', '+49 351 458-0', k]]);
    assert.match(readFileSync(dir + '/w.md', 'utf8'), /Anmerkungen prüfen[^\n]*\(0\)/);
    catalog.setProfile(p2);
    assert.deepEqual(catalog.profile(UKD).tel.map(t => t.label), ['Chirurgische Notaufnahme', 'Internistische Notaufnahme', 'Zentrale']);
  } finally { catalog.setProfile(SHIPPED); rmSync(dir, { recursive: true, force: true }); }
});
