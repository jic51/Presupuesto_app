/* El aviso de mes histórico ocupa el ancho de la tarjeta, no 17 píxeles.
   -------------------------------------------------------------------------
     python3 -m http.server 8099     (desde la raíz del proyecto)
     node tests/manual/avisos-mes-historico.js
   ------------------------------------------------------------------------- */
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const errs=[];
  for (const vp of [{width:1100,height:950,n:'escritorio'},{width:390,height:844,n:'teléfono'}]) {
    const p = await (await b.newContext({viewport:{width:vp.width,height:vp.height}})).newPage();
    p.on('console', m=>m.type()==='error'&&errs.push(vp.n+': '+m.text()));
    await p.goto('http://localhost:8099/index.html'); await p.waitForTimeout(600);
    await p.evaluate(() => localStorage.setItem('finanzas_pro_v3', JSON.stringify({version:3,settings:{},transactions:[
      {id:'1',date:'2026-11-03',amount:2216.73,subId:'1.5',merchant:'Importado',account:'macu_checking',type:'income'},
      {id:'3',date:'2026-11-05',amount:1215,subId:'2.1',merchant:'Renta',account:'macu_checking',type:'expense'}]})));
    await p.reload(); await p.waitForTimeout(800);
    await p.selectOption('#monthSel','2026-11').catch(()=>{}); await p.waitForTimeout(600);
    const r = await p.evaluate(() => {
      const n=[...document.querySelectorAll('.note.info')][0];
      const rr=n?n.getBoundingClientRect():null;
      const padre=n?n.parentElement.getBoundingClientRect().width:0;
      const desb=[...document.querySelectorAll('*')].some(e=>e.getBoundingClientRect().right>innerWidth+1);
      return {ancho:rr?Math.round(rr.width):null, alto:rr?Math.round(rr.height):null, contenedor:Math.round(padre), desborda:desb}; });
    console.log(vp.n, JSON.stringify(r));
    if (vp.n==='escritorio') await p.screenshot({path:'aud/hist-ok.png', clip:{x:0,y:100,width:1100,height:380}});
  }
  console.log('errores:', errs.length?errs.join('|'):'ninguno');
  await b.close();
})();
