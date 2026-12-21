// Diagnose, Kostenbremse und widersprüchliche Quellen. Alle Netzdienste simuliert.
const {chromium,devices}=require('playwright');
const assert=require('node:assert/strict');

(async()=>{
  const browser=await chromium.launch({channel:process.env.RD_BROWSER||undefined});
  try {
    const pg=await browser.newPage({...devices['iPhone 13'],viewport:{width:390,height:844},colorScheme:'dark',
      permissions:['geolocation'],geolocation:{latitude:51.0504,longitude:13.7373,accuracy:10}});
    const key='sk-ant-simulated-123', errors=[];
    pg.on('pageerror',e=>errors.push(e.message));
    let calls=0;
    const msg='Domains '+'.'.repeat(250)+' Ende';
    const usage={input_tokens:12000,output_tokens:1000,server_tool_use:{web_search_requests:3,web_fetch_requests:0}};
    const free={type:'text',text:'{"ergebnis":"frei","meldungen":[]}'};
    await pg.route('https://verkehr.autobahn.de/**',r=>r.fulfill({json:{roadworks:[],closure:[]}}));
    await pg.route('https://api.anthropic.com/**',r=>{
      calls++;
      if(calls===1) return r.fulfill({status:400,json:{error:{type:'invalid_request_error',message:msg+' '+key}}});
      const failure={type:'web_search_tool_result',content:{type:'web_search_tool_result_error',error_code:'unavailable'}};
      return r.fulfill({json:{model:'claude-sonnet-5-5',stop_reason:calls===2?'end_turn':'pause_turn',
        content:calls===2?[failure,free]:[],usage}});
    });
    await pg.goto('http://localhost:8765/v2/');
    await pg.fill('#pinIn','123456'); await pg.fill('#pinIn2','123456'); await pg.click('#pinOk');
    await pg.waitForSelector('.item .dist');
    await pg.click('#btnSettings'); await pg.fill('#sKey',key); await pg.click('#setSheet .close');
    await pg.locator('.point').first().click(); await pg.click('#dCheck');
    await pg.waitForSelector('#dResult .err');
    assert.ok((await pg.textContent('#dResult')).includes(msg));
    await pg.click('#sheet .close'); await pg.click('#btnSettings'); await pg.click('#lastCheck > summary');
    const diag=await pg.textContent('#diagnosis');
    for(const s of ['HTTP 400','invalid_request_error','Anfrage','Antwort',msg]) assert.ok(diag.includes(s));
    assert.doesNotMatch(diag,/sk-ant|x-api-key|51\.0504|13\.7373/i);
    await pg.click('#setSheet .close'); await pg.locator('.point').first().click(); await pg.click('#dCheck');
    await pg.waitForSelector('#dResult .partial');
    assert.match(await pg.textContent('#dResult'),/unavailable/);
    await pg.click('#dCheck'); assert.equal(calls,2);
    await pg.getByText('Neu prüfen',{exact:true}).click();
    await pg.waitForSelector('#dResult .err');
    assert.match(await pg.textContent('#dResult'),/pause_turn/);
    assert.equal(calls,3);
    assert.equal(await pg.evaluate(()=>checkLevel({state:'done',warnings:[],result:{ergebnis:'frei',meldungen:[]},autobahn:[{blocked:true}]})),'sperrung');
    assert.doesNotMatch(await pg.evaluate(()=>JSON.stringify(localStorage)),/sk-ant/);
    await pg.click('#sheet .close'); await pg.click('#btnSettings'); await pg.click('#sLock');
    assert.doesNotMatch(await pg.textContent('#diagnosis'),/pause_turn/);
    assert.deepEqual(errors,[]);
    console.log('OK · vollständiger HTTP-Fehler, HTTP-200-Werkzeugfehler, Kostengrenze bei Fortsetzung, Sperrung und lokale Diagnose');
  } finally { await browser.close(); }
})().catch(e=>{ console.error(e); process.exitCode=1; });
