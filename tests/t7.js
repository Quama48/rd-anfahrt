// Bedienung unter Zeitdruck: Suche trotz Filter, Nur Kliniken, ruhige Liste beim Tippen, Plan und Navigation gleich, Schließen erreichbar.
const {chromium,devices}=require('playwright');
const assert=require('node:assert/strict');

(async()=>{
  const browser=await chromium.launch({channel:process.env.RD_BROWSER||undefined});
  try {
    const ctx=await browser.newContext({...devices['iPhone 13'],viewport:{width:390,height:844},
      permissions:['geolocation'],geolocation:{latitude:51.10,longitude:13.64,accuracy:10}});
    const pg=await ctx.newPage(), errors=[], opened=[];
    pg.on('pageerror',e=>errors.push(e.message));
    await pg.route('https://verkehr.autobahn.de/**',r=>r.fulfill({json:{roadworks:[],closure:[]}}));
    await pg.goto('http://localhost:8765/v2/'); await pg.click('#pinSkip'); await pg.waitForSelector('.item .dist');
    const names=()=>pg.$$eval('.item .nm',x=>x.map(e=>e.textContent));
    const subs=()=>pg.$$eval('.item .sub',x=>x.map(e=>e.textContent));

    // Feuerwehr ist ausgeblendet, die Suche findet sie trotzdem
    assert.equal(await pg.getAttribute('.chip:has-text("Feuerwehr")','aria-pressed'),'false');
    await pg.fill('#search','Feuerwehr Pirna'); assert.ok((await names()).includes('Hauptwache Feuerwehr Pirna'));
    await pg.fill('#search','');

    // Nur Kliniken: ein Tipp, bleibt nach Neustart, eine Kategorie hebt es auf
    await pg.click('.chip.only');
    assert.ok((await subs()).every(t=>/^(Krankenhaus|Notaufnahme-Zufahrt)/.test(t)));
    await pg.reload(); await pg.waitForSelector('.item .dist');
    assert.equal(await pg.getAttribute('.chip.only','aria-pressed'),'true');
    await pg.click('.chip:has-text("Pflegeheim")');
    assert.equal(await pg.getAttribute('.chip.only','aria-pressed'),'false');
    assert.ok((await subs()).some(t=>t.startsWith('Pflegeheim')));

    // GPS-Bewegung während einer Berührung baut die Liste nicht um, danach schon
    const first=(await names())[0];
    await pg.evaluate(()=>{ S._lastRender=0; dispatchEvent(new PointerEvent('pointerdown')); });
    await ctx.setGeolocation({latitude:50.96,longitude:13.94,accuracy:10}); await pg.waitForTimeout(500);
    assert.equal((await names())[0],first);
    await pg.evaluate(()=>{ dispatchEvent(new PointerEvent('pointerup')); S._lastRender=0; });
    await ctx.setGeolocation({latitude:50.961,longitude:13.941,accuracy:10}); await pg.waitForTimeout(500);
    assert.notEqual((await names())[0],first);

    // Gesuchter Eingang: Ziel der Navigation und roter Punkt im Plan sind dieselbe Stelle
    await pg.evaluate(()=>{ settings.auto=false; window.openExternal=(a)=>{ window._nav=a; }; });
    await pg.fill('#search','Kindernotaufnahme');
    await pg.locator('.item',{hasText:'Universitätsklinikum'}).locator('.point').click(); await pg.click('#dNav');
    const same=await pg.evaluate(()=>{
      const K=S.kliniken.r6205279, r=K.routes.find(x=>x.zna==='Kindernotaufnahme'), end=r.pts.at(-1);
      const red=document.querySelector('#dPlan circle[fill="#ff1744"]');
      return {nav:_nav.includes(r.lat.toFixed(6)+','+r.lon.toFixed(6)),
        plan:Math.abs(red.getAttribute('cx')-end[0]*K.iw)<1 && Math.abs(red.getAttribute('cy')-end[1]*K.ih)<1};
    });
    assert.deepEqual(same,{nav:true,plan:true});

    // Ganz nach unten scrollen: Schließen bleibt im Bild und bedienbar
    await pg.$eval('#sheet .sheet-inner',e=>{ e.scrollTop=e.scrollHeight; });
    await pg.locator('#planOpen').scrollIntoViewIfNeeded();
    const small=(await pg.locator('#dPlan .plan-svg').boundingBox()).width;
    await pg.click('#planOpen');
    assert.ok((await pg.locator('#planFullBody svg').boundingBox()).width>small*2);
    await pg.click('#planZoom'); assert.equal(await pg.textContent('#planZoom'),'Näher ran');
    await pg.click('#planFull .close');
    await pg.$eval('#sheet .sheet-inner',e=>{ e.scrollTop=e.scrollHeight; }); await pg.click('#sheet .close');
    assert.ok(await pg.locator('#sheet').isHidden());

    // Keine zwei Eingänge, die praktisch dieselbe Tür sind; keine Texte ohne Ziel
    const near=await pg.evaluate(()=>Object.values(S.kliniken).filter(K=>K.routes).flatMap(K=>K.routes.flatMap((a,i)=>K.routes.slice(i+1).filter(b=>km(a.lat,a.lon,b.lat,b.lon)<.029).map(b=>K.name))));
    assert.deepEqual(near,[]);

    // Modelle: genau zwei zur Wahl, alte Auswahl wird abgelöst, gewähltes Modell geht in Key-Test und Kosten
    await pg.evaluate(()=>LS.set('settings',{...settings,model:'claude-haiku-5-5'})); await pg.reload(); await pg.waitForSelector('.item .dist');
    assert.deepEqual(await pg.$$eval('#sModel option',x=>x.map(o=>o.value)),['claude-sonnet-5-6','claude-opus-5-6']);
    let sent; await pg.route('https://api.anthropic.com/**',r=>{ sent=JSON.parse(r.request().postData()); r.fulfill({json:{}}); });
    await pg.click('#btnSettings'); assert.equal(await pg.inputValue('#sModel'),'claude-sonnet-5-6');
    await pg.click('#sPin'); await pg.fill('#pinIn','123456'); await pg.fill('#pinIn2','123456'); await pg.click('#pinOk'); await pg.locator('#pinSheet').waitFor({state:'hidden'});
    await pg.fill('#sKey','sk-ant-simulated'); await pg.selectOption('#sModel','claude-opus-5-6'); await pg.click('#sTest');
    await pg.getByText('Key funktioniert mit Opus 5.6',{exact:false}).waitFor();
    assert.equal(sent.model,'claude-opus-5-6');
    assert.ok(Math.abs(await pg.evaluate(()=>costOf('claude-opus-5-6',{input_tokens:10000,output_tokens:1000,server_tool_use:{web_search_requests:3}}))-0.09)<1e-9);
    assert.deepEqual(errors,[]);
    console.log('OK · Suche über alle Kategorien, Nur Kliniken, ruhige Liste, Plan und Navigation gleich, Schließen immer erreichbar');
  } finally { await browser.close(); }
})().catch(e=>{ console.error(e); process.exitCode=1; });
