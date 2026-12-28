/* Pruebas de clasificación e importación. Correr: node tests/import.test.js */
var CFG = require('../assets/js/config.js');
var E   = require('../assets/js/engine.js');
var C   = require('../assets/js/classify.js');
var I   = require('../assets/js/import.js');
var S   = require('../assets/js/storage.js');
var UI  = require('../assets/js/ui-import.js');
var fs  = require('fs');
var path = require('path');

var pass = 0, fail = 0;
function group(n) { console.log('\n── ' + n); }
function ok(c, m, x) { if (c) { pass++; console.log('  ✓ ' + m); } else { fail++; console.log('  ✗ ' + m + (x !== undefined ? '  →  ' + JSON.stringify(x) : '')); } }
function cl(desc, sign, acct, rules) { return C.classify({ description: desc, sign: sign || 'debit' }, { fileAccount: acct || 'macu_checking', rules: rules }); }
function blank() { var s = S.emptyState(); s.merchantRules = {}; return s; }

group('Reconoce los comercios reales de los estados de cuenta');
[['SAMS CLUB #4721 WEST JORDAN UT', '3.1'],
 ['WAL-MART #1664 TAYLORSVILLE UT', '3.2'],
 ['RANCHO MARKETS 12 KEARNS UT', '3.3'],
 ['DOLLAR TREE 4821 MIDVALE', '3.4'],
 ["MCDONALD'S F8821 LEHI UT", '4.1'],
 ['CARNIVAL BUFFET SLC', '4.2'],
 ["DOMINO'S PIZZA 7742", '4.3'],
 ['PANADERIA ALICIAS WEST VALLEY', '4.4'],
 ['MAVERIK #582 TAYLORSVILLE', '5.1'],
 ['CHEVRON 00204551 MURRAY UT', '5.1'],
 ["O'REILLY AUTO PARTS 2841", '5.3'],
 ['UTAH DMV REGISTRATION FEE', '5.4'],
 ['SLC AIRPORT PARKING', '5.5'],
 ['WESTERN GYN AND OB PC', '6.1'],
 ['COPPERVIEW MEDICAL CENTER', '6.1'],
 ['INTERMOUNTAIN MYCHART PMT', '6.1'],
 ['ANTHROPIC CLAUDE.AI', '7.1'],
 ['GOOGLE *ONE STORAGE', '7.1'],
 ['CLOUDFLARE HTTPSCLOUDFL', '7.1'],
 ['AMZN Mktp US*RT4R82HP3', '8.4'],
 ['TURO INC SAN FRANCISCO CA', '9.3'],
 ['BLUEGREEN VACATIONS', '9.3'],
 ['FUXION USA LLC', '9.4'],
 ['SUMMERWOOD APARTMENTS', '2.1'],
 ['ROCKY MOUNTAIN POWER', '2.2'],
 ['ENBRIDGE GAS UTAH', '2.3'],
 ['COMCAST CABLE COMM', '2.4'],
 ['XFINITY MOBILE', '2.5'],
 ['ALLSTATE INS CO', '2.6']
].forEach(function (t) {
  var r = cl(t[0], 'debit', 'macu_visa');
  ok(r.subId === t[1], t[0].slice(0, 34) + ' → ' + t[1], r.subId);
});

group('Xfinity Mobile no se confunde con el internet de Comcast');
ok(cl('XFINITY MOBILE 855-5551212').subId === '2.5', 'XFINITY MOBILE es telefonía (2.5)');
ok(cl('COMCAST XFINITY INTERNET').subId === '2.4', 'COMCAST XFINITY es internet (2.4)');

group('La gasolina gana sobre el súper cuando el comercio vende las dos');
ok(cl('MAVERIK #582 FUEL').subId === '5.1', 'Maverik es gasolina, no conveniencia');
ok(cl('COSTCO WHSE #1082').subId === '3.1', 'Costco a secas es súper');

