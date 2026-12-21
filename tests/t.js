const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({...devices['iPhone 13'], geolocation:{latitude:51.0504, longitude:13.7373, accuracy:15}, permissions:['geolocation'], locale:'de-DE'});
  const pg = await ctx.newPage();
  const errs=[]; pg.on('pageerror', e=>errs.push(e.message)); pg.on('console', m=>{ if(m.type()==='error') errs.push(m.text()); });
  let calls=0, bodies=[];
  await pg.route('https://api.anthropic.com/**', async r => {
    calls++; const body = JSON.parse(r.request().postData()); bodies.push({h:r.request().headers(), body});
    if (calls===1) return r.fulfill({status:200, contentType:'application/json', headers:{'access-control-allow-origin':'*'}, body: JSON.stringify({model:body.model, stop_reason:'pause_turn', container:{id:'cont_1'}, content:[{type:'server_tool_use', id:'s1', name:'web_search', input:{query:'x'}}], usage:{input_tokens:5000, output_tokens:300, server_tool_use:{web_search_requests:1}}})});
    return r.fulfill({status:200, contentType:'application/json', headers:{'access-control-allow-origin':'*'}, body: JSON.stringify({model:body.model, stop_reason:'end_turn', content:[{type:'text', text:'{"ergebnis":"hinweise","meldungen":[{"ort":"Dresden","strasse":"Königsbrücker Straße","art":"Baustelle","zeitraum":"bis 20.12.","auf_strecke":true,"quelle":"https://www.dresden.de/x"}]}'}], usage:{input_tokens:12000, output_tokens:800, server_tool_use:{web_search_requests:2}}})});
  });
  await pg.goto('http://localhost:8765/');
  await pg.waitForTimeout(1500);
  // erster Start: PIN festlegen
  await pg.fill('#pinIn','123456'); await pg.fill('#pinIn2','123456'); await pg.click('#pinOk'); await pg.waitForTimeout(800);
  await pg.screenshot({path:'s1.png'});
  console.log('items', await pg.$$eval('.item', x=>x.length), await pg.$$eval('.item .nm', x=>x.slice(0,5).map(e=>e.textContent)));
  // API-Key setzen
  await pg.click('#btnSettings'); await pg.fill('#sKey','sk-ant-test'); await pg.dispatchEvent('#sKey','change'); await pg.waitForTimeout(300);
  await pg.click('#setSheet .close');
  // eigenen Punkt anlegen
  await pg.click('#btnAdd'); await pg.fill('#eName','Test Hintereingang'); await pg.fill('#eCoord','https://www.google.com/maps/place/x/@51.0612,13.7401,17z'); await pg.fill('#eNote','Tor-Code 1234'); await pg.click('#eSave'); await pg.waitForTimeout(300);
  // Klinik öffnen und prüfen
  await pg.fill('#search','Krankenhaus Friedrichstadt'); await pg.waitForTimeout(300);
  console.log('search', await pg.$$eval('.item .nm', x=>x.slice(0,3).map(e=>e.textContent)));
  await pg.click('.item'); await pg.waitForTimeout(300);
  await pg.click('#dCheck'); await pg.waitForTimeout(6000);
  await pg.screenshot({path:'s2.png'});
  console.log('result', (await pg.textContent('#dResult')).slice(0,400));
  console.log('calls', calls, 'container2', bodies[1]?.body.container, 'msgs2', bodies[1]?.body.messages.length);
  console.log('userMsg:', bodies[0]?.body.messages[0].content);
  console.log('hdr', bodies[0]?.h['anthropic-beta'], bodies[0]?.h['anthropic-version'], 'domains', bodies[0]?.body.tools[0].allowed_domains.length, 'effort', bodies[0]?.body.output_config.effort);
  // eigener Punkt check -> vergröbert?
  await pg.click('#sheet .close'); await pg.fill('#search','Test Hinter'); await pg.waitForTimeout(300); await pg.click('.item'); await pg.click('#dCheck'); await pg.waitForTimeout(3000);
  console.log('ownMsg:', bodies[bodies.length-1]?.body.messages[0].content);
  // Verschlüsselung prüfen
  const ls = await pg.evaluate(()=>Object.keys(localStorage).map(k=>k+':'+localStorage.getItem(k).slice(0,80)));
  console.log(ls.join('\n'));
  console.log('plaintext leak?', await pg.evaluate(()=>JSON.stringify(localStorage).includes('Tor-Code')||JSON.stringify(localStorage).includes('sk-ant-test')));
  // Reload -> gesperrt, entsperren
  await pg.reload(); await pg.waitForTimeout(1500);
  console.log('pin visible', await pg.isVisible('#pinSheet'));
  await pg.fill('#pinIn','000000'); await pg.click('#pinOk'); await pg.waitForTimeout(800); console.log('err', await pg.textContent('#pinErr'));
  await pg.fill('#pinIn','123456'); await pg.click('#pinOk'); await pg.waitForTimeout(800);
  await pg.fill('#search',''); await pg.waitForTimeout(300);
  await pg.screenshot({path:'s3.png'});
  console.log('own after unlock', await pg.$$eval('.item .nm', x=>x.filter(e=>e.textContent.includes('Test')).length));
  console.log('errors', errs);
  await b.close();
})();
