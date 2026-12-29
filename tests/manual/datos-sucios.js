/* El mes típico con datos sanos, con un mes malo, y con el import sucio entero.
   -------------------------------------------------------------------------
     python3 -m http.server 8099     (desde la raíz del proyecto)
     node tests/manual/datos-sucios.js
   ------------------------------------------------------------------------- */
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const errs=[];
  for (const caso of ['sanos','un mes malo','todos los meses malos']) {
    const p = await (await b.newContext({viewport:{width:1150,height:1000}})).newPage();
    p.on('console', m=>m.type()==='error'&&errs.push(caso+': '+m.text()));
    await p.goto('http://localhost:8099/index.html'); await p.waitForTimeout(500);
    await p.evaluate(c => {
      const tx=[]; let i=0;
      const add=(d,a,s,acc,ty)=>tx.push({id:'t'+(i++),date:d,amount:a,subId:s,merchant:'X',account:acc||'macu_checking',type:ty||'expense'});
      ['2026-06','2026-07','2026-08','2026-09','2026-10','2026-11'].forEach((m,k)=>{
        [3,10,17,24].forEach(d=>add(m+'-'+String(d).padStart(2,'0'),870,'1.1',null,'income'));
        add(m+'-05',1215,'2.1'); add(m+'-15',620,'5.1');
        const malo = c==='todos los meses malos' || (c==='un mes malo' && k===5);
        add(m+'-10', malo ? 62000 : 900, '3.1');
      });
      [3,10,17,24,31].forEach(d=>add('2026-12-'+String(d).padStart(2,'0'),867,'1.1',null,'income'));
      add('2026-12-05',1215,'2.1'); add('2026-12-09',900,'3.1'); add('2026-12-20',1800,'10.1',null,'debt');
      localStorage.setItem('finanzas_pro_v3', JSON.stringify({version:3,settings:{},transactions:tx}));
    }, caso);
    await p.reload(); await p.waitForTimeout(900);
    await p.click('[data-tab="tMes"]'); await p.waitForTimeout(600);
    const out = await p.evaluate(() => { const k=[...document.querySelectorAll('.card')].find(x=>/Cómo te fue/.test(x.innerText));
      const t=k.innerText; const i=t.indexOf('¿Y en un mes normal?');
      return t.slice(i, t.indexOf('¿Cubriste') > 0 ? t.indexOf('¿Cubriste') : undefined).replace(/\n{2,}/g,'\n').trim(); });
    console.log('\n■■■ ' + caso + '\n' + out);
    await p.close();
  }
  console.log('\nerrores:', errs.length?errs.join('|'):'ninguno');
  await b.close();
})();