group('Ingresos');
ok(cl('OX GLASS LLC PAYROLL', 'credit').subId === '1.1', 'nómina OX Glass → 1.1');
ok(cl('MERIT MEDICAL SYSTEMS DIR DEP', 'credit').subId === '1.1', 'nómina anterior también → 1.1');
ok(cl('IRS TREAS 310 TAX REF', 'credit').subId === '1.2', 'reembolso federal → 1.2');
ok(cl('STATE OF UTAH TAX COMMISSION', 'credit').subId === '1.3', 'reembolso estatal → 1.3');
ok(cl('ZELLE FROM PERSONA EJEMPLO', 'credit').subId === '1.4', 'Zelle recibido → 1.4');
ok(cl('DEPOSITO DESCONOCIDO 99', 'credit').subId === '1.7', 'un depósito que no se reconoce NO se cuenta como ingreso extra: va a 1.7');
ok(cl('DEPOSITO DESCONOCIDO 99', 'credit').confidence < 0.5, 'y queda marcado para revisión');

group('Un cargo nunca cae en una categoría de ingreso');
var mal = cl('OX GLASS LLC REEMBOLSO', 'debit');
ok(mal.subId !== '1.1', 'un cargo con nombre de nómina NO se clasifica como ingreso', mal.subId);

group('Pagos a deuda: no son gasto, y salen de la cuenta correcta');
var pv = cl('ONLINE BANKING TRANSFER TO VISA PAYMENT', 'debit', 'macu_checking');
ok(pv.subId === '10.1', 'pago a la Visa desde cheques → 10.1', pv.subId);
ok(pv.type === 'debt', 'tipo = pago a deuda');
var pl = cl('LOAN PAYMENT SIGNATURE 02', 'debit', 'macu_checking');
ok(pl.subId === '10.2', 'pago del Signature Loan → 10.2', pl.subId);
var pa = cl('APPLE CARD GSBANK PAYMENT', 'debit', 'macu_checking');
ok(pa.subId === '10.4', 'pago de la Apple Card → 10.4', pa.subId);
var desde = cl('PAYMENT TO VISA', 'debit', 'macu_visa');
ok(desde.account === 'macu_checking', 'un pago a deuda nunca se carga a la tarjeta que se paga', desde.account);

group('Movimientos internos: lo que haría que todo se cuente dos veces');
var it1 = cl('PAYMENT - THANK YOU', 'credit', 'macu_visa');
ok(it1.internal === true, 'el abono "PAYMENT - THANK YOU" de la tarjeta se marca interno');
ok(it1.subId === null, 'y no se le asigna categoría');
var it2 = cl('ONLINE BANKING TRANSFER TO SAVINGS', 'debit', 'macu_checking');
ok(it2.subId === '11.1', 'un traspaso a ahorro sí cuenta como ahorro', it2.subId);

group('Devoluciones en la tarjeta');
var dev = cl('AMAZON.COM REFUND', 'credit', 'macu_visa');
ok(dev.refund === true, 'un crédito de comercio se marca como devolución');
ok(dev.internal === false, 'pero no como interno: sí afecta tu gasto');

group('Aprende de tus correcciones');
var st = blank();
C.learn(st, C.normMerchant('TIENDA LOCAL EL SOL #12 SLC UT'), '3.3');
var ap = cl('TIENDA LOCAL EL SOL #44 MURRAY UT', 'debit', 'macu_checking', st.merchantRules);
ok(ap.subId === '3.3', 'otra sucursal del mismo comercio entra sola', ap.subId);
ok(/regla tuya/.test(ap.reason), 'y dice que fue por tu regla');

group('Aprende de lo que ya capturaste a mano');
var st2 = blank();
[['2026-10-05', 'Maverik Kearns'], ['2026-11-03', 'Maverik 582'], ['2026-11-20', 'Maverik Taylorsville']]
  .forEach(function (t) { st2.transactions.push(S.normalizeTx({ date: t[0], subId: '5.1', amount: 40, merchant: t[1] })); });
