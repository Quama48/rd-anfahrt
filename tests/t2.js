const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({...devices['iPhone 13'], geolocation:{latitude:50.9626, longitude:13.9397, accuracy:15}, permissions:['geolocation']});
  const pg = await ctx.newPage(); await pg.goto('http://localhost:8765/'); await pg.waitForTimeout(1500);
  const r = await pg.evaluate(async () => {
    const a={lat:50.96,lon:13.94}, bz={lat:51.18,lon:14.42};
    const c = corridor(a,bz); localStorage.removeItem("rd.abCache"); const ab = await autobahnWorks({lat:51.03,lon:13.70},{lat:51.18,lon:14.42});
    const all=JSON.parse(localStorage.getItem("rd.abCache")).items; return {n: all.length, sn: all.map(w=>w.road+" "+w.title).slice(0,12), ab: ab.map(w=>w.road+' '+w.title+' '+w.sub)};
  });
  console.log(JSON.stringify(r,null,1)); await b.close();
})();
