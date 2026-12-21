// Nur synthetische Altdaten in zwei frischen Browserprofilen.
const { chromium, devices } = require('playwright');
const { pbkdf2Sync, randomBytes, createCipheriv } = require('node:crypto');
const assert = require('node:assert/strict');
const url = 'http://localhost:8765/v2/';
const pin = '617284', favs = ['w1147445163','utest'];
const data = {own:[{id:'utest',name:'Testtor',cat:'sonst',lat:51.05678,lon:13.75678,
  addr:'Testweg',note:'Testcode',ort:'Dresden'}],notes:{w1147445163:'Testnotiz'},zna:{w1147445163:[0.2468,0.1357]}};
const raw = JSON.stringify({...data,apiKey:'sk-ant-test-alt'});

function encryptedV1(){
  const salt=randomBytes(16), iv=randomBytes(12);
  const aes=createCipheriv('aes-256-gcm',pbkdf2Sync(pin,salt,310000,32,'sha256'),iv);
  const ct=Buffer.concat([aes.update(raw),aes.final(),aes.getAuthTag()]);
  return JSON.stringify({v:1,salt:salt.toString('base64'),iv:iv.toString('base64'),ct:ct.toString('base64')});
}

(async () => {
  const b = await chromium.launch({channel:process.env.RD_BROWSER || undefined});
  try {
    for (const encrypted of [true,false]){
      const pg = await b.newPage({...devices['iPhone 13'],viewport:{width:390,height:844},locale:'de-DE'});
      const old = {'rd.favs':JSON.stringify(favs),'rd.pinAsked':'true',
        ...(encrypted ? {'rd.enc':encryptedV1()} : {'rd.plain':raw})};
      await pg.goto(url+'data/meta.json');
      await pg.evaluate(async old=>{
        Object.assign(localStorage,old);
        for(const name of ['rd-anfahrt-v1.1.0','andere-app']) await caches.open(name);
      },old);
      await pg.goto(url);
      await pg.click('#takeOld');
      if (encrypted){
        await pg.fill('#pinIn','000000'); await pg.click('#pinOk');
        await pg.waitForSelector('#pinErr:not(:empty)');
        assert.ok(await pg.evaluate(()=>!localStorage['rd2.enc'] && !localStorage['rd2.favs'] && !S.secure.own.length));
      } else await pg.fill('#pinIn2',pin);
      await pg.fill('#pinIn',pin); await pg.click('#pinOk');
      await pg.waitForSelector('#pinSheet',{state:'hidden'});
      await pg.waitForFunction(()=>navigator.serviceWorker.controller);
      assert.equal(await pg.evaluate(async ()=>(await navigator.serviceWorker.ready).scope),url);
      await pg.context().setOffline(true);
      assert.ok((await pg.reload()).fromServiceWorker());
      await pg.waitForSelector('#pinSheet');
      assert.ok(await pg.evaluate(()=>S.locked && !S.secure && S.points.length && S.kliniken.w1147445163));
      await pg.fill('#pinIn',pin); await pg.click('#pinOk');
      await pg.waitForSelector('#pinSheet',{state:'hidden'});
      assert.deepEqual(await pg.evaluate(()=>S.secure),{...data,apiKey:''});
      const ls = await pg.evaluate(()=>({...localStorage}));
      const subset = prefix=>Object.fromEntries(Object.entries(ls).filter(([k])=>k.startsWith(prefix)));
      assert.deepEqual(subset('rd.'),old);
      assert.deepEqual(JSON.parse(ls['rd2.favs']),favs);
      assert.ok(!('rd2.plain' in ls) && JSON.parse(ls['rd2.enc']).ct);
      if (encrypted) assert.notEqual(JSON.parse(ls['rd2.enc']).salt,JSON.parse(old['rd.enc']).salt);
      assert.doesNotMatch(JSON.stringify(subset('rd2.')), /617284|sk-ant|Testtor|Testweg|Testcode|Testnotiz|0\.2468|51\.05678/);
      assert.ok(await pg.evaluate(async ()=>await caches.has('rd-anfahrt-v1.1.0') && await caches.has('andere-app')));
      await pg.close();
    }
    console.log('OK · verschlüsselte und offene V1-Daten, PIN, getrennte Caches und Offline-Start');
  } finally { await b.close(); }
})().catch(e=>{ console.error(e); process.exitCode=1; });