var aprendidas = C.learnFromHistory(st2);
ok(aprendidas[C.normMerchant('Maverik #999 Sandy')] === '5.1', 'tres capturas iguales enseñan la regla', aprendidas);
var st3 = blank();
st3.transactions.push(S.normalizeTx({ date: '2026-10-05', subId: '5.1', amount: 40, merchant: 'Rara Vez' }));
ok(Object.keys(C.learnFromHistory(st3)).length === 0, 'una sola captura no basta para inventar una regla');

group('Normalización de comercios');
ok(C.normMerchant('SAMS CLUB #4721 WEST JORDAN UT') === C.normMerchant('SAMS CLUB #0112 SANDY UT'),
   'dos sucursales del mismo comercio normalizan igual', C.normMerchant('SAMS CLUB #4721 WEST JORDAN UT'));
ok(C.normMerchant('MCDONALDS F8821 LEHI') !== C.normMerchant('WENDYS 221 LEHI'), 'comercios distintos no se mezclan');

group('CSV del banco: formatos distintos');
var csv1 = 'Transaction Date,Description,Amount,Balance\n' +
           '12/05/2026,"SAMS CLUB #4721 WEST JORDAN UT",-132.40,1842.11\n' +
           '12/03/2026,OX GLASS LLC PAYROLL,712.50,1974.51\n' +
           '12/06/2026,"MAVERIK #582",-42.30,1799.81\n';
var p1 = I.parseCSV(csv1);
ok(p1.rows.length === 3, 'lee 3 filas del formato con Amount firmado', p1.rows.length);
ok(p1.rows[0].sign === 'debit' && p1.rows[0].amount === 132.4, 'el cargo queda positivo y marcado como cargo');
ok(p1.rows[1].sign === 'credit', 'el depósito queda como abono');

var csv2 = 'Mountain America Credit Union\nAccount: CHECKING ID 50\n\n' +
           'Posting Date;Description;Debit;Credit\n' +
           '12/05/2026;SAMS CLUB #4721;132,40;\n'.replace('132,40', '132.40') +
           '12/03/2026;OX GLASS LLC PAYROLL;;712.50\n';
var p2 = I.parseCSV(csv2);
ok(p2.rows.length === 2, 'encuentra el encabezado aunque no esté en la primera línea', p2.rows.length);
ok(p2.rows[0].sign === 'debit' && p2.rows[1].sign === 'credit', 'separa columnas Debit y Credit');

try { I.parseCSV('hola\nmundo'); ok(false, 'debe rechazar un archivo sin columnas'); }
catch (e) { ok(/fecha y monto/.test(e.message), 'rechaza un archivo sin fecha ni monto con un mensaje claro'); }

group('PDF: texto de un estado de cuenta');
var pdfTxt = [
  'MOUNTAIN AMERICA CREDIT UNION',
  'REWARDS VISA PLATINUM  XXXX0000',
  'Statement Period 11/01/2026 - 11/30/2026',
  'Previous Balance                    8,412.09',
  '  11/03  11/04  SAMS CLUB #4721 WEST JORDAN UT          132.40',
  '  11/05         MCDONALDS F8821 LEHI UT                  16.85',
  '  11/12  11/13  PAYMENT - THANK YOU                     226.00-',
  '  11/18         AMZN Mktp US*RT4R82 AMZN.COM/BILL        74.20',
  'Interest Charge Calculation',
  'New Balance                         9,040.42',
  'Minimum Payment Due                   226.00'
].join('\n');
var pp = I.parseStatementText(pdfTxt, { accountKind: 'card' });
ok(pp.rows.length === 4, 'extrae las 4 transacciones y descarta encabezados', pp.rows.map(function (r) { return r.description; }));
ok(pp.rows[0].date === '2026-11-03', 'arma la fecha con el año del periodo', pp.rows[0].date);
ok(pp.rows[2].sign === 'credit', 'el pago con signo al final se lee como abono');
ok(pp.meta.newBalance === 9040.42, 'lee el saldo nuevo del estado', pp.meta.newBalance);
ok(pp.meta.accountGuess === 'macu_visa', 'detecta que el archivo es de la Visa', pp.meta.accountGuess);
ok(I.detectDebt(pdfTxt) === 'visa_macu', 'y a qué deuda corresponde');

