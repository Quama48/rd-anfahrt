#!/usr/bin/env python3
"""Klinik-Steckbriefe: Recherche-Dateien zusammenführen.

Aufruf:  python3 -I v4/tools/profile.py [ordner mit a.json, b.json …] [--out data/profile.json] [--bericht widersprueche.md]
         danach: python3 v4/tools/sw_manifest.py   (Offline-Liste) und node --test v4/tests/catalog.test.mjs
Liest   tools/kliniken/{a,b}.json (Format in V4.md), dazu optional tools/kliniken/entscheid.json, data/{points,meta,plans}.json, tools/er.json.
Schreibt data/profile.json und tools/kliniken/widersprueche.md. Beliebig oft ausführbar, braucht nur die Standardbibliothek.

entscheid.json: Korrekturen und Entscheidungen, ohne die Recherche-Dateien anzufassen. Gleiches Format wie a/b
  {"quellen": {…}, "kliniken": [{"id": …, nur die Felder, die gelten sollen}], "dubletten": […]}. Was dort steht, gewinnt immer:
  - "er": true | false          Notaufnahme festlegen          "er": null        zurücknehmen: gilt als „nicht belegt“ (auch gegen er.json)
  - "stufe": 1…3                 Notfallstufe festlegen         "stufe": null     entfernen
  - "caps": {"trauma": null}     Fähigkeit entfernen
    "caps": {"herz": {"lvl": "pci", "q": […]}}                  Fähigkeit ersetzen (zurückstufen, hochstufen, neu). Zusätze (tx, cpu …) gelten
                                                                genau so, wie sie hier stehen: Was fehlt, entfällt. `q` ist Pflicht.
  - "tel": […], "fach": […]      ersetzen die Liste ganz ([] leert sie)        "anm": "…" ersetzt die Anmerkung ("" entfernt sie)
    "tel": [{"art": "zna", "nr": …, "q": …, "label": "Chirurgische Notaufnahme"}]   eigene Beschriftung, wenn ein Haus mehrere Nummern
                                                                einer Art hat; die Reihenfolge bleibt, wie sie hier steht
  - "dubletten": [{"ids": ["w1", "w2"], "behalten": "w1"}]      zusammenlegen, auch über die Abstandsgrenze hinweg
                 [{"ids": ["w1"], "behalten": null}]            aus der Zielliste nehmen (kein Krankenhaus)
                 [{"ids": ["w1", "w2"], "trennen": true}]       ein Zusammenlegen oder Streichen aus a/b verhindern
  Felder, die fehlen, bleiben wie von a/b belegt. Jede Entscheidung steht im Bericht.

Regeln
  - Nichts ohne Quelle: Eine Fähigkeit ohne gültiges `q` fällt weg (steht im Bericht).
  - Sagen a und b Verschiedenes, gilt bis zur Entscheidung der vorsichtige Wert: Notaufnahme/Stufe „nicht belegt“ (der bisherige
    Stand aus er.json bleibt), bei Stufen die niedrigere, ein Zusatz (Thrombektomie …) entfällt. Alles steht im Bericht.
  - Nennt nur eine Datei etwas, gilt es als einfach belegt und wird übernommen (Liste im Bericht).
  - Eine genauere Stufe ist kein Widerspruch: „Stroke Unit, regional“ (Zertifikat) schlägt „ja“ (Krankenhausplan), „pci24“ schlägt „pci“,
    und eine Stroke Unit laut Krankenhausplan („ja“) schlägt „tele“ (nur telemedizinisch angebunden = keine eigene Stroke Unit).
  - `stroke.lvl = "telesu"`: zertifizierte Tele-Stroke-Unit, zählt als Stroke Unit (vergibt der Prüfer über entscheid.json).
  - Dubletten werden zusammengelegt: Die gestrichene ID wird Alias (Favoriten bleiben gültig). Liegen die Einträge weit auseinander
    oder widersprechen sich a und b, bleibt alles, wie es ist. `behalten: null` heißt „kein Krankenhaus“: Der Eintrag fällt aus der Zielliste.
  - Die Anmerkung (`anm`) ist Text für den Nutzer im Steckbrief: ein bis zwei Sätze, je Haus einmal. Sagen a und b Verschiedenes,
    gilt a (Krankenhausplan), b steht im Bericht; nie wird aneinandergehängt. Wiederkehrende Sätze der Recherche, die dem Nutzer nichts
    sagen oder schon in den Fähigkeiten stehen, entfallen (ANM_RULES). Was nach Arbeitsnotiz klingt, zu lang ist oder eine Adresse
    enthält (ANM_NOTE), meldet der Bericht unter „Anmerkungen prüfen“; der Einzeltest lässt so etwas nicht durch.
  - Über V4.md hinaus verstanden: `er_q`, `fach_q` (Quellen zu Notaufnahme und Fachabteilungen), `brand.lvl = "kinder"` (Zentrum nur für
    brandverletzte Kinder und Jugendliche).

profile.json (kompakt)
  {stand, quellen: [[titel, url]…], alias: {alte ID: ID}, weg: [ID…]                  weg = kein Krankenhaus, aus der Zielliste genommen
   neu: [[id, "kh", name, lat, lon, ort, adresse, info, außerhalb, notaufnahme]…]      wie data/points.json
   h: {id: {er: 1|0, eq: [Quelle…], st: 1…3, tel: [[art, nr, Quelle|-1, Beschriftung?]…], caps: {stroke: [stufe, [Quelle…], zusatz…]}, fach: […], fq: [Quelle…], anm}}}
  Quelle = Index in `quellen`. Felder ohne Inhalt fehlen.
"""
import json, math, re, sys, datetime
from pathlib import Path

