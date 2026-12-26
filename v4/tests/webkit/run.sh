#!/usr/bin/env bash
# Geht die App in einer echten WebKit-Engine durch (WebKitGTK, gleiche Familie wie Safari, aber nicht iOS).
#   bash v4/tests/webkit/run.sh [schritt …]      ohne Angabe: alles, sonst nur die genannten Sitzungen (app offline hell selbst popup)
#   OUT=…  Ordner für Bildschirmfotos und Protokolle     TAKT=600  Zeitgrenze in Sekunden
# Exit 0 = alles ok (fehlende neue Funktionen werden nur genannt), 1 = mindestens ein Schritt rot, 2 = Prüfstand läuft hier nicht.
# Arbeitet auf einer Kopie der App: Andere dürfen v4/ währenddessen ändern, sw.js im Repo bleibt unberührt.
set -u
here="$(cd "$(dirname "$0")" && pwd)"
export OUT="${OUT:-/tmp/claude-0/s/720919250798/scratchpad/v4/webkit/lauf}"
if [ ! -x /usr/bin/python3.12 ] || ! command -v WebKitWebDriver xvfb-run node setsid >/dev/null || ! /usr/bin/python3.12 -c "import gi; gi.require_version('WebKit2','4.1')" 2>/dev/null; then
  echo "Es fehlt etwas: apt-get install -y webkit2gtk-driver python3-gi gir1.2-webkit2-4.1 gir1.2-gtk-3.0 gstreamer1.0-plugins-base gstreamer1.0-plugins-good libgles2 libegl1 libgl1-mesa-dri xauth xvfb (dazu node)"
  exit 2
fi
mkdir -p "$OUT"
# Eigene Prozessgruppe: Danach wird genau diese beendet, sonst nichts
setsid timeout -k 5 "${TAKT:-600}" xvfb-run -a -s "-screen 0 1280x2000x24" node "$here/pruefstand.mjs" "$@" &
pid=$!
stop() { kill -TERM -- "-$pid" 2>/dev/null; sleep 1; kill -KILL -- "-$pid" 2>/dev/null; }
trap 'stop; exit 130' INT TERM
wait "$pid"; code=$?
stop
[ "$code" -eq 124 ] && { echo "FAIL Zeitgrenze erreicht"; code=1; }
exit "$code"
