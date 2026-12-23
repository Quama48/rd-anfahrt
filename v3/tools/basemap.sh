#!/bin/sh
# Baut v3/data/map.pmtiles aus einem OSM-Auszug (Sachsen + Rand).
# Braucht: osmium-tool, tippecanoe >= 2.17 (inkl. tile-join), pip install osmium shapely
# Aufruf: basemap.sh sachsen.osm.pbf [arbeitsordner]
set -eu
PBF=$1
HERE=$(cd "$(dirname "$0")" && pwd)
WORK=${2:-$(mktemp -d)}
OUT=$HERE/../data/map.pmtiles
mkdir -p "$WORK" "$HERE/../data"

osmium tags-filter "$PBF" \
  w/highway=motorway,motorway_link,trunk,trunk_link,primary,primary_link,secondary,secondary_link,tertiary,tertiary_link,unclassified,road,residential,living_street,service \
  w/railway=rail,narrow_gauge w/waterway=river,canal \
  wr/natural=water,wood wr/landuse=forest,reservoir,basin,residential,commercial,industrial,retail wr/waterway=riverbank \
  n/place=city,town,village,suburb,quarter,hamlet \
  -o "$WORK/layers.osm.pbf" --overwrite
osmium export "$WORK/layers.osm.pbf" -f geojsonseq -x print_record_separator=false \
  -o "$WORK/layers.geojsonseq" --overwrite

python3 "$HERE/basemap.py" "$PBF" "$WORK"

# Zwei Läufe, weil Straßennamen erst ab z12 in die Kacheln sollen.
tc() { tippecanoe -q -f -P --no-tile-stats --detect-shared-borders --drop-densest-as-needed \
  --maximum-tile-bytes=250000 --no-tiny-polygon-reduction-at-maximum-zoom --buffer=6 "$@"; }
args() { for f in "$WORK/$1"/*.geojsonseq; do n=${f##*/}; printf ' -L %s:%s' "${n%.geojsonseq}" "$f"; done; }
tc -Z5 -z11 -o "$WORK/low.pmtiles" $(args low)
tc -Z12 -z13 --simplification=4 -o "$WORK/high.pmtiles" $(args high)
tile-join -q -f -pk -n "RD Anfahrt" -A "© OpenStreetMap-Mitwirkende (ODbL)" -o "$OUT" "$WORK/low.pmtiles" "$WORK/high.pmtiles"
ls -l "$OUT"
