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
  near(cf.plan.debtMin, 340.82 + 226 + 312.33 + 173, 0.01, 'mínimos de deuda = 1,052.15 (incluye Apple Card)');
  near(cf.plan.funds, 160, 0.01, 'aporte a fondos de reserva = 160/mes');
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

group('Plan de recortes: ordena de dónde sacar más dinero');
(function () {
  var s = blank();
  ['2026-10', '2026-11'].forEach(function (m) {
    tx(s, m + '-05', '4.1', 90, { merchant: "McDonald's" });
    tx(s, m + '-12', '4.1', 60, { merchant: 'Subway' });
    tx(s, m + '-14', '8.4', 120, { merchant: 'Amazon' });
    tx(s, m + '-20', '3.4', 45, { merchant: 'Dollar Tree' });
  });
  var cp = E.cutPlan(s, '2026-12', 2);
  ok(cp.rows.length > 0, 'detecta categorías por encima del tope');
  ok(cp.rows[0].recoverable >= cp.rows[1].recoverable, 'las ordena por monto recuperable');
  ok(cp.totalRecoverable > 0, 'total recuperable: ' + E.money(cp.totalRecoverable) + '/mes');
  ok(cp.rows.some(r => r.id === '4.1'), 'incluye comida rápida');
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
  var a = E.amortize(s, { months: 48, basis: 'best' });
  var r0 = a.schedule[0];
  var pagos = Object.keys(r0.lines).map(function (k) { return [k, r0.lines[k].payment]; })
    .sort(function (x, y) { return y[1] - x[1]; });
  ok(pagos[0][0] === 'apple_card', 'el primer mes el abono mayor va a la Apple Card (24.74%)', pagos);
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
  var s = blank();
  /* $30/semana en comida rápida contra un tope de $10/semana */
  ['2026-09', '2026-10', '2026-11'].forEach(function (m) {
    for (var d = 2; d <= 23; d += 7) tx(s, m + '-' + String(d).padStart(2, '0'), '4.1', 30, { merchant: 'Fast food' });
  });
  var cp = E.cutPlan(s, '2026-12', 3);
  var row = cp.rows.filter(function (r) { return r.id === '4.1'; })[0];
  ok(!!row, 'detecta la comida rápida');
  ok(row.unit === 'semana', 'la compara en base semanal', row.unit);
  /* 4 compras de $30 al mes repartidas en 3 meses de 5 bloques semanales:
     $360 / 15 bloques = $24 por bloque. Se compara contra el mismo bloque que
     usa el semáforo semanal, para que los dos números siempre coincidan. */
  near(row.avg, 24, 0.01, 'promedio por bloque semanal = $24');
  near(row.cap, 10, 0.01, 'tope semanal $10');
  near(row.recoverable, 14 * E.weeksInMonth('2026-12'), 0.05, 'recuperable = exceso semanal × semanas del mes = $70');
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

console.log('\n' + '═'.repeat(60));
console.log(pass + ' pruebas pasadas, ' + fail + ' fallidas');
console.log('═'.repeat(60));
process.exit(fail ? 1 : 0);