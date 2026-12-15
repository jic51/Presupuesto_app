/* ============================================================================
   ui-plan.js — Pestañas Deudas, Plan y Recortes, e Histórico.
   Incluye la gráfica de extinción de deuda (área apilada + crosshair).
   ============================================================================ */
(function (root) {
  'use strict';
  var CFG = root.FinConfig, E = root.FinEngine, U = root.FinUI;
  var M = E.money, esc = U.esc, attr = U.attr;

  /* Las series salen del catálogo de deudas: si agregas una, aparece sola.
     El orden de color está validado para daltonismo en claro y oscuro. */
  var SLOTS = ['var(--series-1)', 'var(--series-2)', 'var(--series-3)', 'var(--series-4)',
               'var(--series-5)', 'var(--series-6)'];
  var SERIES = CFG.DEBTS.slice().sort(function (a, b) { return a.priority - b.priority; })
    .map(function (d, i) {
      return { id: d.id, short: d.short || d.name, label: d.short || d.name, color: SLOTS[i % SLOTS.length] };
    });
  function refreshSeries(state) {
    SERIES.forEach(function (s) {
      var a = E.apr(state, s.id);
      s.label = s.short + (a == null ? '' : ' ' + a.toFixed(2) + '%');
    });
  }

  /* ===================== GRÁFICA DE EXTINCIÓN ===================== */
  function debtChart(am) {
    var sch = am.schedule;
    if (!sch.length) return '';
    /* Una deuda sin saldo capturado no dibuja banda ni ocupa leyenda. */
    var series = SERIES.filter(function (s) {
      return sch.some(function (r) { return r.balances[s.id] != null && r.balances[s.id] > 0; });
    });
    if (!series.length) return '<div class="empty">Sin deuda proyectada: captura los saldos reales arriba.</div>';
    var W = 1000, H = 268, L = 64, R = 56, T = 16, B = 34;
    var pw = W - L - R, ph = H - T - B;
    var maxTot = Math.max.apply(null, sch.map(function (r) { return r.totalDebt; }).concat([1]));
    var step = niceStep(maxTot / 4);
    var top = Math.ceil(maxTot / step) * step || step;

    var x = function (i) { return L + (sch.length === 1 ? 0 : (i / (sch.length - 1)) * pw); };
    var y = function (v) { return T + ph - (v / top) * ph; };

    /* Apilado: el borde superior del área es la deuda total */
    var cum = sch.map(function () { return 0; });
    var bands = series.map(function (s) {
      var lo = cum.slice();
      var hi = sch.map(function (r, i) {
        var v = r.balances[s.id] == null ? 0 : r.balances[s.id];
        cum[i] = E.r2(lo[i] + v);
        return cum[i];
      });
      var d = hi.map(function (v, i) { return (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(v).toFixed(1); }).join(' ') + ' ' +
              lo.slice().reverse().map(function (v, j) { var i = lo.length - 1 - j; return 'L' + x(i).toFixed(1) + ' ' + y(v).toFixed(1); }).join(' ') + ' Z';
      return { s: s, d: d, hi: hi, lo: lo };
    });

    var gridY = [], ticks = [];
    for (var v = 0; v <= top + 1; v += step) {
      gridY.push('<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v).toFixed(1) + '" y2="' + y(v).toFixed(1) +
                 '" stroke="var(--grid)" stroke-width="1"/>');
      ticks.push('<text x="' + (L - 8) + '" y="' + (y(v) + 4).toFixed(1) + '" text-anchor="end" font-size="10" fill="var(--ink-2)">' +
                 (v >= 1000 ? '$' + Math.round(v / 1000) + 'k' : '$' + v) + '</text>');
    }
    var xlab = [];
    sch.forEach(function (r, i) {
      if (i % 6 !== 0 && i !== sch.length - 1) return;
      xlab.push('<text x="' + x(i).toFixed(1) + '" y="' + (H - 12) + '" text-anchor="middle" font-size="10" fill="var(--ink-2)">' +
                esc(r.label) + '</text>');
    });

    /* Etiqueta directa dentro de cada banda, en el primer mes */
    var direct = bands.map(function (b) {
      var thick = b.hi[0] - b.lo[0];
      if (thick / top * ph < 16) return '';
      var yc = (y(b.hi[0]) + y(b.lo[0])) / 2;
      return '<text x="' + (L + 8) + '" y="' + (yc + 3).toFixed(1) + '" font-size="10.5" font-weight="700" fill="#ffffff">' +
             esc(b.s.short) + '</text>';
    }).join('');

    var freeMark = '';
    if (am.freeMonth) {
      var fi = sch.findIndex(function (r) { return r.month === am.freeMonth; });
      if (fi >= 0) {
        freeMark = '<line x1="' + x(fi).toFixed(1) + '" x2="' + x(fi).toFixed(1) + '" y1="' + T + '" y2="' + (T + ph) +
          '" stroke="var(--good)" stroke-width="2" stroke-dasharray="3 3"/>' +
          '<text x="' + (x(fi) - 6).toFixed(1) + '" y="' + (T + 12) + '" text-anchor="end" font-size="10.5" font-weight="700" fill="var(--good-text)">LIBRE ' + esc(E.monthLabel(am.freeMonth)) + '</text>';
      }
    }

    var hot = sch.map(function (r, i) {
      return '<rect class="hot" data-i="' + i + '" x="' + (x(i) - pw / (sch.length * 2) - 1).toFixed(1) + '" y="' + T +
        '" width="' + Math.max(4, pw / sch.length).toFixed(1) + '" height="' + ph + '" fill="transparent"/>';
    }).join('');

    return '<svg class="chart" id="debtChart" viewBox="0 0 ' + W + ' ' + H + '" role="img" ' +
      'aria-label="Área apilada de los tres saldos de deuda, de ' + esc(sch[0].label) + ' a ' + esc(sch[sch.length - 1].label) + '">' +
      gridY.join('') + ticks.join('') + xlab.join('') +
      bands.map(function (b) {
        return '<path d="' + b.d + '" fill="' + b.s.color + '" stroke="var(--surface-1)" stroke-width="2"/>';
      }).join('') +
      direct + freeMark +
      '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + (T + ph) + '" y2="' + (T + ph) + '" stroke="var(--axis)" stroke-width="1"/>' +
      '<line class="cross hide" x1="0" x2="0" y1="' + T + '" y2="' + (T + ph) + '" stroke="var(--ink-2)" stroke-width="1"/>' +
      hot + '</svg>' +
      '<div class="legend">' + series.map(function (s) {
        return '<span><i class="swatch" style="background:' + s.color + '"></i>' + esc(s.label) + '</span>';
      }).join('') + '<span class="mut">El borde superior es tu deuda total.</span></div>';
  }
  function niceStep(raw) {
    var p = Math.pow(10, Math.floor(Math.log10(Math.max(1, raw))));
    var n = raw / p;
    return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
  }

  /* ===================== PESTAÑA DEUDAS ===================== */
  function debtPanel(state, mKey) {
    refreshSeries(state);
    var am = state.__amort;
    var idx = Math.max(0, E.monthDiff(CFG.PLAN.startMonth, mKey));

    /* Tarjetas de saldo real editable */
    var cards = CFG.DEBTS.map(function (d) {
      var bal = E.debtBalanceAt(state, d.id, mKey);
      var ap = E.apr(state, d.id);
      var unknown = bal === null;
      var payoff = am.payoff[d.id];
      return '<div class="tile ' + (unknown ? 'alarm' : '') + '">' +
        '<div class="lab">' + esc(d.name) + '</div>' +
        '<div class="val">' + (unknown ? 'falta el saldo' : M(bal.balance)) + '</div>' +
        '<div class="hint">' + (ap == null ? 'APR sin capturar' : ap.toFixed(2) + '% APR') +
          ' · mínimo ' + M(E.minPay(state, d.id)) +
          (bal && bal.isSnapshot ? ' · saldo real de ' + esc(E.monthLabel(bal.from)) : ' · saldo de arranque') +
          (payoff ? '<br><b class="pos">se liquida en ' + esc(E.monthLabel(payoff)) + '</b>' : '') + '</div>' +
        '<div style="margin-top:.5rem"><button class="btn btn-sm" data-debt="' + attr(d.id) + '">Capturar saldo real</button></div>' +
        (d.needsInput && unknown ? '<div class="xs mut" style="margin-top:.4rem">' + esc(d.note) + '</div>' : '') +
        '</div>';
    }).join('');

    var rows = am.schedule.map(function (r, i) {
      return '<tr class="' + (r.month === mKey ? 'now' : '') + '">' +
        '<td class="b">' + esc(r.label) + '</td>' +
        '<td class="num">' + M(r.pool) + (r.squares ? '' : ' <span class="badge b-over">no cuadra</span>') + '</td>' +
        SERIES.map(function (s) {
          var b = r.balances[s.id];
          var p = r.lines[s.id] ? r.lines[s.id].payment : 0;
          return '<td class="num">' + (b == null ? '—' : (b > 0 ? M(b) : '<span class="badge b-ok">$0</span>')) +
                 (p > 0 ? '<br><span class="xs mut">pago ' + M(p) + '</span>' : '') + '</td>';
        }).join('') +
        '<td class="num" style="color:var(--critical-text)">' + M(r.interest) + '</td>' +
        '<td class="num pos b">' + M(Object.keys(r.lines).reduce(function (t, k) { return t + r.lines[k].payment; }, 0)) + '</td>' +
        '<td class="num b">' + (r.totalDebt > 0 ? M(r.totalDebt) : '<span class="badge b-ok">LIBRE</span>') + '</td>' +
        '<td class="num pos">' + M(r.savings) + '</td></tr>';
    }).join('');

    var sim = state.__whatIf;
    return '<div class="card"><h2>Saldos reales <span class="mut sm">la proyección arranca del último saldo que captures</span></h2>' +
      '<div class="tiles" style="margin:0">' + cards + '</div></div>' +

      '<div class="card"><h2>Extinción de la deuda — método avalancha' +
      '<span class="mut sm">' + (am.freeMonth ? 'libre en ' + esc(E.monthLabel(am.freeMonth)) + ' · interés total ' + M(am.totalInterest) : 'no se liquida en el horizonte') + '</span></h2>' +
      debtChart(am) + '</div>' +

      '<div class="card"><h2>Simulador: ¿qué pasa si abono más?</h2>' +
      '<div class="row3">' +
        '<div class="fld"><label for="simExtra">Abono extra cada mes ($)</label><input type="number" id="simExtra" min="0" step="10" value="' + (state.__simExtra || 0) + '"></div>' +
        '<div class="fld"><label for="simLumpMonth">Mes del pago único</label><select id="simLumpMonth">' +
          E.monthList(CFG.PLAN.startMonth, CFG.PLAN.months).map(function (m) {
            return '<option value="' + attr(m) + '"' + (state.__simLumpMonth === m ? ' selected' : '') + '>' + esc(E.monthLabel(m)) + '</option>';
          }).join('') + '</select></div>' +
        '<div class="fld"><label for="simLump">Pago único ($) — por ejemplo tu reembolso de taxes</label><input type="number" id="simLump" min="0" step="100" value="' + (state.__simLump || 0) + '"></div>' +
      '</div>' +
      (sim ? '<table><tr><td>Hoy</td><td class="num b">' + (sim.base.months != null ? sim.base.months + ' meses · libre en ' + esc(E.monthLabel(sim.base.freeMonth)) : 'no se liquida') +
             '</td><td class="num">interés ' + M(sim.base.interest) + '</td></tr>' +
             '<tr><td>Con lo que simulas</td><td class="num b pos">' + (sim.test.months != null ? sim.test.months + ' meses · libre en ' + esc(E.monthLabel(sim.test.freeMonth)) : 'no se liquida') +
             '</td><td class="num">interés ' + M(sim.test.interest) + '</td></tr>' +
             '<tr class="tot"><td>Ganas</td><td class="num b pos">' + (sim.monthsSaved || 0) + ' meses menos</td>' +
             '<td class="num b pos">' + M(sim.interestSaved) + ' de interés</td></tr></table>' : '') +
      '</div>' +

      '<div class="card"><h2>Tabla mes a mes <span class="mut sm">el excedente de un mes sin deuda se va al ahorro, no se pierde</span></h2>' +
      '<div class="tscroll" style="max-height:620px;overflow-y:auto"><table><thead><tr>' +
      '<th>Mes</th><th class="num">Presupuesto</th>' + SERIES.map(function (s) { return '<th class="num">' + esc(s.label) + '</th>'; }).join('') +
      '<th class="num">Interés</th><th class="num">Pagado</th><th class="num">Deuda total</th><th class="num">Ahorro acum.</th>' +
      '</tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<p class="sm mut" style="margin-top:.6rem">Interés total del plan: <b>' + M(am.totalInterest) + '</b> · ' +
      'Ahorro acumulado al final: <b class="pos">' + M(am.schedule[am.schedule.length - 1].savings) + '</b>' +
      (am.unknownDebts.length ? ' · <span class="neg">' + am.unknownDebts.length + ' deuda(s) fuera de la proyección por falta de saldo; su mínimo de ' +
        M(am.schedule[0].minReserved) + '/mes sí está reservado.</span>' : '') + '</p></div>';
  }

  /* ===================== PESTAÑA PLAN Y RECORTES ===================== */
  function planPanel(state, mKey) {
    var cp = E.cutPlan(state, mKey, 3);
    var funds = E.fundsState(state, mKey);
    var cf = E.cashflow(state, mKey);

    var cut = cp.rows.length
      ? '<div class="tscroll"><table><thead><tr><th>De dónde sacar</th><th class="num">Promedio real</th><th class="num">Tu tope</th><th class="num">Recuperable al mes</th></tr></thead><tbody>' +
        cp.rows.map(function (r) {
          return '<tr><td>' + esc(r.name) + '<br><span class="xs mut">' + esc(r.catTitle) + (r.hint ? ' · ' + esc(r.hint) : '') + '</span></td>' +
            '<td class="num">' + M(r.avg) + ' <span class="xs mut">/' + esc(r.unit) + '</span></td><td class="num">' + M(r.cap) + ' <span class="xs mut">/' + esc(r.unit) + '</span></td>' +
            '<td class="num b pos">' + M(r.recoverable) + '</td></tr>';
        }).join('') +
        '<tr class="tot"><td>TOTAL RECUPERABLE AL MES</td><td></td><td></td><td class="num b pos">' + M(cp.totalRecoverable) + '</td></tr>' +
        '</tbody></table></div>' +
        (cp.impact && cp.impact.monthsSaved ? '<p class="sm" style="margin-top:.6rem">Si recortas esos <b>' + M(cp.totalRecoverable) +
          '/mes</b> y los mandas a deuda, sales <b class="pos">' + cp.impact.monthsSaved + ' meses antes</b> y ahorras <b class="pos">' +
          M(cp.impact.interestSaved) + '</b> de interés.</p>' : '')
      : '<div class="empty">Con los últimos 3 meses registrados no hay categorías por encima de su tope. Captura más movimientos y aquí aparecerá de dónde recortar.</div>';

    var fundRows = funds.map(function (f) {
      return '<tr><td>' + esc(f.name) + '<br><span class="xs mut">' + esc(f.hint) + '</span></td>' +
        '<td class="num"><input type="number" class="fundMo" data-fund="' + attr(f.id) + '" value="' + f.monthly + '" min="0" step="1" style="width:84px;text-align:right"></td>' +
        '<td class="num">' + M(f.contributed) + '</td>' +
        '<td class="num">' + M(f.spent) + '</td>' +
        '<td class="num b ' + U.cls(f.balance) + '">' + U.signed(f.balance) + '</td></tr>';
    }).join('');

    var capRows = [];
    CFG.CATALOG.forEach(function (c) {
      if (['fixed', 'weekly', 'variable'].indexOf(c.kind) < 0) return;
      capRows.push('<tr class="cat"><td colspan="4">' + esc(c.id + '. ' + c.title) + '</td></tr>');
      c.items.forEach(function (i) {
        if (i.kind === 'fund') return;
        var p = E.effectivePlan(state, mKey, i.id);
        var per = p.weekly ? 'por semana' : 'por mes';
        var vmin = p.weekly ? p.weekly.min : p.min, vmax = p.weekly ? p.weekly.max : p.max;
        capRows.push('<tr class="sub"><td>' + esc(i.id + ' ' + i.name) + '<br><span class="xs mut">' + esc(per) + ' · fuente: ' + esc(p.source) + '</span></td>' +
          '<td class="num"><input type="number" class="capMin" data-item="' + attr(i.id) + '" value="' + vmin + '" min="0" step="1" style="width:82px;text-align:right"></td>' +
          '<td class="num"><input type="number" class="capMax" data-item="' + attr(i.id) + '" value="' + vmax + '" min="0" step="1" style="width:82px;text-align:right"></td>' +
          '<td class="num mut xs">' + (p.weekly ? '= ' + M(p.max) + '/mes (' + p.weeks + ' sem)' : '') + '</td></tr>');
      });
    });

    return '<div class="card"><h2>De dónde sacar para pagar más rápido' +
      '<span class="mut sm">promedio real de los 3 meses anteriores contra tu tope</span></h2>' + cut + '</div>' +

      '<div class="card"><h2>Fondos de reserva <span class="mut sm">para lo que no es mensual: DMV, aceite, reparaciones, regalos</span></h2>' +
      '<div class="hint-box">Aportas un poco cada mes. Cuando llega el gasto (cambio de aceite, placas, una llanta) lo registras en su sub-ítem y sale del fondo, no de tu mes. Total actual: <b>' + M(cf.plan.funds) + '/mes</b>.</div>' +
      '<div class="tscroll"><table><thead><tr><th>Fondo</th><th class="num">Aporte/mes</th><th class="num">Acumulado</th><th class="num">Gastado</th><th class="num">Disponible</th></tr></thead>' +
      '<tbody>' + fundRows + '</tbody></table></div></div>' +

      '<div class="card"><h2>Topes del plan <span class="mut sm">se guardan para todos los meses · las semanales se multiplican por las semanas de cada mes</span></h2>' +
      '<div class="tscroll" style="max-height:560px;overflow-y:auto"><table><thead><tr><th>Sub-ítem</th><th class="num">Mínimo</th><th class="num">Máximo</th><th></th></tr></thead>' +
      '<tbody>' + capRows.join('') + '</tbody></table></div>' +
      '<div style="margin-top:.7rem;display:flex;gap:.5rem;flex-wrap:wrap">' +
      '<button class="btn" id="capReset">Volver a los topes sugeridos</button>' +
      '<span class="sm mut">Cambia un número y se guarda al salir del campo.</span></div></div>';
  }

  /* ===================== PESTAÑA HISTÓRICO ===================== */
  function historyPanel(state, mKey, monthRange) {
    var am = state.__amort;
    /* monthRange puede incluir meses anteriores al plan (estados de cuenta importados). */
    var months = monthRange && monthRange.length ? monthRange : E.monthList(CFG.PLAN.startMonth, CFG.PLAN.months);
    var rows = months.map(function (m) {
      var i = E.monthDiff(CFG.PLAN.startMonth, m);
      var ro = E.rollup(state, m);
      var cf = E.cashflow(state, m);
      var r = am.schedule[i] || null;   /* null = mes histórico, sin proyección */
      var cat = function (id) { var c = ro.cats.filter(function (x) { return x.id === id; })[0]; return c || { planMax: 0, real: 0 }; };
      var has = ro.income.real > 0 || ro.operating.real > 0;
      return '<tr class="' + (m === mKey ? 'now' : '') + '">' +
        '<td class="b"><button class="btn btn-sm" data-goto="' + attr(m) + '">' + esc(E.monthLabel(m)) + '</button>' +
          (cf.income.isFiveCheckMonth ? '<br><span class="xs pos">5 cheques</span>' : '') + '</td>' +
        cell(cf.income.projected, ro.income.real, true, !r) +
        cell(cat('2').planMax, cat('2').real, false, !r) +
        cell(cat('3').planMax, cat('3').real, false, !r) +
        cell(cat('4').planMax, cat('4').real, false, !r) +
        cell(E.r2(cat('5').planMax + cat('6').planMax + cat('7').planMax + cat('8').planMax + cat('9').planMax),
             E.r2(cat('5').real + cat('6').real + cat('7').real + cat('8').real + cat('9').real), false, !r) +
        cell(r ? Object.keys(r.lines).reduce(function (t, k) { return t + r.lines[k].payment; }, 0) : 0, cat('10').real, false, !r) +
        '<td class="num b">' + (!r ? '<span class="mut">—</span>' : r.totalDebt > 0 ? M(r.totalDebt) : '<span class="badge b-ok">LIBRE</span>') + '</td>' +
        '<td class="num pos">' + (r ? M(r.savings) : M(cat('11').real)) + '</td>' +
        '<td>' + (!has ? '<span class="badge b-idle">sin datos</span>'
                       : !r ? '<span class="badge b-idle">histórico</span>'
                       : ro.operating.real <= ro.operating.planMax ? '<span class="badge b-ok">en plan</span>'
                       : '<span class="badge b-over">pasado</span>') + '</td>' +
        '</tr>';
    }).join('');

    return '<div class="card"><h2>' + months.length + ' meses — plan contra real' +
      '<span class="mut sm">' + esc(E.monthLabel(months[0])) + ' a ' + esc(E.monthLabel(months[months.length - 1])) + '</span></h2>' +
      '<div class="hint-box">Todos los números de plan se calculan con tus topes y tus días de pago reales: ninguno está escrito a mano.</div>' +
      '<div class="tscroll" style="max-height:640px;overflow-y:auto"><table><thead><tr>' +
      '<th>Mes</th><th class="num">Ingreso</th><th class="num">Vivienda</th><th class="num">Súper</th>' +
      '<th class="num">Comer fuera</th><th class="num">Auto y resto</th><th class="num">Deuda</th>' +
      '<th class="num">Deuda total</th><th class="num">Ahorro</th><th>Estado</th>' +
      '</tr></thead><tbody>' + rows + '</tbody></table></div></div>';

    /* En un mes histórico no hay plan contra qué comparar: el plan arranca después.
       Mostrar una proyección sobre el pasado sería inventar una meta que nunca existió. */
    function cell(plan, real, isIncome, esHist) {
      if (esHist) return '<td class="num"><span class="mut">—</span><br><b>' + M(real) + '</b></td>';
      var d = isIncome ? E.r2(real - plan) : E.r2(plan - real);
      return '<td class="num"><span class="mut">' + M(plan) + '</span><br><b class="' + (real ? U.cls(d) : 'mut') + '">' + M(real) + '</b></td>';
    }
  }

  root.FinUIPlan = { debtPanel: debtPanel, planPanel: planPanel, historyPanel: historyPanel, debtChart: debtChart, SERIES: SERIES };
})(typeof globalThis !== 'undefined' ? globalThis : this);
