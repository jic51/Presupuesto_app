/* Pruebas del motor. Correr: node tests/engine.test.js */
var CFG = require('../assets/js/config.js');
var E   = require('../assets/js/engine.js');
var S   = require('../assets/js/storage.js');

var pass = 0, fail = 0, groupName = '';
function group(n) { groupName = n; console.log('\n── ' + n); }
function ok(cond, msg, extra) {
  if (cond) { pass++; console.log('  ✓ ' + msg); }
  else { fail++; console.log('  ✗ ' + msg + (extra !== undefined ? '  →  ' + JSON.stringify(extra) : '')); }
}
function near(a, b, tol, msg) { ok(Math.abs(a - b) <= (tol || 0.02), msg, { got: a, want: b }); }

function blank() {
  return { schemaVersion: 1, settings: { paydayWeekday: 4 }, transactions: [],
           planOverrides: { global: {}, months: {} }, debtOverrides: {}, fundOverrides: {}, debtSnapshots: [] };
}
var _id = 0;
function tx(s, date, subId, amount, o) {
  o = o || {};
  var it = CFG.itemsById[subId];
  var type = it.catId === '1' ? 'income' : it.catId === '10' ? 'debt' : it.catId === '11' ? 'saving' : 'expense';
  s.transactions.push({ id: 'T' + (++_id), date: date, subId: subId, amount: amount,
    merchant: o.merchant || 'X', account: o.account || 'macu_checking', note: o.note || '', type: o.type || type });
  return s;
}

/* ------------------------------------------------------------------ */
group('Fechas: el mes y la semana salen de la fecha, no de un selector');
ok(E.monthKey('2027-03-15') === '2027-03', 'monthKey deriva el mes de la fecha');
ok(E.weekOfMonth('2026-12-01') === 1 && E.weekOfMonth('2026-12-07') === 1, 'días 1–7 = semana 1');
ok(E.weekOfMonth('2026-12-08') === 2 && E.weekOfMonth('2026-12-28') === 4, 'días 8–14 = 2, 22–28 = 4');
ok(E.weekOfMonth('2026-12-31') === 5, 'día 31 = semana 5');
ok(E.weeksInMonth('2027-02') === 4, 'febrero no bisiesto tiene 4 bloques semanales');
ok(E.weeksInMonth('2026-12') === 5, 'diciembre tiene 5 bloques semanales');
ok(E.monthDiff('2026-12', '2028-10') === 22, 'Dic 2026 → Oct 2028 son 22 meses');

group('Ingreso variable: se cuentan los días de pago reales del mes');
ok(E.paydaysInMonth('2026-12', 4).length === 5, 'Dic 2026 tiene 5 jueves (mes de 5 cheques)');
ok(E.paydaysInMonth('2027-01', 4).length === 4, 'Ene 2027 tiene 4 jueves (mes de 4 cheques)');
(function () {
  var s = blank();
  tx(s, '2026-12-03', '1.1', 700, { merchant: 'OX Glass' });
  tx(s, '2026-12-10', '1.1', 640, { merchant: 'OX Glass' });
  var p = E.incomeProjection(s, '2026-12');
  ok(p.expectedChecks === 5, 'espera 5 cheques en Dic 2026');
  ok(p.receivedChecks === 2, 'reconoce 2 cheques cobrados');
  near(p.avgCheck, 670, 0.01, 'promedio de cheque = (700+640)/2 = 670');
  near(p.received, 1340, 0.01, 'cobrado real = 1,340');
  near(p.projected, 1340 + 3 * 670, 0.01, 'proyección = cobrado + 3 cheques pendientes al promedio');
  ok(p.isFiveCheckMonth === true, 'marca el mes de 5 cheques');
  var p2 = E.incomeProjection(s, '2027-01');
  ok(p2.expectedChecks === 4 && p2.isFiveCheckMonth === false, 'Ene 2027 es mes de 4 cheques');
  near(p2.projected, 4 * 670, 0.01, 'proyección de un mes sin cheques capturados = 4 × promedio');
})();

group('Topes: las categorías semanales se multiplican por las semanas del mes');
(function () {
  var s = blank();
  var dic = E.effectivePlan(s, '2026-12', '3.1');   // Sam's 35–55/semana
  var feb = E.effectivePlan(s, '2027-02', '3.1');
  near(dic.max, 55 * 5, 0.01, 'Dic (5 semanas): tope mensual 55×5 = 275');
  near(feb.max, 55 * 4, 0.01, 'Feb (4 semanas): tope mensual 55×4 = 220');
  ok(dic.weekly.max === 55, 'conserva el tope semanal para el semáforo');
  var fixed = E.effectivePlan(s, '2026-12', '2.4');
  ok(fixed.min === 51.12 && fixed.max === 51.12, 'internet es fijo 51.12');
  s.planOverrides.global['2.5'] = { min: 45, max: 45 };
  near(E.effectivePlan(s, '2026-12', '2.5').max, 45, 0.01, 'override global aplica');
  s.planOverrides.months['2027-03'] = { '2.5': { min: 60, max: 60 } };
  near(E.effectivePlan(s, '2027-03', '2.5').max, 60, 0.01, 'override del mes gana sobre el global');
})();

group('Un pago fijo correcto NO debe verse como alerta');
(function () {
  var s = blank();
  tx(s, '2026-12-18', '2.4', 51.12, { merchant: 'Comcast' });
  tx(s, '2026-12-02', '2.1', 1235, { merchant: 'Summerwood' });
  var ro = E.rollup(s, '2026-12');
  var internet = ro.cats.find(c => c.id === '2').items.find(i => i.id === '2.4');
  var renta = ro.cats.find(c => c.id === '2').items.find(i => i.id === '2.1');
  ok(internet.status.code === 'ok', 'internet pagado exacto → estado ok', internet.status);
  ok(renta.status.code === 'ok', 'renta al máximo del rango → ok, no alerta', renta.status);
})();

group('Ingresos en $0 no pueden decir "meta cumplida"');
(function () {
  var ro = E.rollup(blank(), '2026-12');
  var taxes = ro.cats.find(c => c.id === '1').items.find(i => i.id === '1.2');
  ok(taxes.status.code === 'idle' && /Sin cobrar|—/.test(taxes.status.text), 'reembolso sin cobrar → "—"/sin cobrar', taxes.status);
})();

group('Comprar con tarjeta sube la deuda de esa tarjeta');
(function () {
  var s = blank();
  tx(s, '2027-01-05', '3.2', 180, { account: 'macu_visa', merchant: 'Walmart' });
  tx(s, '2027-01-09', '4.1', 22, { account: 'macu_visa', merchant: "McDonald's" });
  tx(s, '2027-01-20', '10.1', 226, { account: 'macu_checking', merchant: 'Pago Visa' });
  var ca = E.cardActivity(s, '2027-01');
  near(ca.visa_macu.purchases, 202, 0.01, 'compras con Visa = 202');
  near(ca.visa_macu.payments, 226, 0.01, 'pagos a Visa = 226');
  var al = E.alerts(s, '2027-01');
  ok(al.some(a => /Visa/.test(a.title)), 'genera alerta por uso de tarjeta');
})();

group('Cuadre del mes: si no cierra, el motor lo dice');
(function () {
  var s = blank();
  var cf = E.cashflow(s, '2027-01');
  ok(typeof cf.squares === 'boolean', 'devuelve veredicto de cuadre');
  near(cf.plan.debtMin, 340.82 + 226 + 312.33 + 173 + 370.51, 0.01, 'mínimos de deuda = 1,422.66 (incluye Apple Card y el loan conjunto)');
  near(cf.plan.funds, 185, 0.01, 'aporte a fondos de reserva = 185/mes');
  ok(cf.headroomWorst < cf.headroomBest, 'el margen con gasto máximo es menor que con gasto mínimo');
  if (!cf.squares) ok(cf.gap > 0, 'cuando no cuadra reporta el faltante exacto: ' + E.money(cf.gap));
})();

group('Fondos de reserva: acumulan y se descuentan');
(function () {
  var s = blank();
  var f0 = E.fundsState(s, '2026-12').find(f => f.id === 'f_repara');
  near(f0.balance, 50, 0.01, 'tras 1 mes el fondo de reparaciones tiene 50');
  var f1 = E.fundsState(s, '2027-05').find(f => f.id === 'f_repara');
  near(f1.balance, 50 * 6, 0.01, 'tras 6 meses tiene 300');
  tx(s, '2027-05-14', '5.3', 420, { merchant: 'Taller' });
  var f2 = E.fundsState(s, '2027-05').find(f => f.id === 'f_repara');
  near(f2.spent, 420, 0.01, 'el gasto se carga al fondo');
  near(f2.balance, 300 - 420, 0.01, 'el fondo queda sobregirado en -120');
  ok(E.alerts(s, '2027-05').some(a => /sobregirado/i.test(a.title)), 'avisa del fondo sobregirado');
  var dmv = E.fundsState(s, '2027-11').find(f => f.id === 'f_dmv');
  near(dmv.balance, 13 * 12, 0.01, 'el fondo de DMV junta 156 en 12 meses, justo para el pago único');
})();

group('Amortización avalancha: mínimos, orden y nada que se evapore');
(function () {
  var s = blank();
  var a = E.amortize(s, { months: 60, basis: 'best' });
  var r0 = a.schedule[0];
  ok(r0.lines.loan_02.payment >= 0, 'genera línea del Signature Loan');
  /* el objetivo #1 es el de mayor APR entre los conocidos */
  var firstTarget = Object.keys(r0.lines).filter(k => r0.lines[k].payment > 0);
  ok(firstTarget.indexOf('loan_02') >= 0, 'el primer mes paga al Signature Loan (13.49%, prioridad 1)');
  /* el pool nunca se pierde: pagado + a ahorro = pool */
  a.schedule.slice(0, 40).forEach(function (r, i) {
    var paid = Object.keys(r.lines).reduce((t, k) => t + r.lines[k].payment, 0);
    if (Math.abs(paid + r.toSavings - r.pool) > 0.05) {
      ok(false, 'mes ' + r.label + ': pagado+ahorro debe igualar el pool', { paid: paid, sav: r.toSavings, pool: r.pool });
    }
  });
  ok(true, 'en todos los meses: pagado + excedente al ahorro = presupuesto del mes (nada se evapora)');
  var last = a.schedule[a.schedule.length - 1];
  ok(last.savings > 0, 'el excedente posterior a la deuda se acumula como ahorro: ' + E.money(last.savings));
  ok(a.unknownDebts.indexOf('apple_card') >= 0, 'Apple Card queda fuera de la proyección por falta de saldo');
  near(a.schedule[0].minReserved, 173, 0.01, 'pero su mínimo de 173 queda reservado y visible');
})();