HERE = Path(__file__).resolve().parent
DATA = HERE.parent / "data"
# Stufen von hoch nach niedrig; Zusätze je Fähigkeit
CAPS = {
    "stroke": (["ueberregional", "regional", "telesu", "ja", "tele"], ["tx"]),
    "herz": (["pci24", "pci"], ["cpu", "chir"]),
    "trauma": (["uetz", "rtz", "ltz"], []),
    "kind": (["klinik"], ["zna", "chir", "its"]),
    "geburt": (["pnz1", "pnz2", "schwerpunkt", "klinik"], []),
    "psych": (["ja"], ["kjp"]),
    "neurochir": (["ja"], []),
    "brand": (["zentrum", "kinder"], ["kinder"]),
}
# Allgemeine Stufen, die einer genaueren Angabe der anderen Recherche nicht widersprechen
# Von der schwächsten an: „tele“ (nur Telemedizin) weicht jeder Stroke Unit, „ja“ (Stroke Unit laut Krankenhausplan) einer zertifizierten.
# (Geburt gehört nicht dazu: „Kreißsaal“ gegen „Perinataler Schwerpunkt“ sind zwei Einstufungen desselben Hauses, also ein Widerspruch)
WEAK = {"stroke": ["tele", "ja"], "herz": ["pci"]}
FACH = ["augen", "hno", "uro", "mkg", "gyn", "neuro", "haut", "gefaess", "herzchir", "kinderchir"]
TEL = ["zna", "kinder", "kreisssaal", "zentrale"]
# Anmerkungen: Sätze der Recherche, die für den Nutzer entfallen oder anders heißen (Muster, Ersatz)
ANM_RULES = [
    (re.compile(r"\s*Im Krankenhausplan als Traumazentrum ausgewiesen\."), ""),          # steht als Fähigkeit mit Quelle im Steckbrief
    (re.compile(r"\s*Notfallversorgung Kinder: Modul Stufe \d\."), ""),                  # Plansprache; die Kinderklinik steht als Fähigkeit da
    (re.compile(r"Als Belegabteilung: ([^.]+)\."), r"Nur als Belegabteilung: \1."),
]
# Woran eine Arbeitsnotiz zu erkennen ist: Vorbehalte der Recherche, Adressen, zusammengehängte Texte
ANM_NOTE = re.compile(r"Suchmaschine|gegenprüfen|ungeprüft|zweitbestätigt|nicht direkt abrufbar|Abruftag|https?://| / |\bDSG:|daher nicht geführt", re.I)
ANM_MAX = 220


def note(text):
    """Anmerkung für den Nutzer: bekannte Recherche-Sätze entfernen oder umformulieren"""
    for pattern, new in ANM_RULES: text = pattern.sub(new, text)
    return re.sub(r"\s+", " ", text).strip()


def note_doubt(text):
    """Grund, warum eine Anmerkung noch einmal angesehen werden sollte, oder None"""
    if ANM_NOTE.search(text): return "klingt nach Arbeitsnotiz"
    if len(text) > ANM_MAX: return f"länger als {ANM_MAX} Zeichen"
    if len(re.findall(r"[.!?](?=\s+[A-ZÄÖÜ„]|$)", text)) > 2: return "mehr als zwei Sätze"
    return None
