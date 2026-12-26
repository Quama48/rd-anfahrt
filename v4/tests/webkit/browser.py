#!/usr/bin/python3.12
"""Kleinster WebKitGTK-Browser für den Prüfstand. Gestartet von WebKitWebDriver (webkitgtk:browserOptions.binary).

Warum nicht MiniBrowser: dessen Fenster ist mindestens 447 px breit, hat keinen simulierbaren Standort und keinen
bleibenden Speicher. Hier: Fenster genau 390 × 844 ohne Rahmen, Standort über WebKitGeolocationManager (echter Weg
durch navigator.geolocation), Profilordner auf der Platte, Downloads in einen Ordner, Fehler der Seite in eine Datei.

Umgebung (alles optional):
  RD_PROFILE   Ordner für Speicher, Downloads und Protokolle (Pflicht für bleibenden Speicher)
  RD_SIZE      "390x844"
  RD_GEO       "lat,lon,genauigkeit" | "deny" | "none" (Anfrage bleibt unbeantwortet)
  RD_DARK      "1" = prefers-color-scheme: dark
  RD_UA        User-Agent (z. B. iPhone-Safari), leer = WebKitGTK-Standard
Protokolle im Profilordner: events.jsonl (Fehler und Warnungen der Seite, Navigationen, neue Fenster, Downloads, Standort), console.log (Ausgabe von WebKit).
"""
import json, os, sys, time

profile = os.environ.get('RD_PROFILE') or ''
if profile:
    os.makedirs(profile, exist_ok=True)
    # Ausgabe der Web-Prozesse in eine Datei umlenken, bevor sie starten
    fd = os.open(os.path.join(profile, 'console.log'), os.O_WRONLY | os.O_CREAT | os.O_APPEND, 0o644)
    os.dup2(fd, 1); os.dup2(fd, 2)

import gi
gi.require_version('Gtk', '3.0')
gi.require_version('WebKit2', '4.1')
from gi.repository import Gtk, GLib, WebKit2  # noqa: E402

W, H = (int(x) for x in os.environ.get('RD_SIZE', '390x844').split('x'))
GEO = os.environ.get('RD_GEO', 'none')


def event(kind, **kw):
    if not profile:
        return
    with open(os.path.join(profile, 'events.jsonl'), 'a', encoding='utf-8') as f:
        f.write(json.dumps({'t': round(time.time(), 3), 'kind': kind, **kw}, ensure_ascii=False) + '\n')


Gtk.init(None)
if os.environ.get('RD_DARK') == '1':
    Gtk.Settings.get_default().set_property('gtk-application-prefer-dark-theme', True)

if profile:
    data = WebKit2.WebsiteDataManager(base_data_directory=os.path.join(profile, 'data'), base_cache_directory=os.path.join(profile, 'cache'))
    context = WebKit2.WebContext(website_data_manager=data)
else:
    context = WebKit2.WebContext.new_ephemeral()
context.set_automation_allowed(True)

settings = WebKit2.Settings()
settings.set_enable_developer_extras(True)
settings.set_enable_webgl(True)
settings.set_javascript_can_open_windows_automatically(False)   # Popup-Blocker wie in Safari
if os.environ.get('RD_UA'):
    settings.set_user_agent(os.environ['RD_UA'])

# --- Standort: der Browser liefert ihn selbst, wie es auf dem iPhone CoreLocation tut
geo = context.get_geolocation_manager()


def geo_start(manager):
    event('geo-start', mode=GEO)
    if GEO in ('none', 'deny'):
        return GEO == 'none'       # none: so tun, als suche das Gerät noch
    lat, lon, acc = (float(x) for x in GEO.split(','))

    def tick():
        manager.update_position(WebKit2.GeolocationPosition.new(lat, lon, acc))
        return True
    tick(); GLib.timeout_add(1000, tick)
    return True


geo.connect('start', geo_start)

windows = []


def on_permission(view, request):
    name = type(request).__name__
    if isinstance(request, WebKit2.GeolocationPermissionRequest):
        ok = GEO != 'deny'
        event('permission', what='geolocation', allowed=ok)
        request.allow() if ok else request.deny()
        return True
    event('permission', what=name, allowed=False)
    request.deny()
    return True