group('Estado que cruza el año');
var dic = ['Statement Period 12/15/2025 - 01/14/2026',
           '  12/20  12/21  WAL-MART #1664                      88.10',
           '  01/05  01/06  MAVERIK #582                        40.00'].join('\n');
var pd = I.parseStatementText(dic, { accountKind: 'card' });
ok(pd.rows[0].date === '2025-12-20', 'diciembre se queda en 2025', pd.rows[0].date);
ok(pd.rows[1].date === '2026-01-05', 'y enero pasa a 2026', pd.rows[1].date);

group('Lote de revisión: duplicados, internos y confianza');
var st4 = blank();
st4.transactions.push(S.normalizeTx({ date: '2026-11-03', subId: '3.1', amount: 132.40, merchant: "SAMS CLUB #4721 WEST JORDAN UT", account: 'macu_visa' }));
var batch = I.buildBatch(st4, pp, { fileAccount: 'macu_visa' });
var porDesc = {};
batch.items.forEach(function (x) { porDesc[x.description.slice(0, 10)] = x; });
ok(porDesc['SAMS CLUB '].duplicate === true, 'detecta que Sam\'s ya estaba capturado');
ok(porDesc['SAMS CLUB '].include === false, 'y no lo vuelve a importar');
ok(porDesc['PAYMENT - '].internal === true, 'marca el pago de la tarjeta como interno');
ok(porDesc['PAYMENT - '].include === false, 'y lo deja fuera');
ok(porDesc['MCDONALDS '].subId === '4.1' && porDesc['MCDONALDS '].include === true, 'McDonald\'s entra clasificado solo');
ok(batch.stats.duplicate === 1 && batch.stats.internal === 1, 'las cuentas del resumen cuadran', batch.stats);
ok(batch.stats.auto === 2, 'dos movimientos entran automáticos', batch.stats.auto);

group('Confirmar el lote');
var antes = st4.transactions.length;
var res = I.commit(st4, batch, {});
ok(res.added === 2, 'solo entran los marcados', res);
ok(st4.transactions.length === antes + 2, 'y se suman al estado');
var nuevo = st4.transactions[st4.transactions.length - 1];
ok(nuevo.account === 'macu_visa', 'conservan la cuenta del archivo', nuevo.account);
ok(nuevo.imported === true && nuevo.needsReview === false, 'quedan marcados como importados y ya clasificados');

group('Importar dos veces el mismo archivo no duplica nada');
var batch2 = I.buildBatch(st4, pp, { fileAccount: 'macu_visa' });
ok(batch2.items.every(function (x) { return !x.include; }), 'la segunda vez no se incluye ninguno');
ok(batch2.stats.duplicate === 3, 'los 3 movimientos ya capturados se marcan duplicados', batch2.stats.duplicate);

group('Una corrección tuya se guarda como regla');
var st5 = blank();
var b5 = I.buildBatch(st5, I.parseStatementText('  11/05  TIENDA RARA DEL BARRIO            25.00', { year: 2026 }), { fileAccount: 'macu_checking' });
ok(b5.items[0].subId === null, 'no sabe qué es');
b5.items[0].subId = '3.3'; b5.items[0].corrected = true; b5.items[0].include = true;
I.commit(st5, b5, {});
ok(st5.merchantRules[b5.items[0].merchantKey] === '3.3', 'al confirmar, aprende la regla', st5.merchantRules);


group('La cuenta del archivo sale del encabezado, no de los movimientos');
var chk = 'Mountain America Credit Union\nAccount: CHECKING ID 50\n\n' +
          'Posting Date,Description,Amount,Balance\n' +
          '01/03/2025,OX GLASS LLC PAYROLL,712.50,1974.51\n' +
          '02/15/2025,APPLE CARD GSBANK PAYMENT,-173.00,5250.99\n';