FOREIGN = re.compile(r"nemocnice|szpital|léčeb|lázně|zakład|pečovatel|ośrodek|pogotowie|centrum medyczne|územní|hospic v ", re.I)
ER_WORDS = re.compile(r"^(Notaufnahme|keine (allgemeine )?Notaufnahme.*|Fachklinik ohne allgemeine Notaufnahme)$")
NEEDS = {"Notaufnahme": lambda h: h.get("er") == 1, "Schlaganfall (Stroke Unit)": lambda h: h.get("caps", {}).get("stroke", ["tele"])[0] != "tele",
         "Schlaganfall (nur Telemedizin, zählt nicht)": lambda h: h.get("caps", {}).get("stroke", [""])[0] == "tele",
         "Thrombektomie": lambda h: "tx" in h.get("caps", {}).get("stroke", []),
         "Herz (Katheter 24 h)": lambda h: h.get("caps", {}).get("herz", [""])[0] == "pci24",
         "Herz (Katheter, 24 h nicht belegt)": lambda h: h.get("caps", {}).get("herz", [""])[0] == "pci",
         "Trauma": lambda h: "trauma" in h.get("caps", {}), "Kind": lambda h: "kind" in h.get("caps", {}),
         "Geburt": lambda h: "geburt" in h.get("caps", {}), "Psychiatrie": lambda h: "psych" in h.get("caps", {}),
         "Neurochirurgie": lambda h: "neurochir" in h.get("caps", {}), "Verbrennung": lambda h: "brand" in h.get("caps", {})}


def meters(a, b, c, d):
    return math.hypot((a - c) * 110540, (b - d) * 111320 * math.cos(math.radians(a)))


def inside(rings, lat, lon):
    """Punkt in einem der Ringe [[lon, lat]…] (Strahlverfahren)"""
    for ring in rings:
        hit = False
        for (x1, y1), (x2, y2) in zip(ring, ring[1:] + ring[:1]):
            if (y1 > lat) != (y2 > lat) and lon < (x2 - x1) * (lat - y1) / (y2 - y1) + x1: hit = not hit
        if hit: return True
    return False


def german(day):
    m = re.match(r"(\d{4})-(\d\d)-(\d\d)", day or "")
    return f"{m[3]}.{m[2]}.{m[1]}" if m else (day or "")