group('La proyección arranca del último saldo REAL capturado');
(function () {
  var s = blank();
  s.debtSnapshots.push({ month: '2027-06', debtId: 'loan_02', balance: 1000 });
  var a = E.amortize(s, { startMonth: '2027-06', months: 12, basis: 'best' });
  var i0 = a.schedule[0].lines.loan_02.interest;
  near(i0, E.r2(1000 * 0.1349 / 12), 0.02, 'el interés del primer mes se calcula sobre el saldo real de 1,000');
})();

group('Los pagos reales a deuda mueven la proyección');
(function () {
  var s = blank();
  var sinPago = E.amortize(s, { months: 6, basis: 'best' }).schedule[0].balances.loan_02;
  tx(s, '2026-12-15', '10.5', 3000, { merchant: 'Abono extra con taxes' });
  var conPago = E.amortize(s, { months: 6, basis: 'best' }).schedule[0].balances.loan_02;
  ok(conPago < sinPago, 'un abono extraordinario de 3,000 baja el saldo proyectado', { sin: sinPago, con: conPago });
  var s2 = blank();
  tx(s2, '2026-12-20', '10.3', 900, { merchant: 'Pago auto' });
  var a2 = E.amortize(s2, { months: 6, basis: 'best' });
  ok(a2.schedule[0].lines.auto_40.payment >= 900, 'un pago real de 900 al auto se respeta en la proyección',
     a2.schedule[0].lines.auto_40);
})();

group('Simulador: recortar al mes adelanta la fecha de salida');
(function () {
  var s = blank();
  var w = E.whatIf(s, { extraPerMonth: 200, basis: 'best' });
  ok(w.base.months != null, 'calcula la línea base: ' + w.base.months + ' meses (' + w.base.freeMonth + ')');
  ok(w.monthsSaved > 0, 'con 200/mes extra sales ' + w.monthsSaved + ' meses antes');
  ok(w.interestSaved > 0, 'y ahorras ' + E.money(w.interestSaved) + ' de interés');
})();

group('De dónde sacar: ordena por lo que de verdad se puede recortar');
(function () {
  var s = S.emptyState();
  ['2026-10', '2026-11'].forEach(function (m) {
    tx(s, m + '-05', '3.1', 180, { merchant: 'Super' });
    tx(s, m + '-12', '4.1', 60, { merchant: 'Subway' });
    tx(s, m + '-14', '8.4', 120, { merchant: 'Amazon' });
    tx(s, m + '-20', '3.4', 45, { merchant: 'Dollar Tree' });
  });
  var cp = E.recortes(s, '2026-12', 2);
  ok(cp.rows.length > 0, 'detecta categorías por encima del tope');
  ok(cp.rows[0].ahorro >= cp.rows[cp.rows.length - 1].ahorro, 'las ordena por lo alcanzable');
  ok(cp.rows.some(function (r) { return r.id === '4.1'; }), 'incluye comida rápida');
  /* Lo que promete tiene que salir de sus propios meses, nunca del tope. */
  cp.rows.forEach(function (r) {
    ok(r.ahorro === 0 || r.mejor != null, 'nada se promete sin un mes real detrás: ' + r.id);
  });
})();

group('Reporte por comercio: "cuánto gasto en cada salida"');
(function () {
  var s = blank();
  tx(s, '2027-01-03', '4.1', 14.5, { merchant: "McDonald's Lehi" });
  tx(s, '2027-01-10', '4.1', 11.2, { merchant: "McDonald's Lehi" });
  tx(s, '2027-01-11', '4.2', 62, { merchant: 'Carnival Buffet' });
  var rep = E.merchantReport(s, '2027-01');
  ok(rep[0].merchant === 'Carnival Buffet' && rep[0].total === 62, 'el comercio más caro va primero');
  var mc = rep.find(r => /McDonald/.test(r.merchant));
  ok(mc.count === 2 && Math.abs(mc.total - 25.7) < 0.01, 'agrupa las 2 visitas a McDonald\'s en 25.70');
})();

group('Robustez');
(function () {
  var s = blank();
  tx(s, '2027-01-05', '3.2', 50, { merchant: 'Tienda <img src=x onerror=alert(1)> & "comillas"' });
  var ro = E.rollup(s, '2027-01');
  var it = ro.cats.find(c => c.id === '3').items.find(i => i.id === '3.2');
  ok(it.merchants[0].merchant.indexOf('<img') >= 0, 'el motor no altera el texto (el escape es de la vista)');
  ok(E.rollup(blank(), '2029-12').operating.real === 0, 'un mes vacío no rompe el rollup');
  ok(E.cashflow(blank(), '2029-12').income.projected > 0, 'proyecta ingreso incluso sin historial (semilla)');
})();

group('La avalancha obedece al APR real, no a un orden escrito a mano');
(function () {
  var s = blank();
  /* Apple Card al 24.74% debe atacarse ANTES que el Signature Loan al 13.49% */
  s.debtOverrides.apple_card = { balance: 1420.55, apr: 24.74 };
  /* extraPerMonth: con los mínimos al tope, sin un dólar de sobra no hay
     avalancha que demostrar. Aquí hay $400 libres y se ve a dónde van. */
  var a = E.amortize(s, { months: 48, basis: 'best', extraPerMonth: 400 });
  var r0 = a.schedule[0];
  /* Los mínimos no dicen nada del orden: el loan conjunto tiene el mínimo más
     alto y ni siquiera entra en la avalancha. Lo que importa es a quién se le
     abona POR ENCIMA de su mínimo, y ese es el del APR más caro. */
  var extra = null;
  a.schedule.some(function (r) {
    Object.keys(r.lines).forEach(function (k) {
      var sobra = E.r2(r.lines[k].payment - E.minPay(s, k));
      if (sobra > 0.01 && !extra) extra = [k, sobra];
    });
    return !!extra;
  });
  ok(extra && extra[0] === 'apple_card', 'el primer abono extra va a la Apple Card (24.74%)',
     { extra: extra, mes1: r0.lines });
  ok(E.monthDiff(a.payoff.apple_card, a.payoff.loan_02) > 0, 'la Apple Card se liquida antes que el Signature Loan',
     { apple: a.payoff.apple_card, loan: a.payoff.loan_02 });
  var sinApr = blank();
  var b = E.amortize(sinApr, { months: 48, basis: 'best' });
  ok(b.unknownDebts.indexOf('apple_card') >= 0, 'sin APR ni saldo sigue fuera de la proyección');
})();

group('Fondo por exceso: la luz normal no se come el fondo de verano');
(function () {
  var s = blank();
  tx(s, '2027-01-11', '2.2', 112, { merchant: 'Rocky Mountain Power' });
  var f = E.fundsState(s, '2027-01').find(function (x) { return x.id === 'f_luz'; });
  ok(f.spent === 0, 'un recibo de $112 (bajo el umbral de $150) no toca el fondo', f.spent);
  tx(s, '2027-08-11', '2.2', 249, { merchant: 'Rocky Mountain Power' });
  var f2 = E.fundsState(s, '2027-08').find(function (x) { return x.id === 'f_luz'; });
  near(f2.spent, 99, 0.01, 'de un recibo de $249 solo los $99 de exceso salen del fondo');
})();

group('Recortes: lo semanal se compara por semana, no por mes');
(function () {
  var s = S.emptyState();
  /* $30/semana en comida rápida contra un tope de $10/semana */
  ['2026-09', '2026-10', '2026-11'].forEach(function (m) {
    for (var d = 2; d <= 23; d += 7) tx(s, m + '-' + String(d).padStart(2, '0'), '4.1', 30, { merchant: 'Fast food' });
  });
  var cp = E.recortes(s, '2026-12', 3);
  var row = cp.rows.filter(function (r) { return r.id === '4.1'; })[0];
  ok(!!row, 'detecta la comida rápida');
  ok(row.capMes > 0, 'el tope se trae a base mensual para poder compararlo', { capMes: row.capMes });
  near(row.avgMes, 120, 0.01, 'gasta $120 al mes: 4 compras de $30', { got: row.avgMes });
  ok(row.veredicto === 'irreal', 'con el tope cuatro veces por debajo, el tope no es real');
})();

group('Los avisos no se repiten: un solo renglón para los excesos');
(function () {
  var s = blank();
  tx(s, '2027-01-05', '4.1', 120, { merchant: 'Fast food' });
  tx(s, '2027-01-06', '4.3', 80, { merchant: 'Delivery' });
  tx(s, '2027-01-07', '8.4', 150, { merchant: 'Amazon' });
  var al = E.alerts(s, '2027-01');
  var overs = al.filter(function (a) { return /por encima de su tope/.test(a.title); });
  ok(overs.length === 1, 'los 3 excesos se agrupan en un aviso', overs.length);
  ok(/3 categorías/.test(overs[0].title), 'el título dice cuántas son', overs[0].title);
  ok(/Amazon|Comida rápida/.test(overs[0].text), 'y lista los nombres dentro');
})();

