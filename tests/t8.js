// „In Claude fragen“: fertige Frage im Link und in der Zwischenablage, ohne API-Aufruf, genaue Orte und private Namen bleiben hier.
const {chromium,devices}=require('playwright');
const assert=require('node:assert/strict');

(async()=>{
  const browser=await chromium.launch({channel:process.env.RD_BROWSER||undefined});
  try {
    const ctx=await browser.newContext({...devices['iPhone 13'],viewport:{width:390,height:844},
      permissions:['geolocation','clipboard-read','clipboard-write'],geolocation:{latitude:51.10437,longitude:13.64281,accuracy:10}});
    const pg=await ctx.newPage(), errors=[]; let api=0;
    pg.on('pageerror',e=>errors.push(e.message));
    await ctx.route('https://api.anthropic.com/**',r=>{ api++; r.abort(); });
    await ctx.route('https://claude.ai/**',r=>r.fulfill({contentType:'text/html',body:'ok'}));
    await pg.goto('http://localhost:8765/v2/'); await pg.fill('#pinIn','123456'); await pg.fill('#pinIn2','123456'); await pg.click('#pinOk');
    await pg.waitForSelector('.item .dist');
    const ask=async()=>{ const [tab]=await Promise.all([ctx.waitForEvent('page'),pg.click('#dAsk')]); await tab.waitForLoadState();
      const u=new URL(tab.url()); await tab.close(); assert.equal(u.origin+u.pathname,'https://claude.ai/new'); return u.searchParams.get('q'); };

    await pg.evaluate(()=>openDetail('w478312798'));
    const q=await ask();
    assert.match(q,/Websuche/); assert.match(q,/Ziel: Elblandklinikum Radebeul/); assert.match(q,/Höhe 3\.05 m, Breite 2\.70 m/);
    assert.match(q,/ca\. 51\.10, 13\.64/); assert.doesNotMatch(q,/51\.10\d|13\.64\d/);
    assert.ok(encodeURIComponent(q).length<4000);
    assert.equal((await pg.evaluate(()=>navigator.clipboard.readText())).replace(/\r/g,''),q);

    // Eigenes Ziel: Name, Notiz und genaue Lage bleiben auf dem Gerät
    await pg.evaluate(async()=>{ S.secure.own.push({id:'utest1',name:'Familie Mustermann',cat:'sonst',lat:51.05321,lon:13.80477,addr:'Geheimweg 5',note:'Tor-Code 1234',ort:'Dresden'}); await persistSecure(); openDetail('utest1'); });
    const own=await ask();
    assert.doesNotMatch(own,/Mustermann|Geheimweg|1234|51\.0532|13\.8047/); assert.match(own,/Ziel: Bereich .*51\.05, 13\.80/);

    // Ohne Standort: Hinweis statt leerer Frage
    await pg.evaluate(()=>{ S.pos=null; S.ref=null; }); await pg.click('#dAsk');
    assert.match(await pg.textContent('#toast'),/GPS abwarten/); assert.equal(ctx.pages().length,1);
    assert.equal(api,0); assert.deepEqual(errors,[]);
    console.log('OK · In Claude fragen: Link, Zwischenablage, grobe Orte, keine privaten Angaben, kein API-Aufruf');
  } finally { await browser.close(); }
})().catch(e=>{ console.error(e); process.exitCode=1; });
