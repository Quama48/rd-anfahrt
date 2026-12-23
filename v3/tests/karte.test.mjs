// node --test v3/tests/karte.test.mjs – Karte zeichnet mit echten Kacheln, ohne Stilfehler („Karte:“-Warnungen), in beiden Themen
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || '/opt/node-tools/node_modules/playwright');
const BASE = process.env.BASE || 'http://localhost:8765/v3/';

test('Karte: Stil, Kacheln, Themenwechsel, Tippen', { timeout: 90000 }, async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  try {
    const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, serviceWorkers: 'block' })).newPage(), bad = [];
    p.on('console', m => { if (/^Karte/.test(m.text())) bad.push(m.text()); });
    p.on('pageerror', e => bad.push(e.message));
    await p.goto(BASE + 'tests/karte.html?theme=dark&z=14.5&lat=50.8615&lon=12.8885&works=1&cats=kh,zna,rw');
    await p.waitForSelector('body[data-ready]', { timeout: 20000 }).catch(() => {});
    assert.deepEqual(bad, []);
    assert.equal(await p.evaluate(() => window.ok), true);
    await p.waitForTimeout(2500);
    await p.evaluate(async () => { document.documentElement.dataset.theme = 'light'; await map.setTheme('light'); });
    await p.waitForTimeout(1500);
    // Notaufnahme in die Mitte holen und 15 px daneben tippen
    await p.evaluate(() => { const z = pts.find(q => q.cat === 'kh' && q.er); window.want = z.id; map.fly({ ...z, zoom: 15 }); });
    await p.waitForTimeout(2500); await p.touchscreen.tap(195 + 12, 422 - 9); await p.waitForTimeout(600);
    assert.equal(await p.evaluate(() => log.filter(l => l[0] === 'point').at(-1)?.[1].id === window.want), true);
    // Neu eingelesene Karte (Update): Quelle wechselt, Straßen und Symbole bleiben
    await p.evaluate(() => map.reload()); await p.waitForTimeout(2500);
    await p.touchscreen.tap(195, 422); await p.waitForTimeout(600);
    assert.equal(await p.evaluate(() => log.filter(l => l[0] === 'point').length), 2);
    if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT });
    assert.deepEqual(bad, []);
  } finally { await b.close(); }
});