console.log('\n── Meses históricos (estados de cuenta importados)');
var hist = S.emptyState();
['2025-01-04', '2025-01-10'].forEach(function (d, i) {
  hist.transactions.push(S.normalizeTx({ date: d, subId: i ? '3.1' : '2.1', amount: i ? 132.4 : 1235, merchant: 'x' }));
});
hist.transactions.push(S.normalizeTx({ date: '2025-01-03', subId: '1.1', amount: 712.5, merchant: 'nomina' }));
var al = E.alerts(hist, '2025-01');
ok(al.some(function (a) { return a.title === 'Mes histórico'; }), 'un mes anterior al plan se marca como histórico');
ok(!al.some(function (a) { return /no cuadra/.test(a.title); }), 'no se le reclama al pasado que el plan no cuadre');
ok(!al.some(function (a) { return /5 cheques/.test(a.title); }), 'ni se le pide mandar el cheque extra a deuda');
var alPlan = E.alerts(hist, CFG.PLAN.startMonth);
ok(!alPlan.some(function (a) { return a.title === 'Mes histórico'; }), 'el mes de arranque del plan no es histórico');

console.log('\n── Deuda del hogar: cupos y columnas');
(function () {
  var st = S.emptyState();
  st.debtOverrides = { visa_macu: { balance: 1800 }, esposa_card: { balance: 0 } };
  st.debtSnapshots = [
    { debtId: 'visa_macu',  month: '2026-11', balance: 1800 },
    { debtId: 'visa_macu',  month: '2026-12', balance: 1500 },
    { debtId: 'esposa_card', month: '2026-11', balance: 0 },
    { debtId: 'esposa_card', month: '2026-12', balance: 600 }
  ];
  /* El saldo que vale es el ÚLTIMO capturado, no el primero. */
  ok(E.debtBalanceAt(st, 'visa_macu', '2026-12').balance === 1500, 'toma el saldo más reciente, no el más viejo');
  ok(E.debtBalanceAt(st, 'visa_macu', '2026-11').balance === 1800, 'y en noviembre el de noviembre');

  var h = E.householdDebt(st, '2026-12');
  var visa = h.rows.filter(function (r) { return r.id === 'visa_macu'; })[0];
  ok(visa.limit === 15500 && visa.used === 9.68, 'calcula el porcentaje del cupo usado');
  ok(visa.change === -300, 'y cuánto bajó contra el mes pasado');
  ok(h.byOwner.esposa === 600, 'separa la deuda por dueño: la tarjeta de ella va en su columna');
  ok(h.byOwner.conjunta === 6337.47, 'el Signature Loan de la membresía 6041 va en la columna conjunta');
  ok(h.total === E.r2(h.byOwner.yo + h.byOwner.esposa + h.byOwner.conjunta),
     'el total del hogar es la suma de las tres columnas', h.byOwner);
  ok(h.change === 300, 'bajar $300 tu Visa y subir $600 la de ella deja al hogar $300 PEOR');

  var al = E.alerts(st, '2026-12');
  ok(al.some(function (a) { return /solo cambió de tarjeta/.test(a.title); }),
     'avisa que pasar el gasto a la tarjeta de ella no bajó la deuda');
  var st30 = S.emptyState();
  st30.debtOverrides = { visa_macu: { balance: 9234.68 } };
  ok(E.alerts(st30, '2026-12').some(function (a) { return /59.58% del cupo/.test(a.title); }),
     'y avisa cuando el uso del cupo pasa del 30%');

  var st2 = S.emptyState();
  st2.debtOverrides = { visa_macu: { balance: 16000 } };
  ok(E.alerts(st2, CFG.PLAN.startMonth).some(function (a) { return /no cabe en el cupo/.test(a.title); }),
     'un saldo mayor que el cupo se marca como dato imposible');
})();

console.log('\n── Quién puso y quién gastó');
(function () {
  var st = S.emptyState();
  [['2026-12-02', 'income', 700.60, 'macu_checking', '1.1'],
   ['2026-12-03', 'expense', 120, 'macu_checking', '3.1'],
   ['2026-12-04', 'expense', 60, 'esposa_card', '3.1'],
   ['2026-12-04', 'expense', 15, 'conjunta', '4.2']].forEach(function (a) {
    st.transactions.push(S.normalizeTx({ date: a[0], type: a[1], amount: a[2], account: a[3], subId: a[4], merchant: 'x' }));
  });
  /* Un movimiento viejo sin cuenta anotada: no debe desaparecer del corte. */
  st.transactions.push({ id: 'viejo', date: '2026-12-05', type: 'expense', amount: 40, account: '', subId: '3.1', merchant: 'x' });
  var o = E.ownerSplit(st, '2026-12');
  var yo = o.rows.filter(function (r) { return r.owner === 'yo'; })[0];
  var ella = o.rows.filter(function (r) { return r.owner === 'esposa'; })[0];
  ok(yo.income === 700.60 && yo.expense === 120, 'suma lo tuyo por la cuenta del movimiento');
  ok(ella.expense === 60, 'y lo de ella en su tarjeta');
  ok(o.rows.some(function (r) { return !r.owner && r.expense === 40; }), 'lo que no tiene cuenta anotada no se esconde');
  ok(o.rows.some(function (r) { return r.owner === 'conjunta' && r.expense === 15; }), 'y la cuenta conjunta va aparte');
  ok(o.expense === 235 && o.income === 700.60, 'los totales cuadran con lo registrado');
})();

console.log('\n── Gasolina: precio por galón');
(function () {
  var st = S.emptyState();
  [['2026-12-02', 48.10, 13.000], ['2026-12-16', 41.86, 11.000]].forEach(function (a) {
    st.transactions.push(S.normalizeTx({ date: a[0], type: 'expense', amount: a[1], gallons: a[2],
                                         account: 'macu_checking', subId: '5.1', merchant: "SAM'S CLUB" }));
  });
  st.transactions.push(S.normalizeTx({ date: '2026-12-20', type: 'expense', amount: 30,
                                       account: 'macu_checking', subId: '5.1', merchant: "SAM'S CLUB" }));
  var f = E.fuelReport(st, ['2026-12']);
  ok(f.withGallons === 2 && f.withoutGallons === 1, 'cuenta las cargas con y sin galones');
  ok(f.gallons === 24 && f.avgPpg === 3.75, 'el promedio es ponderado por galón, no de precios');
  ok(f.minPpg === 3.7 && f.maxPpg === 3.81, 'y marca la más barata y la más cara');
  ok(f.totalSpent === 119.96, 'el gasto total incluye la carga sin galones');
  ok(f.months[0].spent === 119.96 && f.months[0].ppg === 3.75,
     'pero el $/galón del mes NO la cuenta: si no hay galones no hay precio');
})();

console.log('\n── Efectivo contra deuda');
(function () {
  var st = S.emptyState();
  var c = E.cashPosition(st, CFG.PLAN.startMonth);
  ok(c.total === 2582.68, 'suma los saldos capturados de las cuentas (checking + money market)');
  ok(c.net === E.r2(c.total - c.debt), 'el neto es lo que tienes menos lo que deben');
  ok(c.free === 0 && c.total < c.cushion, 'hoy no hay excedente: no alcanza ni para un mes');
  ok(E.alerts(st, CFG.PLAN.startMonth).some(function (a) { return /colchón no llega a un mes/.test(a.title); }),
     'y la app lo dice en vez de felicitarte por tener ahorros');

  /* Con dinero de sobra el aviso cambia de sentido: deja de ser colchón y
     empieza a costar interés. */
  var rico = S.emptyState();
  rico.cashBalances = { macu_mm: { balance: 12000, at: '2026-12-17' } };
  var c2 = E.cashPosition(rico, CFG.PLAN.startMonth);
  ok(c2.free > 0 && c2.idleCost > 0, 'si sobra sobre el colchón, calcula lo que cuesta tenerlo parado');
  ok(c2.costliest.apr === 13.49, 'y lo mide contra tu deuda más cara, no contra la primera');
  ok(E.alerts(rico, CFG.PLAN.startMonth).some(function (a) { return /parados mientras pagas/.test(a.title); }),
     'con excedente el aviso es el contrario');

  /* Ya no hay ninguna deuda así por defecto; se fabrica una para probar el aviso. */
  var sinApr = S.emptyState();
  sinApr.debtOverrides.apple_card = { balance: 1200, apr: null };
  ok(E.alerts(sinApr, CFG.PLAN.startMonth).some(function (a) { return /Falta el APR de Apple Card/.test(a.title); }),
     'una deuda con saldo pero sin tasa se reclama: sin APR no hay orden de pago');
  ok(!E.alerts(S.emptyState(), CFG.PLAN.startMonth).some(function (a) { return /Falta el APR/.test(a.title); }),
     'y con los datos reales ya no falta ninguna tasa');
})();

console.log('\n── Auditoría: de dónde sale el ingreso');
(function () {
  var st = S.emptyState();
  [['2025-01-03', 'income', 1166.41, '1.1', 'Deposit Merit Medica-OSV'],
   ['2025-01-17', 'income', 1163.35, '1.1', 'Deposit Merit Medica-OSV'],
   ['2025-01-10', 'income', 1090.50, '1.4', 'Deposit Home Banking MACU: Payment from ZELLE'],
   ['2025-01-15', 'income', 14000,   '1.5', 'Deposit Home Banking Transfer From S20'],
   ['2025-01-20', 'income', 10000,   '1.7', 'New Loan 0001'],
   ['2025-01-22', 'expense', 9000,   '9.1', 'Withdrawal Home Banking Transfer To S20']].forEach(function (a) {
    st.transactions.push(S.normalizeTx({ date: a[0], type: a[1], amount: a[2], subId: a[3], merchant: a[4], account: 'macu_checking' }));
  });
  var a = E.audit(st, '2025-01');
  ok(a.income.total === 27420.26, 'suma todo lo que la app está contando como ingreso');
  ok(a.income.sueldo === 2329.76, 'separa el sueldo de verdad');
  ok(a.income.dudoso === 24000, 'y señala los $24,000 que no son ganancia');
  ok(a.income.limpio === 3420.26, 'dejando el ingreso limpio del mes');
  var zelle = a.income.rows.filter(function (r) { return /ZELLE/.test(r.merchant); })[0];
  ok(!zelle.sospechoso, 'un pago por Zelle de otra persona NO se marca como traspaso tuyo');
  var traspaso = a.income.rows.filter(function (r) { return /Transfer From S20/.test(r.merchant); })[0];
  ok(traspaso.sospechoso && /transfer/.test(traspaso.porque.join(' ')), 'pero un traspaso entre tus cuentas sí');
  ok(a.gastosRaros.length === 1 && a.gastosRaros[0].amount === 9000, 'y también encuentra el traspaso contado como gasto');
  ok(a.renta.hay === false, 'avisa que ese mes no tiene ningún pago de renta registrado');

  var conRenta = S.emptyState();
  conRenta.transactions.push(S.normalizeTx({ date: '2026-12-02', type: 'expense', amount: 1235, subId: '2.1', merchant: 'SUMMERWOOD', account: 'macu_checking' }));
  ok(E.audit(conRenta, '2026-12').renta.hay === true, 'y no lo dice cuando la renta sí está');
})();

