/* El mes típico cuando el histórico importado viene inflado: mediana, mes
   descartado, desglose por mes y la comprobación contra los topes del plan.
   -------------------------------------------------------------------------
     python3 -m http.server 8099     (desde la raíz del proyecto)
     node tests/manual/datos-sucios.js
   ------------------------------------------------------------------------- */
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const errs=[];
  const p = await (await b.newContext({viewport:{width:1250,height:1000}})).newPage();
  p.on('console', m=>m.type()==='error'&&errs.push(m.text()));
  await p.goto('http://localhost:8099/index.html'); await p.waitForTimeout(500);
  await p.evaluate(() => {
    const tx=[]; let i=0;
    const add=(d,a,s,acc,ty)=>tx.push({id:'t'+(i++),date:d,amount:a,subId:s,merchant:'SAMS CLUB',account:acc||'macu_checking',type:ty||'expense'});
    [['2026-06',7000],['2026-07',34000],['2026-08',10500],['2026-09',11500],['2026-10',9000],['2026-11',6500]]
      .forEach(m=>{ add(m[0]+'-05',1215,'2.1'); add(m[0]+'-10',m[1]-1215-300,'3.1','macu_visa'); add(m[0]+'-18',300,'5.1');
        [3,10,17,24].forEach(d=>add(m[0]+'-'+String(d).padStart(2,'0'),1800,'1.1',null,'income')); });
    [3,10,17,24,31].forEach(d=>add('2026-12-'+String(d).padStart(2,'0'),900,'1.1',null,'income'));
    add('2026-12-05',1215,'2.1'); add('2026-12-09',900,'3.1','macu_visa'); add('2026-12-15',600,'5.1');
    add('2026-12-20',1800,'10.1',null,'debt'); add('2026-12-22',300,'11.1',null,'saving');
    localStorage.setItem('finanzas_pro_v3', JSON.stringify({version:3,settings:{},transactions:tx}));
  });
  await p.reload(); await p.waitForTimeout(900);
  await p.click('[data-tab="tMes"]'); await p.waitForTimeout(600);
  await p.evaluate(() => { const d=[...document.querySelectorAll('details')].find(x=>/De qué meses/.test(x.innerText)); if(d) d.open=true; });
  await p.waitForTimeout(200);
  const t = await p.evaluate(() => { const k=[...document.querySelectorAll('.card')].find(x=>/Cómo te fue/.test(x.innerText));
    const s=k.innerText; const i=s.indexOf('¿Y en un mes normal?');
    const j=s.indexOf('¿Cubriste'); return s.slice(i, j>0?j:undefined).replace(/\n{2,}/g,'\n').trim(); });
  console.log(t);
  await p.click('[data-tab="tDeuda"]'); await p.waitForTimeout(600);
  console.log('\n=== TILE COLCHÓN ===');
  console.log(await p.evaluate(() => { const x=[...document.querySelectorAll('.tile')].find(e=>/Un mes completo/.test(e.innerText)); return x?x.innerText.replace(/\n/g,' | '):'(no)'; }));
  console.log('\nerrores:', errs.length?errs.join('|'):'ninguno');
  await b.close();
})();
