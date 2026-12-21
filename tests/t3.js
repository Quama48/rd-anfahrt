const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({...devices['iPhone 13'], geolocation:{latitude:51.0504, longitude:13.7373, accuracy:15}, permissions:['geolocation']});
  const pg = await ctx.newPage(); const errs=[]; pg.on('pageerror', e=>errs.push(e.message)); pg.on('console', m=>{ if(m.type()==='error') errs.push(m.text()); });
  let body=null;
  await pg.route('https://api.anthropic.com/**', r => { body = JSON.parse(r.request().postData()); r.fulfill({status:200, contentType:'application/json', headers:{'access-control-allow-origin':'*'}, body: JSON.stringify({model:body.model, stop_reason:'end_turn', content:[{type:'text', text:'{"ergebnis":"frei","meldungen":[]}'}], usage:{input_tokens:9000, output_tokens:500, server_tool_use:{web_search_requests:2}}})}); });
  await pg.goto('http://localhost:8765/'); await pg.waitForTimeout(1500);
  await pg.click('#pinSkip'); await pg.click('#btnSettings'); await pg.fill('#sKey','sk-ant-test'); await pg.dispatchEvent('#sKey','change'); await pg.click('#setSheet .close');
  for (const [q, shot] of [['Neustadt Klinikum','k1.png'],['Friedrichstadt Klinikum','k2.png'],['Klinikum Pirna','k3.png'],['Sebnitz','k4.png']]) {
    await pg.fill('#search', q); await pg.waitForTimeout(300);
    const first = await pg.$$eval('.item', x=>x.map(e=>e.querySelector('.nm').textContent+' | '+e.querySelector('.sub').textContent).slice(0,2)); console.log(q, first);
    await pg.click('.item:has-text("🗺 Plan")'); await pg.waitForTimeout(800);
    await pg.$eval('#dPlan', e=>e.scrollIntoView()); await pg.waitForTimeout(300);
    console.log(' nav:', await pg.textContent('#dNav'), '|', (await pg.textContent('#dPlan')).slice(0,330).replace(/\s+/g,' '));
    await pg.screenshot({path:shot}); await pg.click('#sheet .close');
  }
  // Markieren in Sebnitz (keine OSM-ZNA)
  await pg.fill('#search','Sebnitz'); await pg.click('.item:has-text("🗺 Plan")'); await pg.waitForTimeout(500); await pg.click('#planOpen'); await pg.waitForTimeout(400);
  await pg.click('#planMark'); const bb = await pg.$eval('#planFullBody svg', e=>{const r=e.getBoundingClientRect(); return {x:r.x+r.width*0.5, y:r.y+r.height*0.5};});
  await pg.mouse.click(bb.x, bb.y); await pg.waitForTimeout(400); await pg.screenshot({path:'k5.png'});
  await pg.click('#planFull .close'); console.log('after mark nav:', await pg.textContent('#dNav'));
  // Check mit Fahrzeugmaßen (Engstellen)
  await pg.click('#dCheck'); await pg.waitForTimeout(3000);
  console.log('veh in msg:', body.messages[0].content.split('\n').filter(l=>l.startsWith('Fahrzeug')));
  console.log('result:', (await pg.textContent('#dResult')).slice(0,300));
  await pg.click('#sheet .close'); await pg.fill('#search',''); await pg.click('text=⚠️ Engstelle'); await pg.waitForTimeout(400);
  console.log('eng items:', await pg.$$eval('.item .nm', x=>x.filter(e=>/Höhe|Breite/.test(e.textContent)).slice(0,4).map(e=>e.textContent)));
  console.log('errors', errs); await b.close();
})();