group('Empate de tasa: la tarjeta antes que el préstamo');
(function () {
  /* Caso real: la Visa y el Signature Loan conjunto están los dos en 12.740%. */
  ok(CFG.debtById.visa_macu.apr === CFG.debtById.loan_01.apr, 'las dos tasas son iguales en los datos reales');
  var s = blank();
  var a = E.amortize(s, { months: 60, basis: 'best', extraPerMonth: 500 });
  var extra = null;
  a.schedule.some(function (r) {
    Object.keys(r.lines).forEach(function (k) {
      if (!extra && E.r2(r.lines[k].payment - E.minPay(s, k)) > 0.01) extra = k;
    });
    return !!extra;
  });
  ok(extra === 'loan_02', 'el abono extra arranca por la tasa más alta (13.49%)', extra);
  ok(E.monthDiff(a.payoff.visa_macu, a.payoff.loan_01) > 0,
     'y entre las dos del 12.74% se liquida primero la Visa, no el préstamo',
     { visa: a.payoff.visa_macu, loan: a.payoff.loan_01 });
})();

group('Cuentas de la casa: renombrar, ocultar, agregar');
(function () {
  var s = blank();
  s.accountOverrides = {}; s.customAccounts = [];
  var g = E.accountGroups(s);
  ok(g[0].owner === 'conjunta' && g[1].owner === 'esposa' && g[2].owner === 'yo',
     'los grupos salen en orden: conjuntas, Antonella, Jose', g.map(function (x) { return x.owner; }));
  ok(g[0].accounts.length === 4 && g[2].accounts.length === 4,
     'cada grupo trae sus cuentas', g.map(function (x) { return x.accounts.length; }));

  s.accountOverrides.macu_savings = { name: 'Ahorro de Jose', short: 'Ahorro de Jose' };
  ok(E.accountInfo(s, 'macu_savings').name === 'Ahorro de Jose', 'el nombre que pone la casa gana al del código');

  s.accountOverrides.apple_anto = { hidden: true };
  ok(!E.accounts(s).some(function (a) { return a.id === 'apple_anto'; }), 'una cuenta oculta sale de la lista');
  ok(E.accounts(s, true).some(function (a) { return a.id === 'apple_anto'; }), 'pero sigue existiendo');
  ok(E.accountInfo(s, 'apple_anto').name === 'Apple Card Anto',
     'y un movimiento viejo suyo todavía encuentra su nombre');

  s.customAccounts = [{ id: 'c_chase', name: 'Chase Anto', short: 'Chase', owner: 'esposa', custom: true }];
  var g2 = E.accountGroups(s);
  ok(g2[1].accounts.some(function (a) { return a.id === 'c_chase' && a.custom; }),
     'una cuenta propia entra en el grupo de quien es');

  /* Ocultar no puede tocar el dinero: el saldo capturado sigue contando. */
  var c1 = E.cashPosition(blank(), CFG.PLAN.startMonth).total;
  var oculto = blank(); oculto.accountOverrides = { macu_mm: { hidden: true } };
  ok(E.cashPosition(oculto, CFG.PLAN.startMonth).total === E.r2(c1 - 2416.73),
     'ocultar una cuenta sí la saca del efectivo disponible: ya no la miras', 
     { antes: c1, despues: E.cashPosition(oculto, CFG.PLAN.startMonth).total });
})();

group('Diezmo, estados del ingreso y arreglos del hogar');
(function () {
  var st = S.emptyState();
  st.transactions = [
    { id: 'i1', date: '2026-12-05', amount: 2000, subId: '1.1', account: 'macu_checking' },
    { id: 'i2', date: '2026-12-09', amount: 500,  subId: '1.5', account: 'macu_checking' },
    { id: 'i3', date: '2026-12-10', amount: 300,  subId: '1.4', account: 'macu_checking' },
    { id: 'i4', date: '2026-12-11', amount: 9000, subId: '1.9', account: 'macu_checking' },
    { id: 'i5', date: '2026-12-12', amount: 120,  subId: '1.7', account: 'macu_checking' }
  ];

  /* Un préstamo no es ganancia y un depósito que no sabes qué es tampoco:
     ninguno de los dos puede inflar el diezmo. */
  near(E.ingresoLimpio(st, '2026-12'), 2800, 0.01, 'el ingreso limpio deja fuera el préstamo y lo no identificado');

  var pl = E.effectivePlan(st, '2026-12', '13.1');
  near(pl.max, 280, 0.01, 'el tope del diezmo es el 10% de lo que entró, no un número fijo');
  ok(pl.source === '10% de lo que entró', 'y lo dice de dónde salió', { got: pl.source });

  function estadoDe(cat, item) {
    var c = E.rollup(st, '2026-12').cats.filter(function (x) { return x.id === cat; })[0];
    return c.items.filter(function (i) { return i.id === item; })[0].status.text;
  }

  /* "Ingreso extra" servía para todo y por eso no decía nada. */
  ok(estadoDe('1', '1.1') === 'Cobrado', 'el cheque de nómina es cobrado, no "ingreso extra"', { got: estadoDe('1', '1.1') });
  ok(         estadoDe('1', '1.5') === 'Ganado aparte', 'lo que vendiste aparte sí es ganado aparte', { got:          estadoDe('1', '1.5') });
  ok(            estadoDe('1', '1.4') === 'Te lo devolvieron o te lo mandaron', 'que te devuelvan lo tuyo no es ganancia', { got:             estadoDe('1', '1.4') });
  ok(              estadoDe('1', '1.9') === 'Deuda nueva, no ganancia', 'un préstamo se marca como deuda nueva', { got:               estadoDe('1', '1.9') });
  ok(  estadoDe('1', '1.7') === 'Falta averiguar qué es', 'el depósito sin identificar pide que lo averigües', { got:   estadoDe('1', '1.7') });

  ok(estadoDe('13', '13.1') === 'Falta $280.00', 'sin pagar diezmo dice cuánto falta', { got: estadoDe('13', '13.1') });
  st.transactions.push({ id: 'd1', date: '2026-12-20', amount: 200, subId: '13.1', account: 'macu_checking' });
  ok(estadoDe('13', '13.1') === 'Falta $80.00', 'pagando una parte dice lo que queda', { got: estadoDe('13', '13.1') });
  st.transactions.push({ id: 'd2', date: '2026-12-28', amount: 80, subId: '13.1', account: 'macu_checking' });
  ok(estadoDe('13', '13.1') === 'Al día', 'completo dice al día', { got: estadoDe('13', '13.1') });

  /* Si entra más dinero el diezmo sube solo: ese es el punto de que sea un %. */
  st.transactions.push({ id: 'i6', date: '2026-12-29', amount: 1000, subId: '1.1', account: 'macu_checking' });
  near(E.effectivePlan(st, '2026-12', '13.1').max, 380, 0.01, 'si entra más dinero el tope del diezmo sube solo');
  ok(estadoDe('13', '13.1') === 'Falta $100.00', 'y vuelve a avisar que falta', { got: estadoDe('13', '13.1') });

  /* Arreglar la lavadora no es un gasto fijo del hogar. */
  var rep = CFG.itemsById['2.9'];
  ok(rep.kind === 'fund', 'los arreglos del hogar salen de un fondo', { got: rep.kind });
  ok(rep.fundId === 'f_hogar', 'y de su propio fondo, no del de imprevistos', { got: rep.fundId });
  ok(CFG.FUNDS.some(function (f) { return f.id === 'f_hogar'; }), 'el fondo de arreglos del hogar existe');
})();

group('Cómo queda el mes: holgado, ajustado o no alcanza');
(function () {
  function conIngreso(total) {
    var st = S.emptyState();
    st.transactions = [{ id: 'x', date: '2026-12-04', amount: total, subId: '1.1', account: 'macu_checking' }];
    return E.cashflow(st, '2026-12');
  }

  /* Con poco dinero no alcanza ni portándose bien. */
  var pobre = conIngreso(300);
  ok(pobre.verdict.code === 'over', 'con muy poco ingreso el veredicto es que no alcanza', { got: pobre.verdict.text });
  ok(pobre.shortfall > 0, 'y dice cuánto falta de verdad, no el peor caso', { got: pobre.shortfall });
  ok(pobre.verdict.text.indexOf('faltan') === 0, 'la etiqueta lleva el monto', { got: pobre.verdict.text });

  /* Con mucho dinero cuadra aunque gastes el máximo de todo. */
  var rico = conIngreso(30000);
  ok(rico.verdict.code === 'ok', 'con ingreso de sobra el mes queda holgado', { got: rico.verdict.text });
  ok(rico.shortfall === 0, 'y no falta nada', { got: rico.shortfall });
  ok(rico.squares === true, 'eso es justo lo que decía el viejo "cuadra"');

  /* En medio: aguanta solo si te quedas en la parte baja de los topes. Ese era
     el caso que el rojo "no cuadra" confundía con el anterior. */
  var cf = null;
  for (var p = 300; p <= 20000; p += 10) {
    var c = conIngreso(p);
    if (c.verdict.code === 'warn') { cf = c; break; }
  }
  ok(cf !== null, 'existe el punto medio: el mes ajustado');
  ok(cf.squares === false, 'el viejo cuadre lo daba por reprobado igual que al que no alcanza');
  ok(cf.shortfall === 0, 'pero no le falta nada si se cuida', { got: cf.shortfall });
  ok(cf.gap > 0, 'y aun así avisa cuánto sería gastando el máximo', { got: cf.gap });
  ok(cf.verdict.text === 'ajustado', 'y se llama ajustado, no "no cuadra"', { got: cf.verdict.text });

  /* La tabla mes a mes arrastra el veredicto, no solo un sí/no. */
  var st = S.emptyState();
  st.transactions = [{ id: 'y', date: '2026-12-04', amount: 300, subId: '1.1', account: 'macu_checking' }];
  var fila = E.amortize(st, '2026-12', {}).schedule[0];
  ok(fila.verdict && fila.verdict.code === 'over', 'cada fila de la proyección trae su veredicto');
})();

