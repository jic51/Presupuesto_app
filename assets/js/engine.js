/* ============================================================================
   engine.js — Motor de cálculo. Funciones puras, sin DOM.
   Se prueba en Node (tests/engine.test.js) y corre igual en el navegador.

   Reglas que el motor garantiza:
   1. El mes y la semana SIEMPRE se derivan de la fecha. No hay campo "mes".
   2. Comprar con tarjeta sube el saldo de esa tarjeta.
   3. La proyección de deuda arranca del último saldo REAL capturado.
   4. Los pagos reales a deuda (10.1–10.5) mueven la proyección.
   5. El ingreso se proyecta contando los días de pago reales del mes.
   6. Nada se pierde: el excedente de un mes sin deuda se va al ahorro.
   7. El cuadre es explícito: si el plan no cierra, el motor lo dice.
   ============================================================================ */
(function (root) {
  'use strict';

  var CFG = root.FinConfig || (typeof require !== 'undefined' ? require('./config.js') : null);
  /* Solo para el nombre canónico del comercio: agrupar "SAMS CLUB" y
     "Sam's Club" bajo el mismo techo. Se busca en el momento de usarlo y no
     al cargar, porque en el navegador classify.js puede venir después y
     entonces esto sería null para siempre. */
  var CL = typeof require !== 'undefined' ? require('./classify.js') : null;
  function canon(desc, alias) {
    var C = CL || root.FinClassify;
    return C ? C.canonMerchant(desc, alias) : String(desc == null ? '' : desc).trim() || '(sin nombre)';
  }

  var MES_CORTO = ['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic'];
  var MES_LARGO = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];

  /* ---------- utilidades numéricas ---------- */
  function r2(n) { return Math.round((Number(n) || 0) * 100) / 100; }
  function sum(arr, f) { return r2(arr.reduce(function (s, x) { return s + (f ? f(x) : Number(x) || 0); }, 0)); }
  function clamp(n, lo, hi) { return Math.min(hi, Math.max(lo, n)); }

  /* ---------- fechas (todo en horario local, sin Date UTC traicionero) ---------- */
  function parseDate(s) {
    var p = String(s || '').split('-');
    return { y: +p[0], m: +p[1], d: +p[2] };
  }
  function monthKey(dateStr) {
    var p = parseDate(dateStr);
    if (!p.y || !p.m) return null;
    return p.y + '-' + String(p.m).padStart(2, '0');
  }
  function monthLabel(key) {
    var p = String(key).split('-');
    return MES_CORTO[+p[1] - 1] + ' ' + p[0];
  }
  function monthLabelLong(key) {
    var p = String(key).split('-');
    return MES_LARGO[+p[1] - 1] + ' de ' + p[0];
  }
  function daysInMonth(key) {
    var p = String(key).split('-');
    return new Date(+p[0], +p[1], 0).getDate();
  }
  function addMonths(key, n) {
    var p = String(key).split('-'), y = +p[0], m = +p[1] - 1 + n;
    y += Math.floor(m / 12); m = ((m % 12) + 12) % 12;
    return y + '-' + String(m + 1).padStart(2, '0');
  }
  function monthList(start, n) {
    var out = [];
    for (var i = 0; i < n; i++) out.push(addMonths(start, i));
    return out;
  }
  function monthDiff(a, b) {
    var A = String(a).split('-'), B = String(b).split('-');
    return (+B[0] - +A[0]) * 12 + (+B[1] - +A[1]);
  }
  /* Semana del mes: días 1–7 = 1, 8–14 = 2, 15–21 = 3, 22–28 = 4, 29–31 = 5.
     Fija y predecible: nunca cambia según el día de la semana. */
  function weekOfMonth(dateStr) {
    var d = parseDate(dateStr).d;
    return d ? Math.min(5, Math.ceil(d / 7)) : 1;
  }
  function weeksInMonth(key) { return Math.ceil(daysInMonth(key) / 7); }
  function weekRange(key, w) {
    var dim = daysInMonth(key), from = (w - 1) * 7 + 1, to = Math.min(dim, w * 7);
    return { from: from, to: to, days: Math.max(0, to - from + 1) };
  }
  /* Días de pago reales del mes (nómina semanal). weekday: 0=dom … 6=sáb */
  function paydaysInMonth(key, weekday) {
    var p = String(key).split('-'), y = +p[0], m = +p[1], dim = daysInMonth(key), out = [];
    for (var d = 1; d <= dim; d++) {
      if (new Date(y, m - 1, d).getDay() === weekday) out.push(d);
    }
    return out;
  }
  function todayISO() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  /* ========================================================================
     PLAN EFECTIVO
     Un tope puede venir de (1) override del mes, (2) override global del
     usuario, (3) el valor por defecto del catálogo. En ese orden.
     Las categorías semanales multiplican por las semanas reales del mes.
     ======================================================================== */
  /* Lo que de verdad se ganó en el mes: sin préstamos, sin depósitos por
     identificar y sin lo que solo te devolvieron. */
  function ingresoLimpio(state, mKey) {
    return r2(sum((state.transactions || []).filter(function (t) {
      if (monthKey(t.date) !== mKey) return false;
      var it = CFG.itemsById[t.subId];
      return it && it.catId === '1' && !it.notIncome && !it.unknown && !it.noCuentaDiezmo;
    }), function (t) { return Math.abs(Number(t.amount) || 0); }));
  }

  function effectivePlan(state, mKey, itemId) {
    var it = CFG.itemsById[itemId];
    if (!it) return { min: 0, max: 0, weekly: null, source: 'desconocido' };

    var ov = (state.planOverrides || {});
    var perMonth = (ov.months || {})[mKey] || {};
    var global = (ov.global || {});

    if (perMonth[itemId]) return decorate(perMonth[itemId], 'mes');
    if (global[itemId]) return decorate(global[itemId], 'global');
    /* Tope que es un porcentaje de lo que entró: el diezmo no se puede fijar
       en un número, porque el ingreso cambia cada semana. */
    if (it.pctIncome) {
      var base = ingresoLimpio(state, mKey);
      var v = r2(base * it.pctIncome / 100);
      return { min: v, max: v, weekly: null, source: it.pctIncome + '% de lo que entró' };
    }
    if (it.weeklyPlan) return decorate({ weeklyMin: it.weeklyPlan.min, weeklyMax: it.weeklyPlan.max }, 'catálogo');
    if (it.plan) return decorate({ min: it.plan.min, max: it.plan.max }, 'catálogo');
    return { min: 0, max: 0, weekly: null, source: 'sin tope' };

    function decorate(p, src) {
      var wk = weeksInMonth(mKey);
      if (p.weeklyMin != null || p.weeklyMax != null) {
        var wmin = Number(p.weeklyMin) || 0, wmax = Number(p.weeklyMax) || 0;
        return { min: r2(wmin * wk), max: r2(wmax * wk), weekly: { min: wmin, max: wmax }, weeks: wk, source: src };
      }
      return { min: r2(p.min), max: r2(p.max), weekly: null, source: src };
    }
  }

  /* ========================================================================
     INGRESO
     ======================================================================== */
  function checksRegistered(state, mKey) {
    return (state.transactions || []).filter(function (t) {
      return t.subId === '1.1' && monthKey(t.date) === mKey;
    });
  }
  function avgCheck(state, n) {
    n = n || 8;
    var ch = (state.transactions || [])
      .filter(function (t) { return t.subId === '1.1'; })
      .sort(function (a, b) { return a.date < b.date ? 1 : -1; })
      .slice(0, n);
    if (!ch.length) return r2(CFG.PLAN.checkSeed);
    return r2(sum(ch, function (t) { return t.amount; }) / ch.length);
  }
  function incomeProjection(state, mKey) {
    var weekday = state.settings && state.settings.paydayWeekday != null ? state.settings.paydayWeekday : 4; // jueves
    var pays = paydaysInMonth(mKey, weekday);
    var got = checksRegistered(state, mKey);
    var avg = avgCheck(state);
    var received = sum(got, function (t) { return t.amount; });
    var pending = Math.max(0, pays.length - got.length);
    var otherReal = sum((state.transactions || []).filter(function (t) {
      return monthKey(t.date) === mKey && t.type === 'income' && t.subId !== '1.1';
    }), function (t) { return t.amount; });

    return {
      paydays: pays, expectedChecks: pays.length, receivedChecks: got.length,
      pendingChecks: pending, avgCheck: avg,
      received: received, otherReal: otherReal,
      projected: r2(received + pending * avg + otherReal),
      realTotal: r2(received + otherReal),
      isFiveCheckMonth: pays.length === 5
    };
  }

  /* ========================================================================
     TARJETAS: una compra con tarjeta sube la deuda
     ======================================================================== */
  function cardActivity(state, mKey) {
    var out = {};
    CFG.DEBTS.forEach(function (d) { if (d.kind === 'card') out[d.id] = { purchases: 0, payments: 0, count: 0 }; });
    (state.transactions || []).forEach(function (t) {
      if (monthKey(t.date) !== mKey) return;
      var acc = CFG.accountById[t.account];
      if (t.type === 'expense' && acc && acc.affectsDebt && out[acc.affectsDebt]) {
        out[acc.affectsDebt].purchases = r2(out[acc.affectsDebt].purchases + t.amount);
        out[acc.affectsDebt].count++;
      }
      if (t.type === 'debt') {
        var it = CFG.itemsById[t.subId];
        var did = (it && it.debtId) || t.debtId;
        if (did && out[did]) out[did].payments = r2(out[did].payments + t.amount);
      }
    });
    return out;
  }

  /* ========================================================================
     CÓMO TE FUE ESTE MES — las cuatro cifras, en orden
     ------------------------------------------------------------------------
     Él lo pidió así: cuánto entró, cuánto se fue en vivir, cuánto se pagó de
     deuda, y si eso alcanzó para cubrir lo que se cargó. No son datos nuevos:
     están repartidos en cuatro pantallas distintas, y repartidos no se leen.
     ======================================================================== */
  /* Lo que de verdad le cuesta vivir un mes, sacado de sus meses reales y no
     de la suma de los topes. Los topes son deseos: unos quedan muy por debajo
     de lo que gasta y otros muy por encima, así que sumarlos no da el número
     de ningún mes suyo.

     Va por MEDIANA, no por promedio. Con promedio, un solo mes con un dato
     malo —un estado de cuenta donde el saldo corriente se leyó como monto— se
     lleva la cuenta entera: cinco meses de $2,700 y uno de $65,000 dan un
     "promedio" de $13,100, que no se parece a ningún mes que haya vivido. La
     mediana no se mueve por un mes raro, y el mes raro se reporta aparte para
     que lo vaya a arreglar, que es lo que de verdad hay que hacer con él. */
  function mediana(vals) {
    var a = vals.slice().sort(function (x, y) { return x - y; });
    if (!a.length) return 0;
    var n = a.length;
    return n % 2 ? r2(a[(n - 1) / 2]) : r2((a[n / 2 - 1] + a[n / 2]) / 2);
  }

  function vivirTipico(state, mKey, nMonths) {
    var n = nMonths || 6;
    var conDatos = {};
    (state.transactions || []).forEach(function (t) { conDatos[monthKey(t.date)] = true; });

    var meses = [];
    for (var i = 1; i <= n; i++) {
      var m = addMonths(mKey, -i);
      if (!conDatos[m]) continue;
      var ro = rollup(state, m);
      var tops = [];
      ro.cats.forEach(function (c) {
        if (['fixed', 'weekly', 'variable'].indexOf(c.kind) < 0) return;
        (c.items || []).forEach(function (it) { if (it.real > 0) tops.push({ id: it.id, name: it.name, total: it.real }); });
      });
      tops.sort(function (a, b) { return b.total - a.total; });
      meses.push({ month: m, label: monthLabel(m), total: r2(ro.operating.real), top: tops.slice(0, 4) });
    }
    if (!meses.length) {
      return { monto: r2(cashflow(state, mKey).plan.operatingMax), meses: 0, detalle: [],
               real: false, raros: [] };
    }

    var med = mediana(meses.map(function (x) { return x.total; }));
    /* Un mes que se sale más del doble de la mediana no es un mes caro: casi
       siempre es un dato mal importado. No lo borra —no le toca a la app
       decidir eso— pero lo señala y lo deja fuera de la cuenta. */
    var raros = med > 0 ? meses.filter(function (x) { return x.total > med * 2.2 || x.total < med * 0.3; }) : [];
    var buenos = meses.filter(function (x) { return raros.indexOf(x) < 0; });
    var base = buenos.length ? buenos : meses;

    var monto = mediana(base.map(function (x) { return x.total; }));

    /* Comprobación de lógica, no de estilo: nadie gasta en vivir el doble de
       lo que ingresa, mes tras mes, sin que la deuda explote. Si la cuenta
       dice eso, el error no está en cómo gasta: está en los datos. La mediana
       aguanta un mes malo, pero si el error viene de un import que ensució
       MUCHOS meses, la mediana también queda sucia y hay que decirlo en vez
       de soltar una conclusión aterradora que no es verdad. */
    var ingresos = meses.map(function (x) { return r2(rollup(state, x.month).income.real); })
                        .filter(function (v) { return v > 0; });
    var ingTipico = ingresos.length ? mediana(ingresos) : 0;

    /* El ingreso importado se ensucia con el mismo error que el gasto —si una
       línea mal leída infla una compra, otra infla un depósito—, así que
       compararlos entre sí no detecta nada: los dos suben a la vez. Hace falta
       un ancla que NO venga del import, y la hay: los topes que él mismo puso
       a mano. Gastar el doble de TODO tu plan, mes tras mes, no es gastar de
       más: es que los movimientos no son lo que dicen ser. */
    var tope = r2(cashflow(state, mKey).plan.operatingMax);
    var porIngreso = ingTipico > 0 && monto > ingTipico * 1.5;
    var porTope    = tope > 0 && monto > tope * 2;
    var dudoso = porIngreso || porTope;

    return {
      monto: monto, meses: base.length, detalle: meses, real: true,
      ingresoTipico: ingTipico, topePlan: tope, dudoso: dudoso,
      motivo: dudoso ? (porTope ? 'tope' : 'ingreso') : null,
      raros: raros.map(function (x) { return { month: x.month, label: x.label, total: x.total, veces: r2(x.total / (med || 1)) }; })
    };
  }

  /* ¿Alcanza un mes normal? Diciembre trae 5 cheques y eso lo disfraza: la
     pregunta que importa es si el mes de 4 cheques —que son la mayoría— cubre
     vivir más los mínimos de la deuda. Si no, no es un problema de gastar
     menos: es que el ingreso no da, y hay que decirlo con todas sus letras. */
  function mesNormal(state, mKey) {
    var cheque = avgCheck(state);
    var cuenta = {};
    for (var i = 0; i < 12; i++) {
      var m = addMonths(mKey, i);
      var k = paydaysInMonth(m, (state.settings && state.settings.paydayWeekday != null) ? state.settings.paydayWeekday : 4).length;
      cuenta[k] = (cuenta[k] || 0) + 1;
    }
    var normales = Object.keys(cuenta).sort(function (a, b) { return cuenta[b] - cuenta[a]; })[0];
    normales = Number(normales || 4);
    var viv = vivirTipico(state, mKey);
    var min = r2(cashflow(state, mKey).plan.debtMin);
    var ing = r2(normales * cheque);
    return {
      cheques: normales, cheque: r2(cheque), ingreso: ing,
      vivir: viv.monto, vivirMeses: viv.meses, vivirReal: viv.real,
      vivirDetalle: viv.detalle, vivirRaros: viv.raros,
      vivirDudoso: viv.dudoso, ingresoTipico: viv.ingresoTipico,
      vivirMotivo: viv.motivo, topePlan: viv.topePlan,
      minimos: min, queda: r2(ing - viv.monto - min),
      mesesDe5: 12 - (cuenta[normales] || 0)
    };
  }

  /* EL CAJÓN DE SASTRE
     "Gasto inoportuno / emergencia" y los otros cubos de "no sé qué es esto"
     son el destino de todo lo que el import no supo clasificar. El problema no
     es que existan: es que cuentan como gasto de vivir. Si ahí dentro hay
     pagos de tarjeta, traspasos entre cuentas o la renta, el mes entero miente
     y con él el colchón, el histórico y el plan.

     Esto los agrupa por comercio y por todos los meses a la vez, porque el
     mismo nombre mal clasificado se repite mes tras mes: arreglarlo comercio
     por comercio son unos cuantos clics, y mes por mes son horas. */
  var CAJON = ['9.1', '9.5', '1.7'];

  function sinClasificar(state, nMonths, mKey) {
    var desde = nMonths ? addMonths(mKey || monthKey(hoy()), -(nMonths - 1)) : null;
    var txs = (state.transactions || []).filter(function (t) {
      if (CAJON.indexOf(t.subId) < 0) return false;
      return !desde || monthDiff(desde, monthKey(t.date)) >= 0;
    });

    var por = {};
    txs.forEach(function (t) {
      var k = canon(t.merchant, (state.merchantAliases || {})) || '(sin nombre)';
      if (!por[k]) por[k] = { merchant: k, total: 0, count: 0, meses: {}, ids: [], subIds: {} };
      var g = por[k];
      g.total = r2(g.total + t.amount); g.count++; g.ids.push(t.id);
      g.meses[monthKey(t.date)] = true; g.subIds[t.subId] = true;
    });

    var rows = Object.keys(por).map(function (k) {
      var g = por[k];
      g.meses = Object.keys(g.meses).sort();
      g.subIds = Object.keys(g.subIds);
      return g;
    }).sort(function (a, b) { return b.total - a.total; });

    return {
      rows: rows, total: r2(sum(rows, function (r) { return r.total; })),
      count: txs.length, comercios: rows.length
    };
  }

  /* Qué parte del mes se fue a ese cajón. Por encima de un tercio, el número
     de "vivir" de ese mes no describe nada. */
  function pesoCajon(state, mKey) {
    var ro = rollup(state, mKey);
    var enCajon = 0;
    (state.transactions || []).forEach(function (t) {
      if (monthKey(t.date) === mKey && CAJON.indexOf(t.subId) >= 0 && t.subId !== '1.7') enCajon = r2(enCajon + t.amount);
    });
    var viv = ro.operating.real;
    return { monto: enCajon, vivir: viv, parte: viv > 0 ? r2(enCajon / viv * 100) : 0 };
  }

  function resumenMes(state, mKey) {
    var ro = rollup(state, mKey);
    var act = cardActivity(state, mKey);

    var entro   = ro.income.real;
    var vivir   = ro.operating.real;
    var deuda   = (ro.cats.filter(function (c) { return c.id === '10'; })[0] || { real: 0 }).real;
    var ahorro  = (ro.cats.filter(function (c) { return c.id === '11'; })[0] || { real: 0 }).real;
    /* Una sola columna, y que cuadre. El intento anterior partía la cuenta en
       dos ("te sobró $1,598" arriba y "mandaste $2,771" abajo) y los dos
       números no sumaban entre sí; había que explicar el desfase en un
       párrafo. Un resumen que necesita un párrafo para cuadrar no cuadra.
       Todo lo que entró arriba, todo lo que salió abajo, y la diferencia con
       su nombre: si salió más de lo que entró, ese dinero vino de sus cuentas.
       Es dinero que ya tenía, no deuda nueva, pero tampoco apareció solo. */
    var salio   = r2(vivir + deuda + ahorro);
    var queda   = r2(entro - salio);
    var deAhorros = queda < 0 ? r2(-queda) : 0;   /* lo que tuvo que sacar */
    var sobrante  = queda > 0 ? queda : 0;        /* lo que se quedó en la cuenta */
    var sobro   = r2(entro - vivir);          /* compat: margen antes de deuda */

    /* Si el mes salió mal, hay que decir DÓNDE: un número en rojo sin un
       culpable no se puede corregir. */
    var excedidas = [];
    ro.cats.forEach(function (c) {
      if (['2','3','4','5','6','7','8','9'].indexOf(c.id) < 0) return;
      (c.items || []).forEach(function (it) {
        var over = r2(it.real - it.plan.max);
        if (over > 0.5) excedidas.push({ id: it.id, name: it.name, catTitle: c.title,
                                         real: it.real, cap: it.plan.max, over: over });
      });
    });
    excedidas.sort(function (a, b) { return b.over - a.over; });
    var totalExceso = r2(sum(excedidas, function (x) { return x.over; }));

    /* Por tarjeta: lo que cargaste contra lo que pagaste. Una tarjeta donde
       cargas más de lo que pagas sube aunque hayas pagado el mínimo puntual. */
    var tarjetas = Object.keys(act).map(function (id) {
      var d = CFG.debtById[id] || {};
      var a = act[id];
      if (!a.purchases && !a.payments) return null;
      var mov = r2(a.purchases - a.payments);
      return {
        id: id, name: d.short || d.name || id,
        cargado: a.purchases, pagado: a.payments, compras: a.count,
        movimiento: mov,                       /* + sube, − baja */
        cubierta: mov <= 0.009
      };
    }).filter(Boolean).sort(function (a, b) { return b.movimiento - a.movimiento; });

    var suben = tarjetas.filter(function (t) { return !t.cubierta; });
    var subio = r2(sum(suben, function (t) { return t.movimiento; }));
    var bajo  = r2(-sum(tarjetas.filter(function (t) { return t.cubierta; }), function (t) { return t.movimiento; }));

    return {
      month: mKey, entro: entro, vivir: vivir, deuda: deuda, ahorro: ahorro, queda: queda,
      salio: salio, deAhorros: deAhorros, sobrante: sobrante, sobro: sobro,
      normal: mesNormal(state, mKey),
      excedidas: excedidas, totalExceso: totalExceso,
      tarjetas: tarjetas, todasCubiertas: suben.length === 0 && tarjetas.length > 0,
      subio: subio, bajo: bajo, neto: r2(subio - bajo)
    };
  }

  function debtPaymentsReal(state, mKey) {
    var out = {}; var extra = 0;
    (state.transactions || []).forEach(function (t) {
      if (monthKey(t.date) !== mKey || t.type !== 'debt') return;
      var it = CFG.itemsById[t.subId];
      var did = (it && it.debtId) || t.debtId || null;
      if (did) out[did] = r2((out[did] || 0) + t.amount);
      else extra = r2(extra + t.amount);
    });
    return { byDebt: out, extra: extra, total: r2(sum(Object.keys(out).map(function (k) { return out[k]; })) + extra) };
  }

  /* Saldo real de una deuda: último snapshot capturado + movimientos posteriores. */
  function debtBalanceAt(state, debtId, mKey) {
    var d = CFG.debtById[debtId];
    var over = (state.debtOverrides || {})[debtId] || {};
    var opening = over.balance != null ? over.balance : d.balance;
    if (opening == null) return null;

    var snaps = (state.debtSnapshots || [])
      .filter(function (s) { return s.debtId === debtId && monthDiff(s.month, mKey) >= 0; })
      /* Orden ascendente por mes. Ojo: monthDiff(a,b) mide de a hacia b, así que
         el comparador va al revés; escrito al derecho tomaba el saldo MÁS VIEJO. */
      .sort(function (a, b) { return monthDiff(b.month, a.month); });

    var base = { month: addMonths(CFG.PLAN.startMonth, -1), balance: opening };
    if (snaps.length) base = { month: snaps[snaps.length - 1].month, balance: snaps[snaps.length - 1].balance };
    return { from: base.month, balance: r2(base.balance), isSnapshot: snaps.length > 0 };
  }

  function apr(state, debtId) {
    var d = CFG.debtById[debtId];
    var over = (state.debtOverrides || {})[debtId] || {};
    var a = over.apr != null ? over.apr : d.apr;
    return a == null ? null : a;
  }
  function minPay(state, debtId) {
    var d = CFG.debtById[debtId];
    var over = (state.debtOverrides || {})[debtId] || {};
    return r2(over.minPayment != null ? over.minPayment : d.minPayment);
  }

  /* ========================================================================
     FONDOS DE RESERVA
     Aporte mensual configurable; el gasto de un ítem 'fund' se descuenta.
     ======================================================================== */
  function fundMonthly(state, fundId) {
    var f = CFG.fundById[fundId];
    var ov = (state.fundOverrides || {})[fundId] || {};
    return r2(ov.monthly != null ? ov.monthly : f.monthly);
  }
  function fundsTotalMonthly(state) {
    return sum(CFG.FUNDS.filter(function (f) { return !isFundOff(state, f.id); }), function (f) { return fundMonthly(state, f.id); });
  }
  function isFundOff(state, fundId) {
    var ov = (state.fundOverrides || {})[fundId] || {};
    return ov.active === false;
  }
  /* Saldo de cada fondo al cierre de mKey: aportes acumulados − gastos cargados. */
  function fundsState(state, mKey) {
    var start = CFG.PLAN.startMonth;
    var n = Math.max(0, monthDiff(start, mKey) + 1);
    var spendByFund = {};
    (state.transactions || []).forEach(function (t) {
      var it = CFG.itemsById[t.subId];
      if (!it || !it.fundId || t.type !== 'expense') return;
      var mk = monthKey(t.date);
      if (monthDiff(start, mk) < 0 || monthDiff(mk, mKey) < 0) return;
      /* fundOver: solo el EXCESO sobre ese umbral se carga al fondo.
         La luz normal sale del presupuesto; el pico de verano, del fondo. */
      var charge = it.fundOver != null ? Math.max(0, r2(t.amount - it.fundOver)) : t.amount;
      if (charge <= 0) return;
      spendByFund[it.fundId] = r2((spendByFund[it.fundId] || 0) + charge);
    });
    return CFG.FUNDS.map(function (f) {
      var seed = ((state.fundOverrides || {})[f.id] || {}).seed || 0;
      var contributed = isFundOff(state, f.id) ? 0 : r2(fundMonthly(state, f.id) * n);
      var spent = spendByFund[f.id] || 0;
      return {
        id: f.id, name: f.name, hint: f.hint, active: !isFundOff(state, f.id),
        monthly: fundMonthly(state, f.id), annualTarget: f.annualTarget,
        contributed: r2(contributed + seed), spent: spent, balance: r2(contributed + seed - spent),
        months: n
      };
    });
  }

  /* ========================================================================
     ROLLUP DEL MES — plan vs real por categoría y sub-ítem, con semanas
     ======================================================================== */
  function rollup(state, mKey) {
    var txs = (state.transactions || []).filter(function (t) { return monthKey(t.date) === mKey; });
    var wk = weeksInMonth(mKey);

    var cats = CFG.CATALOG.map(function (cat) {
      var items = cat.items.map(function (it) {
        var mine = txs.filter(function (t) { return t.subId === it.id; });
        var plan = effectivePlan(state, mKey, it.id);
        var real = sum(mine, function (t) { return t.amount; });

        var weeks = [];
        for (var w = 1; w <= wk; w++) {
          var wtx = mine.filter(function (t) { return weekOfMonth(t.date) === w; });
          weeks.push({
            week: w, range: weekRange(mKey, w),
            real: sum(wtx, function (t) { return t.amount; }),
            count: wtx.length,
            planMin: plan.weekly ? plan.weekly.min : null,
            planMax: plan.weekly ? plan.weekly.max : null
          });
        }

        var byMerchant = {};
        mine.forEach(function (t) {
          var k = (t.merchant || '(sin nombre)').trim();
          if (!byMerchant[k]) byMerchant[k] = { merchant: k, total: 0, count: 0 };
          byMerchant[k].total = r2(byMerchant[k].total + t.amount);
          byMerchant[k].count++;
        });
        var merchants = Object.keys(byMerchant).map(function (k) { return byMerchant[k]; })
          .sort(function (a, b) { return b.total - a.total; });

        return {
          id: it.id, name: it.name, hint: it.hint, kind: it.kind,
          fundId: it.fundId || null, debtId: it.debtId || null,
          plan: plan, real: real, count: mine.length,
          weeks: weeks, merchants: merchants,
          status: itemStatus(cat.kind, it, plan, real)
        };
      });

      return {
        id: cat.id, title: cat.title, kind: cat.kind, items: items,
        planMin: sum(items, function (i) { return i.plan.min; }),
        planMax: sum(items, function (i) { return i.plan.max; }),
        real: sum(items, function (i) { return i.real; })
      };
    });

    var byKind = function (k) { return cats.filter(function (c) { return c.kind === k; }); };
    var operating = cats.filter(function (c) { return ['fixed', 'weekly', 'variable'].indexOf(c.kind) >= 0; });

    return {
      month: mKey, label: monthLabel(mKey), weeks: wk, cats: cats,
      income:  agg(byKind('income')),
      fixed:   agg(byKind('fixed')),
      weekly:  agg(byKind('weekly')),
      variable:agg(byKind('variable')),
      debt:    agg(byKind('debt')),
      saving:  agg(byKind('saving')),
      operating: agg(operating)
    };

    function agg(list) {
      return {
        planMin: sum(list, function (c) { return c.planMin; }),
        planMax: sum(list, function (c) { return c.planMax; }),
        real: sum(list, function (c) { return c.real; })
      };
    }
  }

  function itemStatus(catKind, it, plan, real) {
    if (catKind === 'income') {
      if (plan.max > 0) {
        if (real >= plan.max) return { code: 'ok', text: 'Cobrado completo' };
        if (real > 0) return { code: 'warn', text: 'Cobro parcial' };
        return { code: 'idle', text: 'Sin cobrar' };
      }
      /* "Ingreso extra" no servía para todo: que te devuelvan lo tuyo, que el
         banco te preste y que vendas algo entran los tres por aquí y no
         significan lo mismo. Cada renta dice en el catálogo cómo se llama. */
      var e = it.estado;
      if (e) {
        var par = real > 0 ? e.si : e.no;
        if (par) return { code: par[0], text: par[1] };
      }
      return real > 0 ? { code: 'ok', text: 'Entró' } : { code: 'idle', text: '—' };
    }
    if (catKind === 'debt' || catKind === 'saving') {
      return real > 0 ? { code: 'ok', text: 'Aplicado' } : { code: 'idle', text: 'Pendiente' };
    }
    if (it.kind === 'fund') {
      return real > 0 ? { code: 'fund', text: 'Cargado al fondo' } : { code: 'idle', text: 'Sin uso' };
    }
    /* Diezmo: el tope es el 10% de lo que entró, así que lo que importa no es
       "te pasaste", es si ya está pagado todo lo que corresponde. */
    if (it.pctIncome) {
      if (plan.max <= 0) return real > 0 ? { code: 'ok', text: 'Pagado' } : { code: 'idle', text: 'Nada que pagar' };
      if (real <= 0) return { code: 'warn', text: 'Falta ' + money(plan.max) };
      if (real + 0.5 >= plan.max) return { code: 'ok', text: 'Al día' };
      return { code: 'warn', text: 'Falta ' + money(plan.max - real) };
    }
    /* Gasto normal. Un pago fijo correcto NO es una alerta. */
    if (plan.max === 0) {
      return real > 0 ? { code: 'over', text: 'Fuera de plan' } : { code: 'ok', text: 'En $0 (meta)' };
    }
    if (real === 0) return { code: 'idle', text: 'Sin gasto' };
    if (real > plan.max) return { code: 'over', text: 'Excedido +' + money(real - plan.max) };
    /* Un pago fijo dentro de su rango es correcto, no una alerta. */
    if (catKind === 'fixed' || it.kind === 'fixed') return { code: 'ok', text: 'Pagado' };
    if (real >= plan.max * 0.95) return { code: 'warn', text: 'Al límite' };
    return { code: 'ok', text: 'En rango' };
  }

  /* ========================================================================
     CUADRE DEL MES — el corazón de "totalmente cuadrado"
     ======================================================================== */
  function cashflow(state, mKey) {
    var ro = rollup(state, mKey);
    var inc = incomeProjection(state, mKey);
    var funds = fundsTotalMonthly(state);
    var mins = sum(debtsActivas(state).filter(function (d) { return isDebtActive(state, d.id, mKey); }), function (d) { return minPay(state, d.id); });

    var planOut = {
      operatingMin: ro.operating.planMin, operatingMax: ro.operating.planMax,
      funds: funds, debtMin: mins
    };
    var leftMin = r2(inc.projected - planOut.operatingMax - funds - mins); // peor caso de gasto
    var leftMax = r2(inc.projected - planOut.operatingMin - funds - mins); // mejor caso de gasto

    var realOut = {
      operating: ro.operating.real, debt: ro.debt.real, saving: ro.saving.real
    };
    var realLeft = r2(inc.realTotal - realOut.operating - realOut.debt - realOut.saving);

    /* "No cuadra" en rojo todos los meses no dice nada: una cosa es que el mes
       se caiga aunque te portes bien, y otra muy distinta que solo aguante si
       te quedas en la parte baja de tus topes. Son tres situaciones, no dos. */
    var squares = leftMin >= 0;
    var verdict;
    if (leftMin >= 0) {
      verdict = { code: 'ok', text: 'holgado',
        detail: 'Cuadra aunque gastes el máximo de todos tus topes, y sobran ' + money(leftMin) + ' para abonar de más.' };
    } else if (leftMax >= 0) {
      verdict = { code: 'warn', text: 'ajustado',
        detail: 'Cuadra solo si te quedas cerca del mínimo de tus topes. Sobra ' + money(leftMax) +
                ' en el mejor caso, y gastando el máximo te faltarían ' + money(-leftMin) + '.' };
    } else {
      verdict = { code: 'over', text: 'faltan ' + money(-leftMax),
        detail: 'Ni gastando el mínimo de todos tus topes alcanza: faltan ' + money(-leftMax) +
                '. Hay que recortar un tope, pagar menos de mínimos o entra más dinero.' };
    }
    return {
      month: mKey,
      income: inc,
      plan: planOut,
      headroomWorst: leftMin,     // lo que queda para abono extra si gastas el máximo
      headroomBest: leftMax,      // si gastas el mínimo
      squares: squares,
      verdict: verdict,
      gap: squares ? 0 : Math.abs(leftMin),
      shortfall: leftMax < 0 ? r2(-leftMax) : 0,   /* lo que falta de verdad */
      real: realOut,
      realUnassigned: realLeft,
      debtBudget: r2(mins + Math.max(0, leftMin))
    };
  }

  /* Una deuda que no existe.
     El catálogo trae tarjetas que se vieron en los estados de cuenta, pero
     algunas no son deudas: están en cero o nunca fueron suyas. Mientras la app
     las trate como deudas pendientes, reserva su mínimo cada mes, avisa de
     saldos que faltan y deja la proyección en "optimista" para siempre. Él es
     el único que sabe si existen, así que puede decirlo, y se le cree. */
  function debtDescartada(state, debtId) {
    var o = (state.debtOverrides || {})[debtId];
    return !!(o && o.noLaTengo);
  }

  function debtsActivas(state) {
    return CFG.DEBTS.filter(function (d) { return !debtDescartada(state, d.id); });
  }

  function isDebtActive(state, debtId, mKey) {
    if (debtDescartada(state, debtId)) return false;
    var b = debtBalanceAt(state, debtId, mKey);
    if (b === null) return true;   // Apple Card sin saldo: su mínimo sigue saliendo
    return b.balance > 0 || (CFG.debtById[debtId].balance == null);
  }

  /* ========================================================================
     AMORTIZACIÓN AVALANCHA
     ======================================================================== */
  /* Avalancha de verdad: manda el APR que el usuario capturó, no un orden
     escrito a mano. Si falta el APR se usa la prioridad del catálogo. */
  function avalancheOrder(a, b) {
    var aa = a.apr == null ? -1 : a.apr, bb = b.apr == null ? -1 : b.apr;
    if (aa !== bb) return bb - aa;
    /* Empate de tasa (tu Visa y el loan conjunto están los dos en 12.740%):
       primero la tarjeta. El préstamo se amortiza solo y su saldo nada más
       baja; la tarjeta es revolvente, puede volver a subir y además es la que
       te mide el buró por uso de cupo. A igual interés, pagarla rinde más. */
    var ta = a.kind === 'card' ? 0 : 1, tb = b.kind === 'card' ? 0 : 1;
    if (ta !== tb) return ta - tb;
    return a.priority - b.priority;
  }

  function amortize(state, opts) {
    opts = opts || {};
    var start = opts.startMonth || CFG.PLAN.startMonth;
    var nMonths = opts.months || CFG.PLAN.months;
    var extraFlat = Number(opts.extraPerMonth) || 0;
    var lumps = opts.lumps || {};                 // { 'YYYY-MM': monto }
    var cardSpendPerMonth = Number(opts.cardSpendPerMonth) || 0;
    var basis = opts.basis || 'worst';            // worst = gasto máximo, best = gasto mínimo
    var useRealPayments = opts.useRealPayments !== false;

    /* Estado inicial desde el último saldo real */
    var live = debtsActivas(state).map(function (d) {
      var bal = debtBalanceAt(state, d.id, start);
      return {
        id: d.id, name: d.name, kind: d.kind, priority: d.priority,
        apr: apr(state, d.id), min: minPay(state, d.id),
        balance: bal === null ? null : bal.balance,
        unknown: bal === null,
        paidOffMonth: null
      };
    }).sort(avalancheOrder);

    var months = monthList(start, nMonths);
    var schedule = [], totalInterest = 0, totalToSavings = 0, totalPaid = 0;
    var savings = r2(((state.fundOverrides || {}).__emergency || {}).seed || 0);

    months.forEach(function (mKey) {
      var cf = cashforMonth(mKey);
      var pool = r2(cf.pool + extraFlat + (Number(lumps[mKey]) || 0));
      var row = { month: mKey, label: monthLabel(mKey), pool: pool, interest: 0, paid: 0, lines: {}, toSavings: 0,
                  squares: cf.squares, gap: cf.gap, verdict: cf.verdict };

      /* Compras nuevas en tarjeta (escenario "si sigo usando la tarjeta") */
      if (cardSpendPerMonth > 0) {
        var card = live.filter(function (d) { return d.kind === 'card' && !d.unknown; })[0];
        if (card) card.balance = r2(card.balance + cardSpendPerMonth);
      }

      /* Interés del mes */
      live.forEach(function (d) {
        if (d.unknown || d.balance <= 0) return;
        var i = d.apr == null ? 0 : r2(d.balance * (d.apr / 100 / 12));
        d.balance = r2(d.balance + i);
        row.interest = r2(row.interest + i);
        row.lines[d.id] = { interest: i, payment: 0, balance: d.balance };
      });
      totalInterest = r2(totalInterest + row.interest);

      /* Pagos reales capturados tienen prioridad sobre la proyección */
      var realPays = useRealPayments ? debtPaymentsReal(state, mKey) : { byDebt: {}, extra: 0 };
      var spent = 0;
      live.forEach(function (d) {
        var rp = realPays.byDebt[d.id];
        if (rp && !d.unknown && d.balance > 0) {
          var p = Math.min(d.balance, rp);
          d.balance = r2(d.balance - p); spent = r2(spent + p);
          line(row, d).payment = r2(line(row, d).payment + p);
          line(row, d).balance = d.balance;
          line(row, d).real = true;
        }
      });
      if (realPays.extra) {
        var tgt = live.filter(function (d) { return !d.unknown && d.balance > 0; })[0];
        if (tgt) {
          var pe = Math.min(tgt.balance, realPays.extra);
          tgt.balance = r2(tgt.balance - pe); spent = r2(spent + pe);
          line(row, tgt).payment = r2(line(row, tgt).payment + pe);
          line(row, tgt).balance = tgt.balance;
        }
      }

      var available = r2(Math.max(0, pool - spent));

      /* 1) mínimos de las que NO son el objetivo */
      var active = live.filter(function (d) { return !d.unknown && d.balance > 0; });
      var target = active[0];
      active.forEach(function (d) {
        if (d === target) return;
        var p = Math.min(d.balance, d.min, available);
        if (p <= 0) return;
        d.balance = r2(d.balance - p); available = r2(available - p);
        line(row, d).payment = r2(line(row, d).payment + p); line(row, d).balance = d.balance;
      });
      /* 2) todo lo que sobra al objetivo (avalancha) */
      if (target && available > 0) {
        var pt = Math.min(target.balance, available);
        target.balance = r2(target.balance - pt); available = r2(available - pt);
        line(row, target).payment = r2(line(row, target).payment + pt); line(row, target).balance = target.balance;
      }
      /* 3) si aún sobra, cae en cascada a las siguientes */
      live.forEach(function (d) {
        if (d.unknown || d.balance <= 0 || available <= 0) return;
        var p = Math.min(d.balance, available);
        d.balance = r2(d.balance - p); available = r2(available - p);
        line(row, d).payment = r2(line(row, d).payment + p); line(row, d).balance = d.balance;
      });

      /* 4) el excedente NO se evapora: se va al ahorro */
      row.toSavings = r2(available);
      savings = r2(savings + row.toSavings);
      totalToSavings = r2(totalToSavings + row.toSavings);

      live.forEach(function (d) {
        if (!d.unknown && d.balance <= 0 && !d.paidOffMonth && line(row, d).payment > 0) d.paidOffMonth = mKey;
      });

      row.paid = r2(spent + Object.keys(row.lines).reduce(function (s, k) { return s + row.lines[k].payment; }, 0) - spent);
      totalPaid = r2(totalPaid + row.paid);
      row.balances = {};
      live.forEach(function (d) { row.balances[d.id] = d.unknown ? null : d.balance; });
      row.totalDebt = sum(live.filter(function (d) { return !d.unknown; }), function (d) { return d.balance; });
      row.savings = savings;
      row.minReserved = sum(live.filter(function (d) { return d.unknown; }), function (d) { return d.min; });
      schedule.push(row);
    });

    var freeMonth = null;
    for (var i = 0; i < schedule.length; i++) {
      if (schedule[i].totalDebt <= 0) { freeMonth = schedule[i].month; break; }
    }

    return {
      schedule: schedule, totalInterest: totalInterest, totalPaid: totalPaid,
      totalToSavings: totalToSavings, freeMonth: freeMonth,
      monthsToFree: freeMonth ? monthDiff(start, freeMonth) + 1 : null,
      payoff: live.reduce(function (acc, d) { acc[d.id] = d.paidOffMonth; return acc; }, {}),
      unknownDebts: live.filter(function (d) { return d.unknown; }).map(function (d) { return d.id; }),
      endBalances: live.reduce(function (acc, d) { acc[d.id] = d.unknown ? null : d.balance; return acc; }, {})
    };

    function line(row, d) {
      if (!row.lines[d.id]) row.lines[d.id] = { interest: 0, payment: 0, balance: d.balance };
      return row.lines[d.id];
    }
    function cashforMonth(mKey) {
      var cf = cashflow(state, mKey);
      var head = basis === 'best' ? cf.headroomBest : cf.headroomWorst;
      return { pool: r2(cf.plan.debtMin + Math.max(0, head)), squares: cf.squares, gap: cf.gap, verdict: cf.verdict };
    }
  }

  /* ========================================================================
     SIMULADOR: ¿qué pasa si recorto X al mes?
     ======================================================================== */
  function whatIf(state, opts) {
    var base = amortize(state, { basis: (opts && opts.basis) || 'worst', months: 120 });
    var test = amortize(state, {
      basis: (opts && opts.basis) || 'worst', months: 120,
      extraPerMonth: (opts && opts.extraPerMonth) || 0,
      lumps: (opts && opts.lumps) || {}
    });
    return {
      base: { freeMonth: base.freeMonth, months: base.monthsToFree, interest: base.totalInterest },
      test: { freeMonth: test.freeMonth, months: test.monthsToFree, interest: test.totalInterest },
      monthsSaved: (base.monthsToFree != null && test.monthsToFree != null) ? base.monthsToFree - test.monthsToFree : null,
      interestSaved: r2(base.totalInterest - test.totalInterest)
    };
  }

  /* ========================================================================
     HISTORIAL Y PLAN DE RECORTES — "de dónde sacar"
     ======================================================================== */
  function trailing(state, mKey, nMonths) {
    nMonths = nMonths || 3;
    var keys = [];
    for (var i = 1; i <= nMonths; i++) keys.push(addMonths(mKey, -i));
    var out = {};
    Object.keys(CFG.itemsById).forEach(function (id) {
      var tot = 0, months = 0;
      keys.forEach(function (k) {
        var t = sum((state.transactions || []).filter(function (x) { return x.subId === id && monthKey(x.date) === k; }), function (x) { return x.amount; });
        if (t > 0) months++;
        tot = r2(tot + t);
      });
      out[id] = { total: tot, avg: r2(tot / nMonths), monthsWithSpend: months, window: keys };
    });
    return out;
  }


  /* ========================================================================
     DE DÓNDE SACAR — con lo que YA hiciste, no con un deseo
     ------------------------------------------------------------------------
     La versión anterior comparaba tu promedio contra el tope que te pusiste y
     llamaba "recuperable" a la diferencia. Dos problemas, y él los vio:

     1. Si el tope es un deseo, la diferencia también. Un tope de $40/semana en
        el súper cuando llevas medio año gastando $142 no es un plan: decirte
        que puedes "recuperar $509 al mes" es prometerte algo que nunca has
        hecho ni una vez.
     2. "Recuperable" sonaba a "si no gastas nada". Pero hay que comer y hay
        que echar gasolina para ir a trabajar. Un número que solo se cumple
        dejando de vivir no sirve para decidir.

     Lo que sí sirve: TU PROPIO MEJOR MES. Si en marzo gastaste $310 de
     gasolina y tu promedio es $400, esos $90 son alcanzables — ya los
     alcanzaste. No hay que creerme nada: está en tus datos.

     Y de paso, lo que el tope dice de ti: si ni en tu mejor mes te acercas,
     el tope hay que subirlo para que el plan sea real; si llevas meses muy
     por debajo, hay dinero libre ahí que puede irse a la deuda hoy mismo.
     ======================================================================== */
  function recortes(state, mKey, nMonths) {
    var n = nMonths || 6;
    var meses = [];
    for (var i = 1; i <= n; i++) meses.push(addMonths(mKey, -i));
    meses.reverse();

    /* Un mes sin NINGÚN movimiento capturado no es un mes en el que no
       gastaste: es un mes que no capturaste. Promediar contra él baja la
       cuenta y hace parecer que gastas menos de lo que gastas. */
    var conDatos = {};
    (state.transactions || []).forEach(function (t) { conDatos[monthKey(t.date)] = true; });
    meses = meses.filter(function (m) { return conDatos[m]; });
    if (!meses.length) return { rows: [], meses: [], totalAhorro: 0, totalSobra: 0, total: 0, impacto: null };

    var rows = [];
    CFG.CATALOG.forEach(function (cat) {
      if (['weekly', 'variable'].indexOf(cat.kind) < 0) return;
      cat.items.forEach(function (it) {
        if (it.kind === 'fund') return;

        var porMes = meses.map(function (m) {
          var txs = (state.transactions || []).filter(function (t) {
            return t.subId === it.id && monthKey(t.date) === m;
          });
          return { month: m, total: r2(sum(txs, function (t) { return t.amount; })), movs: txs.length };
        });
        var conMovs = porMes.filter(function (x) { return x.movs > 0; });
        if (!conMovs.length) return;                 /* nunca lo has usado: no hay nada que decir */

        /* Mediana, no promedio: un mes con un dato mal importado se lleva el
           promedio entero y entonces la app promete recortar un dinero que
           nunca se gastó. La mediana aguanta ese mes sin moverse. */
        var avgMes = mediana(porMes.map(function (x) { return x.total; }));
        var plan = effectivePlan(state, mKey, it.id);
        var capMes = plan.weekly ? r2(plan.weekly.max * weeksInMonth(mKey)) : plan.max;

        /* El mejor mes solo cuenta si hay con qué comparar: con un solo mes
           registrado, ese mes es a la vez el promedio y el mejor. */
        var mejor = conMovs.length >= 2
          ? conMovs.slice().sort(function (a, b) { return a.total - b.total; })[0]
          : null;
        var ahorro = mejor ? r2(avgMes - mejor.total) : 0;
        if (ahorro < 5) ahorro = 0;

        var sobra = (capMes > 0 && avgMes < capMes * 0.8) ? r2(capMes - avgMes) : 0;
        if (sobra < 5) sobra = 0;

        var veredicto, sugerencia = null;
        if (capMes > 0 && mejor && mejor.total > capMes * 1.15) {
          veredicto = 'irreal';
          var sug = Math.ceil(mejor.total / 5) * 5;
          sugerencia = plan.weekly
            ? 'Ni en tu mejor mes bajaste de ' + money(mejor.total) + ', y el tope son ' + money(capMes) +
              '. Sube el tope a ' + money(r2(sug / weeksInMonth(mKey))) + '/semana y recorta donde sí puedas: ' +
              'un tope que nunca cumples no te avisa de nada.'
            : 'Ni en tu mejor mes bajaste de ' + money(mejor.total) + ', y el tope son ' + money(capMes) +
              '. Sube el tope a ' + money(sug) + ' para que el plan sea real.';
        } else if (sobra > 0) {
          veredicto = 'sobra';
          var baja = Math.ceil(avgMes / 5) * 5;
          sugerencia = 'Llevas ' + porMes.length + ' meses gastando ' + money(avgMes) + ' con un tope de ' +
                       money(capMes) + '. Baja el tope a ' + money(baja) + ' y manda ' + money(sobra) +
                       ' al mes a la deuda: ese dinero ya está libre, solo que apartado.';
        } else {
          veredicto = ahorro > 0 ? 'recorte' : 'firme';
        }

        rows.push({
          id: it.id, name: it.name, catTitle: cat.title, hint: it.hint,
          avgMes: avgMes, capMes: capMes, meses: porMes.length, mesesConMovs: conMovs.length,
          mejor: mejor ? mejor.total : null, mejorMes: mejor ? mejor.month : null,
          peor: conMovs.slice().sort(function (a, b) { return b.total - a.total; })[0].total,
          ahorro: ahorro, sobra: sobra, veredicto: veredicto, sugerencia: sugerencia
        });
      });
    });

    rows.sort(function (a, b) { return (b.ahorro + b.sobra) - (a.ahorro + a.sobra); });
    var totalAhorro = r2(sum(rows, function (r) { return r.ahorro; }));
    var totalSobra  = r2(sum(rows, function (r) { return r.sobra; }));
    var total = r2(totalAhorro + totalSobra);
    return {
      rows: rows, meses: meses,
      totalAhorro: totalAhorro, totalSobra: totalSobra, total: total,
      impacto: total > 0 ? whatIf(state, { extraPerMonth: total }) : null
    };
  }

  /* Top comercios del mes, de toda la categoría o global: "cada salida" */
  /* ======================= GASOLINA =======================
     Siempre cargan en Sam's porque creen que sale más barato. Con los galones
     y el monto se puede comprobar: precio por galón, cuánto se lleva al mes y
     si el precio sube o baja. Sin galones capturados no se inventa nada. */
  function fuelReport(state, months) {
    var ids = CFG.CATALOG.reduce(function (a, c) {
      c.items.forEach(function (it) { if (it.fuel) a.push(it.id); });
      return a;
    }, []);
    var tx = (state.transactions || []).filter(function (t) {
      return ids.indexOf(t.subId) >= 0 && (!months || months.indexOf(monthKey(t.date)) >= 0);
    }).sort(function (a, b) { return a.date < b.date ? -1 : 1; });

    var alias = (state.merchantAliases || {});
    var fills = tx.filter(function (t) { return Number(t.gallons) > 0; }).map(function (t) {
      return { date: t.date, month: monthKey(t.date), merchant: canon(t.merchant, alias),
               amount: r2(t.amount), gallons: Number(t.gallons), ppg: r2(t.amount / t.gallons) };
    });
    /* Lo que NO trae galones no es una carga medida: es un gasto de gasolina
       del que no sabemos ni el precio ni cuánto se echó. Enseñarlo como
       "carga" hacía creer que habías cargado seis veces cuando cargaste dos. */
    var sinGalones = tx.filter(function (t) { return !(Number(t.gallons) > 0); }).map(function (t) {
      return { id: t.id, date: t.date, month: monthKey(t.date),
               merchant: canon(t.merchant, alias), bruto: t.merchant, amount: r2(t.amount) };
    });
    var byMonth = {};
    tx.forEach(function (t) {
      var k = monthKey(t.date);
      byMonth[k] = byMonth[k] || { month: k, spent: 0, gallons: 0, fills: 0, sinGalones: 0, movs: 0, spentWithGallons: 0, ppg: null };
      byMonth[k].spent = r2(byMonth[k].spent + t.amount);
      byMonth[k].movs++;
      if (Number(t.gallons) > 0) byMonth[k].fills++; else byMonth[k].sinGalones++;
      /* El $/galón del mes solo puede salir de las cargas que SÍ traen galones:
         meter el monto de una carga sin galones infla el precio. */
      if (Number(t.gallons) > 0) {
        byMonth[k].gallons = r2(byMonth[k].gallons + Number(t.gallons));
        byMonth[k].spentWithGallons = r2(byMonth[k].spentWithGallons + t.amount);
        byMonth[k].ppg = r2(byMonth[k].spentWithGallons / byMonth[k].gallons);
      }
    });
    var gal = fills.reduce(function (a, f) { return a + f.gallons; }, 0);
    var amt = fills.reduce(function (a, f) { return a + f.amount; }, 0);
    var prices = fills.map(function (f) { return f.ppg; });
    return {
      fills: fills,
      sinGalones: sinGalones,
      months: Object.keys(byMonth).sort().map(function (k) { return byMonth[k]; }),
      totalSpent: r2(tx.reduce(function (a, t) { return a + t.amount; }, 0)),
      withGallons: fills.length,
      withoutGallons: tx.length - fills.length,
      gallons: r2(gal),
      avgPpg: gal > 0 ? r2(amt / gal) : null,          /* promedio ponderado, no de precios */
      minPpg: prices.length ? Math.min.apply(null, prices) : null,
      maxPpg: prices.length ? Math.max.apply(null, prices) : null,
      lastPpg: fills.length ? fills[fills.length - 1].ppg : null
    };
  }

  /* ¿Este movimiento ya está capturado?
     Mismo día, mismo monto y la misma categoría es casi siempre el mismo
     movimiento metido dos veces: pasa al corregir uno y guardarlo como nuevo,
     y pasa al capturar a mano algo que ya entró por el estado de cuenta.
     No se bloquea nada: se avisa y él decide, porque dos cafés de $4.50 el
     mismo día sí existen. */
  function possibleDuplicates(state, tx) {
    if (!tx || !tx.date) return [];
    var monto = Math.abs(Number(tx.amount) || 0);
    if (!monto) return [];
    return (state.transactions || []).filter(function (t) {
      if (tx.id && t.id === tx.id) return false;          /* no es duplicado de sí mismo */
      if (t.date !== tx.date) return false;
      if (Math.abs(Math.abs(Number(t.amount) || 0) - monto) > 0.009) return false;
      return t.subId === tx.subId;
    }).map(function (t) {
      return { id: t.id, date: t.date, amount: r2(t.amount), subId: t.subId,
               merchant: t.merchant, account: t.account,
               mismoComercio: canon(t.merchant) === canon(tx.merchant),
               mismaCuenta: t.account === tx.account, imported: !!t.imported };
    });
  }

  /* Un traspaso contado como ingreso.
     Sacas $500 de la corriente y entran $500 en la de ahorro: son dos
     renglones del banco, pero un solo movimiento de dinero. Si el que entra
     quedó como ingreso, la app cree que ganaste $500 que no ganaste, y todo
     lo que se calcula sobre el ingreso sale mal. Se buscan parejas del mismo
     monto, en cuentas distintas, con pocos días de diferencia. */
  function crossAccountPairs(state, mKey, dias) {
    var tope = dias == null ? 3 : dias;
    var txs = (state.transactions || []).filter(function (t) {
      return !mKey || monthKey(t.date) === mKey;
    });
    var entradas = txs.filter(function (t) {
      var it = CFG.itemsById[t.subId];
      return it && it.catId === '1' && !it.notIncome;
    });
    var out = [];
    entradas.forEach(function (e) {
      txs.forEach(function (x) {
        if (x.id === e.id) return;
        var ix = CFG.itemsById[x.subId];
        if (ix && ix.catId === '1') return;                 /* el otro lado tiene que salir */
        if (x.account === e.account) return;                /* dentro de la misma cuenta no es traspaso */
        if (Math.abs(Math.abs(x.amount) - Math.abs(e.amount)) > 0.009) return;
        var d = Math.abs(dayDiff(e.date, x.date));
        if (d > tope) return;
        out.push({ entrada: e, salida: x, dias: d, monto: r2(e.amount) });
      });
    });
    /* La pareja más cercana en el tiempo primero: es la más probable. */
    return out.sort(function (a, b) { return a.dias - b.dias || b.monto - a.monto; });
  }

  function dayDiff(a, b) {
    return Math.round((Date.parse(a + 'T00:00:00') - Date.parse(b + 'T00:00:00')) / 86400000);
  }

  /* Los últimos capturados, sin importar de qué mes sean. Si guardaste algo
     con la fecha equivocada, en la lista del mes no aparece; aquí sí. */
  function lastEntered(state, n) {
    return (state.transactions || []).slice().sort(function (a, b) {
      var ca = a.createdAt || '', cb = b.createdAt || '';
      if (ca !== cb) return ca < cb ? 1 : -1;
      return a.date < b.date ? 1 : -1;
    }).slice(0, n || 15);
  }

  function merchantReport(state, mKey, filter) {
    var txs = (state.transactions || []).filter(function (t) {
      if (monthKey(t.date) !== mKey || t.type !== 'expense') return false;
      if (!filter) return true;
      if (filter.catId) return CFG.itemsById[t.subId] && CFG.itemsById[t.subId].catId === filter.catId;
      if (filter.subId) return t.subId === filter.subId;
      return true;
    });
    /* Agrupado por el nombre canónico: "SAMS CLUB", "SAM'S CLUB #4721 WEST
       JORDAN UT" y "Sam's Club" son el mismo sitio y tienen que sumar juntos.
       Por el texto crudo salían como tres comercios distintos. */
    var m = {};
    var alias = (state.merchantAliases || {});
    txs.forEach(function (t) {
      var k = canon(t.merchant, alias);
      if (!m[k]) m[k] = { merchant: k, total: 0, count: 0, items: {}, variantes: {} };
      m[k].variantes[(t.merchant || '(sin nombre)').trim()] = 1;
      m[k].total = r2(m[k].total + t.amount);
      m[k].count++;
      m[k].items[t.subId] = true;
    });
    return Object.keys(m).map(function (k) {
      m[k].variantes = Object.keys(m[k].variantes);
      return m[k];
    }).sort(function (a, b) { return b.total - a.total; });
  }

  /* ========================================================================
     ALERTAS — lo que el tablero debe gritar
     ======================================================================== */
  /* ---------------------------------------------------------------
     CUENTAS DE LA CASA
     El catálogo de config.js es el punto de partida, no la última palabra:
     cada hogar renombra, oculta y agrega las suyas. Eso vive en el estado
     (y por tanto viaja en la nube y en el respaldo), nunca en el código.
     --------------------------------------------------------------- */
  function ownerRank(o) {
    var ord = CFG.OWNER_ORDER || ['conjunta', 'esposa', 'yo'];
    var i = ord.indexOf(o || 'yo');
    return i < 0 ? ord.length : i;
  }

  function accounts(state, todas) {
    var ov = (state && state.accountOverrides) || {};
    var extra = (state && state.customAccounts) || [];
    var base = CFG.ACCOUNTS.concat(extra);
    var vistos = {};
    var out = [];
    base.forEach(function (a) {
      if (!a || !a.id || vistos[a.id]) return;
      vistos[a.id] = 1;
      var o = ov[a.id] || {};
      var owner = o.owner || a.owner || 'yo';
      out.push({
        id: a.id,
        name: o.name || a.name,
        short: o.short || a.short || o.name || a.name,
        owner: owner,
        ownerName: (CFG.OWNERS || {})[owner] || owner,
        affectsDebt: a.affectsDebt || null,
        balance: a.balance != null ? a.balance : null,
        custom: !!a.custom,
        hidden: !!o.hidden
      });
    });
    out.sort(function (x, y) { return ownerRank(x.owner) - ownerRank(y.owner); });
    return todas ? out : out.filter(function (a) { return !a.hidden; });
  }

  /* Una cuenta por id, esté oculta o no: un movimiento viejo de una cuenta
     que hoy está escondida sigue necesitando su nombre para mostrarse. */
  function accountInfo(state, id) {
    var todas = accounts(state, true);
    for (var i = 0; i < todas.length; i++) if (todas[i].id === id) return todas[i];
    return null;
  }

  /* Agrupadas para pintar la lista: conjuntas arriba, luego cada persona. */
  function accountGroups(state, todas) {
    var ord = CFG.OWNER_ORDER || ['conjunta', 'esposa', 'yo'];
    var porDueno = {};
    accounts(state, todas).forEach(function (a) {
      (porDueno[a.owner] = porDueno[a.owner] || []).push(a);
    });
    var out = [];
    ord.concat(Object.keys(porDueno)).forEach(function (o) {
      if (!porDueno[o] || !porDueno[o].length) return;
      out.push({ owner: o, name: (CFG.OWNERS || {})[o] || o, accounts: porDueno[o] });
      porDueno[o] = null;
    });
    return out;
  }

  /* ---------------------------------------------------------------
     EFECTIVO CONTRA DEUDA
     El saldo de las cuentas no se deduce de los movimientos (nunca vas a
     capturar absolutamente todo): lo dice el banco y tú lo recapturas. Lo
     que sí hace la app es ponerlo frente a la deuda, porque tener dinero
     quieto al 1% mientras debes al 12.74% cuesta dinero cada mes.
     --------------------------------------------------------------- */
  function cashPosition(state, mKey) {
    var ov = state.cashBalances || {};
    var rows = accounts(state).filter(function (a) { return !a.affectsDebt; }).map(function (a) {
      var o = ov[a.id] || {};
      var bal = o.balance != null ? Number(o.balance) : (a.balance != null ? a.balance : null);
      return { id: a.id, name: a.name, short: a.short, owner: a.owner,
               ownerName: a.ownerName,
               balance: bal == null ? null : r2(bal),
               capturedAt: o.at || null, fromYou: o.balance != null };
    });
    var known = rows.filter(function (r) { return r.balance != null; });
    var total = r2(sum(known, function (r) { return r.balance; }));
    var deuda = householdDebt(state, mKey);
    var cf = cashflow(state, mKey);
    /* Colchón mínimo: un mes completo de obligaciones. Antes sumaba el TOPE de
       cada categoría, y los topes son deseos: unos muy por debajo de lo que
       gasta y otros muy por encima, así que la suma no era el mes de nadie y
       salía más alta de lo que gana en un mes bueno. Ahora usa lo que de
       verdad gasta en sus meses capturados, más los mínimos de la deuda. */
    var viv = vivirTipico(state, mKey);
    var colchon = r2(viv.monto + cf.plan.debtMin);
    var cara = deuda.rows.filter(function (d) { return d.apr != null && d.balance > 0; })
      .sort(function (a, b) { return b.apr - a.apr; })[0] || null;
    var libre = r2(total - colchon);
    return {
      rows: rows, total: total, byAccount: known.length, unknown: rows.length - known.length,
      debt: deuda.total, net: r2(total - deuda.total),
      cushion: colchon, cushionVivir: viv.monto, cushionMinimos: r2(cf.plan.debtMin),
      cushionMeses: viv.meses, cushionReal: viv.real, cushionDudoso: !!viv.dudoso,
      free: libre > 0 ? libre : 0,
      costliest: cara,
      /* Lo que te cuesta al año dejar ese excedente parado, a la tasa de tu
         deuda más cara. No es una proyección: es la tasa que ya estás pagando. */
      idleCost: (cara && libre > 0) ? r2(libre * cara.apr / 100) : 0
    };
  }

  /* ---------------------------------------------------------------
     AUDITORÍA DEL MES: ¿de dónde sale ese número?
     Un ingreso de $32,000 en un mes en que ganaste $3,600 no es un error de
     suma: es que entraron como "ingreso" cosas que no son ganancia —
     traspasos entre tus propias cuentas, el desembolso de un préstamo,
     devoluciones. Esto los saca a la luz uno por uno, con su monto, para
     que los quites en dos clics en vez de desconfiar de toda la app.
     --------------------------------------------------------------- */
  var TRASPASO_RE = /\b(transfer|traspaso|home\s*banking|overdraft|xfer|a2a)\b/i;

  function audit(state, mKey) {
    var txs = (state.transactions || []).filter(function (t) { return monthKey(t.date) === mKey; });
    var deCat = function (t) { return (CFG.itemsById[t.subId] || {}).catId; };

    /* Por fecha, lo último arriba. Ordenarlo por monto mezclaba los cheques
       de la misma quincena y no se podía seguir el hilo de lo que fue
       entrando. Si dos cayeron el mismo día, primero el más grande. */
    var ingresos = txs.filter(function (t) { return deCat(t) === '1'; })
      .sort(function (a, b) { return a.date === b.date ? b.amount - a.amount : (a.date < b.date ? 1 : -1); });

    /* El sueldo marca la escala: un "ingreso" varias veces mayor que tu
       cheque típico casi nunca es sueldo. */
    var cheques = ingresos.filter(function (t) { return t.subId === '1.1' || t.subId === '1.6'; })
      .map(function (t) { return t.amount; }).sort(function (a, b) { return a - b; });
    var tipico = cheques.length ? cheques[Math.floor(cheques.length / 2)] : 0;

    function marca(t) {
      var por = [];
      /* "Payment from ZELLE" también dice "home banking", pero ese sí es dinero
         que entró de otra persona: no es traspaso tuyo. */
      var esApp = /\b(zelle|venmo|cash\s*app|paypal)\b/i.test(t.merchant || '');
      if (!esApp && TRASPASO_RE.test(t.merchant || '')) por.push('dice "transfer": parece dinero tuyo cambiando de cuenta');
      if (t.subId === '1.7') por.push('depósito sin identificar');
      if (t.subId === '1.9') por.push('dinero prestado, no ganado');
      if (tipico && t.amount > tipico * 3 && t.subId !== '1.2' && t.subId !== '1.3') {
        por.push('es ' + Math.round(t.amount / tipico) + ' veces tu cheque típico (' + money(tipico) + ')');
      }
      return por;
    }

    var filas = ingresos.map(function (t) {
      var por = marca(t);
      return { id: t.id, date: t.date, subId: t.subId, name: (CFG.itemsById[t.subId] || {}).name || t.subId,
               merchant: t.merchant, amount: r2(t.amount), sospechoso: por.length > 0, porque: por };
    });

    var sueldo = r2(sum(ingresos.filter(function (t) { return t.subId === '1.1' || t.subId === '1.6'; }, 0), function (t) { return t.amount; }));
    var total  = r2(sum(ingresos, function (t) { return t.amount; }));
    var dudoso = r2(sum(filas.filter(function (f) { return f.sospechoso; }), function (f) { return f.amount; }));

    /* Gastos que también huelen a traspaso: inflan "auto y resto" igual. */
    var gastosRaros = txs.filter(function (t) {
      return ['2','3','4','5','6','7','8','9'].indexOf(deCat(t)) >= 0 &&
             TRASPASO_RE.test(t.merchant || '') && !/\b(zelle|venmo|cash\s*app|paypal)\b/i.test(t.merchant || '');
    }).sort(function (a, b) { return a.date === b.date ? b.amount - a.amount : (a.date < b.date ? 1 : -1); })
      .map(function (t) { return { id: t.id, date: t.date, subId: t.subId, merchant: t.merchant, amount: r2(t.amount) }; });

    /* La renta es el gasto más grande de la casa: si no aparece, no es que
       no se pagara, es que se pagó desde una cuenta que la app no tiene. */
    var renta = txs.filter(function (t) { return t.subId === '2.1'; });
    return {
      income: { rows: filas, total: total, sueldo: sueldo, otros: r2(total - sueldo), dudoso: dudoso,
                limpio: r2(total - dudoso), tipico: tipico },
      gastosRaros: gastosRaros,
      renta: { hay: renta.length > 0, monto: r2(sum(renta, function (t) { return t.amount; })) }
    };
  }

  /* ---------------------------------------------------------------
     QUIÉN PUSO Y QUIÉN GASTÓ
     Cada cuenta tiene dueño: tuya, de ella, o la conjunta. Con eso se puede
     ver de dónde salió el dinero del mes sin inventar nada: lo dice la
     cuenta del movimiento, no una suposición.
     --------------------------------------------------------------- */
  function ownerSplit(state, mKey) {
    var base = {};
    Object.keys(CFG.OWNERS || {}).forEach(function (k) {
      base[k] = { owner: k, name: CFG.OWNERS[k], income: 0, expense: 0, count: 0 };
    });
    var sinCuenta = { owner: '', name: 'Sin cuenta anotada', income: 0, expense: 0, count: 0 };
    (state.transactions || []).forEach(function (t) {
      if (monthKey(t.date) !== mKey) return;
      var acc = CFG.accountById[t.account];
      var row = acc && base[acc.owner] ? base[acc.owner] : sinCuenta;
      if (t.type === 'income') row.income = r2(row.income + t.amount);
      else row.expense = r2(row.expense + t.amount);
      row.count++;
    });
    var rows = Object.keys(base).map(function (k) { return base[k]; });
    if (sinCuenta.count) rows.push(sinCuenta);
    rows = rows.filter(function (r) { return r.count > 0; });
    var ti = r2(sum(rows, function (r) { return r.income; }));
    var te = r2(sum(rows, function (r) { return r.expense; }));
    rows.forEach(function (r) {
      r.net = r2(r.income - r.expense);
      r.incomeShare = ti > 0 ? r2(r.income / ti * 100) : null;
      r.expenseShare = te > 0 ? r2(r.expense / te * 100) : null;
    });
    return { rows: rows, income: ti, expense: te,
             /* Si solo hay movimientos de una persona, no es que la otra no gaste:
                es que faltan sus estados de cuenta. */
             onlyOne: rows.filter(function (r) { return r.owner; }).length <= 1 };
  }

  /* ---------------------------------------------------------------
     DEUDA DEL HOGAR
     Tú y tu esposa tienen cuentas y tarjetas separadas, pero la deuda se
     paga del mismo bolsillo. Pasar el gasto de tu Visa a la tarjeta de ella
     no baja nada: solo cambia de columna. Esta función suma las dos
     columnas para que la app te diga la verdad, y de paso mide cuánto del
     cupo llevas usado (arriba del 30% te castiga el score).
     --------------------------------------------------------------- */
  function householdDebt(state, mKey) {
    var prevKey = addMonths(mKey, -1);
    var rows = debtsActivas(state).map(function (d) {
      /* debtBalanceAt devuelve {from, balance, isSnapshot} o null */
      var b1 = debtBalanceAt(state, d.id, mKey);
      var b0 = debtBalanceAt(state, d.id, prevKey);
      var bal   = b1 ? b1.balance : null;
      var antes = b0 ? b0.balance : null;
      var lim   = d.limit != null ? d.limit : null;
      return {
        id: d.id, name: d.name, owner: d.owner || 'yo',
        ownerName: (CFG.OWNERS || {})[d.owner || 'yo'] || 'Yo',
        balance: bal, previous: antes,
        /* De cuándo es el número con el que se compara. Si el mes pasado no
           tiene saldo capturado, debtBalanceAt cae al saldo de arranque del
           plan, que puede ser de hace medio año: restarle eso y llamarlo
           "subió este mes" inventa un salto que nunca pasó. */
        previousFrom: b0 ? b0.from : null,
        previousIsSnapshot: !!(b0 && b0.isSnapshot),
        change: (bal != null && antes != null) ? r2(bal - antes) : null,
        limit: lim,
        used: (lim && bal != null) ? r2(bal / lim * 100) : null,
        free: (lim && bal != null) ? r2(lim - bal) : null,
        overLimit: !!(lim && bal != null && bal > lim),
        apr: apr(state, d.id),
        unknown: bal == null,
        note: d.limitNote || d.note || ''
      };
    });
    var known = rows.filter(function (r) { return !r.unknown; });
    var byOwner = {};
    Object.keys(CFG.OWNERS || {}).forEach(function (k) { byOwner[k] = 0; });
    known.forEach(function (r) { byOwner[r.owner] = r2((byOwner[r.owner] || 0) + r.balance); });
    var total = r2(sum(known, function (r) { return r.balance; }));
    var conAntes = rows.filter(function (r) { return r.change != null; });
    var antesTot = r2(sum(conAntes, function (r) { return r.previous; }));
    var hoyTot   = r2(sum(conAntes, function (r) { return r.balance; }));
    /* El cambio solo se puede llamar "de este mes" si TODO lo que se compara
       viene del mes pasado. Si alguna fila se compara contra algo más viejo,
       el total mide un tramo más largo y hay que decir desde cuándo. */
    var desde = null, delMes = conAntes.length > 0, todosMedidos = conAntes.length > 0;
    conAntes.forEach(function (r) {
      /* El saldo de ARRANQUE no es una medición del mes pasado, aunque su mes
         nominal caiga ahí: es la cifra con la que se montó el plan. Restarle
         eso a un saldo capturado hoy y llamarlo "subió este mes" inventa un
         salto que nunca ocurrió. Solo un snapshot del mes pasado lo permite. */
      if (!r.previousIsSnapshot) { todosMedidos = false; delMes = false; }
      else if (r.previousFrom !== prevKey) delMes = false;
      if (r.previousFrom && (desde === null || monthDiff(r.previousFrom, desde) > 0)) desde = r.previousFrom;
    });

    return {
      rows: rows, byOwner: byOwner, total: total,
      previousTotal: conAntes.length ? antesTot : null,
      change: conAntes.length ? r2(hoyTot - antesTot) : null,
      changeFrom: desde, changeIsMonth: delMes, changeAllSnapshots: todosMedidos,
      changeSnapshots: conAntes.filter(function (r) { return r.previousIsSnapshot; }).length,
      changeRows: conAntes.length,
      unknown: rows.length - known.length,
      limitTotal: r2(sum(known, function (r) { return r.limit || 0; })),
      /* Solo cuenta el cupo de lo que sí tiene cupo (las tarjetas), no los préstamos */
      usedTotal: (function () {
        var conCupo = known.filter(function (r) { return r.limit; });
        var lim = sum(conCupo, function (r) { return r.limit; });
        return lim ? r2(sum(conCupo, function (r) { return r.balance; }) / lim * 100) : null;
      })()
    };
  }

  function alerts(state, mKey) {
    var out = [];
    var cf = cashflow(state, mKey);
    var ro = rollup(state, mKey);
    var cards = cardActivity(state, mKey);
    /* Mes anterior al arranque del plan: es historia importada. Avisar "recorta"
       o "manda el cheque extra a deuda" sobre algo que ya pasó solo estorba;
       lo que sí sirve es ver en qué se fue el dinero. */
    var esHistorico = monthDiff(CFG.PLAN.startMonth, mKey) < 0;

    /* Esto va primero y va siempre, también en los meses de historia: un
       traspaso contado como ingreso ensucia el ingreso del mes, y sobre el
       ingreso se calcula todo lo demás. */
    var pares = crossAccountPairs(state, mKey);
    if (pares.length) {
      var suma = r2(pares.reduce(function (a, p) { return a + p.monto; }, 0));
      out.push({
        level: 'warn',
        title: pares.length === 1
          ? 'Un movimiento de ' + money(pares[0].monto) + ' parece un traspaso, no un ingreso'
          : pares.length + ' movimientos por ' + money(suma) + ' parecen traspasos, no ingresos',
        text: pares.slice(0, 4).map(function (p) {
          var ca = accountInfo(state, p.entrada.account) || { short: p.entrada.account };
          var cb = accountInfo(state, p.salida.account)  || { short: p.salida.account };
          return money(p.monto) + ' salió de ' + cb.short + ' y entró en ' + ca.short +
                 (p.dias ? ' ' + p.dias + ' día' + (p.dias > 1 ? 's' : '') + ' después' : ' el mismo día');
        }).join(' · ') + (pares.length > 4 ? ' · y ' + (pares.length - 4) + ' más' : '') +
          '. Es el mismo dinero cambiando de bolsillo: contarlo como ingreso te hace creer que ganaste de más. ' +
          'Cámbialos a "1.10 Traspaso entre tus cuentas" y el ingreso del mes queda limpio.',
        traspasos: pares.map(function (p) { return p.entrada.id; })
      });
    }
    if (esHistorico) {
      out.push({ level: 'info', title: 'Mes histórico',
        text: 'Esto ya pasó: aquí solo ves en qué se fue el dinero (' + money(ro.operating.real) +
              ' de gasto operativo, ' + money(ro.income.real) + ' de ingreso). El plan y las metas arrancan en ' +
              monthLabel(CFG.PLAN.startMonth) + '.' });
    }

    /* Solo es alarma cuando no alcanza ni portándote bien. Que el peor caso
       de gasto no quepa es normal: para eso están los topes. */
    if (!esHistorico && cf.verdict.code === 'over') {
      out.push({ level: 'danger', title: 'Este mes no alcanza',
        text: 'Con el ingreso proyectado de ' + money(cf.income.projected) + ', ni gastando el mínimo de todos tus ' +
              'topes alcanza: faltan ' + money(cf.shortfall) + '. Hay que recortar un tope o el mes se cubre con tarjeta.' });
    } else if (!esHistorico && cf.verdict.code === 'warn') {
      out.push({ level: 'warn', title: 'Mes ajustado: cuida los topes',
        text: 'Cuadra si te quedas cerca del mínimo de tus topes. Si gastas el máximo de todos, te faltarían ' +
              money(cf.gap) + '.' });
    }
    var faltanSaldo = [];
    debtsActivas(state).forEach(function (d) {
      var act = cards[d.id];
      if (act && act.purchases > 0) {
        out.push({ level: act.purchases > act.payments ? 'danger' : 'warn',
          title: 'Compraste ' + money(act.purchases) + ' con ' + d.name.split('·')[0].trim(),
          text: act.purchases > act.payments
            ? 'Pagaste ' + money(act.payments) + ' y cargaste ' + money(act.purchases) + ': tu deuda SUBIÓ ' + money(act.purchases - act.payments) + ' este mes.'
            : 'Cubierto por tus pagos de ' + money(act.payments) + '.' });
      }
      if (!esHistorico && CFG.debtById[d.id].needsInput && debtBalanceAt(state, d.id, mKey) === null) {
        faltanSaldo.push(d);
      }
    });

    /* Tres avisos seguidos que dicen lo mismo son un muro, no tres avisos: se
       juntan en uno que nombra las deudas y explica qué se pierde sin ellas. */
    if (faltanSaldo.length === 1) {
      out.push({ level: 'warn', title: 'Falta el saldo de ' + faltanSaldo[0].name,
        text: CFG.debtById[faltanSaldo[0].id].note });
    } else if (faltanSaldo.length > 1) {
      out.push({ level: 'warn',
        title: 'Faltan ' + faltanSaldo.length + ' saldos por capturar',
        text: faltanSaldo.map(function (d) { return d.name.split('·')[0].trim(); }).join(', ') +
              '. Mientras no estén, la proyección y la fecha de salida de deudas salen optimistas: ' +
              'esas deudas no se proyectan. Captúralos en Deudas → Capturar saldo real.' });
    }
    /* La deuda es una sola, aunque esté repartida en dos nombres. */
    var hog = householdDebt(state, mKey);
    var subieron = hog.rows.filter(function (r) { return r.change != null && r.change > 0.01; });
    var bajaron  = hog.rows.filter(function (r) { return r.change != null && r.change < -0.01; });
    if (subieron.length && bajaron.length && hog.change != null && hog.change > -0.01) {
      out.push({ level: 'danger', title: 'La deuda del hogar no bajó: solo cambió de tarjeta',
        text: 'Bajó ' + bajaron.map(function (r) { return r.name.split('·')[0].trim(); }).join(', ') +
              ' y subió ' + subieron.map(function (r) { return r.name.split('·')[0].trim() + ' (+' + money(r.change) + ')'; }).join(', ') +
              '. En total siguen debiendo ' + money(hog.total) + '. Mover el gasto a otra tarjeta solo cambia a quién le deben.' });
    }
    /* Una deuda con saldo pero sin tasa no se puede ordenar ni proyectar:
       no es un detalle, es lo que decide a cuál le pegas primero. */
    hog.rows.forEach(function (r) {
      if (!esHistorico && r.balance > 0 && r.apr == null) {
        out.push({ level: 'warn', title: 'Falta el APR de ' + r.name.split('·')[0].trim(),
          text: 'Tiene saldo de ' + money(r.balance) + ' pero sin la tasa no entra en el orden de avalancha: ' +
                'la app no puede saber si conviene pagarla antes que la Visa (12.74%). Míralo en tu estado y captúralo.' });
      }
    });

    var caja = cashPosition(state, mKey);
    if (!esHistorico && caja.total != null && caja.total < caja.cushion) {
      out.push({ level: 'warn', title: 'Tu colchón no llega a un mes',
        text: 'Entre tus cuentas tienes ' + money(caja.total) + ' y un mes completo (gastos al tope + mínimos de deuda) cuesta ' +
              money(caja.cushion) + '. Te falta ' + money(r2(caja.cushion - caja.total)) +
              ' para cubrir un mes sin tocar la tarjeta. Por eso cualquier imprevisto termina en la Visa.' });
    }
    if (!esHistorico && caja.free > 100 && caja.costliest) {
      out.push({ level: 'warn', title: money(caja.free) + ' parados mientras pagas ' + caja.costliest.apr.toFixed(2) + '% de interés',
        text: 'Tienes ' + money(caja.total) + ' en tus cuentas. Dejando ' + money(caja.cushion) +
              ' de colchón (un mes completo de gastos y mínimos), sobran ' + money(caja.free) +
              '. Ahí quietos te cuestan ' + money(caja.idleCost) + ' al año en interés de ' +
              caja.costliest.name.split('·')[0].trim() + ', porque ninguna cuenta de ahorro te paga eso.' });
    }

    hog.rows.forEach(function (r) {
      if (r.overLimit) {
        out.push({ level: 'danger', title: r.name.split('·')[0].trim() + ': el saldo no cabe en el cupo',
          text: 'Saldo ' + money(r.balance) + ' contra un cupo de ' + money(r.limit) + ' (' + r.used + '% usado). ' +
                'Uno de los dos datos está mal, o hay otra tarjeta además de esta. Corrígelo antes de confiar en el plan.' });
      } else if (r.used != null && r.used >= 30) {
        out.push({ level: 'warn', title: r.name.split('·')[0].trim() + ': ' + r.used + '% del cupo usado',
          text: 'Debes ' + money(r.balance) + ' de ' + money(r.limit) + '. Arriba del 30% el buró te baja el score aunque pagues a tiempo. ' +
                'Para volver al 30% tendrías que bajar a ' + money(r2(r.limit * 0.3)) + '.' });
      }
    });

    if (!esHistorico && cf.income.isFiveCheckMonth) {
      out.push({ level: 'good', title: 'Mes de 5 cheques',
        text: 'Este mes cobras ' + cf.income.expectedChecks + ' veces. El cheque extra (~' + money(cf.income.avgCheck) +
              ') no es para gastar: mándalo a 10.5 Abono extraordinario.' });
    }
    /* Los excesos por categoría van en UN solo aviso: la lista de arriba es
       para lo que cambia tu plan, no para repetir la tabla del mes. */
    var over = [];
    ro.cats.forEach(function (c) {
      if (['weekly', 'variable'].indexOf(c.kind) < 0) return;
      c.items.forEach(function (i) {
        if (i.status.code === 'over' && i.real > 0) {
          over.push({ name: i.name, real: i.real, cap: i.plan.max, by: r2(i.real - i.plan.max) });
        }
      });
    });
    if (over.length) {
      over.sort(function (a, b) { return b.by - a.by; });
      var tot = sum(over, function (o) { return o.by; });
      out.push({ level: 'warn',
        title: over.length === 1 ? '1 categoría por encima de su tope' : over.length + ' categorías por encima de su tope (' + money(tot) + ' de más)',
        text: over.slice(0, 6).map(function (o) {
          return o.name + ': ' + money(o.real) + ' de ' + money(o.cap) + ' (+' + money(o.by) + ')';
        }).join(' · ') + (over.length > 6 ? ' · y ' + (over.length - 6) + ' más' : '') });
    }
    var fnd = fundsState(state, mKey).filter(function (f) { return f.active && f.balance < 0; });
    fnd.forEach(function (f) {
      out.push({ level: 'warn', title: 'Fondo sobregirado: ' + f.name,
        text: 'Gastaste ' + money(f.spent) + ' y solo has aportado ' + money(f.contributed) + '. Faltan ' + money(-f.balance) + '.' });
    });
    return out;
  }

  function money(n) {
    return '$' + Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  var API = {
    r2: r2, sum: sum, money: money, clamp: clamp,
    monthKey: monthKey, monthLabel: monthLabel, monthLabelLong: monthLabelLong,
    addMonths: addMonths, monthList: monthList, monthDiff: monthDiff,
    daysInMonth: daysInMonth, weekOfMonth: weekOfMonth, weeksInMonth: weeksInMonth,
    weekRange: weekRange, paydaysInMonth: paydaysInMonth, todayISO: todayISO,
    effectivePlan: effectivePlan, incomeProjection: incomeProjection, avgCheck: avgCheck,
    checksRegistered: checksRegistered, cardActivity: cardActivity, resumenMes: resumenMes,
    mesNormal: mesNormal, vivirTipico: vivirTipico, mediana: mediana,
    sinClasificar: sinClasificar, pesoCajon: pesoCajon, CAJON: CAJON, canon: canon,
    debtPaymentsReal: debtPaymentsReal, debtBalanceAt: debtBalanceAt, debtDescartada: debtDescartada, debtsActivas: debtsActivas,
    apr: apr, minPay: minPay, isDebtActive: isDebtActive,
    fundMonthly: fundMonthly, fundsTotalMonthly: fundsTotalMonthly, fundsState: fundsState,
    rollup: rollup, ingresoLimpio: ingresoLimpio, cashflow: cashflow, amortize: amortize, whatIf: whatIf,
    trailing: trailing, recortes: recortes, merchantReport: merchantReport,
    possibleDuplicates: possibleDuplicates, lastEntered: lastEntered,
    crossAccountPairs: crossAccountPairs, fuelReport: fuelReport,
    householdDebt: householdDebt, cashPosition: cashPosition, ownerSplit: ownerSplit,
    accounts: accounts, accountInfo: accountInfo, accountGroups: accountGroups,
    audit: audit, alerts: alerts
  };

  root.FinEngine = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof globalThis !== 'undefined' ? globalThis : this);
