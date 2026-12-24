/* Las etiquetas rápidas tienen que hacer lo mismo que el menú.
   -------------------------------------------------------------------------
   Antes no: elegir "Gasolina" en el menú abría la caja de galones y precio
   por galón; elegirla con la etiqueta, no. Escribir el .value de un <select>
   a mano no dispara su evento change, y de ese change cuelga la caja.

   Cómo correrla:
     python3 -m http.server 8099     (desde la raíz del proyecto)
     node tests/manual/etiquetas.js
   ------------------------------------------------------------------------- */
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({viewport:{width:1280,height:900}})).newPage();
  const errs=[]; p.on('pageerror',e=>errs.push(String(e))); p.on('console',m=>{if(m.type()==='error')errs.push(m.text());});
  await p.goto('http://localhost:8099/index.html'); await p.waitForTimeout(800);

  const estado = () => p.evaluate(() => ({
    categoria: document.getElementById('fSub').value,
    cajaGalones: !document.getElementById('fuelBox').classList.contains('hide'),
    camposVisibles: [...document.querySelectorAll('#fuelBox input')].filter(i=>i.offsetParent).map(i=>i.previousElementSibling.textContent)
  }));

  // 1. por el menú
  await p.selectOption('#fSub', '5.1');
  await p.waitForTimeout(150);
  console.log('por el MENÚ     →', JSON.stringify(await estado()));

  // 2. por la etiqueta
  await p.selectOption('#fSub', '3.2'); await p.waitForTimeout(100);
  const chips = await p.evaluate(() => [...document.querySelectorAll('#quickChips .chip')].map(c=>c.textContent));
  const i = chips.findIndex(c => /gasolin/i.test(c));
  console.log('etiquetas:', chips.join(' · '), '| gasolina en la', i);
  await p.click(`#quickChips .chip:nth-child(${i+1})`);
  await p.waitForTimeout(150);
  console.log('por la ETIQUETA →', JSON.stringify(await estado()));

  // 3. que al cambiar a otra categoría se cierre otra vez
  await p.click('#quickChips .chip:nth-child(1)'); await p.waitForTimeout(150);
  console.log('otra etiqueta   →', JSON.stringify(await estado()));

  // 4. guardar por etiqueta con galones y comprobar que se guardan
  const i2 = i+1;
  await p.click(`#quickChips .chip:nth-child(${i2})`); await p.waitForTimeout(120);
  await p.fill('#fAmount','42.50'); await p.fill('#fMerchant',"SAM'S CLUB FUEL"); await p.fill('#fGal','12.5');
  await p.locator('#fGal').dispatchEvent('change'); await p.waitForTimeout(120);
  const ppg = await p.inputValue('#fPpg');
  await p.click('#txForm button[type=submit]'); await p.waitForTimeout(400);
  const guardado = await p.evaluate(() => {
    const t = JSON.parse(localStorage.getItem('finanzas_pro_v3')).transactions.slice(-1)[0];
    return { sub: t.subId, monto: t.amount, galones: t.gallons };
  });
  console.log('precio calculado:', ppg, '| guardado:', JSON.stringify(guardado));

  // 5. editar ese movimiento: la caja debe reaparecer con sus galones
  await p.click('[data-edit]'); await p.waitForTimeout(400);
  console.log('al EDITAR       →', JSON.stringify(await estado()), '| galones:', await p.inputValue('#fGal'), '| $/gal:', await p.inputValue('#fPpg'));
  console.log('errores:', errs.length?errs:'ninguno');
  await b.close();
})();