class Merge:
    def __init__(self, files, decide=None):
        self.points = {p[0]: p for p in json.loads((DATA / "points.json").read_text())}
        meta = json.loads((DATA / "meta.json").read_text())
        plans = json.loads((DATA / "plans.json").read_text())
        self.old_alias = {**plans.get("_alias", {}), **meta.get("alias", {})}
        self.plans = set(plans) - {"_alias"}
        self.er_old = {e["id"]: e for e in json.loads((HERE / "er.json").read_text())}
        self.rings = json.loads((HERE / "sachsen_grenze.json").read_text())
        self.files = files                      # [(name, daten)]
        self.decide = decide
        self.sources, self.src_index = [], {}   # [[titel, url]], url → index
        self.conflicts, self.single, self.dropped, self.notes, self.dups, self.new, self.changes, self.decided = [], [], [], [], [], [], [], []
        self.gone = {}                          # ID → Grund: kein Krankenhaus
        self.anm_check = []                     # Anmerkungen, die nach Arbeitsnotiz klingen oder zu lang sind

    # ---------- Quellen ----------
    def source(self, q, own):
        """Schlüssel aus `quellen` oder URL → Index, sonst None"""
        if not isinstance(q, str) or not q.strip(): return None
        q = q.strip()
        s = own.get(q)
        title, url = (str(s.get("titel", "")).strip(), str(s.get("url", "")).strip()) if isinstance(s, dict) else ("", q)
        if not re.match(r"https?://\S+$", url): return None
        if url not in self.src_index:
            self.src_index[url] = len(self.sources); self.sources.append([title, url])
        elif title and not self.sources[self.src_index[url]][0]:
            self.sources[self.src_index[url]][0] = title
        return self.src_index[url]

    def qlist(self, q, own):
        out = []
        for x in (q if isinstance(q, list) else [q]):
            i = self.source(x, own)
            if i is not None and i not in out: out.append(i)
        return out

    # ---------- IDs ----------
    def resolve(self, pid, who, name):
        pid = self.old_alias.get(pid, pid)
        p = self.points.get(pid)
        if not p:
            self.dropped.append(f"{who}: unbekannte ID `{pid}` ({name})"); return None
        if p[1] != "kh":
            self.dropped.append(f"{who}: `{pid}` ({name}) ist kein Krankenhaus-Eintrag, sondern `{p[1]}`"); return None
        return pid

    def new_house(self, k, who):
        name, lat, lon = str(k.get("name", "")).strip(), k.get("lat"), k.get("lon")
        if not name or not all(isinstance(v, (int, float)) for v in (lat, lon)) or not (49.5 < lat < 52.5 and 11 < lon < 16):
            self.dropped.append(f"{who}: neues Haus `{k.get('id')}` ohne Name oder brauchbare Koordinaten"); return None
        for row in self.new:                     # a und b meinen dasselbe neue Haus
            if row[10] != who and meters(lat, lon, row[3], row[4]) < 300: return row[0]
        for p in self.points.values():
            if p[1] == "kh" and meters(lat, lon, p[3], p[4]) < 250:
                self.notes.append(f"{who}: neues Haus `{k['id']}` ({name}) liegt {meters(lat, lon, p[3], p[4]):.0f} m neben `{p[0]}` ({p[2]}): eigenes Haus oder Dublette?")
        pid = "k%05d%05d" % (round(lat * 1000), round(lon * 1000))
        out = not inside(self.rings, lat, lon)
        self.new.append([pid, "kh", name, round(lat, 5), round(lon, 5), str(k.get("ort", "")).strip(), str(k.get("adresse", "")).strip(), "",
                         ("XX" if FOREIGN.search(name) else 1) if out else 0, None, who])
        return pid

    # ---------- Einlesen ----------
    def entry(self, k, who, own):
        """Ein Klinik-Eintrag → geprüfte Angaben (nur was die Datei wirklich sagt)"""
        name = str(k.get("name", ""))
        e = {"who": who, "name": name}
        final = who == "entscheid"           # dort zählt auch „null“ und die leere Liste
        if "er" in k and (k["er"] in (True, False) or final and k["er"] is None): e["er"] = k["er"]
        eq = self.qlist(k.get("er_q") or k.get("erq") or k.get("q_er") or [], own)
        if eq: e["eq"] = eq
        if k.get("stufe") in (1, 2, 3) or final and "stufe" in k and k["stufe"] is None: e["stufe"] = k["stufe"]
        elif k.get("stufe") not in (None, 0, ""): self.dropped.append(f"{who}: {name}: Notfallstufe `{k['stufe']}` unbekannt")
        tel = []
        for t in k.get("tel") or []:
            nr = re.sub(r"\s+", " ", str((t or {}).get("nr", ""))).strip()
            if not isinstance(t, dict) or t.get("art") not in TEL or not re.match(r"^(\+|0)[\d /()-]{5,24}$", nr):
                self.dropped.append(f"{who}: {name}: Telefon `{json.dumps(t, ensure_ascii=False)}` nicht verwertbar"); continue
            i = self.source(t.get("q"), own)
            label = re.sub(r"\s+", " ", str(t.get("label") or "")).strip()[:40]
            tel.append([t["art"], nr, -1 if i is None else i] + ([label] if label else []))
        if tel or final and "tel" in k: e["tel"] = tel
        caps = {}
        for key, c in (k.get("caps") or {}).items():
            if c is None:                                     # nur in entscheid.json: Fähigkeit streichen
                if final and key in CAPS: caps[key] = None
                continue
            if key not in CAPS or not isinstance(c, dict) or c.get("lvl") not in CAPS[key][0]:
                self.dropped.append(f"{who}: {name}: Fähigkeit `{key}` mit Stufe `{(c or {}).get('lvl') if isinstance(c, dict) else c}` unbekannt"); continue
            q = self.qlist(c.get("q") or [], own)
            if not q:
                self.dropped.append(f"{who}: {name}: `{key}` ohne gültige Quelle, nicht übernommen"); continue
            for f in c:
                if f not in ("lvl", "q", "anm") and f not in CAPS[key][1]: self.dropped.append(f"{who}: {name}: Zusatz `{key}.{f}` unbekannt")
            caps[key] = {"lvl": c["lvl"], "q": q, "flags": {f: c[f] for f in CAPS[key][1] if c.get(f) in (True, False)}}
        if caps: e["caps"] = caps
        fach = []
        for f in k.get("fach") or []:
            if f in FACH: fach.append(f)
            else: self.dropped.append(f"{who}: {name}: Fachabteilung `{f}` steht nicht in der Liste")
        if fach or final and "fach" in k:
            e["fach"] = fach
            fq = self.qlist(k.get("fach_q") or [], own)
            if fq: e["fq"] = fq
            elif fach: self.notes.append(f"{who}: {name}: Fachabteilungen ohne Quellenangabe (`fach_q`)")
        if isinstance(k.get("anm"), str) and (k["anm"].strip() or final): e["anm"] = k["anm"].strip()
        return e

    def read(self):
        raw_dups, self.by_id = [], {}
        for who, d in self.files:
            own = d.get("quellen") or {}
            for g in d.get("dubletten") or []:
                raw_dups.append((who, g))
            for k in d.get("kliniken") or []:
                pid, name = str(k.get("id", "")), str(k.get("name", ""))
                pid = self.new_house(k, who) if pid.startswith("neu:") else self.resolve(pid, who, name)
                if pid: self.by_id.setdefault(pid, []).append(self.entry(k, who, own))
        for g in (self.decide or {}).get("dubletten") or []: raw_dups.append(("entscheid", g))
        self.alias = self.duplicates(raw_dups)
        for a, b in self.alias.items():           # Angaben zum gestrichenen Eintrag gehören zum behaltenen
            if a in self.by_id: self.by_id.setdefault(b, []).extend(self.by_id.pop(a))
        for pid, entries in self.by_id.items(): self.by_id[pid] = self.fold(entries)

    @staticmethod
    def fold(entries):
        """Mehrere Einträge derselben Datei zu einem Haus (Dublette, alte ID): Der erste gilt, die weiteren ergänzen nur.
        Notaufnahme, Stufe und Anmerkung des Zweiteintrags zählen nicht, sie beschreiben das gestrichene Kartenobjekt."""
        out = {}
        for e in entries:
            m = out.get(e["who"])
            if not m: out[e["who"]] = e; continue
            for key, c in e.get("caps", {}).items(): m.setdefault("caps", {}).setdefault(key, c)
            for f in e.get("fach", []):
                if f not in m.setdefault("fach", []): m["fach"].append(f)
            for k in ("tel", "fq"): m[k] = m.get(k, []) + [x for x in e.get(k, []) if x not in m.get(k, [])]
        for m in out.values():
            for k in ("tel", "fq"):
                if not m.get(k): m.pop(k, None)
        return list(out.values())

    def duplicates(self, raw):
        want = {}                                # gestrichene ID → {wer: behaltene ID}
        apart = {self.old_alias.get(i, i) for who, g in raw if who == "entscheid" and g.get("trennen") for i in g.get("ids") or []}
        for i in sorted(apart): self.decided.append(f"`{i}` ({self.points[i][2] if i in self.points else '?'}): bleibt eigener Eintrag")
        for who, g in raw:
            ids = [self.old_alias.get(i, i) for i in g.get("ids") or []]
            if g.get("trennen"): continue
            if who != "entscheid" and apart & set(ids): continue
            keep = self.old_alias.get(g.get("behalten"), g.get("behalten"))
            if keep is None and ids and all(i in self.points for i in ids):       # kein Krankenhaus: streichen
                for i in ids: self.gone.setdefault(i, []).append(f"{who}: {g.get('grund', '')}")
                continue
            if keep not in ids or any(i not in self.points and not i.startswith("k") for i in ids):
                self.dropped.append(f"{who}: Dublette {g.get('ids')} nicht verwertbar (ID unbekannt oder `behalten` fehlt)"); continue
            for i in ids:
                if i != keep: want.setdefault(i, {})[who] = (keep, g.get("grund", ""))
        alias = {}
        for drop, by in sorted(want.items()):
            if "entscheid" in by: by = {"entscheid": by["entscheid"]}
            keeps = {k for k, _ in by.values()}
            p = self.points.get(drop)
            line = f"`{drop}` ({p[2] if p else '?'}) → " + ", ".join(f"{w}: `{k}` ({self.points[k][2] if k in self.points else '?'}; {g})" for w, (k, g) in by.items())
            if len(keeps) > 1 or "entscheid" not in by and drop in {k for d in want.values() for k, _ in d.values()}:
                self.dups.append("NICHT zusammengelegt (a und b nennen verschiedene Einträge zum Behalten): " + line); continue
            keep = keeps.pop(); q = self.points.get(keep)
            dist = meters(p[3], p[4], q[3], q[4]) if p and q else 0
            if dist > 1500 and "entscheid" not in by:
                self.dups.append(f"NICHT zusammengelegt ({dist:.0f} m auseinander, bitte prüfen; Entscheidung über entscheid.json): " + line); continue
            alias[drop] = keep
            plan = " Der Klinikplan des gestrichenen Eintrags zieht um." if drop in self.plans and keep not in self.plans else \
                   " Beide haben einen Klinikplan; es gilt der des behaltenen Eintrags." if drop in self.plans else ""
            self.dups.append(f"zusammengelegt ({dist:.0f} m, {'/'.join(by)}): " + line + plan)
        return alias

    # ---------- Zusammenführen ----------
    def label(self, pid):
        p = self.points.get(pid) or next((r for r in self.new if r[0] == pid), None)
        return f"{p[2]}, {p[5]} (`{pid}`)" if p else f"`{pid}`"

    def agree(self, pid, field, vals, cautious):
        """vals: {wer: wert}. Einig → Wert; sonst vorsichtiger Wert und Eintrag im Bericht."""
        if "entscheid" in vals:
            others = {w: v for w, v in vals.items() if w != "entscheid"}
            if len(set(map(json.dumps, others.values()))) > 1 or (others and json.dumps(vals["entscheid"]) not in set(map(json.dumps, others.values()))):
                self.decided.append(f"{self.label(pid)}: {field} = `{vals['entscheid']}` (Recherche: {others})")
            return vals["entscheid"]
        distinct = sorted(set(map(json.dumps, vals.values())))
        if len(distinct) == 1: return next(iter(vals.values()))
        value = cautious([json.loads(d) for d in distinct])
        self.conflicts.append((self.label(pid), field, " · ".join(f"{w}: `{json.dumps(v, ensure_ascii=False)}`" for w, v in vals.items()),
                               "nicht belegt" if value is None else "entfällt" if value is False else f"`{value}`"))
        return value

    def house(self, pid, entries):
        h, n = {}, len({e["who"] for e in entries if e["who"] != "entscheid"})
        many = len(self.files) > 1
        er = {e["who"]: e["er"] for e in entries if "er" in e}
        if er:
            v = self.agree(pid, "Notaufnahme", er, lambda _: None)
            if v is None and "entscheid" in er: h["er"] = None      # ausdrücklich zurückgenommen: auch der alte Stand gilt nicht
            if v is not None:
                h["er"] = int(v)
                eq = [i for e in entries if e.get("er") == v for i in e.get("eq", [])]
                old = self.er_old.get(pid)
                if not eq and old and old.get("er") == v and old.get("url"): eq = [self.source(old["url"], {})]
                if eq: h["eq"] = sorted(set(eq))
        st = {e["who"]: e["stufe"] for e in entries if "stufe" in e}
        if st:
            v = self.agree(pid, "Notfallstufe", st, lambda _: None)
            if v: h["st"] = v
        tel, last = {}, next((e for e in entries if e["who"] == "entscheid"), {})
        for e in ([last] if "tel" in last else entries):
            for art, nr, q, *label in e.get("tel", []):
                key = (art, re.sub(r"\D", "", nr).lstrip("0").removeprefix("49"))
                if key not in tel or (tel[key][2] < 0 <= q): tel[key] = [art, nr, q, *label]
        # Entschiedene Listen behalten ihre Reihenfolge (stabil sortiert), sonst nach Nummer
        if tel: h["tel"] = sorted(tel.values(), key=lambda t: (TEL.index(t[0]), "" if "tel" in last else t[1]))
        caps = {}
        for key, (levels, flags) in CAPS.items():
            got = {e["who"]: e["caps"][key] for e in entries if key in e.get("caps", {})}
            if not got: continue
            if "entscheid" in got:
                c = got["entscheid"]
                self.decided.append(f"{self.label(pid)}: {key} = `{c['lvl'] + ''.join(' +' + f for f in flags if c['flags'].get(f)) if c else 'entfernt'}`"
                                    f" (Recherche: {', '.join(w + ': ' + x['lvl'] for w, x in got.items() if w != 'entscheid') or 'nichts'})")
                if c: caps[key] = [c["lvl"], c["q"]] + [f for f in flags if c["flags"].get(f)]
                continue
            said = {w: c["lvl"] for w, c in got.items()}
            for weak in WEAK.get(key, ()):
                exact = {w: v for w, v in said.items() if v != weak}
                if exact and len(exact) < len(said):
                    self.single.append(f"{self.label(pid)}: {key} = {'/'.join(sorted(set(exact.values())))} nur {'/'.join(exact)} (sonst „{weak}“)")
                    said = exact
            lvl = self.agree(pid, key, said, lambda vs: max(vs, key=levels.index))
            out = [lvl, sorted({i for c in got.values() for i in c["q"]})]
            for f in flags:
                said = {w: c["flags"][f] for w, c in got.items() if f in c["flags"]}
                if not said: continue
                if self.agree(pid, f"{key}.{f}", said, lambda _: False):
                    out.append(f)
                    if many and len(got) > 1 and len(said) < len(got): self.single.append(f"{self.label(pid)}: {key}.{f} nur {'/'.join(said)}")
            if many and len(got) < 2: self.single.append(f"{self.label(pid)}: {key} = {lvl} nur {'/'.join(got)}")
            caps[key] = out
        if caps: h["caps"] = caps
        fach = [f for f in FACH if any(f in e.get("fach", []) for e in ([last] if "fach" in last else entries))]
        if fach:
            h["fach"] = fach
            fq = sorted({i for e in entries for i in e.get("fq", [])})
            if fq: h["fq"] = fq
        # Anmerkung: Text für den Nutzer, je Haus einmal. Nie aneinanderhängen: Bei zwei verschiedenen gilt a, b steht im Bericht.
        anm = list(dict.fromkeys(filter(None, (note(e["anm"]) for e in ([last] if "anm" in last else entries) if e.get("anm")))))
        if anm:
            h["anm"] = anm[0]
            if len(anm) > 1: self.notes.append(f"{self.label(pid)}: Anmerkung nur aus der ersten Recherche übernommen; nicht übernommen: „{'“, „'.join(anm[1:])}“")
            doubt = note_doubt(anm[0])
            if doubt: self.anm_check.append(f"{self.label(pid)}: {doubt}: „{anm[0]}“")
        return h

    def run(self):
        self.read()
        if self.decide:
            own = self.decide.get("quellen") or {}
            for k in self.decide.get("kliniken") or []:
                pid = self.alias.get(self.old_alias.get(str(k.get("id")), str(k.get("id"))), self.old_alias.get(str(k.get("id")), str(k.get("id"))))
                if pid in self.points or any(r[0] == pid for r in self.new): self.by_id.setdefault(pid, []).append(self.entry(k, "entscheid", own))
                else: self.dropped.append(f"entscheid: unbekannte ID `{pid}`")
        for pid, entries in self.by_id.items():
            for f in ("tel", "fach", "anm"):
                if any(e["who"] == "entscheid" and f in e for e in entries): self.decided.append(f"{self.label(pid)}: {f} ersetzt")
        houses = {}
        self.gone = {i: g for i, g in self.gone.items() if i not in self.alias and i not in self.alias.values()}
        for pid in sorted(self.by_id):
            if pid in self.gone: continue
            h = self.house(pid, self.by_id[pid])
            if h or "er" in h: houses[pid] = h
        # Neue Häuser: Notaufnahme und Hinweistext wie in points.json
        for row in self.new:
            er = houses.get(row[0], {}).get("er")
            row[9] = er
            row[7] = " · ".join(x for x in [{1: "Notaufnahme", 0: "keine allgemeine Notaufnahme"}.get(er), "außerhalb Sachsens" if row[8] else ""] if x)
        self.new = [r[:10] for r in self.new if r[0] in houses and r[0] not in self.alias]
        # Was sich an der Notaufnahme gegenüber dem bisherigen Stand ändert
        for pid, h in houses.items():
            p = self.points.get(pid)
            if p and "er" in h and (p[9] if len(p) > 9 else None) != h["er"]:
                word = {1: "ja", 0: "nein", None: "unbekannt"}
                self.changes.append(f"{self.label(pid)}: bisher {word[p[9] if len(p) > 9 else None]}, jetzt {word[h['er']]}{'' if h.get('eq') or h['er'] is None else ' (ohne eigene Quellenangabe)'}")
        stand = max((str(d.get("stand", "")) for _, d in self.files), default="")
        self.houses = houses
        return {"stand": german(stand), "quellen": self.sources, "alias": dict(sorted(self.alias.items())), "weg": sorted(self.gone), "neu": self.new, "h": houses}

    # ---------- Bericht ----------
    def report(self, out):
        L = [f"# Klinik-Steckbriefe: Widersprüche und Hinweise", "",
             f"Erzeugt von `tools/profile.py` am {datetime.date.today():%d.%m.%Y} aus " + (", ".join(f"`{w}.json`" for w, _ in self.files) or "keiner Recherche-Datei")
             + (" und `entscheid.json`" if self.decide else "") + ". Nicht von Hand ändern: Entscheidungen gehören nach `entscheid.json` (gleiches Format wie a/b, gewinnt immer).", "",
             f"{len(out['h'])} Häuser mit Steckbrief, {len(out['quellen'])} Quellen, {len(out['alias'])} Dubletten zusammengelegt, {len(out['weg'])} Einträge gestrichen, {len(out['neu'])} neue Häuser.", ""]
        L += ["## Abdeckung je Bedarf", ""] + [f"- {name}: {sum(1 for h in out['h'].values() if f(h))}" for name, f in NEEDS.items()] + [""]
        L += [f"## Widersprüche zwischen den Recherchen ({len(self.conflicts)})", "",
              "Bis zur Entscheidung gilt der vorsichtige Wert in der letzten Spalte (bei der Notaufnahme bleibt damit der bisherige Stand aus `er.json`).", ""]
        if self.conflicts:
            L += ["| Haus | Angabe | Recherche | übernommen |", "|---|---|---|---|"] + [f"| {a} | {b} | {c} | {d} |" for a, b, c, d in self.conflicts]
        else: L.append("Keine.")

        def section(title, items, empty="Keine."):
            L.extend(["", f"## {title} ({len(items)})", ""] + ([f"- {x}" for x in items] or [empty]))
        section("Notaufnahme: Änderungen gegenüber dem bisherigen Stand", self.changes)
        unknown = [f"{p[2]}, {p[5]} (`{p[0]}`)" for p in self.points.values() if p[1] == "kh" and not p[8] and p[0] not in out["alias"] and p[0] not in out["weg"]
                   and out["h"].get(p[0], {}).get("er", p[9] if len(p) > 9 else None) is None]
        section("Notaufnahme in Sachsen weiter ungeklärt", sorted(unknown))
        section("Dubletten", self.dups)
        section("Aus der Zielliste genommen (kein Krankenhaus)", [f"`{i}` ({self.points[i][2]}, {self.points[i][5]}) – {' / '.join(g)}" for i, g in sorted(self.gone.items())])
        section("Neue Häuser (fehlten in der Zielliste)", [f"`{r[0]}` {r[2]}, {r[5]} · {r[6]} · {'außerhalb Sachsens' if r[8] else 'Sachsen'}" for r in out["neu"]])
        section("Entschieden über entscheid.json", self.decided)
        section("Verworfen oder nicht verwertbar", self.dropped)
        section("Anmerkungen prüfen (über entscheid.json kürzen oder streichen)", self.anm_check)
        section("Hinweise", self.notes)
        per = {}
        for x in self.single:
            house, what = x.split("`): ", 1)
            per.setdefault(house + "`)", []).append(what)
        section("Nur von einer Recherche belegt (übernommen; a = Krankenhausplan und b = Fachregister ergänzen sich)", [f"{k}: {'; '.join(v)}" for k, v in per.items()])
        for who, d in self.files:
            section(f"Offen laut Recherche {who}", [str(x) for x in d.get("offen") or []])
        return "\n".join(L) + "\n"