def on_policy(view, decision, kind):
    if kind in (WebKit2.PolicyDecisionType.NAVIGATION_ACTION, WebKit2.PolicyDecisionType.NEW_WINDOW_ACTION):
        action = decision.get_navigation_action()
        uri = action.get_request().get_uri()
        gesture = action.is_user_gesture()
        new = kind == WebKit2.PolicyDecisionType.NEW_WINDOW_ACTION
        if not uri.startswith(('http://localhost', 'http://127.0.0.1', 'about:', 'blob:', 'data:')):
            # App-Links (comgooglemaps://, claude://), fremde Seiten: nur festhalten, nie wirklich öffnen
            event('nav', uri=uri, gesture=gesture, new_window=new)
            decision.ignore()
            return True
        if new:
            event('nav', uri=uri, gesture=gesture, new_window=True)
    return False


def on_create(view, action):
    # Kommt nur, wenn der Popup-Blocker window.open() durchlässt
    event('window-open', uri=action.get_request().get_uri(), gesture=action.is_user_gesture())
    return None


def on_crash(view, reason):
    event('web-process-terminated', reason=int(reason))


# Die Konsole auf stdout kommt gepuffert und unvollständig an; Fehler der Seite meldet darum ein eigenes Skript
CONSOLE_JS = '''(() => {
  const h = webkit.messageHandlers.konsole, say = (k, a) => { try { h.postMessage(k + ': ' + a.map(x => x && x.stack ? x + ' @ ' + String(x.stack).split('\\n')[0] : String(x)).join(' ').slice(0, 400)); } catch {} };
  for (const k of ['error', 'warn']) { const f = console[k]; console[k] = (...a) => { say(k, a); f.apply(console, a); }; }
  addEventListener('error', e => say('error', e.target && e.target !== window ? ['lädt nicht:', e.target.src || e.target.href] : [e.message, (e.filename || '') + ':' + e.lineno]), true);
  addEventListener('unhandledrejection', e => say('error', ['Promise', e.reason]));
  addEventListener('securitypolicyviolation', e => say('error', ['CSP', e.violatedDirective, e.blockedURI]));
})()'''


def new_view(automation):
    content = WebKit2.UserContentManager()
    content.register_script_message_handler('konsole')
    content.connect('script-message-received::konsole', lambda m, r: event('console', text=r.get_js_value().to_string()))
    content.add_script(WebKit2.UserScript.new(CONSOLE_JS, WebKit2.UserContentInjectedFrames.TOP_FRAME, WebKit2.UserScriptInjectionTime.START, None, None))
    view = WebKit2.WebView(web_context=context, settings=settings, is_controlled_by_automation=automation, user_content_manager=content)
    view.connect('permission-request', on_permission)
    view.connect('decide-policy', on_policy)
    view.connect('create', on_create)
    view.connect('web-process-terminated', on_crash)
    win = Gtk.Window()
    win.set_decorated(False)
    win.set_default_size(W, H)
    win.set_resizable(False)
    win.add(view)
    win.show_all()
    win.move(0, 0)
    windows.append(win)
    # Sitzungsende: Der Treiber schließt das Fenster. Ohne Fenster ist der Browser fertig, sonst bliebe er liegen.
    view.connect('close', lambda v: win.destroy())
    win.connect('destroy', lambda w: (windows.remove(win), windows or GLib.timeout_add(300, Gtk.main_quit)))
    return view


def on_download(ctx, download):
    def decide(d, name):
        folder = os.path.join(profile or '/tmp', 'downloads')
        os.makedirs(folder, exist_ok=True)
        path = os.path.join(folder, os.path.basename(name) or 'download')
        d.set_allow_overwrite(True)
        d.set_destination('file://' + path)
        event('download', path=path)
        return True
    download.connect('decide-destination', decide)
    download.connect('finished', lambda d: event('download-finished', path=d.get_destination()))
    download.connect('failed', lambda d, e: event('download-failed', error=str(e)))


context.connect('download-started', on_download)


def on_automation(ctx, session):
    info = WebKit2.ApplicationInfo.new()
    info.set_name('rd-pruefstand')
    info.set_version(WebKit2.get_major_version(), WebKit2.get_minor_version(), WebKit2.get_micro_version())
    session.set_application_info(info)
    session.connect('create-web-view', lambda s: new_view(True))
    event('automation-started')


context.connect('automation-started', on_automation)

if '--automation' not in sys.argv:
    # Von Hand: ./browser.py URL
    v = new_view(False)
    v.load_uri(next((a for a in sys.argv[1:] if not a.startswith('-')), 'about:blank'))

Gtk.main()