group('Avisos: tres que dicen lo mismo son un muro, no tres avisos');
(function () {
  var st = S.emptyState();
  st.transactions = [{ id: 'a', date: '2026-12-04', amount: 900, subId: '1.1', account: 'macu_checking' }];

  function saldosQueFaltan() {
    return E.alerts(st, '2026-12').filter(function (a) { return /Falta.*saldo|saldos por capturar/i.test(a.title); });
  }

  var sinNada = saldosQueFaltan();
  ok(sinNada.length === 1, 'las deudas sin saldo se avisan en UN solo renglón', { avisos: sinNada.length });
  ok(/Faltan \d+ saldos por capturar/.test(sinNada[0].title),
     'que dice cuántas son', { got: sinNada[0].title });

  /* Las nombra todas: juntarlas no puede costar saber cuáles son. Pendiente es
     la que pide captura Y no tiene saldo de arranque en el catálogo. */
  var pendientes = CFG.DEBTS.filter(function (d) { return d.needsInput && d.balance == null; });
  ok(pendientes.length > 1, 'hay más de una deuda sin saldo en el catálogo', { n: pendientes.length });
  pendientes.forEach(function (d) {
    var corto = d.name.split('·')[0].trim();
    ok(sinNada[0].text.indexOf(corto) >= 0, 'nombra a ' + corto, { texto: sinNada[0].text });
  });

  /* Y dice qué se pierde por no capturarlos, que es lo que importa. */
  ok(/optimista/.test(sinNada[0].text), 'y advierte que la proyección sale optimista sin ellos');

  /* Con una sola pendiente vuelve al aviso detallado de esa deuda. */
  var faltaUna = pendientes[0];
  st.debtOverrides = {};
  pendientes.slice(1).forEach(function (d) { st.debtOverrides[d.id] = { balance: 100 }; });
  var una = saldosQueFaltan();
  ok(una.length === 1, 'con una sola pendiente sigue habiendo un aviso');
  ok(una[0].title.indexOf(faltaUna.name) >= 0,
     'y entonces sí lleva el nombre de esa deuda en el título', { got: una[0].title });

  /* Capturadas todas, el aviso desaparece. */
  pendientes.forEach(function (d) { st.debtOverrides[d.id] = { balance: 100 }; });
  ok(saldosQueFaltan().length === 0, 'capturadas todas, el aviso se va');
})();

group('La lista del mes: entró y salió son dos números, no uno');
(function () {
  var st = S.emptyState();
  st.transactions = [
    { id: 'a', date: '2026-12-04', amount: 900, subId: '1.1', account: 'macu_checking' },
    { id: 'b', date: '2026-12-06', amount: 140, subId: '3.1', account: 'macu_checking' },
    { id: 'c', date: '2026-12-08', amount: 60,  subId: '4.1', account: 'macu_checking' }
  ];
  var ro = E.rollup(st, '2026-12');
  var entro = ro.cats.filter(function (c) { return c.id === '1'; })[0].real;
  var salio = ro.operating.real;
  near(entro, 900, 0.01, 'lo que entró es 900');
  near(salio, 200, 0.01, 'lo que salió es 200');
  /* El encabezado de la lista sumaba los tres y enseñaba 1100, que no es ni lo
     uno ni lo otro: ni entró 1100 ni salió 1100. */
  ok(entro !== E.r2(entro + salio), 'sumar los dos da un número que no significa nada', { suma: E.r2(entro + salio) });
})();

group('Un comercio, un nombre: "SAMS CLUB" y "Sam\'s Club" son el mismo sitio');
(function () {
  var CL = require('../assets/js/classify.js');

  var mismos = ['SAMS CLUB', "SAM'S CLUB #4721 WEST JORDAN UT", "Sam's Club", 'SAMS FUEL 4721'];
  mismos.forEach(function (m) {
    ok(CL.canonMerchant(m) === "Sam's Club", '"' + m + '" es Sam\'s Club', { got: CL.canonMerchant(m) });
  });
  ok(CL.canonMerchant('WM SUPERCENTER #3344') === 'Walmart', 'el nombre interno de Walmart también');
  ok(CL.canonMerchant('WALMART.COM') === 'Walmart', 'y la tienda en línea');
  /* Que agrupe de más sería peor que no agrupar: Samsung no es Sam's. */
  ok(CL.canonMerchant('SAMSUNG ELECTRONICS') !== "Sam's Club", 'pero Samsung no se traga por Sam\'s');

  var st = S.emptyState();
  st.transactions = [
    { id: '1', date: '2026-12-06', amount: 142.33, subId: '3.1', merchant: 'SAMS CLUB', account: 'macu_checking', type: 'expense' },
    { id: '2', date: '2026-12-13', amount: 62.40,  subId: '3.1', merchant: "SAM'S CLUB #4721 WEST JORDAN UT", account: 'macu_checking', type: 'expense' },
    { id: '3', date: '2026-12-20', amount: 30.00,  subId: '3.1', merchant: "Sam's Club", account: 'macu_checking', type: 'expense' },
    { id: '4', date: '2026-12-21', amount: 25.00,  subId: '3.2', merchant: 'WM SUPERCENTER #3344', account: 'macu_checking', type: 'expense' },
    { id: '5', date: '2026-12-22', amount: 18.00,  subId: '3.2', merchant: 'WALMART.COM', account: 'macu_checking', type: 'expense' }
  ];
  var rep = E.merchantReport(st, '2026-12');
  ok(rep.length === 2, 'cinco líneas del banco son dos comercios', { filas: rep.map(function (r) { return r.merchant; }) });
  var sams = rep.filter(function (r) { return r.merchant === "Sam's Club"; })[0];
  near(sams.total, 234.73, 0.01, "y Sam's Club suma sus tres compras juntas");
  ok(sams.count === 3, 'con sus tres visitas', { got: sams.count });
  ok(sams.variantes.length === 3, 'y recuerda las tres formas en que venía escrito', { got: sams.variantes });

  /* Lo que la tabla no acierte lo une él, y su decisión manda. */
  st.transactions.push({ id: '6', date: '2026-12-23', amount: 11, subId: '3.4', merchant: 'TIENDITA DE LA ESQUINA', account: 'macu_checking', type: 'expense' });
  st.merchantAliases = {};
  st.merchantAliases[CL.normMerchant('TIENDITA DE LA ESQUINA')] = 'Dollar Tree';
  var rep2 = E.merchantReport(st, '2026-12');
  ok(rep2.some(function (r) { return r.merchant === 'Dollar Tree'; }),
     'lo que él une a mano se agrupa donde él dijo', { filas: rep2.map(function (r) { return r.merchant; }) });
  ok(!rep2.some(function (r) { return /tiendita/i.test(r.merchant); }), 'y el nombre viejo ya no aparece solo');
})();

group('Gasolina: una carga medida no es lo mismo que un gasto en gasolina');
(function () {
  var st = S.emptyState();
  st.transactions = [
    { id: 'g1', date: '2026-12-24', amount: 40, subId: '5.1', merchant: 'SAMS CLUB', gallons: 12.784, account: 'macu_checking' },
    { id: 'g2', date: '2026-12-17', amount: 50, subId: '5.1', merchant: 'SAMS CLUB', gallons: 15.777, account: 'macu_checking' },
    { id: 'g3', date: '2026-12-14', amount: 72, subId: '5.1', merchant: 'SAMS CLUB', account: 'macu_checking' },
    { id: 'g4', date: '2026-12-11', amount: 55.27, subId: '5.1', merchant: 'COSTCO GAS', account: 'macu_checking' }
  ];
  var f = E.fuelReport(st, ['2026-12']);
  var mes = f.months[0];

  /* El error que vio Jose: cuatro movimientos se enseñaban como cuatro cargas,
     y él solo había cargado dos veces. */
  ok(mes.fills === 2, 'solo cuenta como carga lo que trae galones', { got: mes.fills });
  ok(mes.sinGalones === 2, 'y lo demás se cuenta aparte', { got: mes.sinGalones });
  ok(mes.movs === 4, 'sin perder que hubo cuatro movimientos', { got: mes.movs });

  /* El precio del mes NO puede salir de lo que no se midió. */
  near(mes.ppg, 90 / 28.561, 0.01, 'el precio del mes sale solo de lo medido');
  ok(mes.spent > 90, 'aunque el gasto del mes sí los incluya a todos', { got: mes.spent });

  /* Y se puede ver CUÁLES son, que es lo que faltaba para poder revisarlos. */
  ok(f.sinGalones.length === 2, 'la app dice cuáles son los que no se midieron');
  ok(f.sinGalones.every(function (x) { return x.id; }), 'con su id, para poder abrirlos y corregirlos');
  ok(f.sinGalones[0].merchant === "Sam's Club" || f.sinGalones[1].merchant === "Sam's Club",
     'y con el nombre del comercio ya agrupado');
})();

