// Gesperrte Domains (HTTP 400 "not accessible to our user agent") und zusammengeführte Klinik-Einträge.
const {chromium,devices}=require('playwright');
const assert=require('node:assert/strict');

(async()=>{
  const browser=await chromium.launch({channel:process.env.RD_BROWSER||undefined});
  try {
    const pg=await browser.newPage({...devices['iPhone 13'],viewport:{width:390,height:844},
      permissions:['geolocation'],geolocation:{latitude:51.0504,longitude:13.7373,accuracy:10}});
    const errors=[], bodies=[];
    pg.on('pageerror',e=>errors.push(e.message));
    await pg.route('https://verkehr.autobahn.de/**',r=>r.fulfill({json:{roadworks:[],closure:[]}}));
    await pg.route('https://api.anthropic.com/**',r=>{
      const b=JSON.parse(r.request().postData()); bodies.push(b);
      if(bodies.length===1) return r.fulfill({status:400,json:{error:{type:'invalid_request_error',
        message:"The following domains are not accessible to our user agent: ['radiodresden.de']. Read more: https://support.anthropic.com/x"}}});
      return r.fulfill({json:{model:'claude-sonnet-5-5',stop_reason:'end_turn',
        content:[{type:'text',text:'{"ergebnis":"frei","meldungen":[]}'}],
        usage:{input_tokens:5000,output_tokens:300,server_tool_use:{web_search_requests:1,web_fetch_requests:0}}}});
    });
    await pg.goto('http://localhost:8765/v2/');
    await pg.fill('#pinIn','123456'); await pg.fill('#pinIn2','123456'); await pg.click('#pinOk');
    await pg.waitForSelector('.item .dist');
    await pg.click('#btnSettings'); await pg.fill('#sKey','sk-ant-simulated'); await pg.click('#setSheet .close');

    // Herzzentrum: kein eigener Eintrag mehr, Suche führt zum Uniklinikum mit eigenem Knopf
    await pg.fill('#search','Herzzentrum'); await pg.waitForTimeout(300);
    const names=await pg.$$eval('.item .nm',x=>x.map(e=>e.textContent));
    assert.ok(names.includes('Universitätsklinikum Carl Gustav Carus'), names.join('|'));
    assert.ok(!names.includes('Herzzentrum Notaufnahme'));
    await pg.locator('.item',{hasText:'Universitätsklinikum'}).locator('.point').click();
    // Gesuchter Eingang ist das Hauptziel, die übrigen stehen darunter
    assert.match(await pg.textContent('#detail .destination'),/Herzzentrum Notaufnahme.*Pfotenhauerstraße/s);
    assert.equal(await pg.locator('#detail [data-route]',{hasText:'Herzzentrum'}).count(),0);
    assert.equal(await pg.locator('#detail [data-route]',{hasText:'Kindernotaufnahme'}).count(),1);
    assert.ok(await pg.locator('#dPlan .plan-svg').count()===1);

    // Gesperrte Domain: automatisch heraus, sofort erneut senden, Ergebnis ohne Fehler
    await pg.click('#dCheck');
    await pg.waitForFunction(()=>!/läuft|Prüfe/.test(document.querySelector('#dResult')?.textContent||''),null,{timeout:15000});
    assert.equal(bodies.length,2);
    const fetch2=bodies[1].tools.find(t=>t.name==='web_fetch').allowed_domains;
    const search2=bodies[1].tools.find(t=>t.name==='web_search').allowed_domains;
    assert.ok(!fetch2.includes('radiodresden.de') && search2.includes('radiodresden.de'));
    assert.ok(!fetch2.includes('mdr.de') && search2.includes('mdr.de'));
    assert.doesNotMatch(await pg.textContent('#dResult'),/HTTP 400/);
    assert.deepEqual(await pg.evaluate(()=>JSON.parse(localStorage.getItem('rd2.noFetch'))),['radiodresden.de']);

    // Doppelter Eintrag St. Joseph-Stift ist weg
    await pg.click('#sheet .close'); await pg.fill('#search','Joseph'); await pg.waitForTimeout(300);
    assert.equal((await pg.$$eval('.item .nm',x=>x.filter(e=>/Joseph-Stift/.test(e.textContent)))).length,1);
    assert.deepEqual(errors,[]);
    console.log('OK · gesperrte Domains automatisch umgangen, Herzzentrum als gesuchtes Hauptziel, keine Doppelten');
  } finally { await browser.close(); }
})().catch(e=>{ console.error(e); process.exitCode=1; });
