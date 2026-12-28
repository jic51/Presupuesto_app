/* El simulador: botones de un toque y veredicto en frases.
   -------------------------------------------------------------------------
     python3 -m http.server 8099     (desde la raíz del proyecto)
     node tests/manual/simulador.js
   ------------------------------------------------------------------------- */
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const p = await (await b.newContext({viewport:{width:1100,height:950}})).newPage();
  const errs=[]; p.on('console', m=>m.type()==='error'&&errs.push(m.text()));
  await p.goto('http://localhost:8099/index.html'); await p.waitForTimeout(600);
  await p.evaluate(() => { const st={version:3,settings:{},transactions:[],debtOverrides:{
      visa_macu:{balance:9349.66,apr:22.9}, apple_jose:{balance:1800,apr:26.99}, loan_02:{balance:9000,apr:12.5}}};
    for (let d=1; d<=28; d+=7) st.transactions.push({id:'i'+d,date:'2026-12-'+String(d).padStart(2,'0'),amount:860,subId:'1.1',merchant:'Nomina',account:'macu_checking',type:'income'});
    localStorage.setItem('finanzas_pro_v3', JSON.stringify(st)); });
  await p.reload(); await p.waitForTimeout(900);
  await p.click('[data-tab="tDeuda"]'); await p.waitForTimeout(600);

  console.log('vacío:', await p.evaluate(()=>{const c=[...document.querySelectorAll('.card')].find(x=>/Simulador/.test(x.innerText));
    return c.innerText.replace(/\s+/g,' ').slice(0,210);}));
  const chips = await p.evaluate(()=>[...document.querySelectorAll('[data-sim]')].map(x=>x.innerText));
  console.log('botones:', JSON.stringify(chips));

  await p.click('[data-sim="100"]'); await p.waitForTimeout(700);
  console.log('con $100:', await p.evaluate(()=>{const c=[...document.querySelectorAll('.card')].find(x=>/Simulador/.test(x.innerText));
    return c.innerText.replace(/\s+/g,' ').slice(0,330);}));

  const chExtra = chips.find(c=>/cheque extra/.test(c));
  if (chExtra) { await p.click(`[data-sim]:text-matches("cheque extra")`).catch(async()=>{
      const el = await p.locator('[data-sim]').filter({hasText:'cheque extra'}); await el.click(); });
    await p.waitForTimeout(700);
    console.log('con el cheque extra:', await p.evaluate(()=>{const c=[...document.querySelectorAll('.card')].find(x=>/Simulador/.test(x.innerText));
      const m=c.innerText.match(/Sales[^.]*\./); return m?m[0]:'(sin veredicto)';})); }

  await p.click('[data-sim="0"]'); await p.waitForTimeout(600);
  console.log('tras borrar:', await p.evaluate(()=>{const c=[...document.querySelectorAll('.card')].find(x=>/Simulador/.test(x.innerText));
    return /Escribe un número/.test(c.innerText) ? 'vuelve al mensaje de arranque' : 'NO vuelve';}));
  console.log('iconos en la pestaña:', await p.evaluate(()=>document.querySelectorAll('#tDeuda .ayuda').length));
  console.log('errores:', errs.length?errs.join('|'):'ninguno');
  await b.close();
})();