ok(I.detectAccount(chk) === 'macu_checking', 'un pago a la Apple Card NO convierte el archivo en estado de Apple Card', I.detectAccount(chk));
ok(I.detectDebt(chk) === null, 'y tampoco lo vuelve el estado de una deuda', I.detectDebt(chk));
var visaHdr = 'MOUNTAIN AMERICA\nREWARDS VISA PLATINUM XXXX0000\n  11/03  SAMS CLUB  12.00\n';
ok(I.detectAccount(visaHdr) === 'macu_visa', 'el encabezado de la Visa sí se reconoce');

group('Un depósito en cheques es ingreso, no devolución');
var bchk = I.buildBatch(blank(), I.parseCSV(chk), { fileAccount: 'macu_checking' });
ok(bchk.items[0].subId === '1.1' && !bchk.items[0].refund, 'la nómina entra como ingreso', bchk.items[0]);
ok(bchk.items[0].account === 'macu_checking', 'y en la cuenta de cheques', bchk.items[0].account);
ok(cl('OX GLASS LLC PAYROLL', 'credit', 'macu_visa').refund === false,
   'ni siquiera en el estado de una tarjeta un ingreso se marca devolución');


/* ==================================================================
   Formato real de Mountain America. Los textos de tests/fixtures/ son
   inventados, pero copian renglón por renglón la forma de un estado
   de cuenta de MACU: varias cuentas en un mismo PDF, el comercio en
   las líneas de abajo y el signo pegado al monto.
   ================================================================== */
var fs = require('fs');
function fixture(n) { return fs.readFileSync(__dirname + '/fixtures/' + n + '.txt', 'utf8'); }
var CHQ = I.parseStatementText(fixture('macu-cheques'));
var VISA = I.parseStatementText(fixture('macu-visa'));
function fila(p, re) { return p.rows.filter(function (r) { return re.test(r.description); })[0]; }

group('Un PDF de MACU no es una cuenta: son varias');
ok(CHQ.source === 'macu', 'reconoce el formato de MACU', CHQ.source);
ok(Object.keys(CHQ.meta.sections).length === 4, 'encuentra las 4 secciones del estado', CHQ.meta.sections);
ok(fila(CHQ, /SUN COAST/).account === 'macu_checking', 'lo de la cuenta de cheques queda en cheques');
ok(fila(CHQ, /UTAHTAXRFD/).account === 'macu_savings', 'y lo de ahorros en ahorros');

group('El comercio no está en el renglón del monto, sino debajo');
ok(/ROCKYMTN/.test(fila(CHQ, /ROCKYMTN/).description), 'pega las líneas de continuación');
ok(/GOOGLE/.test(fila(CHQ, /Debit Card/).description),
   '"Withdrawal Debit Card" solo sirve si se le pega el comercio de la línea siguiente',
   fila(CHQ, /Debit Card/).description);
ok(!/Entry Class Code/.test(fila(CHQ, /ROCKYMTN/).description), 'y tira la basura del formato');

group('El signo del monto manda');
ok(fila(CHQ, /Merit Medic/).sign === 'credit', 'un depósito entra');
ok(fila(CHQ, /SUN COAST/).sign === 'debit', 'un retiro sale');
ok(fila(VISA, /RESTAURANTE/).sign === 'debit', 'una compra con la Visa es cargo');
ok(fila(VISA, /Payment Transfer/).sign === 'credit', 'y el pago de la Visa es abono');

group('No se cuela la basura del estado');
ok(!CHQ.rows.some(function (r) { return /Previous Balance|Ending Balance|Dividend/i.test(r.description); }),
   'saldos y dividendos no son movimientos');
ok(!CHQ.rows.some(function (r) { return /Withdrawal ACH/.test(r.description); }),
   'el resumen de cargos del final no se cuenta otra vez');
