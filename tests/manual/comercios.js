/* Agrupación de comercios y cargas de gasolina medidas.
   -------------------------------------------------------------------------
     python3 -m http.server 8099     (desde la raíz del proyecto)
     node tests/manual/comercios.js
   ------------------------------------------------------------------------- */
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({viewport:{width:1440,height:1000}})).newPage();
  const errs=[]; p.on('pageerror',e=>errs.push(String(e))); p.on('console',m=>{if(m.type()==='error'&&!/ERR_|net::/.test(m.text()))errs.push(m.text());});
  await p.goto('http://localhost:8099/index.html'); await p.waitForTimeout(600);
  await p.evaluate(() => {
    const k='finanzas_pro_v3', st=JSON.parse(localStorage.getItem(k)||'null')||{version:3,transactions:[],settings:{}};
    const T=[];let n=0;const add=(d,a,s,m,o={})=>T.push(Object.assign({id:'t'+(++n),date:d,amount:a,subId:s,merchant:m,account:'macu_checking',type:s.startsWith('1.')?'income':'expense'},o));
    add('2026-12-04',900,'1.1','OX GLASS PAYROLL');
    add('2026-12-06',142.33,'3.1','SAMS CLUB');
    add('2026-12-13',62.40,'3.1',"SAM'S CLUB #4721 WEST JORDAN UT");
    add('2026-12-20',30.00,'3.1',"Sam's Club");
    add('2026-12-21',25.00,'3.2','WM SUPERCENTER #3344');
    add('2026-12-22',18.00,'3.2','WALMART.COM');
    // gasolina: 2 con galones, 3 sin
    add('2026-12-24',40.00,'5.1','SAMS CLUB',{gallons:12.784});
    add('2026-12-17',50.00,'5.1','SAMS CLUB',{gallons:15.777});
    add('2026-12-09',62.00,'5.1','SAMS FUEL 4721');
    add('2026-12-11',55.27,'5.1','COSTCO GAS');
    add('2026-12-14',72.00,'5.1','SAMS CLUB');
    st.transactions=T; localStorage.setItem(k, JSON.stringify(st));
  });
  await p.reload(); await p.waitForTimeout(900);

  await p.click('[data-tab="tMes"]'); await p.waitForTimeout(500);
  console.log('COMERCIOS:');
  console.log(await p.evaluate(() => [...document.querySelectorAll('#tMes table')].filter(t=>/comercio/i.test(t.innerText))[0]
    .innerText.split('\n').slice(0,8).join('\n')));
  const variantes = await p.evaluate(() => {
    const t=[...document.querySelectorAll('#tMes table')].filter(t=>/comercio/i.test(t.innerText))[0];
    return [...t.querySelectorAll('tbody .info')].map(b=>b.getAttribute('data-info').slice(0,90));
  });
  variantes.forEach(v=>console.log('  i →', v));

  await p.click('[data-tab="tPlan"]'); await p.waitForTimeout(600);
  console.log('\nGASOLINA:');
  console.log(await p.evaluate(() => {
    const c=[...document.querySelectorAll('#tPlan .card')].filter(x=>/gasolina/i.test(x.querySelector('h2')?.innerText||''))[0];
    return c.innerText.split('\n').filter(l=>l.trim()).slice(0,26).join('\n');
  }));

  // unir nombres
  await p.click('[data-tab="tMes"]'); await p.waitForTimeout(400);
  await p.evaluate(() => document.querySelector('#tMes details.rules').open = true);
  await p.waitForTimeout(200);
  const antes = await p.evaluate(()=>[...document.querySelectorAll('#mgFrom option')].map(o=>o.value));
  console.log('\nnombres en la lista:', antes.join(' | '));
  await b.close();
  console.log('errores:', errs.length?errs:'ninguno');
})();
