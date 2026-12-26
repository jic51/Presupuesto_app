/* Revisión de interfaz: icono de información, veredicto único, ✕ en los
   diálogos y qué pasa en el teléfono al editar.
   -------------------------------------------------------------------------
     python3 -m http.server 8099     (desde la raíz del proyecto)
     node tests/manual/ux.js
   ------------------------------------------------------------------------- */
const { chromium } = require('playwright');
const SEED = () => {
  const k='finanzas_pro_v3', st=JSON.parse(localStorage.getItem(k)||'null')||{version:3,transactions:[],settings:{}};
  const T=[];let n=0;const add=(d,a,s,m,o={})=>T.push(Object.assign({id:'t'+(++n),date:d,amount:a,subId:s,merchant:m,account:'macu_checking'},o));
  add('2026-12-04',900,'1.1','OX GLASS'); add('2026-12-11',780,'1.1','OX GLASS'); add('2026-12-18',760,'1.1','OX GLASS');
  add('2026-12-02',1228,'2.1','SUMMERWOOD'); add('2026-12-09',88,'2.2','ROCKY MTN POWER');
  add('2026-12-06',142.33,'3.1',"SAM'S CLUB"); add('2026-12-13',62.4,'3.2','WALMART');
  add('2026-12-07',12.5,'4.1','MCDONALDS'); add('2026-12-12',43.2,'5.1','SAMS FUEL',{gallons:12.4});
  add('2026-12-15',200,'13.1','CHURCH'); add('2026-12-16',120,'2.9','APPLIANCE REPAIR');
  st.transactions=T; localStorage.setItem(k, JSON.stringify(st));
};
(async () => {
  const b = await chromium.launch();

  // ---------- A. icono de información, escritorio ----------
  let p = await (await b.newContext({viewport:{width:1440,height:950}})).newPage();
  const errs=[]; p.on('pageerror',e=>errs.push(String(e))); p.on('console',m=>{if(m.type()==='error')errs.push(m.text());});
  await p.goto('http://localhost:8099/index.html'); await p.waitForTimeout(600);
  await p.evaluate(SEED); await p.reload(); await p.waitForTimeout(800);
  await p.click('[data-tab="tMes"]'); await p.waitForTimeout(500);
  const iconos = await p.locator('#tMes .info').count();
  const pistasSueltas = await p.evaluate(() => [...document.querySelectorAll('#tMes tr.sub .xs.mut')].filter(e=>/Semanal o quincenal/.test(e.textContent)).length);
  const ic = p.locator('#tMes .info').first();
  await ic.scrollIntoViewIfNeeded(); await p.waitForTimeout(350);
  await ic.hover(); await p.waitForTimeout(350);
  const burb = await p.evaluate(() => { const x=document.querySelector('.info-bubble'); return x&&!x.hidden ? {texto:x.textContent.slice(0,46), dentro: x.getBoundingClientRect().right<=innerWidth && x.getBoundingClientRect().left>=0} : null; });
  await p.mouse.move(5,5); await p.waitForTimeout(200);
  const trashover = await p.evaluate(() => { const x=document.querySelector('.info-bubble'); return x?x.hidden:'no existe'; });
  console.log('A · iconos "i" en la tabla:', iconos, '| pistas sueltas que quedan:', pistasSueltas);
  console.log('A · al pasar el cursor:', JSON.stringify(burb), '| se va al salir:', trashover);

  // ---------- B. veredicto único ----------
  const vd = await p.evaluate(() => {
    const tiles=[...document.querySelectorAll('#tMes .tile')].map(t=>t.innerText.replace(/\n/g,' | '));
    const cuadre=[...document.querySelectorAll('#tMes tr.tot')].map(t=>t.innerText.replace(/\s+/g,' ').trim());
    const avisos=[...document.querySelectorAll('#tMes .note, #tHoy .note')].map(t=>t.innerText.split('\n')[0]);
    return { margen: tiles.find(t=>/MARGEN|FALTA PARA/i.test(t)), cuadre: cuadre.filter(c=>/MARGEN|AJUSTADO|ALCANZA/.test(c)) };
  });
  console.log('B · casilla :', vd.margen);
  console.log('B · cuadre  :', vd.cuadre.join(' // '));

  // ---------- C. ✕ en los diálogos ----------
  for (const [btn,dlg] of [['#btnSync','dlgSync'],['#btnHelp','dlgHelp']]) {
    await p.click(btn); await p.waitForTimeout(350);
    const hay = await p.locator(`#${dlg} .dlg-x`).count();
    await p.click(`#${dlg} .dlg-x`); await p.waitForTimeout(300);
    const cerrado = await p.evaluate(d => !document.getElementById(d).open, dlg);
    console.log('C ·', dlg, '— tiene ✕:', hay===1, '| cierra:', cerrado);
  }
  console.log('errores escritorio:', errs.length?errs:'ninguno');
  await p.context().close();

  // ---------- D. teléfono: tocar el icono y editar ----------
  const ctx = await b.newContext({ ...require('playwright').devices['iPhone 13'] });
  p = await ctx.newPage();
  const e2=[]; p.on('pageerror',e=>e2.push(String(e))); p.on('console',m=>{if(m.type()==='error')e2.push(m.text());});
  await p.goto('http://localhost:8099/index.html'); await p.waitForTimeout(600);
  await p.evaluate(SEED); await p.reload(); await p.waitForTimeout(900);
  await p.click('[data-tab="tMes"]'); await p.waitForTimeout(500);
  await p.locator('#tMes .info').first().scrollIntoViewIfNeeded();
  await p.locator('#tMes .info').first().tap(); await p.waitForTimeout(300);
  const bm = await p.evaluate(() => { const x=document.querySelector('.info-bubble'); if(!x||x.hidden) return null;
    const r=x.getBoundingClientRect(); return { texto:x.textContent.slice(0,40), dentro: r.left>=0 && r.right<=innerWidth && r.top>=0 && r.bottom<=innerHeight }; });
  console.log('D · al tocar en el teléfono:', JSON.stringify(bm));
  await p.locator('#tMes .info').first().tap(); await p.waitForTimeout(250);
  console.log('D · al tocarlo otra vez se cierra:', await p.evaluate(()=>document.querySelector('.info-bubble').hidden));

  await p.click('[data-tab="tHoy"]'); await p.waitForTimeout(500);
  await p.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await p.waitForTimeout(300);
  const antes = await p.evaluate(() => window.scrollY);
  await p.locator('[data-edit]').first().tap(); await p.waitForTimeout(900);
  const tras = await p.evaluate(() => {
    const f=document.getElementById('txForm').getBoundingClientRect();
    const a=document.getElementById('fAmount').getBoundingClientRect();
    const h=document.querySelector('header').getBoundingClientRect().height;
    return { y: Math.round(scrollY), formVisible: f.top>=0 && f.top < innerHeight*0.6,
             montoVisible: a.top>=h && a.bottom<=innerHeight, cat: document.getElementById('fSub').value };
  });
  console.log('D · editar en el teléfono: estaba en y=' + antes + ' →', JSON.stringify(tras));
  console.log('errores teléfono:', e2.length?e2:'ninguno');
  await b.close();
})();