group('Mover dinero entre tus cuentas no es ganar dinero');
(function () {
  var st = S.emptyState();
  st.transactions = [
    /* El mismo dinero, dos renglones del banco: sale de la corriente, entra al ahorro. */
    { id: 's', date: '2026-12-03', amount: 500, subId: '11.1', merchant: 'Transfer S01 TO S20', account: 'macu_checking', type: 'saving' },
    { id: 'e', date: '2026-12-04', amount: 500, subId: '1.5',  merchant: 'Transfer S01 TO S20', account: 'macu_savings',  type: 'income' },
    /* Un sueldo de verdad, del mismo monto, pero sin nada que salga: no es pareja. */
    { id: 'p', date: '2026-12-10', amount: 500, subId: '1.1',  merchant: 'OX GLASS', account: 'macu_checking', type: 'income' }
  ];

  var pares = E.crossAccountPairs(st, '2026-12');
  ok(pares.length === 1, 'encuentra la pareja y solo la pareja', { got: pares.length });
  ok(pares[0].entrada.id === 'e' && pares[0].salida.id === 's', 'sabe cuál entró y cuál salió');
  ok(pares[0].dias === 1, 'y a cuántos días de distancia', { got: pares[0].dias });

  /* Lo que importa: mientras esté como ingreso, infla lo que crees que ganaste. */
  var sucio = E.ingresoLimpio(st, '2026-12');
  near(sucio, 1000, 0.01, 'contado como ingreso, el mes parece de $1,000');
  st.transactions[1].subId = '1.10';
  near(E.ingresoLimpio(st, '2026-12'), 500, 0.01, 'marcado como traspaso, el ingreso real es $500');

  /* Y el aviso tiene que traer los ids, porque sin ellos el botón no puede arreglar nada. */
  st.transactions[1].subId = '1.5';
  var av = E.alerts(st, '2026-12').filter(function (a) { return a.traspasos; })[0];
  ok(!!av, 'el mes avisa');
  ok(av.traspasos.length === 1 && av.traspasos[0] === 'e', 'y dice exactamente cuál arreglar', { got: av.traspasos });
  ok(/Débito Jose/.test(av.text) && /Ahorro/.test(av.text), 'nombrando las dos cuentas', { got: av.text });

  /* Dos cosas distintas del mismo monto en la misma cuenta no son traspaso. */
  var st2 = S.emptyState();
  st2.transactions = [
    { id: 'x', date: '2026-12-03', amount: 40, subId: '3.2', merchant: 'WALMART', account: 'macu_checking', type: 'expense' },
    { id: 'y', date: '2026-12-03', amount: 40, subId: '1.5', merchant: 'REEMBOLSO', account: 'macu_checking', type: 'income' }
  ];
  ok(E.crossAccountPairs(st2, '2026-12').length === 0, 'dentro de la misma cuenta no inventa traspasos');
})();

group('Antes de guardar: ¿no lo tenías ya?');
(function () {
  var st = S.emptyState();
  st.transactions = [{ id: '1', date: '2026-12-06', amount: 142.33, subId: '3.1', merchant: 'SAMS CLUB',
                       account: 'macu_checking', imported: true, createdAt: '2026-12-07T10:00:00Z' }];

  var igual = E.possibleDuplicates(st, { date: '2026-12-06', amount: 142.33, subId: '3.1', merchant: "Sam's Club", account: 'macu_checking' });
  ok(igual.length === 1, 'mismo día, mismo monto y misma categoría: avisa');
  ok(igual[0].imported === true, 'y dice que el que ya tenías vino del estado de cuenta');
  ok(igual[0].mismoComercio === true, 'aunque el banco lo escribiera distinto');

  ok(E.possibleDuplicates(st, { id: '1', date: '2026-12-06', amount: 142.33, subId: '3.1', merchant: 'SAMS CLUB' }).length === 0,
     'pero un movimiento no es duplicado de sí mismo al corregirlo');
  ok(E.possibleDuplicates(st, { date: '2026-12-06', amount: 142.33, subId: '4.1', merchant: 'SAMS CLUB' }).length === 0,
     'ni lo es si la categoría es otra');
  ok(E.possibleDuplicates(st, { date: '2026-12-07', amount: 142.33, subId: '3.1', merchant: 'SAMS CLUB' }).length === 0,
     'ni si el día es otro');

  /* Lo último capturado va por cuándo lo guardaste, no por la fecha del movimiento:
     si guardaste con la fecha equivocada, en la lista del mes no aparece. */
  st.transactions.push({ id: '2', date: '2025-01-01', amount: 9, subId: '3.4', merchant: 'ERROR DE FECHA',
                         account: 'macu_checking', createdAt: '2026-12-28T10:00:00Z' });
  ok(E.lastEntered(st, 5)[0].id === '2', 'el último capturado sale primero aunque su fecha sea vieja');
})();

group('Que te devuelvan lo que adelantaste no es ganar dinero');
(function () {
  /* Adelantas un gasto con tu tarjeta y te lo reembolsan. Si eso entra como
     ingreso, parece que ganaste más de lo que ganaste, y sobre el ingreso se
     calcula el diezmo, el margen y todo lo demás.
     Lo correcto: va en LA MISMA categoría del gasto, en negativo. */
  var st = S.emptyState();
  st.transactions = [
    { id: 'g', date: '2026-12-02', amount: 200, subId: '5.1', merchant: 'SAMS CLUB', account: 'macu_visa', type: 'expense' },
    { id: 'd', date: '2026-12-04', amount: -130, subId: '5.1', merchant: 'Reembolso', account: 'macu_visa', type: 'expense' }
  ];
  near(E.rollup(st, '2026-12').variable.real, 70, 0.01, 'el gasto queda en lo que de verdad te costó');
  near(E.rollup(st, '2026-12').income.real, 0, 0.01, 'y el ingreso del mes no se mueve ni un peso');
  near(E.ingresoLimpio(st, '2026-12'), 0, 0.01, 'así que tampoco sube el diezmo');

  /* Guardar en negativo tiene que sobrevivir al guardado y a la nube. */
  var dev = S.normalizeTx({ id: 'd', date: '2026-12-04', amount: -130, subId: '5.1', merchant: 'x', account: 'macu_visa' });
  near(dev.amount, -130, 0.01, 'el negativo se guarda tal cual');

  /* Pero un "ingreso negativo" no significa nada: ahí sí se endereza. */
  var raro = S.normalizeTx({ id: 'r', date: '2026-12-04', amount: -50, subId: '1.1', merchant: 'x', account: 'macu_checking' });
  near(raro.amount, 50, 0.01, 'en una categoría de ingreso el negativo no aplica');
})();

group('El ingreso del mes se lee de arriba abajo, por fecha');
(function () {
  var st = S.emptyState();
  st.transactions = [
    { id: '1', date: '2026-12-03', amount: 755.26, subId: '1.1', merchant: 'A', account: 'macu_checking', type: 'income' },
    { id: '2', date: '2026-12-17', amount: 936.00, subId: '1.1', merchant: 'B', account: 'macu_checking', type: 'income' },
    { id: '3', date: '2026-12-24', amount: 885.06, subId: '1.1', merchant: 'C', account: 'macu_checking', type: 'income' },
    { id: '4', date: '2026-12-10', amount: 748.92, subId: '1.1', merchant: 'D', account: 'macu_checking', type: 'income' }
  ];
  /* Ordenado por monto, los cheques de la misma quincena quedaban mezclados y
     no se podía seguir el hilo de lo que fue entrando. */
  var fechas = E.audit(st, '2026-12').income.rows.map(function (r) { return r.date; });
  ok(fechas.join(',') === '2026-12-24,2026-12-17,2026-12-10,2026-12-03',
     'lo último arriba y lo primero abajo', { got: fechas });

  /* Dos el mismo día: primero el más grande, para que no bailen al repintar. */
  st.transactions.push({ id: '5', date: '2026-12-24', amount: 2000, subId: '1.1', merchant: 'E', account: 'macu_checking', type: 'income' });
  var r0 = E.audit(st, '2026-12').income.rows[0];
  ok(r0.amount === 2000, 'y si cayeron el mismo día, primero el mayor', { got: r0.amount });
})();

group('Deudas que no existen');
(function () {
  var st = S.emptyState();
  var antes = E.debtsActivas(st).length;
  ok(antes === CFG.DEBTS.length, 'de entrada cuentan todas');

  /* El catálogo trae tarjetas vistas en los estados de cuenta que resultaron
     no ser deudas. Mientras la app las dé por vivas reserva su mínimo cada
     mes y deja la proyección en "optimista" para siempre. */
  st.debtOverrides = { apple_card: { noLaTengo: true }, cfna: { noLaTengo: true } };
  ok(E.debtDescartada(st, 'apple_card'), 'la que él descarta queda descartada');
  ok(!E.debtDescartada(st, 'visa_macu'), 'y las demás siguen igual');
  ok(E.debtsActivas(st).length === antes - 2, 'salen de la lista', { quedan: E.debtsActivas(st).length });
  ok(!E.isDebtActive(st, 'apple_card', '2026-12'), 'y dejan de estar activas aunque no tengan saldo');

  /* Lo que de verdad importa: su mínimo deja de apartarse del mes. */
  var limpio = S.emptyState();
  var conTodas = E.cashflow(limpio, '2026-12').plan.debtMin;
  var sinEsas = E.cashflow(st, '2026-12').plan.debtMin;
  ok(sinEsas < conTodas, 'su mínimo deja de apartarse cada mes', { antes: conTodas, ahora: sinEsas });

  /* Y el aviso de "faltan saldos" deja de nombrarlas. */
  var av = E.alerts(st, '2026-12').filter(function (a) { return /saldo/i.test(a.title || ''); });
  ok(!av.some(function (a) { return /Apple Card ·|Credit First/.test(a.text || ''); }),
     'el aviso de saldos ya no las nombra', { avisos: av.map(function (a) { return a.title; }) });
})();

