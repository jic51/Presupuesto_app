/* De dónde sacar: tu mejor mes, y los topes que no cuadran.
   -------------------------------------------------------------------------
     python3 -m http.server 8099     (desde la raíz del proyecto)
     node tests/manual/recortes.js
   ------------------------------------------------------------------------- */
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const p = await (await b.newContext({viewport:{width:1150,height:950},deviceScaleFactor:2})).newPage();
  const errs=[]; p.on('console', m=>m.type()==='error'&&errs.push(m.text()));
  await p.goto('http://localhost:8099/index.html'); await p.waitForTimeout(600);
  await p.evaluate(() => { const st={version:3,settings:{},transactions:[],debtOverrides:{visa_macu:{balance:9349.66,apr:22.9}}};
    const add=(d,a,s,m)=>st.transactions.push({id:Math.random().toString(36).slice(2),date:d,amount:a,subId:s,merchant:m,account:'macu_checking',type:s[0]==='1'?'income':'expense'});
    ['07','08','09','10','11'].forEach((mm,i)=>{
      add(`2026-${mm}-05`,[600,560,640,520,610][i],'3.1','SAMS');
      add(`2026-${mm}-09`,[400,310,420,380,430][i],'5.1','SAMS FUEL');
      add(`2026-${mm}-12`,[18,22,15,20,19][i],'4.4','STARBUCKS');
      add(`2026-${mm}-14`,[90,40,120,60,95][i],'4.1','MCDONALDS');
      add(`2026-${mm}-03`,1800,'1.1','Nomina'); });
    localStorage.setItem('finanzas_pro_v3', JSON.stringify(st)); });
  await p.reload(); await p.waitForTimeout(1000);
  await p.click('[data-tab="tPlan"]'); await p.waitForTimeout(700);
  console.log(JSON.stringify(await p.evaluate(() => {
    const c=[...document.querySelectorAll('.card')].find(x=>/De dónde sacar/.test(x.innerText));
    return {explica:[...c.querySelectorAll('p')].map(x=>x.innerText.replace(/\s+/g,' ')).slice(0,1),
      cabeceras:[...c.querySelectorAll('th')].map(x=>x.innerText),
      filas:[...c.querySelectorAll('tbody tr')].map(r=>r.innerText.replace(/\s+/g,' ')),
      cierre:[...c.querySelectorAll('p')].map(x=>x.innerText.replace(/\s+/g,' ')).slice(-1)};
  }),null,1));
  const a = await p.evaluate(() => { const c=[...document.querySelectorAll('.card')].find(x=>/Topes que no cuadran/.test(x.innerText));
    return c?[...c.querySelectorAll('tbody tr')].map(r=>r.innerText.replace(/\s+/g,' ')):null; });
  console.log('ajustes:', JSON.stringify(a,null,1));
  console.log('errores:', errs.length?errs.join('|'):'ninguno');
  await b.close();
})();
