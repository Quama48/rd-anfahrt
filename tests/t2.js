// Einziger Netztest: echte, öffentliche Autobahn-API. Keine Claude-Aufrufe.
const { chromium, devices } = require('playwright');
const assert = require('node:assert/strict');

(async () => {
  const b = await chromium.launch({channel:process.env.RD_BROWSER || undefined});
  try {
    const pg = await b.newPage({...devices['iPhone 13'], viewport:{width:390,height:844},
      geolocation:{latitude:50.9626,longitude:13.9397,accuracy:15},permissions:['geolocation']});
    const errors = [];
    pg.on('pageerror', e => errors.push(e.message));
    pg.on('requestfailed', r => errors.push(r.url()+' '+r.failure()?.errorText));
    pg.on('response', r => { if (!r.ok()) errors.push(r.url()+' HTTP '+r.status()); });
    await pg.goto('http://localhost:8765/v2/');
    await pg.waitForSelector('.item');
    const r = await pg.evaluate(async () => {
      const bz={lat:51.18,lon:14.42};
      const c = corridor({lat:50.96,lon:13.94},bz);
      const ab = await autobahnWorks({lat:51.03,lon:13.70},bz);
      const all = JSON.parse(localStorage.getItem('rd2.abCache'))?.items;
      return {c, n:all?.length, ab:ab.map(w=>w.road+' '+w.title+' '+w.sub)};
    });
    console.log(r);
    assert.ok(r.c.km>40 && r.c.km<45);
    assert.ok(r.c.list.length>0 && r.c.list.length<=15);
    assert.deepEqual(errors,[]);
    assert.ok(r.n>=r.ab.length, 'Autobahn-Cache fehlt oder ist unvollständig');
  } finally { await b.close(); }
})().catch(e=>{ console.error(e); process.exitCode=1; });