group('De dónde sacar: tu mejor mes, no un tope inventado');
(function () {
  var st = S.emptyState();
  function gasto(mes, monto, sub) {
    st.transactions.push({ id: mes + sub, date: '2026-' + mes + '-10', amount: monto, subId: sub,
                           merchant: 'X', account: 'macu_checking', type: 'expense' });
  }
  /* Súper: siempre muy por encima del tope, pero con un mes claramente mejor. */
  [['07', 600], ['08', 560], ['09', 640], ['10', 520], ['11', 610]].forEach(function (m) { gasto(m[0], m[1], '3.1'); });
  /* Café: siempre por debajo de su tope. */
  [['07', 18], ['08', 22], ['09', 15], ['10', 20], ['11', 19]].forEach(function (m) { gasto(m[0], m[1], '4.4'); });

  var r = E.recortes(st, '2026-12', 6);
  var sup = r.rows.filter(function (x) { return x.id === '3.1'; })[0];
  var caf = r.rows.filter(function (x) { return x.id === '4.4'; })[0];

  /* El número que se promete tiene que ser uno que YA hizo. */
  ok(sup.mejor === 520, 'el mejor mes es un mes real suyo', { got: sup.mejor });
  ok(sup.mejorMes === '2026-10', 'y se dice cuál fue, para que pueda comprobarlo');
  near(sup.ahorro, sup.avgMes - 520, 0.01, 'lo alcanzable es promedio menos mejor mes');
  ok(sup.ahorro < sup.avgMes - sup.capMes, 'y es MENOS que lo que prometía el tope: eso era un deseo',
     { alcanzable: sup.ahorro, prometido: E.r2(sup.avgMes - sup.capMes) });

  /* Un tope que ni en su mejor mes se cumple no avisa de nada: hay que decirlo. */
  ok(sup.veredicto === 'irreal', 'un tope inalcanzable se marca como tal');
  ok(/Sube el tope/.test(sup.sugerencia), 'y se propone subirlo', { got: sup.sugerencia });

  /* Y al revés: un tope que nunca usas aparta dinero que ya está libre. */
  ok(caf.veredicto === 'sobra', 'un tope de sobra también se marca');
  near(caf.sobra, caf.capMes - caf.avgMes, 0.01, 'lo que sobra es tope menos lo que gastas');
  ok(/Baja el tope/.test(caf.sugerencia), 'y se propone bajarlo y mandar la diferencia a deuda');

  /* Un mes sin capturar no es un mes sin gastar: promediar contra él miente. */
  var solo = S.emptyState();
  solo.transactions = [{ id: 'a', date: '2026-11-10', amount: 600, subId: '3.1', merchant: 'X',
                         account: 'macu_checking', type: 'expense' }];
  var r2b = E.recortes(solo, '2026-12', 6);
  var s2 = r2b.rows.filter(function (x) { return x.id === '3.1'; })[0];
  near(s2.avgMes, 600, 0.01, 'con un solo mes capturado, el promedio es ese mes', { got: s2.avgMes });
  ok(s2.mejor === null, 'y sin con qué comparar no se inventa un mejor mes');
  ok(s2.ahorro === 0, 'ni se promete un ahorro');
})();

group('Cómo te fue este mes: las cuatro cifras y si cubriste la tarjeta');
(function () {
  var st = S.emptyState();
  function t(fecha, monto, sub, cuenta, tipo) {
    st.transactions.push({ id: fecha + sub + monto, date: fecha, amount: monto, subId: sub,
                           merchant: 'X', account: cuenta || 'macu_checking', type: tipo || 'expense' });
  }
  t('2026-12-03', 1800, '1.1', null, 'income');
  t('2026-12-17', 1800, '1.1', null, 'income');
  t('2026-12-05', 1215, '2.1');
  t('2026-12-06', 300, '3.1', 'macu_visa');
  t('2026-12-08', 200, '4.1', 'macu_visa');
  t('2026-12-20', 150, '10.1', null, 'debt');
  t('2026-12-22', 100, '11.1', null, 'saving');

  var r = E.resumenMes(st, '2026-12');
  near(r.entro, 3600, 0.01, 'entró');
  near(r.vivir, 1715, 0.01, 'viviste con');
  near(r.deuda, 150, 0.01, 'pagaste a deudas');
  near(r.ahorro, 100, 0.01, 'ahorraste');

  /* Pagar una deuda NO es perder dinero: sale de la cuenta y la deuda baja lo
     mismo. Lo que dice si ganaste o perdiste es entró menos vivir. */
  /* La columna tiene que cuadrar sola: todo lo que entró menos todo lo que
     salió. Partirla en dos bloques que no suman entre sí obligaba a explicar
     el desfase en un párrafo, y un resumen que necesita un párrafo no cuadra. */
  near(r.salio, 1965, 0.01, 'salió: vivir + deuda + ahorro');
  near(r.queda, 1635, 0.01, 'y la diferencia es lo que entró menos lo que salió');
  ok(Math.abs(r.entro - r.salio - r.queda) < 0.01, 'la columna cuadra sola');

  /* Lo que él preguntó: ¿las cubrí todas? Pagar el mínimo puntual no basta. */
  var visa = r.tarjetas.filter(function (x) { return x.id === 'visa_macu'; })[0];
  near(visa.cargado, 500, 0.01, 'lo que cargaste en la tarjeta');
  near(visa.pagado, 150, 0.01, 'contra lo que le pagaste');
  ok(!visa.cubierta, 'y dice que NO la cubriste');
  near(visa.movimiento, 350, 0.01, 'tu deuda subió esa diferencia');
  ok(!r.todasCubiertas && r.subio === 350, 'el total del mes lo dice igual', { subio: r.subio });

  /* El caso que le salió a él: mandó a deuda MÁS de lo que le sobró. Eso no
     es deuda nueva, es su colchón pagando deuda, y la app no puede enseñarlo
     en rojo como si hubiera ido mal. */
  var col = S.emptyState();
  col.transactions = [
    { id: 'a', date: '2026-12-03', amount: 4000, subId: '1.1', merchant: 'X', account: 'macu_checking', type: 'income' },
    { id: 'b', date: '2026-12-05', amount: 2500, subId: '2.1', merchant: 'X', account: 'macu_checking', type: 'expense' },
    { id: 'c', date: '2026-12-20', amount: 2000, subId: '10.1', merchant: 'X', account: 'macu_checking', type: 'debt' },
    { id: 'd', date: '2026-12-22', amount: 300, subId: '11.1', merchant: 'X', account: 'macu_checking', type: 'saving' }
  ];
  var c = E.resumenMes(col, '2026-12');
  near(c.salio, 4800, 0.01, 'salió más de lo que entró');
  near(c.deAhorros, 800, 0.01, 'y la diferencia salió del dinero que ya tenía guardado');
  ok(c.sobrante === 0, 'no le sobró nada en la cuenta');
  ok(Math.abs(c.entro - c.salio - c.queda) < 0.01, 'y aun así la columna cuadra');

  /* La pregunta de fondo: ¿da el sueldo en un mes sin cheque extra? */
  ok(c.normal.cheques === 4, 'el mes normal es el de 4 cheques, no el de 5');
  near(c.normal.ingreso, 4 * c.normal.cheque, 0.01, 'su ingreso normal son 4 cheques promedio');
  ok(c.normal.queda === E.r2(c.normal.ingreso - c.normal.vivir - c.normal.minimos),
     'y lo que queda es ese ingreso menos vivir menos los mínimos', { queda: c.normal.queda });

  /* Un mes de verdad malo: hay que decir DÓNDE se fue de más. */
  var mal = S.emptyState();
  mal.transactions = [
    { id: 'a', date: '2026-12-03', amount: 1500, subId: '1.1', merchant: 'X', account: 'macu_checking', type: 'income' },
    { id: 'b', date: '2026-12-05', amount: 1215, subId: '2.1', merchant: 'X', account: 'macu_checking', type: 'expense' },
    { id: 'c', date: '2026-12-06', amount: 900, subId: '3.1', merchant: 'X', account: 'macu_visa', type: 'expense' },
    { id: 'd', date: '2026-12-08', amount: 400, subId: '4.1', merchant: 'X', account: 'macu_visa', type: 'expense' }
  ];
  var m = E.resumenMes(mal, '2026-12');
  ok(m.sobro < 0, 'aquí sí gastó más de lo que entró');
  ok(m.excedidas.length >= 2, 'y dice qué categorías se pasaron', { got: m.excedidas.map(function (x) { return x.id; }) });
  ok(m.excedidas[0].id === '3.1', 'la peor primero', { got: m.excedidas[0] });
  near(m.excedidas[0].over, 625, 0.01, 'con cuánto se pasó');
  ok(m.totalExceso > 0, 'y el total de lo que se fue de más');
  ok(m.subio > 0, 'y la deuda subió, porque lo que no alcanzó quedó cargado', { subio: m.subio });

  /* Y cuando sí se cubre, también se dice. */
  t('2026-12-28', 600, '10.1', null, 'debt');
  var r2c = E.resumenMes(st, '2026-12');
  ok(r2c.todasCubiertas, 'pagando más de lo cargado, cubiertas');
  near(r2c.bajo, 250, 0.01, 'y la deuda baja esa diferencia', { got: r2c.bajo });
})();

group('"Subió este mes" solo si de verdad se midió el mes pasado');
(function () {
  var st = S.emptyState();
  /* Captura saldo SOLO de este mes. El mes pasado no tiene medición, así que
     debtBalanceAt cae al saldo de arranque del plan — que puede ser de hace
     medio año. Restarle eso y anunciar "subió un dineral este mes" inventa un
     salto que nunca pasó, justo en un mes en que pagó de más. */
  st.debtSnapshots = [{ debtId: 'visa_macu', month: '2026-12', balance: 16000 }];
  var h = E.householdDebt(st, '2026-12');
  ok(h.change > 0, 'la diferencia existe', { change: h.change });
  ok(!h.changeIsMonth, 'pero NO se puede llamar "de este mes"');
  ok(!h.changeAllSnapshots, 'porque lo que compara no es una medición');

  /* Con los dos meses medidos para esa deuda, esa fila ya es real; pero el
     total sigue arrastrando las demás, que no se midieron. */
  st.debtSnapshots.push({ debtId: 'visa_macu', month: '2026-11', balance: 15000 });
  var h2 = E.householdDebt(st, '2026-12');
  var visa = h2.rows.filter(function (r) { return r.id === 'visa_macu'; })[0];
  ok(visa.change === 1000 && visa.previousIsSnapshot, 'la fila medida sí dice su cambio real');
  ok(!h2.changeIsMonth, 'el total no, mientras queden deudas sin medir');
})();

