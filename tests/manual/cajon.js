/* El cajón de sastre: agrupar por comercio lo que no se clasificó y moverlo
   de todos los meses de una vez.
   -------------------------------------------------------------------------
     python3 -m http.server 8099     (desde la raíz del proyecto)
     node tests/manual/cajon.js
   ------------------------------------------------------------------------- */
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const errs=[];
  const p = await (await b.newContext({viewport:{width:1250,height:1000}})).newPage();
  p.on('console', m=>m.type()==='error'&&errs.push(m.text()));
  await p.goto('http://localhost:8099/index.html'); await p.waitForTimeout(500);
  await p.evaluate(() => {
    const tx=[]; let i=0;
    const add=(d,a,s,m,acc,ty)=>tx.push({id:'t'+(i++),date:d,amount:a,subId:s,merchant:m,account:acc||'macu_checking',type:ty||'expense'});
    ['2026-09','2026-10','2026-11'].forEach(m=>{
      add(m+'-10',2200,'9.1','MACU VISA PYMT');
      add(m+'-14',800,'9.1','TRANSFER TO SAVINGS 4455');
      add(m+'-05',1215,'2.1','Renta');
      [3,10,17,24].forEach(d=>add(m+'-'+String(d).padStart(2,'0'),900,'1.1','Nomina',null,'income'));
    });
    add('2026-12-05',1215,'2.1','Renta');
    localStorage.setItem('finanzas_pro_v3', JSON.stringify({version:3,settings:{},transactions:tx}));
  });
  await p.reload(); await p.waitForTimeout(900);
  await p.click('[data-tab="tMes"]'); await p.waitForTimeout(600);
  const resumen = () => p.evaluate(() => {
    const k=[...document.querySelectorAll('.card')].find(x=>/Lo que no está clasificado/.test(x.innerText));
    const viv=[...document.querySelectorAll('tr')].find(x=>/^Vivir\t/.test(x.innerText));
    return { cajon: k ? k.querySelector('h2 .mut').innerText : '(cajón vacío)',
             vivirDic: viv ? viv.innerText.split('\t')[1] : '(n/a)' };
  });
  console.log('ANTES:', JSON.stringify(await resumen()));
  // mover todos los pagos de la Visa a 10.1
  await p.selectOption('.cajonSel[data-m="Mountain America"]', '10.1');
  await p.click('[data-cajon="Mountain America"]'); await p.waitForTimeout(300);
  await p.click('#askYes'); await p.waitForTimeout(700);
  console.log('DESPUÉS:', JSON.stringify(await resumen()));
  const nov = await p.evaluate(() => {
    const tx=JSON.parse(localStorage.getItem('finanzas_pro_v3')).transactions;
    const n=tx.filter(t=>t.date.slice(0,7)==='2026-11');
    return { enCajon: n.filter(t=>t.subId==='9.1').length, aDeuda: n.filter(t=>t.subId==='10.1').length,
             tipoDeuda: n.filter(t=>t.subId==='10.1').every(t=>t.type==='debt') };
  });
  console.log('Nov 2026:', JSON.stringify(nov));
  console.log('errores:', errs.length?errs.join('|'):'ninguno');
  await b.close();
})();
