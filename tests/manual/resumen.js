/* Cómo te fue este mes, los tiles de deuda y el "subió X" del hogar.
   -------------------------------------------------------------------------
     python3 -m http.server 8099     (desde la raíz del proyecto)
     node tests/manual/resumen.js
   ------------------------------------------------------------------------- */
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const errs=[];
  const p = await (await b.newContext({viewport:{width:1150,height:1000}})).newPage();
  p.on('console', m=>m.type()==='error'&&errs.push(m.text()));
  await p.goto('http://localhost:8099/index.html'); await p.waitForTimeout(500);
  await p.evaluate(() => {
    const tx=[]; let i=0;
    const add=(d,a,s,acc,ty)=>tx.push({id:'t'+(i++),date:d,amount:a,subId:s,merchant:'X',account:acc||'macu_checking',type:ty||'expense'});
    ['2026-10','2026-11'].forEach(m=>{ add(m+'-05',1215,'2.1'); add(m+'-10',640,'3.1','macu_visa'); add(m+'-15',420,'5.1','macu_visa'); add(m+'-18',180,'4.1','macu_visa'); add(m+'-20',290,'8.4'); });
    [3,10,17,24,31].forEach(d=>add('2026-12-'+String(d).padStart(2,'0'),900,'1.1',null,'income'));
    add('2026-12-05',1215,'2.1'); add('2026-12-09',900,'3.1','macu_visa'); add('2026-12-14',400,'4.1','macu_visa'); add('2026-12-19',200,'5.1','macu_visa');
    add('2026-12-20',1800,'10.1',null,'debt'); add('2026-12-22',300,'11.1',null,'saving');
    localStorage.setItem('finanzas_pro_v3', JSON.stringify({version:3,settings:{},transactions:tx}));
  });
  await p.reload(); await p.waitForTimeout(1000);
  await p.click('[data-tab="tMes"]'); await p.waitForTimeout(700);
  console.log(await p.evaluate(() => { const k=[...document.querySelectorAll('.card')].find(x=>/Cómo te fue/.test(x.innerText));
    return k ? k.innerText.replace(/\n{2,}/g,'\n').trim() : '(no salió)'; }));
  await p.click('[data-tab="tDeuda"]'); await p.waitForTimeout(700);
  console.log('\n=== TILES ===');
  console.log(await p.evaluate(() => [...document.querySelectorAll('.tile')].map(t=>t.innerText.replace(/\n/g,' | ')).join('\n')));
  console.log('\n=== DEUDA DEL HOGAR ===');
  console.log(await p.evaluate(() => { const k=[...document.querySelectorAll('.card')].find(x=>/Deuda del hogar/.test(x.innerText));
    return k ? k.innerText.split('\n').slice(0,6).join('\n') : '(no)'; }));
  console.log('\nerrores:', errs.length?errs.join('|'):'ninguno');
  await b.close();
})();
