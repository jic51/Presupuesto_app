var CFG = require('../assets/js/config.js');
var E = require('../assets/js/engine.js');
var S = require('../assets/js/storage.js');
var pass = 0, fail = 0;
function ok(c, m, x) { if (c) { pass++; console.log('  ✓ ' + m); } else { fail++; console.log('  ✗ ' + m + (x !== undefined ? ' → ' + JSON.stringify(x) : '')); } }

console.log('\n── Migración del archivo v2 (month/week manuales → fecha real)');
var v2 = { transactions: [
  { id: 1, month: 'Dic 2026', date: '2026-12-03', week: 'Semana 1', subId: '1.1', merchant: 'OX Glass', method: 'Débito MACU (Checking 50)', amount: 850, note: 'cheque 1' },
  { id: 2, month: 'Dic 2026', date: '2026-12-05', week: 'Semana 1', subId: '3.1', merchant: "Sam's", method: 'Visa Platinum MACU (6337)', amount: 68.5, note: '' },
  { id: 3, month: 'Ago 2028', week: 'Semana 3', subId: '7.4', merchant: 'Abono', method: 'Efectivo', amount: 500 }
]};
var m = S.migrate(v2);
ok(m.transactions.length === 3, 'migra los 3 movimientos');
ok(m.transactions[1].account === 'macu_visa', 'el método "Visa Platinum" se mapea a la cuenta de tarjeta');
ok(m.transactions[1].subId === '3.2', 'la vieja "3.1 Groceries Semana 1" cae en una subcategoría por comercio');
ok(m.transactions[2].subId === '10.5', 'la vieja "7.4 Abono extraordinario" se mapea a 10.5');
var col = S.migrate({ transactions: [{ month: 'Dic 2026', date: '2026-12-10', subId: '7.1', merchant: 'Pago Signature Loan', method: 'Débito MACU (Checking 50)', amount: 340.82 }] });
ok(col.transactions[0].subId === '10.2', 'el viejo id 7.1 (pago de préstamo) NO se confunde con el nuevo 7.1 (suscripciones)', col.transactions[0].subId);
var noLeg = S.migrate({ schemaVersion: 3, transactions: [{ date: '2027-01-10', subId: '7.1', amount: 21.49, merchant: 'Claude', account: 'macu_checking' }] });
ok(noLeg.transactions[0].subId === '7.1', 'un archivo v3 no se re-traduce');
ok(E.monthKey(m.transactions[2].date) === '2028-08', 'un movimiento sin fecha recupera el mes del label', m.transactions[2].date);
ok(S.getWarnings().length > 0, 'avisa que ese movimiento quedó con fecha estimada');
ok(m.schemaVersion === S.SCHEMA, 'actualiza la versión de esquema');

console.log('\n── Export / import ida y vuelta');
var st = S.emptyState();
st.transactions.push(S.normalizeTx({ date: '2027-01-05', subId: '3.2', amount: 40.5, merchant: 'Walmart; "centro", S.A.', account: 'macu_visa' }));
var back = S.importJSON(S.exportJSON(st));
ok(back.transactions.length === 1 && back.transactions[0].amount === 40.5, 'el JSON exportado se puede importar de vuelta');
var csv = S.exportCSV(st, E);
ok(csv.split('\n')[0].indexOf('Fecha') === 0, 'el CSV lleva encabezados');
ok(csv.indexOf('"Walmart; ""centro"", S.A."') > 0, 'el CSV escapa comillas y separadores', csv.split('\n')[1]);
ok(csv.indexOf('S1') > 0, 'el CSV incluye la semana derivada de la fecha');

console.log('\n── Import de CSV del banco');
var bank = 'Date,Description,Amount\n01/05/2027,"SAMS CLUB #4721",-132.40\n01/07/2027,OX GLASS LLC PAYROLL,700.60\n,,\nbasura\n';
var rows = S.importBankCSV(bank);
ok(rows.length === 2, 'lee 2 movimientos y descarta la basura', rows.length);
ok(rows[0].date === '2027-01-05' && rows[0].amount === 132.4 && rows[0].type === 'expense', 'el cargo queda como gasto');
ok(rows[1].type === 'income' && rows[1].amount === 700.6, 'el depósito queda como ingreso');
ok(rows[0].needsReview === true, 'queda marcado para clasificar');
var bank2 = 'fecha;descripcion;importe\n2027-02-01;RENTA;-1235,00';
ok(S.importBankCSV(bank2.replace(',00','.00')).length === 1, 'también lee CSV con punto y coma');
try { S.importBankCSV('a,b\n1,2'); ok(false, 'debe fallar sin columnas de fecha/monto'); }
catch (e) { ok(true, 'rechaza un CSV sin columnas de fecha/monto'); }

console.log('\n── Montos y texto');
var n = S.normalizeTx({ date: '2027-01-01', subId: '3.2', amount: -99, merchant: 'x'.repeat(300) });
ok(n.amount === 99, 'un monto negativo se guarda en positivo');
ok(n.merchant.length === 120, 'el comercio se recorta a 120 caracteres');
ok(S.normalizeTx({ subId: '3.2', amount: 10 }) === null, 'un movimiento sin fecha ni mes se descarta');
ok(S.normalizeTx({ date: '2027-01-01', subId: 'inventada', amount: 10 }) === null, 'una subcategoría inexistente se descarta');

console.log('\n' + '═'.repeat(60));
console.log(pass + ' pruebas pasadas, ' + fail + ' fallidas');
console.log('═'.repeat(60));
process.exit(fail ? 1 : 0);