def main(argv):
    args = [a for a in argv if not a.startswith("--")]
    opt = {argv[i]: argv[i + 1] for i in range(len(argv) - 1) if argv[i].startswith("--")}
    args = [a for a in args if a not in opt.values()]
    src = Path(args[0]) if args else HERE / "kliniken"
    files = [(n, json.loads((src / f"{n}.json").read_text())) for n in ("a", "b") if (src / f"{n}.json").exists()]
    decide = json.loads((src / "entscheid.json").read_text()) if (src / "entscheid.json").exists() else None
    m = Merge(files, decide)
    out = m.run()
    target = Path(opt.get("--out", DATA / "profile.json"))
    target.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")))
    report = Path(opt.get("--bericht", src / "widersprueche.md"))
    if files or report.exists(): report.write_text(m.report(out))
    print(f"{target}: {len(out['h'])} Häuser, {len(out['quellen'])} Quellen, {len(out['alias'])} Alias, {len(out['weg'])} gestrichen, {len(out['neu'])} neu, {target.stat().st_size} Byte")
    print(f"{len(m.conflicts)} Widersprüche, {len(m.changes)} Änderungen Notaufnahme, {len(m.dropped)} verworfen, {len(m.anm_check)} Anmerkungen zu prüfen → {report}")


if __name__ == "__main__":
    main(sys.argv[1:])