group('El colchón y el mes normal salen de lo que gasta, no de sus topes');
(function () {
  var st = S.emptyState();
  function t(d, a, sub) {
    st.transactions.push({ id: d + sub + a, date: d, amount: a, subId: sub, merchant: 'X',
                           account: 'macu_checking', type: 'expense' });
  }
  ['2026-10', '2026-11'].forEach(function (m) { t(m + '-05', 1200, '2.1'); t(m + '-10', 500, '3.1'); });
  [3, 10, 17, 24, 31].forEach(function (d) {
    st.transactions.push({ id: 'i' + d, date: '2026-12-' + String(d).padStart(2, '0'), amount: 900,
                           subId: '1.1', merchant: 'X', account: 'macu_checking', type: 'income' });
  });

  var v = E.vivirTipico(st, '2026-12');
  near(v.monto, 1700, 0.01, 'vivir sale del promedio de sus meses reales', { got: v.monto });
  ok(v.meses === 2 && v.real, 'y dice de cuántos meses lo sacó');

  /* La suma de los topes no es el mes de nadie: unos quedan muy por debajo de
     lo que gasta y otros muy por encima. El colchón salía más alto que lo que
     gana en un mes bueno, y así nunca se alcanza. */
  var cf = E.cashflow(st, '2026-12');
  var c = E.cashPosition(st, '2026-12');
  near(c.cushion, E.r2(1700 + cf.plan.debtMin), 0.01, 'el colchón es su gasto real más los mínimos');
  ok(c.cushion < E.r2(cf.plan.operatingMax + cf.plan.debtMin), 'y queda por debajo de la suma de los topes');

  /* La pregunta que no estaba en ningún lado: ¿da el sueldo en un mes sin
     cheque extra? Diciembre trae 5 cheques y eso tapa el hueco. */
  var n = E.mesNormal(st, '2026-12');
  ok(n.cheques === 4, 'el mes normal es el de 4 cheques', { got: n.cheques });
  near(n.cheque, 900, 0.01, 'con su cheque promedio');
  near(n.ingreso, 3600, 0.01, 'eso es lo que entra en un mes normal');
  near(n.queda, E.r2(3600 - 1700 - n.minimos), 0.01, 'menos vivir y menos los mínimos');
  ok(n.ingreso < E.resumenMes(st, '2026-12').entro, 'y es menos que este mes de 5 cheques');
})();

group('Un mes con datos basura no puede mandar en la cuenta');
(function () {
  var st = S.emptyState();
  function mes(m, superM) {
    [3, 10, 17, 24].forEach(function (d) {
      st.transactions.push({ id: m + 'i' + d, date: m + '-' + String(d).padStart(2, '0'), amount: 870,
                             subId: '1.1', merchant: 'X', account: 'macu_checking', type: 'income' });
    });
    st.transactions.push({ id: m + 'r', date: m + '-05', amount: 1215, subId: '2.1', merchant: 'X', account: 'macu_checking', type: 'expense' });
    st.transactions.push({ id: m + 's', date: m + '-10', amount: superM, subId: '3.1', merchant: 'X', account: 'macu_checking', type: 'expense' });
  }
  ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11'].forEach(function (m) { mes(m, 900); });

  var limpio = E.vivirTipico(st, '2026-12');
  near(limpio.monto, 2115, 0.01, 'con datos sanos, el mes típico es el mes típico');
  ok(!limpio.dudoso && !limpio.raros.length, 'y no hay nada que señalar');

  /* Un estado de cuenta donde el saldo corriente se leyó como monto. Con
     PROMEDIO, ese único mes se llevaba la cuenta entera y la app anunciaba
     "vives con $13,196 al mes", que no se parece a ningún mes suyo. */
  st.transactions.push({ id: 'basura', date: '2026-06-10', amount: 62000, subId: '3.1',
                         merchant: 'X', account: 'macu_checking', type: 'expense' });
  var sucio = E.vivirTipico(st, '2026-12');
  near(sucio.monto, 2115, 0.01, 'la mediana no se mueve por un mes malo', { got: sucio.monto });
  ok(sucio.raros.length === 1 && sucio.raros[0].month === '2026-06', 'y señala cuál es el mes malo');
  ok(sucio.detalle.length === 6, 'pero enseña los 6 meses para que él lo compruebe');
  ok(!sucio.dudoso, 'con un solo mes malo la cuenta sigue siendo de fiar');

  /* Si el import ensució MUCHOS meses, la mediana también queda sucia. Ahí no
     vale corregir: hay que callarse el número en vez de soltar una sentencia
     falsa ("te faltan $11,352 cada mes") sobre datos que no son suyos. */
  var todo = S.emptyState();
  ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11'].forEach(function (m) {
    [3, 10, 17, 24].forEach(function (d) {
      todo.transactions.push({ id: m + 'i' + d, date: m + '-' + String(d).padStart(2, '0'), amount: 870,
                               subId: '1.1', merchant: 'X', account: 'macu_checking', type: 'income' });
    });
    todo.transactions.push({ id: m + 's', date: m + '-10', amount: 12000, subId: '3.1',
                             merchant: 'X', account: 'macu_checking', type: 'expense' });
  });
  var v = E.vivirTipico(todo, '2026-12');
  ok(v.dudoso, 'nadie vive gastando 3 veces lo que ingresa, mes tras mes: eso es un dato malo');
  ok(v.ingresoTipico > 0, 'y se compara contra su ingreso real, no contra una cifra inventada');
  ok(!v.raros.length, 'aquí no hay un mes raro que señalar: están todos igual de mal');
  ok(E.cashPosition(todo, '2026-12').cushionDudoso, 'el colchón tampoco se puede calcular con eso');

  /* El caso que de verdad se le escapó: el mismo error de import que infla una
     compra infla también un depósito, así que el gasto y el ingreso suben a la
     vez y compararlos entre sí no detecta nada. Hace falta un ancla que no
     venga del import, y la hay: los topes que él puso a mano. */
  var ambos = S.emptyState();
  ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11'].forEach(function (m) {
    [3, 10, 17, 24].forEach(function (d) {
      ambos.transactions.push({ id: m + 'i' + d, date: m + '-' + String(d).padStart(2, '0'), amount: 1800,
                                subId: '1.1', merchant: 'X', account: 'macu_checking', type: 'income' });
    });
    ambos.transactions.push({ id: m + 'r', date: m + '-05', amount: 1215, subId: '2.1', merchant: 'X', account: 'macu_checking', type: 'expense' });
    ambos.transactions.push({ id: m + 's', date: m + '-10', amount: 8027, subId: '3.1', merchant: 'X', account: 'macu_checking', type: 'expense' });
  });
  var a = E.vivirTipico(ambos, '2026-12');
  ok(a.monto < a.ingresoTipico * 1.5, 'contra el ingreso sucio la cuenta parece sana: por eso no bastaba');
  ok(a.dudoso && a.motivo === 'tope', 'pero contra sus propios topes salta: gasta más del doble de TODO su plan');
  ok(a.topePlan > 0 && a.monto > a.topePlan * 2, 'y esa es la señal', { vivir: a.monto, tope: a.topePlan });

  /* Y el desglose, que es lo que permite encontrar el movimiento culpable
     sin ir a ciegas mes por mes. */
  var oct = a.detalle.filter(function (x) { return x.month === '2026-10'; })[0];
  ok(oct.top && oct.top.length >= 2, 'cada mes dice en qué categorías se fue');
  ok(oct.top[0].total >= oct.top[1].total, 'la mayor primero');
  ok(oct.top[0].id === '3.1', 'y señala la categoría que infla el mes', { got: oct.top[0] });
})();

group('El cajón de sastre: lo que no se clasificó cuenta como si lo gastaras');
(function () {
  var st = S.emptyState();
  /* Lo que el import no supo clasificar cae en 9.1 y desde ahí suma como
     gasto de vivir. Si ahí dentro hay pagos de tarjeta y traspasos entre sus
     propias cuentas, el mes entero miente, y con él el colchón y el plan. */
  ['2026-09', '2026-10', '2026-11'].forEach(function (m) {
    st.transactions.push({ id: m + 'a', date: m + '-10', amount: 2200, subId: '9.1',
                           merchant: 'MACU VISA PYMT', account: 'macu_checking', type: 'expense' });
    st.transactions.push({ id: m + 'b', date: m + '-14', amount: 800, subId: '9.1',
                           merchant: 'TRANSFER TO SAVINGS 4455', account: 'macu_checking', type: 'expense' });
    st.transactions.push({ id: m + 'c', date: m + '-05', amount: 1215, subId: '2.1',
                           merchant: 'Renta', account: 'macu_checking', type: 'expense' });
  });

  var c = E.sinClasificar(st, 12, '2026-12');
  ok(c.count === 6 && c.comercios === 2, 'agrupa por comercio, no por movimiento', { count: c.count, com: c.comercios });
  near(c.total, 9000, 0.01, 'y suma lo que hay dentro');
  ok(c.rows[0].total >= c.rows[1].total, 'el que más pesa primero');
  ok(c.rows[0].meses.length === 3, 'y junta los 3 meses del mismo comercio: se arregla una vez, no tres');

  /* Esa es la parte del mes que no describe nada. */
  var pc = E.pesoCajon(st, '2026-11');
  near(pc.monto, 3000, 0.01, 'lo que cayó al cajón ese mes');
  ok(pc.parte > 50, 'más de la mitad de lo que la app llama "vivir" no es vivir', { parte: pc.parte });

  /* Y por eso el mes típico sale inflado: el cajón es el culpable. */
  var antes = E.vivirTipico(st, '2026-12').monto;
  st.transactions.forEach(function (t) {
    if (t.merchant === 'MACU VISA PYMT') { t.subId = '10.1'; t.type = 'debt'; }
  });
  var despues = E.vivirTipico(st, '2026-12').monto;
  ok(despues < antes, 'sacar los pagos de tarjeta del cajón baja el gasto de vivir',
     { antes: antes, despues: despues });
  near(E.r2(antes - despues), 2200, 0.01, 'exactamente lo que eran esos pagos');
  ok(E.sinClasificar(st, 12, '2026-12').count === 3, 'y salen del cajón de todos los meses a la vez');
})();

console.log('\n' + '═'.repeat(60));
console.log(pass + ' pruebas pasadas, ' + fail + ' fallidas');
console.log('═'.repeat(60));
process.exit(fail ? 1 : 0);
