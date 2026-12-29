/* Cómo te fue este mes, en los tres casos que importan:
   mes bueno pagando con el colchón, mes malo, y mes con sobrante sin usar.
   -------------------------------------------------------------------------
     python3 -m http.server 8099     (desde la raíz del proyecto)
     node tests/manual/resumen.js
   ------------------------------------------------------------------------- */
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const errs=[];
  const casos = [
    { n:'mes bueno, pagando con el colchón', tx:[['2026-12-03',4000,'1.1',null,'income'],
        ['2026-12-05',1215,'2.1'],['2026-12-06',900,'3.1','macu_visa'],['2026-12-08',600,'4.1','macu_visa'],
        ['2026-12-20',2000,'10.1',null,'debt'],['2026-12-22',300,'11.1',null,'saving']] },
    { n:'mes malo: gastó más de lo que entró', tx:[['2026-12-03',1500,'1.1',null,'income'],
        ['2026-12-05',1215,'2.1'],['2026-12-06',900,'3.1','macu_visa'],['2026-12-08',400,'4.1','macu_visa'],
        ['2026-12-20',100,'10.1',null,'debt']] },
    { n:'mes con sobrante sin usar', tx:[['2026-12-03',4000,'1.1',null,'income'],
        ['2026-12-05',1215,'2.1'],['2026-12-20',300,'10.1',null,'debt']] }
  ];
  for (const c of casos) {
    const p = await (await b.newContext({viewport:{width:1150,height:950}})).newPage();
    p.on('console', m=>m.type()==='error'&&errs.push(c.n+': '+m.text()));
    await p.goto('http://localhost:8099/index.html'); await p.waitForTimeout(500);
    await p.evaluate(tx => { const st={version:3,settings:{},transactions:tx.map((x,i)=>({
      id:'t'+i, date:x[0], amount:x[1], subId:x[2], merchant:'X', account:x[3]||'macu_checking', type:x[4]||'expense'}))};
      localStorage.setItem('finanzas_pro_v3', JSON.stringify(st)); }, c.tx);
    await p.reload(); await p.waitForTimeout(900);
    await p.click('[data-tab="tMes"]'); await p.waitForTimeout(600);
    console.log('\n■ ' + c.n);
    console.log(await p.evaluate(() => { const k=[...document.querySelectorAll('.card')].find(x=>/Cómo te fue/.test(x.innerText));
      return k ? k.innerText.replace(/\n{2,}/g,'\n').trim() : '(no salió)'; }));
    await p.close();
  }
  console.log('\nerrores:', errs.length?errs.join('|'):'ninguno');
  await b.close();
})();