ok(CHQ.rows.filter(function (r) { return r.amount === 302.36; }).length === 1,
   'CREDIT FIRST aparece una sola vez, no dos', CHQ.rows.filter(function (r) { return r.amount === 302.36; }).length);
ok(VISA.rows.length === 4, 'de la Visa salen 4 movimientos, sin la tabla de abajo', VISA.rows.length);

group('Saldos y tasas reales del estado');
ok(CHQ.meta.snapshots[0].balance === 9659.18, 'lee el saldo final del préstamo', CHQ.meta.snapshots);
ok(CHQ.meta.snapshots[0].apr === 13.49, 'y su tasa real, en vez de la supuesta');
ok(VISA.meta.snapshots[0].debtId === 'visa_macu' && VISA.meta.snapshots[0].balance === 115.99,
   'y el saldo nuevo de la Visa', VISA.meta.snapshots);

group('El pago del préstamo se cuenta una vez, no dos');
var bq = I.buildBatch(blank(), CHQ, {});
var pagos = bq.items.filter(function (x) { return x.amount === 340.82; });
ok(pagos.length === 2, 'el movimiento sale en la cuenta que pagó y en la del préstamo', pagos.length);
ok(pagos.filter(function (x) { return x.include; }).length === 1, 'pero solo entra uno');
ok(pagos.filter(function (x) { return x.include; })[0].subId === '10.2', 'y entra como pago del Signature Loan');
ok(pagos.filter(function (x) { return !x.include; })[0].internal === true, 'el reflejo del préstamo queda marcado interno');

group('Los traspasos entre tus propias cuentas no son ingreso ni gasto');
var tras = bq.items.filter(function (x) { return /Transfer S\d+ TO S\d+/.test(x.description); });
ok(tras.length === 2, 'hay dos traspasos internos en el estado', tras.length);
ok(tras.every(function (x) { return x.internal && !x.include; }), 'y ninguno se importa');

group('Lo que sí entra, entra clasificado');
var byId = {};
bq.items.forEach(function (x) { if (x.include) byId[x.subId] = (byId[x.subId] || 0) + 1; });
ok(byId['1.1'] === 1, 'la nómina');
ok(byId['2.2'] === 1, 'la luz');
ok(byId['3.2'] === 1, 'el súper');
ok(byId['7.1'] === 1, 'la suscripción que venía escondida en la línea de abajo');
ok(byId['10.2'] === 1, 'el pago del préstamo');
ok(byId['10.6'] === 1, 'el pago a Credit First');

group('Lo que no se entiende empieza desmarcado');
var braro = I.buildBatch(blank(), I.parseStatementText('  11/05  COMERCIO QUE NADIE CONOCE 7            25.00', { year: 2026 }), {});
ok(braro.items[0].subId === null && braro.items[0].include === false,
   'un comercio desconocido no se importa a ciegas', braro.items[0]);
ok(bq.items.filter(function (x) { return /SUN COAST/.test(x.description); })[0].subId === '2.6',
   'y Sun Coast ya se reconoce como el seguro de auto anterior');

group('La Visa de MACU');
var bv = I.buildBatch(blank(), VISA, {});
var m = {};
bv.items.forEach(function (x) { m[x.description.slice(0, 12)] = x; });
ok(bv.items.every(function (x) { return x.account === 'macu_visa' || /^10\./.test(x.subId); }),
   'todo se carga a la Visa, salvo el pago que sale de otra cuenta');
var pagoL01 = bv.items.filter(function (x) { return /TO L01/i.test(x.description); })[0];
ok(pagoL01 && pagoL01.internal,
   'el abono que paga la tarjeta, visto en el estado de la tarjeta, es interno: ya está en la cuenta que pagó');
/* Desde cheques ya no se pregunta: el L0001 de la membresía 6179 es la Visa, y
   el otro Signature Loan vive bajo la membresía conjunta 6041, que nunca sale
   en estos estados. */
