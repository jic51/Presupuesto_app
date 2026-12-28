/* El tope semanal debajo de la barra; la columna solo con los movimientos.
   -------------------------------------------------------------------------
     python3 -m http.server 8099     (desde la raíz del proyecto)
     node tests/manual/tabla-del-mes.js
   ------------------------------------------------------------------------- */
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const p = await (await b.newContext({viewport:{width:1100,height:900},deviceScaleFactor:2})).newPage();
  const errs=[]; p.on('console', m=>m.type()==='error'&&errs.push(m.text()));
  await p.goto('http://localhost:8099/index.html'); await p.waitForTimeout(600);
  await p.evaluate(() => { const st={version:3,settings:{},transactions:[]};
    const add=(d,a,s,m)=>st.transactions.push({id:Math.random().toString(36).slice(2),date:'2026-12-'+d,amount:a,subId:s,merchant:m,account:'macu_checking',type:s[0]==='1'?'income':'expense'});
    add('03',860,'1.1','Nomina'); add('10',860,'1.1','Nomina');
    add('06',48.5,'3.1',"SAMS CLUB"); add('14',48.69,'3.1',"SAMS CLUB");
    add('02',30,'3.2','WALMART'); add('05',25,'3.2','SMITHS'); add('09',20,'3.2','HARMONS');
    add('04',38.87,'3.4','DOLLAR TREE'); add('11',22,'4.1','MCDONALDS'); add('15',15.74,'4.4','STARBUCKS');
    localStorage.setItem('finanzas_pro_v3', JSON.stringify(st)); });
  await p.reload(); await p.waitForTimeout(900);
  await p.click('[data-tab="tMes"]'); await p.waitForTimeout(600);
  const f = await p.evaluate(() => {
    const tr=[...document.querySelectorAll('tr.sub')].find(x=>/3\.1/.test(x.innerText));
    const td=tr.querySelectorAll('td');
    return {primera:td[0].innerText.replace(/\n/g,' | '), segunda:JSON.stringify(td[1].innerText),
            semanal:(tr.querySelector('.semanal')||{}).innerText||null,
            tamSemanal:tr.querySelector('.semanal')?getComputedStyle(tr.querySelector('.semanal')).fontSize:null,
            encabezado:[...document.querySelectorAll('#tMes thead th')].map(t=>t.innerText).slice(0,3)};
  });
  console.log(JSON.stringify(f,null,1));
  console.log('alto del renglón:', await p.evaluate(()=>{const tr=[...document.querySelectorAll('tr.sub')].find(x=>/3\.1/.test(x.innerText));
    return Math.round(tr.getBoundingClientRect().height);}));
  const c = await p.locator('.card').filter({hasText:'SUPERMERCADO'}).first();
  await c.screenshot({path:'aud/tabla.png'}).catch(()=>p.screenshot({path:'aud/tabla.png',clip:{x:0,y:200,width:1100,height:450}}));
  console.log('errores:', errs.length?errs.join('|'):'ninguno');
  await b.close();
})();
