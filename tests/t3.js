const { chromium, devices } = require('playwright');
const assert = require('node:assert/strict');

(async () => {
  const b = await chromium.launch({channel:process.env.RD_BROWSER || undefined});
  try {
    const pg = await b.newPage({...devices['iPhone 13'],viewport:{width:390,height:844},colorScheme:'dark',
      geolocation:{latitude:51.0504,longitude:13.7373,accuracy:15},permissions:['geolocation'],locale:'de-DE'});
    const errors = [];
    pg.on('pageerror', e=>errors.push(e.message));
    pg.on('console', m=>{ if (m.type()==='error') errors.push(m.text()); });
    let body;
    await pg.route('https://verkehr.autobahn.de/**', r=>r.fulfill({json:{roadworks:[],closure:[]}}));
    await pg.route('https://api.anthropic.com/**', r=>{
      body = r.request().postDataJSON();
      return r.fulfill({json:{model:body.model,stop_reason:'end_turn',content:[
        {type:'web_search_tool_result',tool_use_id:'s1',content:[]},
        {type:'text',text:'{"ergebnis":"frei","meldungen":[]}'}
      ],usage:{input_tokens:9000,output_tokens:500,server_tool_use:{web_search_requests:1}}}});
    });
    await pg.goto('http://localhost:8765/v2/');
    await pg.fill('#pinIn','123456'); await pg.fill('#pinIn2','123456'); await pg.click('#pinOk');
    await pg.waitForSelector('#pinSheet',{state:'hidden'});
    await pg.waitForSelector('.item .dist');
    await pg.screenshot({path:'liste-dunkel.png'});
    await pg.click('#btnSettings'); await pg.fill('#sKey','sk-ant-test'); await pg.click('#setSheet .close');
    for (const [q, shot, street] of [
      ['Dresden-Neustadt Klinikum','k1.png','Kopernikusstraße'],
      ['Dresden-Friedrichstadt Klinikum','k2.png','Hohenthalplatz'],
      ['Klinikum Pirna','k3.png','Struppener Straße'],
      ['Asklepios Klinik Sebnitz','k4.png','nicht verzeichnet']
    ]) {
      await pg.fill('#search',q);
      await pg.locator('.item:has-text("Plan")').click();
      await pg.waitForSelector('#planOpen svg');
      assert.ok((await pg.textContent('#dPlan')).includes(street),q);
      assert.equal((await pg.textContent('#dNav')).includes('Notaufnahme'),!q.includes('Sebnitz'));
      assert.ok(await pg.$eval('#sheet .sheet-inner',e=>e.scrollWidth<=e.clientWidth));
      await pg.locator('#planOpen').scrollIntoViewIfNeeded();
      await pg.screenshot({path:shot});
      if (!q.includes('Sebnitz')) await pg.click('#sheet .close');
    }
    // Nur im isolierten Testprofil, keine Aussage zur tatsächlichen Zufahrt.
    await pg.click('#planOpen'); await pg.click('#planMark');
    await pg.locator('#planFullBody svg').tap();
    await pg.waitForSelector('#planUnmark',{state:'visible'});
    await pg.screenshot({path:'k5.png'}); await pg.click('#planFull .close');
    assert.match(await pg.textContent('#dNav'),/Notaufnahme/);
    await pg.click('#dCheck');
    await pg.waitForFunction(()=>!Object.keys(S.checks).length && document.querySelector('#dResult .result'));
    assert.match(body.messages[0].content,/Fahrzeug:.*3\.05.*2\.70/);
    assert.equal(await pg.locator('#dResult .frei').count(),0,'Leere Websuche darf nicht grün sein');
    await pg.click('#sheet .close'); await pg.fill('#search','');
    await pg.locator('.chip:has-text("Engstelle")').click();
    await pg.fill('#search','Engstelle');
    await pg.waitForSelector('.item .nm');
    assert.match(await pg.locator('.item .nm').first().textContent(),/Höhe|Breite/);
    assert.deepEqual(errors,[]);
    console.log('OK · Dunkelmodus, Klinikpläne, Markierung, Fahrzeug, Engstellen und leere Websuche');
  } finally { await b.close(); }
})().catch(e=>{ console.error(e); process.exitCode=1; });
