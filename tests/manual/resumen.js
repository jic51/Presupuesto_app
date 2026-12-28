/* Cómo te fue este mes: las cuatro cifras y si cubriste la tarjeta.
   -------------------------------------------------------------------------
     python3 -m http.server 8099     (desde la raíz del proyecto)
     node tests/manual/resumen.js
   ------------------------------------------------------------------------- */
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const p = await (await b.newContext({viewport:{width:1150,height:950},deviceScaleFactor:2})).newPage();
  const errs=[]; p.on('console', m=>m.type()==='error'&&errs.push(m.text()));
  await p.goto('http://localhost:8099/index.html'); await p.waitForTimeout(600);
  await p.evaluate(() => { const st={version:3,settings:{},transactions:[]};
    const add=(d,a,s,m,acc,ty)=>st.transactions.push({id:Math.random().toString(36).slice(2),date:d,amount:a,subId:s,merchant:m,account:acc||'macu_checking',type:ty||'expense'});
    add('2026-12-03',1800,'1.1','Nomina',null,'income'); add('2026-12-17',1800,'1.1','Nomina',null,'income');
    add('2026-12-05',1215,'2.1','Renta'); add('2026-12-06',300,'3.1','SAMS','macu_visa');
    add('2026-12-08',200,'4.1','MCD','macu_visa'); add('2026-12-20',150,'10.1','Pago Visa',null,'debt');
    add('2026-12-22',100,'11.1','Ahorro',null,'saving');
    localStorage.setItem('finanzas_pro_v3', JSON.stringify(st)); });
  await p.reload(); await p.waitForTimeout(1000);
  await p.click('[data-tab="tMes"]'); await p.waitForTimeout(700);
  console.log(JSON.stringify(await p.evaluate(() => {
    const c=[...document.querySelectorAll('.card')].find(x=>/Cómo te fue/.test(x.innerText));
    if(!c) return null;
    return {titulo:c.querySelector('h2').innerText.replace(/\s+/g,' '),
      flujo:[...c.querySelectorAll('table')][0].innerText.split('\n').filter(Boolean),
      tarjetas:[...c.querySelectorAll('table')][1]?[...document.querySelectorAll('table')][0]&&[...c.querySelectorAll('table')][1].innerText.replace(/\s+/g,' '):null,
      cierre:[...c.querySelectorAll('p')].map(x=>x.innerText.replace(/\s+/g,' '))};
  }),null,1));
  console.log('errores:', errs.length?errs.join('|'):'ninguno');
  await b.close();
})();
