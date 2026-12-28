/* El histórico: titular, leyenda y sellos honestos.
   -------------------------------------------------------------------------
     python3 -m http.server 8099     (desde la raíz del proyecto)
     node tests/manual/historico.js
   ------------------------------------------------------------------------- */
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const p = await (await b.newContext({viewport:{width:1200,height:900},deviceScaleFactor:2})).newPage();
  const errs=[]; p.on('console', m=>m.type()==='error'&&errs.push(m.text()));
  await p.goto('http://localhost:8099/index.html'); await p.waitForTimeout(600);
  await p.evaluate(() => { const st={version:3,settings:{},transactions:[],debtOverrides:{visa_macu:{balance:9349.66,apr:22.9}}};
    const add=(d,a,s,m)=>st.transactions.push({id:Math.random().toString(36).slice(2),date:d,amount:a,subId:s,merchant:m,account:'macu_checking',type:s[0]==='1'?'income':'expense'});
    // un mes histórico y dos del plan: uno dentro de topes, otro pasado
    add('2026-11-03',900,'1.1','Nomina'); add('2026-11-08',1300,'2.1','Renta');
    add('2026-12-03',860,'1.1','Nomina'); add('2026-12-10',860,'1.1','Nomina');
    add('2026-12-05',1215,'2.1','Renta'); add('2026-12-06',90,'3.1','SAMS');
    add('2027-01-03',860,'1.1','Nomina'); add('2027-01-05',1215,'2.1','Renta');
    add('2027-01-09',900,'3.1','SAMS'); add('2027-01-12',600,'4.1','MCDONALDS');
    localStorage.setItem('finanzas_pro_v3', JSON.stringify(st)); });
  await p.reload(); await p.waitForTimeout(1000);
  await p.click('[data-tab="tHist"]'); await p.waitForTimeout(700);
  console.log(JSON.stringify(await p.evaluate(() => {
    const c=document.querySelector('#tHist .card');
    const ps=[...c.querySelectorAll('p')].map(x=>x.innerText.replace(/\s+/g,' ').trim());
    const th=[...c.querySelectorAll('th')].map(x=>x.innerText);
    const filas=[...c.querySelectorAll('tbody tr')].filter(r=>!/sin datos/.test(r.innerText)).slice(0,3)
      .map(r=>r.innerText.replace(/\s+/g,' ').slice(0,95));
    return {titular:ps[0], leyendaArriba:ps[1], encabezados:th, filas:filas, leyendaAbajo:ps[ps.length-1]};
  }),null,1));
  console.log('errores:', errs.length?errs.join('|'):'ninguno');
  await p.screenshot({path:'aud/hist-panel.png', clip:{x:0,y:100,width:1200,height:520}});
  await b.close();
})();
