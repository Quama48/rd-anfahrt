// Vorher im Repo: python3 -m http.server 8765. Kein echter API-Key oder Claude-Aufruf.
const { chromium, devices } = require('playwright');
const assert = require('node:assert/strict');

(async () => {
  const b = await chromium.launch({channel:process.env.RD_BROWSER || undefined});
  try {
    const pg = await b.newPage({...devices['iPhone 13'], viewport:{width:390,height:844}, colorScheme:'light',
      geolocation:{latitude:51.0504,longitude:13.7373,accuracy:15}, permissions:['geolocation'], locale:'de-DE'});
    const errors = [], calls = [];
    pg.on('pageerror', e => errors.push(e.message));
    pg.on('console', m => { if (m.type()==='error') errors.push(m.text()); });
    const url = 'https://www.dresden.de/test';
    const search = [
      {type:'server_tool_use',id:'s1',name:'web_search',input:{query:'Dresden Baustellen'}},
      {type:'web_search_tool_result',tool_use_id:'s1',content:[{type:'web_search_result',url,title:'Dresden'}]}
    ];
    await pg.route('https://verkehr.autobahn.de/**', r => r.fulfill({json:{roadworks:[],closure:[]}}));
    await pg.route('https://api.anthropic.com/**', r => {
      const body = r.request().postDataJSON();
      calls.push({headers:r.request().headers(), body});
      if (calls.length===1) return r.fulfill({json:{model:body.model,stop_reason:'pause_turn',container:{id:'cont_1'},
        content:search,usage:{input_tokens:3000,output_tokens:200,server_tool_use:{web_search_requests:1}}}});
      const content = [
        {type:'server_tool_use',id:'f1',name:'web_fetch',input:{url}},
        {type:'web_fetch_tool_result',tool_use_id:'f1',content:{type:'web_fetch_result',url}},
        {type:'text',text:JSON.stringify({ergebnis:'hinweise',meldungen:[{ort:'Dresden',strasse:'Königsbrücker Straße',
          art:'Baustelle',zeitraum:'heute',auf_strecke:true,quelle:url}]})}
      ];
      if (calls.length>2) content.unshift(...search);
      if (calls.length===4) content[3].content = {type:'web_fetch_tool_result_error',error_code:'url_not_allowed'};
      return r.fulfill({json:{model:body.model,stop_reason:'end_turn',content,
        usage:{input_tokens:5000,output_tokens:300,server_tool_use:{web_search_requests:calls.length===2?0:1,web_fetch_requests:1}}}});
    });
    await pg.goto('http://localhost:8765/v2/');
    await pg.fill('#pinIn','123456'); await pg.fill('#pinIn2','123456'); await pg.click('#pinOk');
    await pg.waitForSelector('#pinSheet',{state:'hidden'});
    await pg.waitForSelector('.item .dist');
    assert.ok(await pg.locator('.item').count()>=60);
    await pg.screenshot({path:'s1.png'});
    await pg.click('#btnSettings'); await pg.fill('#sKey','sk-ant-test');
    await pg.click('#setSheet .close');
    await pg.click('#btnAdd'); await pg.fill('#eName','Test Hintereingang');
    await pg.fill('#eCoord','https://www.google.com/maps/place/x/@51.0612,13.7401,17z');
    await pg.fill('#eAddr','Testweg 234'); await pg.fill('#eNote','Tor-Code 1234');
    await pg.click('#eSave');
    const detail = async q => {
      await pg.fill('#search',q);
      await pg.locator('#list').getByText(q,{exact:true}).click();
    };
    const check = async text => {
      await pg.click('#dCheck');
      await pg.locator('#dResult').getByText(text,{exact:false}).first().waitFor();
    };
    await detail('Städtisches Klinikum Dresden-Friedrichstadt');
    await check('Königsbrücker Straße');
    await pg.screenshot({path:'s2.png'});
    assert.equal(calls.length,2);
    const {headers,body} = calls[0];
    assert.equal(headers['anthropic-version'],'2026-10-21');
    assert.equal(headers['anthropic-dangerous-direct-browser-access'],'true');
    assert.equal(headers['anthropic-beta'],undefined);
    assert.equal(body.fallbacks,undefined);
    assert.equal(body.output_config.effort,'low');
    const [searchTool,fetchTool] = body.tools;
    assert.equal(searchTool.type,'web_search_20260318');
    assert.equal(fetchTool.type,'web_fetch_20260318');
    assert.ok(searchTool.max_uses>0 && searchTool.max_uses<=3);
    assert.equal(fetchTool.max_uses,2);
    assert.ok(fetchTool.max_content_tokens>0);
    for (const t of body.tools) assert.deepEqual(t.allowed_callers,['direct']);
    assert.equal(searchTool.allowed_domains.length,44);
    // Seiten, die Anthropics Abruf sperren, nur in der Suche, nicht im Abruf (sonst HTTP 400)
    const noFetch=['mdr.de','saechsische.de','lvz.de','dnn.de','tag24.de'];
    assert.deepEqual(fetchTool.allowed_domains,searchTool.allowed_domains.filter(d=>!noFetch.includes(d)));
    assert.equal(calls[1].body.container,'cont_1');
    assert.equal(calls[1].body.messages[1].role,'assistant');
    assert.match(body.messages[0].content,/Start:.*51\.05, 13\.74/);
    assert.ok(await pg.locator('#dResult a').evaluateAll((as,url)=>as.some(a=>a.href===url),url));
    const usage = await pg.evaluate(()=>JSON.parse(localStorage['rd2.usage']));
    assert.equal(usage.searches,1);
    assert.ok(Math.abs(usage.usd-0.031)<1e-8, 'Simuliert 3,1 US-ct über beide Runden');
    await pg.click('#sheet .close'); await detail('Test Hintereingang');
    await check('Königsbrücker Straße');
    assert.match(calls[2].body.messages[0].content,/Ziel:.*51\.06, 13\.74/);
    await pg.click('#dRef'); await detail('Klinikum Pirna');
    await check('url_not_allowed');
    assert.match(calls[3].body.messages[0].content,/Start:.*51\.06, 13\.74/);
    const privateData = /51\.0504|13\.7373|51\.0612|13\.7401|Tor-Code|Testweg|Hintereingang|sk-ant-test/;
    for (const call of calls) assert.doesNotMatch(JSON.stringify(call.body),privateData);
    assert.doesNotMatch(await pg.evaluate(()=>JSON.stringify(localStorage)),privateData);
    assert.ok(await pg.evaluate(()=>!!JSON.parse(localStorage['rd2.enc']).ct && !localStorage['rd2.plain']));
    await pg.reload(); await pg.fill('#pinIn','000000'); await pg.click('#pinOk');
    await pg.waitForSelector('#pinErr:not(:empty)');
    assert.ok(await pg.isVisible('#pinSheet'));
    await pg.fill('#pinIn','123456'); await pg.click('#pinOk');
    await pg.waitForSelector('#pinSheet',{state:'hidden'});
    await pg.fill('#search','Test Hintereingang');
    await pg.waitForSelector('.item:has-text("Test Hintereingang")');
    await pg.screenshot({path:'s3.png'});
    assert.deepEqual(errors,[]);
    console.log('OK · PIN, Suche, Abruf, Bezugspunkt, Datenschutz und simulierte Kosten');
  } finally { await b.close(); }
})().catch(e=>{ console.error(e); process.exitCode=1; });
