#!/usr/bin/env python3
"""Schreibt die Dateiliste (Pfad, Hash, Größe) in sw.js.

  python3 v4/tools/sw_manifest.py          nach jeder Änderung vor dem Ausliefern
  python3 v4/tools/sw_manifest.py --check  Exit 1, wenn die Liste veraltet ist
"""
import hashlib, json, re, sys
from pathlib import Path

args = [a for a in sys.argv[1:] if a != '--check']
ROOT = Path(args[0]) if args else Path(__file__).resolve().parent.parent
APP = ['index.html', 'manifest.webmanifest', 'css', 'js', 'fonts', 'icons', 'vendor']
SKIP = re.compile(r'(^\.|^LICEN[CS]E|^OFL|LICENSE\.txt$|\.(md|map|py|part|tmp)$)', re.I)
CORE = {'points.json', 'places.json', 'meta.json', 'limits.json', 'plans.json', 'legacy-bbox.json', 'profile.json', 'gemeinden.json'}  # immer sofort laden


def files(entry):
    p = ROOT / entry
    for f in ([p] if p.is_file() else sorted(p.rglob('*'))):
        if f.is_file() and not SKIP.search(f.name):
            yield f


def info(f):
    b = f.read_bytes()
    return [f.relative_to(ROOT).as_posix(), hashlib.sha256(b).hexdigest()[:16], len(b)]


def rank(e):
    name = e[0].rsplit('/', 1)[-1]
    return 0 if name in CORE else 1 if name.endswith('.bin') else 2


app = [info(f) for a in APP for f in files(a)]
LIVE = 'data/sperrungen.json'  # ändert sich ohne diesen Lauf; sw.js holt sie netz-zuerst
data = sorted((info(f) for f in files('data') if f.relative_to(ROOT).as_posix() != LIVE), key=lambda e: (rank(e), e[0]))
data = [e + [1] if rank(e) == 0 else e for e in data]
# Die Karte lädt js/map/tiles.js; hier nur Hash und Größe (Fortschritt, Änderung erkennen).
kacheln = next((e for e in data if e[0] == 'data/map.pmtiles'), None)
data = [e for e in data if e is not kacheln]
m = {'app': app, 'data': data, 'map': kacheln}
m = {'version': hashlib.sha256(json.dumps(m).encode()).hexdigest()[:10], **m}
block = 'const M = ' + json.dumps(m, separators=(',', ':')) + ';'

sw = ROOT / 'sw.js'
old = sw.read_text(encoding='utf-8')
new, n = re.subn(r'(/\* PRECACHE:BEGIN \*/\n).*?(\n/\* PRECACHE:END \*/)', lambda x: x[1] + block + x[2], old, flags=re.S)
if n != 1:
    sys.exit('PRECACHE-Markierung in sw.js fehlt')
if '--check' in sys.argv:
    sys.exit(0 if new == old else 'sw.js ist veraltet: python3 v4/tools/sw_manifest.py')
sw.write_text(new, encoding='utf-8')
mb = lambda l: sum(e[2] for e in l if e) / 1e6
print(f"Version {m['version']}: App {len(app)} Dateien {mb(app):.1f} MB, Daten {len(data)} Dateien {mb(data):.1f} MB, Karte {mb([kacheln]):.1f} MB")
