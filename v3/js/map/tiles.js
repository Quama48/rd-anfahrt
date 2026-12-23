// Kacheldatei: liegt offline in 512-KB-Stücken im Cache „rd3.map.<version>“. So braucht weder das Laden noch das Lesen
// die ganze Datei im Speicher (iPhone), ein abgebrochener Download geht weiter, und es sind keine Range-Antworten aus dem Cache nötig.
export const MAP_URL = new URL('../../data/map.pmtiles', import.meta.url).href;
const CHUNK = 512 * 1024, PREFIX = 'rd3.map.';
const partKey = i => MAP_URL + '?part=' + i;
const META = MAP_URL + '?meta';

const readMeta = async c => (await c?.match(META))?.json();
const mapCaches = async () => 'caches' in globalThis ? (await caches.keys()).filter(k => k.startsWith(PREFIX)) : [];

/** Vollständig geladener Cache oder null */
async function findComplete() {
  try {
    for (const name of await mapCaches()) {
      const cache = await caches.open(name), meta = await readMeta(cache);
      if (meta?.done) return { cache, name, ...meta };
    }
  } catch { /* privater Modus o. Ä.: dann nur online */ }
  return null;
}

/** Quelle für PMTiles: erst Cache-Stücke, sonst HTTP-Range */
export class MapSource {
  #found; #lru = new Map(); #blob;
  getKey() { return MAP_URL; }
  async getBytes(offset, length, signal) {
    this.#found ??= findComplete();
    const f = await this.#found;
    if (f) { const data = await this.#fromCache(f, offset, length); if (data) return { data }; }
    if (this.#blob) return { data: await this.#blob.slice(offset, offset + length).arrayBuffer() };
    let r;
    try { r = await fetch(MAP_URL, { signal, headers: { Range: `bytes=${offset}-${offset + length - 1}` } }); } catch (e) {
      // Netz weg: vielleicht wurde die Karte seit dem Start heruntergeladen
      const now = signal?.aborted ? null : await findComplete(); if (!now) throw e;
      this.#found = Promise.resolve(now);
      const data = await this.#fromCache(now, offset, length); if (!data) throw e;
      return { data };
    }
    if (r.status === 206) return { data: await r.arrayBuffer() };
    if (!r.ok) throw new Error('Karte nicht verfügbar (' + r.status + ')');
    // Server ohne Range (einfacher Testserver): Blob halten und daraus schneiden
    this.#blob = await r.blob();
    return { data: await this.#blob.slice(offset, offset + length).arrayBuffer() };
  }
  async #fromCache({ cache, size }, offset, length) {
    const end = Math.min(offset + length, size), out = new Uint8Array(Math.max(0, end - offset));
    for (let i = Math.floor(offset / CHUNK); i * CHUNK < end; i++) {
      const part = await this.#part(cache, i);
      if (!part) { this.#found = Promise.resolve(null); return null; }   // vom System teilweise geräumt → online weiter
      const from = Math.max(offset, i * CHUNK), to = Math.min(end, (i + 1) * CHUNK);
      out.set(part.subarray(from - i * CHUNK, to - i * CHUNK), from - offset);
    }
    return out.buffer;
  }
  #part(cache, i) {
    let p = this.#lru.get(i);
    if (p) this.#lru.delete(i);
    else p = cache.match(partKey(i)).then(async r => r ? new Uint8Array(await r.arrayBuffer()) : null).catch(() => null);
    this.#lru.set(i, p);
    if (this.#lru.size > 6) this.#lru.delete(this.#lru.keys().next().value);   // höchstens 3 MB im Speicher
    return p;
  }
}

/**
 * Stand der Offline-Karte, liest nur den Cache (geht offline). Unterbrochener Download: ready=false, bytes>0.
 * @returns {Promise<{ready:boolean, bytes:number, bytesTotal:number}>}
 */
export async function mapStatus() {
  const f = await findComplete();
  if (f) return { ready: true, bytes: f.size, bytesTotal: f.size };
  for (const name of await mapCaches().catch(() => [])) {
    const cache = await caches.open(name), meta = await readMeta(cache), n = (await cache.keys()).length - 1;
    if (meta) return { ready: false, bytes: Math.min(meta.size, Math.max(0, n) * CHUNK), bytesTotal: meta.size };
  }
  return { ready: false, bytes: 0, bytesTotal: 0 };
}

export async function removeMap() { for (const k of await mapCaches()) await caches.delete(k); }

/**
 * Karte für offline laden bzw. aktualisieren. Setzt abgebrochene Downloads fort; ist die Fassung schon da, passiert nichts.
 * @param {{onProgress?:(p:{bytes:number, bytesTotal:number})=>void, signal?:AbortSignal}} o
 * @returns {Promise<{ready:true,bytes:number,updated:boolean}>} wirft bei Netzfehler/zu wenig Speicher
 */
export async function downloadMap({ onProgress = () => {}, signal } = {}) {
  const get = (a, b, extra) => fetch(MAP_URL, { signal, cache: 'no-store', headers: { Range: `bytes=${a}-${b}` }, ...extra });
  const probe = await get(0, 0);
  if (!probe.ok) throw new Error('Karte nicht verfügbar (' + probe.status + ')');
  const ranged = probe.status === 206;
  const size = +(ranged ? probe.headers.get('Content-Range')?.split('/')[1] : probe.headers.get('Content-Length')) || 0;
  const tag = ((probe.headers.get('ETag') || probe.headers.get('Last-Modified') || '') + '-' + size).replace(/[^\w-]/g, '');
  const name = PREFIX + tag, cache = await caches.open(name);
  if ((await readMeta(cache))?.done) { probe.body?.cancel(); onProgress({ bytes: size, bytesTotal: size }); return { ready: true, bytes: size, updated: false }; }
  const progress = b => onProgress({ bytes: Math.min(b, size || b), bytesTotal: size });
  const setMeta = (done, size) => cache.put(META, new Response(JSON.stringify({ done, size, date: new Date().toISOString() })));
  await setMeta(false, size);
  const put = (i, data) => cache.put(partKey(i), new Response(data, { headers: { 'Content-Type': 'application/octet-stream' } }));
  let total = size;

  if (ranged) {
    await probe.arrayBuffer();
    const n = Math.ceil(size / CHUNK), have = new Set((await cache.keys()).map(r => r.url));
    const todo = [...Array(n).keys()].filter(i => !have.has(partKey(i)));
    let done = n - todo.length; progress(done * CHUNK);
    const worker = async () => {
      for (let i; (i = todo.shift()) !== undefined;) {
        const end = Math.min(size, (i + 1) * CHUNK), r = await get(i * CHUNK, end - 1);
        const data = r.status === 206 ? await r.arrayBuffer() : null;
        if (data?.byteLength !== end - i * CHUNK) throw new Error('Download der Karte unterbrochen');
        await put(i, data); progress(++done * CHUNK);
      }
    };
    await Promise.all([worker(), worker(), worker()]);
  } else {
    let buf = new Uint8Array(CHUNK), fill = 0, i = 0; total = 0;
    for (const rd = probe.body.getReader(); ;) {
      const { value, done } = await rd.read(); if (done) break;
      total += value.length;
      for (let at = 0; at < value.length;) {
        const take = Math.min(CHUNK - fill, value.length - at);
        buf.set(value.subarray(at, at + take), fill); fill += take; at += take;
        if (fill === CHUNK) { await put(i++, buf); buf = new Uint8Array(CHUNK); fill = 0; progress(total); }
      }
    }
    if (fill) await put(i, buf.slice(0, fill));
    if (size && total !== size) throw new Error('Download der Karte unterbrochen');
  }
  await setMeta(true, total);
  for (const k of await mapCaches()) if (k !== name) await caches.delete(k);
  onProgress({ bytes: total, bytesTotal: total });
  return { ready: true, bytes: total, updated: true };
}
