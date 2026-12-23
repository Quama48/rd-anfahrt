#!/usr/bin/env bash
# Alle Tests in v3/tests nacheinander (nie mehrere Browser gleichzeitig), am Ende eine Übersicht.
# bash v3/tests/run.sh      Startet bei Bedarf selbst einen Server auf :8765 (BASE=… für einen anderen).
cd "$(dirname "$0")" || exit 2
# BASE nur weiterreichen, wenn gesetzt: jeder Test hat seinen eigenen Standard
server=
if [ -z "$BASE" ] && ! curl -s -o /dev/null http://localhost:8765/v3/; then
  python3 -m http.server 8765 -d ../.. >/dev/null 2>&1 & server=$!
  trap 'kill "$server" 2>/dev/null' EXIT
  sleep 1
fi
log=$(mktemp); rows=(); bad=0; total=$SECONDS
run() {                                   # run <Name> <Befehl…>
  local name=$1 t=$SECONDS code; shift
  echo "=== $name ==="
  timeout 240 "$@" 2>&1 | tee "$log"; code=${PIPESTATUS[0]}
  local info=''
  [ "$code" = 124 ] && info=' (Zeitlimit)'
  if [ "$code" = 0 ]; then rows+=("ok    $name  $((SECONDS - t)) s"); else rows+=("FAIL  $name  $((SECONDS - t)) s$info"); bad=$((bad + 1)); fi
}
shopt -s nullglob
for f in *.mjs; do run "$f" node --test "$f"; done
for f in *.test.js; do run "$f" node "$f"; done
rm -f "$log"
echo; echo "=== Übersicht ==="
printf '%s\n' "${rows[@]}"
echo "$(( ${#rows[@]} - bad ))/${#rows[@]} Dateien grün, gesamt $((SECONDS - total)) s"
exit $(( bad > 0 ))