var pagoVisa = C.classify({ description: 'Transfer S50 TO L01 0001', amount: 250, sign: 'debit' },
                          { fileAccount: 'macu_checking' });
ok(pagoVisa.subId === '10.1' && pagoVisa.confidence === 1,
   'un traspaso "TO L01" desde cheques es pago de la Visa, sin preguntar', pagoVisa);
ok(m['WM SUPERCENT'].subId === '3.2', 'WM SUPERCENTER es Walmart');
ok(m['TST*RESTAURA'].subId === '4.2', 'TST* es un restaurante cobrando por Toast');
ok(m['UNIVSTORE - '].subId === '12.2', 'la librería universitaria entra en UNIVERSIDAD');
ok(m['UNIVSTORE - '].confidence < 1,   'pero se marca para que tú digas si fue colegiatura o libros');

group('Un monto mal leído es dinero inventado');
(function () {
  /* El caso real: en una sección de Visa cayó un renglón de cuenta corriente.
     El patrón de la tarjeta se queda con el ÚLTIMO número del renglón, que
     ahí era el saldo, y el monto de verdad quedó pegado al nombre:
       "Deposit ACH Empresa Ejemplo Payroll Nombre - 100.00"  →  $450.00
     Un depósito de $100 entró como $450: ingreso que nunca existió. */
  var base = fs.readFileSync(path.join(__dirname, 'fixtures', 'macu-visa.txt'), 'utf8');
  var mala = '02/19 Deposit ACH Empresa Ejemplo LLC Payroll Nombre De Prueba - 100.00 ................................ 450.00\n';
  var corte = base.indexOf('02/05 Payment Transfer');
  var texto = base.slice(0, corte) + mala + base.slice(corte);

  var r = I.parseMACU(texto, {});
  var fila = r.rows.filter(function (x) { return /Empresa Ejemplo/.test(x.description); })[0];
  ok(!!fila, 'el renglón se lee');
  ok(Math.abs(fila.amount - 100.00) < 0.01, 'el monto es el de la columna de monto, no el saldo', { got: fila.amount });
  ok(Math.abs(fila.montoDescartado - 450.00) < 0.01, 'y dice cuál descartó', { got: fila.montoDescartado });
  ok(!/761\.41/.test(fila.description), 'el número sale del nombre del comercio', { got: fila.description });
  ok(/Empresa Ejemplo/.test(fila.description), 'pero el nombre se conserva', { got: fila.description });
  ok(/450\.00/.test(fila.avisoMonto || ''), 'el aviso nombra las dos cifras', { got: fila.avisoMonto });

  /* Y nunca puede entrar como seguro: el número hay que mirarlo. */
  var lote = I.buildBatch(S.emptyState(), r, { fileAccount: 'macu_visa' });
  var it = lote.items.filter(function (x) { return /Empresa Ejemplo/.test(x.description || ''); })[0];
  ok(!!it, 'llega a la pantalla de revisión');
  ok(it.confidence <= 0.35, 'con confianza baja, aunque la categoría esté clara', { got: it.confidence });
  ok(it.avisoMonto && /Verif/.test(it.avisoMonto), 'y con el aviso a la vista', { got: it.avisoMonto });
  ok(UI.rowState(it).txt === it.avisoMonto, 'que es lo que se lee en la columna "Qué es"');
  ok(UI.rowState(it).cls === 'crit', 'marcado en rojo, antes que cualquier otra duda');

  /* Lo normal no se toca: un renglón sano no pierde nada. */
  var sano = r.rows.filter(function (x) { return /RESTAURANTE/.test(x.description); })[0];
  ok(sano && sano.montoDescartado == null, 'un renglón normal no se toca', { got: sano && sano.description });
})();

console.log('\n' + '═'.repeat(60));
console.log(pass + ' pruebas pasadas, ' + fail + ' fallidas');
console.log('═'.repeat(60));
process.exit(fail ? 1 : 0);
