/* Las preguntas de sí o no las hace la app, no el navegador.
   -------------------------------------------------------------------------
     python3 -m http.server 8099     (desde la raíz del proyecto)
     node tests/manual/preguntas.js
   ------------------------------------------------------------------------- */
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const nativos=[];
  for (const vp of [{width:1100,height:900,n:'escritorio'},{width:390,height:844,n:'teléfono'}]) {
    const p = await (await b.newContext({viewport:{width:vp.width,height:vp.height}})).newPage();
    const errs=[]; p.on('console', m=>m.type()==='error'&&errs.push(m.text()));
    p.on('dialog', async d => { nativos.push(vp.n+':'+d.type()); await d.dismiss(); });
    await p.goto('http://localhost:8099/index.html'); await p.waitForTimeout(600);
    await p.evaluate(() => localStorage.setItem('finanzas_pro_v3', JSON.stringify({version:3,settings:{},transactions:[
      {id:'a',date:'2026-12-04',amount:500,subId:'1.5',merchant:'Transfer',account:'macu_savings',type:'income'},
      {id:'b',date:'2026-12-03',amount:500,subId:'11.1',merchant:'Transfer',account:'macu_checking',type:'saving'}]})));
    await p.reload(); await p.waitForTimeout(900);
    await p.click('#fixTraspasos'); await p.waitForTimeout(400);
    const d = await p.evaluate(() => { const x=document.getElementById('dlgAsk');
      if(!x||!x.open) return null; const r=x.getBoundingClientRect();
      return {abierto:true, titulo:document.getElementById('askTitle').textContent,
              si:document.getElementById('askYes').textContent, no:document.getElementById('askNo').textContent,
              w:Math.round(r.width), cabe:r.right<=innerWidth&&r.left>=0&&r.top>=0,
              foco:document.activeElement.id, fondo:getComputedStyle(x).backgroundColor}; });
    console.log(vp.n, JSON.stringify(d));
    await p.click('#askYes'); await p.waitForTimeout(500);
    console.log(vp.n, 'tras aceptar →', await p.evaluate(()=>({
      cat: JSON.parse(localStorage.getItem('finanzas_pro_v3')).transactions.find(t=>t.id==='a').subId,
      cerrado: !document.getElementById('dlgAsk').open })));
    if (vp.n==='escritorio') {
      await p.click('#btnWipe').catch(()=>{});
      await p.waitForTimeout(400);
      const dos = await p.evaluate(()=>document.getElementById('dlgAsk').open ? document.getElementById('askTitle').textContent : null);
      if (dos) { await p.click('#askYes'); await p.waitForTimeout(400);
        console.log('borrar todo, segunda pregunta:', await p.evaluate(()=>document.getElementById('dlgAsk').open ? document.getElementById('askText').textContent.slice(0,40) : '(no apareció)'));
        await p.click('#askNo'); await p.waitForTimeout(300);
        console.log('cancelada, movimientos siguen:', await p.evaluate(()=>JSON.parse(localStorage.getItem('finanzas_pro_v3')).transactions.length)); }
      await p.screenshot({path:'aud/preg.png'});
    }
    console.log(vp.n, 'errores:', errs.length?errs.join('|'):'ninguno');
  }
  console.log('ventanas del navegador:', nativos.length?nativos.join(' '):'ninguna');
  await b.close();
})();
