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

    var hogar = E.householdDebt(state, mKey);

    /* Tarjetas de saldo real editable */
    var cards = CFG.DEBTS.map(function (d) {
      var bal = E.debtBalanceAt(state, d.id, mKey);
      var ap = E.apr(state, d.id);
      var unknown = bal === null;
      var payoff = am.payoff[d.id];
      var hr = hogar.rows.filter(function (x) { return x.id === d.id; })[0] || {};
      /* Barra de cupo: lo que de verdad te mira el buró. Arriba del 30% es
         amarillo, pasado el cupo es rojo aunque pagues puntual. */
      var cupo = '';
      if (hr.limit) {
        var pct = Math.min(100, Math.max(0, hr.used || 0));
        var cls = hr.overLimit ? 'o' : (hr.used >= 30 ? 'w' : 'g');
        cupo = '<div class="bar" title="' + attr((hr.used || 0) + '% del cupo usado') + '"><i class="' + cls +
               '" style="width:' + pct.toFixed(1) + '%"></i></div>' +
               '<div class="xs mut">' + (hr.used || 0) + '% de un cupo de ' + M(hr.limit) +
               (hr.overLimit ? ' — <b class="neg">el saldo no cabe en el cupo</b>' : ' · te queda ' + M(hr.free)) + '</div>';
      }
      return '<div class="tile ' + (unknown || hr.overLimit ? 'alarm' : '') + '">' +
        '<div class="lab">' + esc(d.name) + ' <span class="xs mut">(' + esc(hr.ownerName || 'Yo') + ')</span></div>' +
        '<div class="val">' + (unknown ? 'falta el saldo' : M(bal.balance)) + '</div>' +
        cupo +
        '<div class="hint">' + (ap == null ? 'APR sin capturar' : ap.toFixed(2) + '% APR') +
          ' · mínimo ' + M(E.minPay(state, d.id)) +
          (d.dueDay ? ' el ' + d.dueDay + ' de cada mes' : '') +
          (bal && bal.isSnapshot ? ' · saldo real de ' + esc(E.monthLabel(bal.from)) : ' · saldo de arranque') +
          (hr.change ? '<br>' + (hr.change > 0 ? '<b class="neg">subió ' + M(hr.change) : '<b class="pos">bajó ' + M(-hr.change)) + ' contra el mes pasado</b>' : '') +
          (payoff ? '<br><b class="pos">se liquida en ' + esc(E.monthLabel(payoff)) + '</b>' : '') + '</div>' +
        '<div style="margin-top:.5rem"><button class="btn btn-sm" data-debt="' + attr(d.id) + '">Capturar saldo real</button>' +
          /* Si la deuda no existe, decirlo tiene que ser tan fácil como
             capturarla. Mientras la app la dé por viva reserva su mínimo cada
             mes y deja la proyección en "optimista" para siempre. */
          (d.needsInput ? ' <button class="btn btn-sm" data-nodebt="' + attr(d.id) + '" ' +
             'title="Quítala del plan: no reserva su mínimo ni la cuenta como pendiente">No tengo esta deuda</button>' : '') +
          '</div>' +
        (d.needsInput && (unknown || ap == null) ? '<div class="xs mut" style="margin-top:.4rem">' + esc(d.note) + '</div>' : '') +
        '</div>';
    }).join('');

    var rows = am.schedule.map(function (r, i) {
      return '<tr class="' + (r.month === mKey ? 'now' : '') + '">' +
        '<td class="b">' + esc(r.label) + '</td>' +
        '<td class="num">' + M(r.pool) +
          (r.verdict && r.verdict.code !== 'ok'
            ? ' <span class="badge ' + (r.verdict.code === 'over' ? 'b-over' : 'b-warn') + '" title="' +
              attr(r.verdict.detail) + '">' + esc(r.verdict.text) + '</span>'
            : '') + '</td>' +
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

    /* Lo que tienes contra lo que deben. Los saldos los capturas tú porque el
       banco es la única fuente real: la app no los inventa de los movimientos. */
    var caja = E.cashPosition(state, mKey);
    var cajaRows = caja.rows.map(function (r) {
      return '<tr><td>' + esc(r.short || r.name) + '<br><span class="xs mut">' + esc(r.ownerName) +
        (r.capturedAt ? ' · capturado el ' + esc(r.capturedAt) : (r.balance != null ? ' · saldo de arranque' : '')) + '</span></td>' +
        '<td class="num"><input type="number" class="cashBal" data-cash="' + attr(r.id) + '" step="0.01" placeholder="sin dato" ' +
          'value="' + (r.balance != null ? r.balance : '') + '" style="width:110px;text-align:right"></td></tr>';
    }).join('');

    var cajaCard = '<div class="card"><h2>Lo que tienes contra lo que deben' +
      '<span class="mut sm">captura el saldo que diga el banco; vacío = sin dato</span></h2>' +
      '<div class="tiles" style="margin:0 0 .7rem">' +
        '<div class="tile"><div class="lab">En tus cuentas</div><div class="val">' + M(caja.total) + '</div>' +
          '<div class="hint">' + (caja.unknown ? caja.unknown + ' cuenta(s) sin saldo capturado' : 'todas capturadas') + '</div></div>' +
        '<div class="tile"><div class="lab">Deuda del hogar</div><div class="val neg">' + M(caja.debt) + '</div><div class="hint">lo de los dos, Antonella y Jose</div></div>' +
        '<div class="tile ' + (caja.net < 0 ? 'alarm' : '') + '"><div class="lab">Si pagaras todo hoy' +
          U.info('Es el dinero de tus cuentas menos toda la deuda. En negativo quiere decir que, si hoy vaciaras ' +
                 'las cuentas para pagar, seguirías debiendo esa cantidad. No es un gasto ni algo que pasó este ' +
                 'mes: es la foto de dónde estás parado. Sube cada vez que pagas deuda o ahorras.',
                 'Qué es este número') + '</div>' +
          '<div class="val ' + U.cls(caja.net) + '">' + U.signed(caja.net) + '</div>' +
          '<div class="hint">' + (caja.net < 0 ? 'te seguiría faltando eso' : 'te sobraría eso') + '</div></div>' +
        '<div class="tile ' + (caja.cushionDudoso ? 'alarm' : '') + '"><div class="lab">Un mes completo' +
          U.info((caja.cushionDudoso
                 ? 'Ahora mismo no se puede calcular: la cuenta sale en ' + M(caja.cushionVivir) + ' de vivir al mes, ' +
                   'muy por encima de lo que ingresas, y eso no se sostiene. Hay meses con movimientos mal ' +
                   'importados. Mira "¿Y en un mes normal?" en la pestaña Mes: ahí te dice qué mes revisar. '
                 : '') +
                 'Todo lo que tienes que pagar en un mes: ' + M(caja.cushionVivir) + ' de vivir' +
                 (caja.cushionReal ? ' (lo que de verdad gastaste en tus últimos ' + caja.cushionMeses + ' mes(es))'
                                   : ' (la suma de tus topes, porque aún no hay meses capturados)') +
                 ' más ' + M(caja.cushionMinimos) + ' de mínimos de deuda. Es lo que necesitarías tener guardado ' +
                 'para aguantar un mes sin que entre un solo cheque.',
                 'Qué es este número') + '</div>' +
          '<div class="val">' + (caja.cushionDudoso ? '—' : M(caja.cushion)) + '</div>' +
          '<div class="hint">' + (caja.cushionDudoso
            ? 'no se puede calcular: hay meses con datos mal importados'
            : caja.total >= caja.cushion ? 'lo tienes cubierto' : 'te faltan ' + M(E.r2(caja.cushion - caja.total))) + '</div></div>' +
      '</div>' +
      '<div class="tscroll"><table><thead><tr><th>Cuenta</th><th class="num">Saldo</th></tr></thead><tbody>' + cajaRows + '</tbody></table></div>' +
      (caja.free > 0 && caja.costliest
        ? '<div class="hint-box">Pasando el colchón te sobran <b>' + M(caja.free) + '</b>. Parados te cuestan <b>' + M(caja.idleCost) +
          ' al año</b> en interés de ' + esc(caja.costliest.name.split('·')[0].trim()) + ' (' + caja.costliest.apr.toFixed(2) +
          '%): ninguna cuenta de ahorro paga esa tasa.</div>'
        : '<div class="hint-box">Primero el colchón de un mes, después abonos extra. Sin colchón, el primer imprevisto vuelve a la tarjeta.</div>') +
      '</div>';

    /* Resumen del hogar: la deuda es una sola aunque esté en dos nombres. */
    var porDueno = Object.keys(CFG.OWNERS).filter(function (k) { return hogar.byOwner[k] > 0; })
      .map(function (k) { return esc(CFG.OWNERS[k]) + ': <b>' + M(hogar.byOwner[k]) + '</b>'; }).join(' · ');

    var sim = state.__whatIf;
    /* El cheque de un mes de cinco cheques: su palanca más grande y la que
       ya tiene. Sale del promedio real de sus cheques, no de un número fijo. */
    var chequeExtra = Math.round(E.incomeProjection(state, mKey).avgCheck || 0);

    return cajaCard +
      '<div class="card"><h2>Deuda del hogar' +
      '<span class="mut sm">' + (hogar.change == null ? 'aún no hay mes anterior para comparar'
        /* "subió un dineral este mes" en un mes en que pagó de más: el número
           comparaba el saldo capturado de hoy contra el saldo de ARRANQUE del
           plan, que puede ser de hace medio año. Eso no pasó este mes. */
        : (function () {
            var cuando = hogar.changeIsMonth ? ' este mes'
                       : hogar.changeAllSnapshots && hogar.changeFrom ? ' desde ' + esc(E.monthLabel(hogar.changeFrom))
                       : ' contra el saldo de arranque';
            return hogar.change > 0.01 ? 'subió ' + M(hogar.change) + cuando
                 : hogar.change < -0.01 ? 'bajó ' + M(-hogar.change) + cuando
                 : 'igual que el mes pasado';
          })()) + '</span></h2>' +
      (hogar.change != null && !hogar.changeIsMonth
        ? '<p class="sm mut" style="margin:0 0 .6rem"><b>Esto no es lo que gastaste este mes.</b> ' +
          (hogar.changeAllSnapshots
            ? 'Es la diferencia contra la última vez que capturaste saldos, que fue hace más de un mes.'
            : 'Es la diferencia contra el saldo con el que arrancó el plan, que puede ser de hace meses: ' +
              'parte de esa subida ya existía antes de este mes.') +
          ' Captura los saldos todos los meses y este número pasa a ser el del mes.</p>'
        : '') +
      '<div class="val" style="font-size:1.8rem">' + M(hogar.total) + '</div>' +
      '<p class="sm">' + (porDueno || 'Sin saldos capturados') +
      (hogar.unknown ? ' · <span class="mut">' + hogar.unknown + ' sin saldo capturado</span>' : '') + '</p>' +
      '<p class="sm mut">Tú y tu esposa tienen cuentas y tarjetas separadas, pero esto se paga del mismo bolsillo: ' +
      'pasar una compra de tu Visa a la tarjeta de ella no baja este número, solo lo cambia de columna. ' +
      'Lo único que lo baja es pagar más de lo que cargas.</p>' +
      '</div>' +

      '<div class="card"><h2>Saldos reales <span class="mut sm">la proyección arranca del último saldo que captures</span></h2>' +
      '<div class="tiles" style="margin:0">' + cards + '</div></div>' +

      '<div class="card"><h2>Cómo se va acabando la deuda' +
      U.info('Se paga el mínimo de todas y lo que sobra va completo a la que cobra la tasa más alta. ' +
             'Cuando esa queda en cero, todo su pago pasa a la siguiente más cara, y así: cada deuda que ' +
             'cae hace más grande el pago de la que sigue. Se le llama avalancha, y es la forma de pagar ' +
             'menos interés en total. Si dos cobran lo mismo, primero la tarjeta, porque su cupo se libera ' +
             'y eso ayuda a tu score.', 'Por qué se pagan en este orden') +
      '<span class="mut sm">' + (am.freeMonth ? 'libre en ' + esc(E.monthLabel(am.freeMonth)) + ' · interés total ' + M(am.totalInterest) : 'no se liquida en el horizonte') + '</span></h2>' +
      debtChart(am) + '</div>' +

      '<div class="card"><h2>Simulador: ¿qué pasa si abono más?' +
      U.info('Aquí pruebas, no cambias nada. Escribes cuánto abonarías de más y la app recalcula en qué mes ' +
             'saldrías de deudas y cuánto interés te ahorras. Nada de esto se guarda ni modifica tu plan: ' +
             'es para ver si vale la pena el esfuerzo antes de hacerlo.', 'Para qué sirve el simulador') +
      '<span class="mut sm">no cambia nada: solo te enseña el resultado</span></h2>' +
      '<div class="row3">' +
        '<div class="fld"><label for="simExtra">Abono extra cada mes ($)</label><input type="number" id="simExtra" min="0" step="10" value="' + (state.__simExtra || 0) + '"></div>' +
        '<div class="fld"><label for="simLumpMonth">Mes del pago único</label><select id="simLumpMonth">' +
          E.monthList(CFG.PLAN.startMonth, CFG.PLAN.months).map(function (m) {
            return '<option value="' + attr(m) + '"' + (state.__simLumpMonth === m ? ' selected' : '') + '>' + esc(E.monthLabel(m)) + '</option>';
          }).join('') + '</select></div>' +
        '<div class="fld"><label for="simLump">Pago único ($)</label><input type="number" id="simLump" min="0" step="100" value="' + (state.__simLump || 0) + '">' +
          '<span class="xs mut">un reembolso de taxes, un bono, la venta de algo</span></div>' +
      '</div>' +

      /* Tres pruebas de un toque. Un campo vacío no invita a nada; un botón que
         dice "tu cheque extra" sí, y es justo la palanca que él tiene. */
      '<div class="chips" style="margin:.1rem 0 .7rem">' +
        '<button type="button" class="chip" data-sim="50">Probar con $50 al mes</button>' +
        '<button type="button" class="chip" data-sim="100">Con $100 al mes</button>' +
        (chequeExtra > 0 ? '<button type="button" class="chip" data-sim="' + attr(chequeExtra) +
           '">Con tu cheque extra (' + M(chequeExtra) + ')</button>' : '') +
        '<button type="button" class="chip" data-sim="0">Borrar la prueba</button>' +
      '</div>' +

      (sim ? simTabla(sim) :
        '<p class="sm mut">Escribe un número arriba —o toca uno de los botones— y aquí abajo te digo ' +
        'cuántos meses te adelanta y cuánto interés te ahorra.</p>') +
      '</div>' +

      '<div class="card"><h2>Tabla mes a mes <span class="mut sm">el excedente de un mes sin deuda se va al ahorro, no se pierde</span></h2>' +
      /* La explicación estaba debajo de 37 filas, donde nadie llega. Las dos
         preguntas que hace esta tabla al verla se contestan antes de verla. */
      '<p class="sm mut" style="margin:0 0 .7rem">La columna <b>Presupuesto</b> es el mismo número todos los meses ' +
      'porque es el plan: lo que calculaste que puedes mandar a deudas cada mes. No cambia solo; cambia cuando ' +
      'cambias tus topes o tu ingreso. La etiqueta de al lado dice si ese mes cuadra: ' +
      '<span class="badge b-warn">ajustado</span> cuadra si te quedas cerca del mínimo de tus topes, y ' +
      '<span class="badge b-over">faltan $X</span> es que <b>no alcanza ni gastando el mínimo</b> — sale desde el ' +
      'primer mes porque los pagos mínimos de todas tus deudas juntas ya pasan ese presupuesto. ' +
      'Pasa el cursor por encima de una fila para ver las cuentas.</p>' +
      '<div class="tscroll" style="max-height:620px;overflow-y:auto"><table><thead><tr>' +
      '<th>Mes</th><th class="num">Presupuesto</th>' + SERIES.map(function (s) { return '<th class="num">' + esc(s.label) + '</th>'; }).join('') +
      '<th class="num">Interés</th><th class="num">Pagado</th><th class="num">Deuda total</th><th class="num">Ahorro acum.</th>' +
      '</tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<p class="sm mut" style="margin-top:.6rem">Interés total del plan: <b>' + M(am.totalInterest) + '</b> · ' +
      'Ahorro acumulado al final: <b class="pos">' + M(am.schedule[am.schedule.length - 1].savings) + '</b>' +
      (am.unknownDebts.length
        ? ' · <span class="neg">' + am.unknownDebts.length + ' deuda(s) fuera de la proyección porque no has capturado su saldo' +
          (am.schedule[0].minReserved > 0
            ? '; su mínimo de ' + M(am.schedule[0].minReserved) + '/mes sí está apartado.'
            : ', y tampoco sabemos su pago mínimo, así que no hay nada apartado para ellas.') + '</span>'
        : '') + '</p>' +
      '</div>';
  }

  /* El resultado de la simulación, en frases, no en una tabla de números
     sueltos. "Ganas 7 meses menos" no es español; "sales 7 meses antes" sí. */
  function simTabla(sim) {
    var hoy  = sim.base.months != null
      ? sim.base.months + ' meses más, hasta ' + esc(E.monthLabel(sim.base.freeMonth))
      : 'con este plan no se acaba';
    var con  = sim.test.months != null
      ? sim.test.months + ' meses más, hasta ' + esc(E.monthLabel(sim.test.freeMonth))
      : 'aun así no se acaba';
    var meses = sim.monthsSaved || 0;
    var plata = sim.interestSaved || 0;

    var veredicto;
    if (meses > 0 && plata > 0) {
      veredicto = '<b class="pos">Sales ' + meses + ' mes' + (meses > 1 ? 'es' : '') + ' antes</b> y te ahorras <b class="pos">' +
                  M(plata) + '</b> de interés.';
    } else if (plata > 0) {
      veredicto = 'No adelanta ningún mes completo, pero te ahorras <b class="pos">' + M(plata) + '</b> de interés.';
    } else if (meses > 0) {
      veredicto = '<b class="pos">Sales ' + meses + ' mes' + (meses > 1 ? 'es' : '') + ' antes.</b>';
    } else {
      veredicto = 'Con esa cantidad no cambia nada: prueba con más.';
    }

    return '<table><tr><td>Como vas hoy</td><td class="num b">' + hoy + '</td>' +
           '<td class="num">' + M(sim.base.interest) + ' de interés</td></tr>' +
           '<tr><td>Si abonas eso</td><td class="num b pos">' + con + '</td>' +
           '<td class="num">' + M(sim.test.interest) + ' de interés</td></tr></table>' +
           '<p class="sm" style="margin:.6rem 0 0">' + veredicto + '</p>' +
           (meses > 0 || plata > 0
             ? '<p class="xs mut" style="margin:.3rem 0 0">Para hacerlo de verdad, registra ese abono en ' +
               '<b>10.5 Abono extraordinario</b> cuando lo pagues.</p>' : '');
  }

  /* ===================== PESTAÑA PLAN Y RECORTES ===================== */
  function planPanel(state, mKey) {
    var cp = E.recortes(state, mKey, 6);
    var funds = E.fundsState(state, mKey);
    var cf = E.cashflow(state, mKey);

    var SELLO = {
      irreal:  ['b-over', 'el tope no es real'],
      sobra:   ['b-ok',   'te sobra'],
      recorte: ['b-warn', 'se puede bajar'],
      firme:   ['b-idle', 'ya está ajustado']
    };

    /* Las que se pueden bajar van arriba y con el número que de verdad se
       puede: el de tu mejor mes, no el de un tope que nunca cumpliste. */
    var conAhorro = cp.rows.filter(function (r) { return r.ahorro > 0 || r.sobra > 0; });
    var sugerencias = cp.rows.filter(function (r) { return r.sugerencia; });

    var cut = conAhorro.length
      ? '<div class="tscroll"><table><thead><tr>' +
        '<th>En qué</th><th class="num">Gastas al mes</th>' +
        '<th class="num">Tu mejor mes</th><th class="num">Si lo repites</th><th>Qué pasa aquí</th>' +
        '</tr></thead><tbody>' +
        conAhorro.map(function (r) {
          var sello = SELLO[r.veredicto] || SELLO.firme;
          return '<tr><td>' + esc(r.name) +
            '<br><span class="xs mut">' + esc(r.catTitle) + '</span></td>' +
            '<td class="num b">' + M(r.avgMes) + '<br><span class="xs mut">tope ' + M(r.capMes) + '</span></td>' +
            '<td class="num">' + (r.mejor != null
                ? M(r.mejor) + '<br><span class="xs mut">' + esc(E.monthLabel(r.mejorMes)) + '</span>'
                : '<span class="mut">—</span>') + '</td>' +
            '<td class="num b pos">' + (r.ahorro > 0 ? M(r.ahorro) : (r.sobra > 0 ? M(r.sobra) + '<br><span class="xs mut">ya libre</span>' : '—')) + '</td>' +
            '<td><span class="badge ' + sello[0] + '">' + esc(sello[1]) + '</span></td></tr>';
        }).join('') +
        '<tr class="tot"><td>AL MES, SIN DEJAR DE VIVIR</td><td></td><td></td>' +
        '<td class="num b pos">' + M(cp.total) + '</td><td></td></tr>' +
        '</tbody></table></div>' +
        (cp.impacto && cp.impacto.monthsSaved
          ? '<p class="sm" style="margin-top:.6rem">Si juntas esos <b>' + M(cp.total) + '/mes</b> y los mandas a deuda, ' +
            'sales <b class="pos">' + cp.impacto.monthsSaved + ' mes' + (cp.impacto.monthsSaved > 1 ? 'es' : '') +
            ' antes</b> y te ahorras <b class="pos">' + M(cp.impacto.interestSaved) + '</b> de interés.</p>'
          : '')
      : '<div class="empty">Todavía no hay suficientes meses capturados para comparar. ' +
        'Con dos meses de movimientos en una categoría ya te puedo decir cuál fue tu mejor mes.</div>';

    /* Lo que él pidió: qué tope cambiar y a cuánto, según sus propios datos. */
    var ajustes = sugerencias.length
      ? '<div class="card"><h2>Topes que no cuadran con tu realidad' +
        U.info('Un tope que nunca cumples no te avisa de nada: te acostumbras a verlo en rojo y dejas de mirarlo. ' +
               'Y un tope muy alto aparta dinero que podrías estar mandando a la deuda hoy. ' +
               'Estas cuentas salen de tus últimos meses capturados, no de una regla general.',
               'Por qué hay que ajustar un tope') +
        '<span class="mut sm">' + sugerencias.length + ' por revisar</span></h2>' +
        '<div class="tscroll"><table><tbody>' +
        sugerencias.map(function (r) {
          var sello = SELLO[r.veredicto] || SELLO.firme;
          return '<tr><td style="width:30%"><b>' + esc(r.id + ' ' + r.name) + '</b>' +
            '<br><span class="badge ' + sello[0] + '">' + esc(sello[1]) + '</span></td>' +
            '<td class="sm">' + esc(r.sugerencia) + '</td></tr>';
        }).join('') +
        '</tbody></table></div>' +
        '<p class="xs mut" style="margin:.6rem 0 0">Los topes se cambian abajo, en <b>Topes por categoría</b>. ' +
        'Nada de esto se aplica solo: son cuentas, las decides tú.</p></div>'
      : '';

    var fundRows = funds.map(function (f) {
      return '<tr><td>' + esc(f.name) + U.info(f.hint, 'Para qué es el fondo ' + f.name) + '</td>' +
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
      U.info('Esto NO dice "deja de comer y ahorras $500". Dice: en estos ' + cp.meses.length + ' meses hubo uno ' +
             'en que gastaste menos en cada cosa, y la diferencia entre tu promedio y ESE mes es lo que puedes ' +
             'juntar sin inventar nada, porque ya lo hiciste una vez. Lo que dice "te sobra" es dinero que tienes ' +
             'apartado en un tope y nunca usas: ese está libre desde hoy.',
             'Qué significa cada número') +
      '<span class="mut sm">tus últimos ' + cp.meses.length + ' meses capturados</span></h2>' +
      '<p class="xs mut" style="margin:0 0 .7rem"><b>Gastas al mes</b> es tu promedio de verdad. ' +
      '<b>Tu mejor mes</b> es el mes real en que menos gastaste ahí. ' +
      '<b>Si lo repites</b> es la diferencia entre los dos: lo que te queda al mes si vuelves a ese nivel. ' +
      'No es dejar de gastar, es gastar como tu mejor mes.</p>' + cut + '</div>' +
      ajustes +

      '<div class="card"><h2>Fondos de reserva' +
      U.info('Aportas un poco cada mes. Cuando llega el gasto (un cambio de aceite, las placas, una llanta) lo registras ' +
             'en su sub-ítem y sale del fondo, no de tu mes.', 'Cómo funcionan los fondos') +
      ' <span class="mut sm">para lo que no es mensual · ' + M(cf.plan.funds) + '/mes en total</span></h2>' +
      '<div class="tscroll"><table><thead><tr><th>Fondo</th><th class="num">Aporte/mes</th><th class="num">Acumulado</th><th class="num">Gastado</th><th class="num">Disponible</th></tr></thead>' +
      '<tbody>' + fundRows + '</tbody></table></div></div>' +

      fuelPanel(state) +

      cuentasCard(state) +

      '<div class="card"><h2>Topes del plan <span class="mut sm">se guardan para todos los meses · las semanales se multiplican por las semanas de cada mes</span></h2>' +
      '<div class="tscroll" style="max-height:560px;overflow-y:auto"><table><thead><tr><th>Sub-ítem</th><th class="num">Mínimo</th><th class="num">Máximo</th><th></th></tr></thead>' +
      '<tbody>' + capRows.join('') + '</tbody></table></div>' +
      '<div style="margin-top:.7rem;display:flex;gap:.5rem;flex-wrap:wrap">' +
      '<button class="btn" id="capReset">Volver a los topes sugeridos</button>' +
      '<span class="sm mut">Cambia un número y se guarda al salir del campo.</span></div></div>';
  }

  /* ---------------------------------------------------------------
     CUENTAS DE LA CASA
     El catálogo del código es solo el arranque. Aquí se renombran, se
     ocultan las que no usan y se agregan las que falten. Lo que se guarda
     va al estado, así que viaja a la nube y al respaldo.
     --------------------------------------------------------------- */
  function cuentasCard(state) {
    var usos = {};
    (state.transactions || []).forEach(function (t) { usos[t.account] = (usos[t.account] || 0) + 1; });

    var filas = E.accountGroups(state, true).map(function (g) {
      return '<tr class="cat"><td colspan="4">' + esc(g.name) + '</td></tr>' +
        g.accounts.map(function (a) {
          var n = usos[a.id] || 0;
          return '<tr class="sub' + (a.hidden ? ' mut' : '') + '">' +
            '<td><input class="accName" data-acc="' + attr(a.id) + '" value="' + attr(a.name) + '" style="width:100%;max-width:260px">' +
              '<br><span class="xs mut">' + (a.affectsDebt ? 'tarjeta: sube deuda · ' : '') +
              (n ? n + ' movimiento(s)' : 'sin movimientos') + (a.custom ? ' · propia' : '') +
              (a.hidden ? ' · <b>oculta</b>' : '') + '</span></td>' +
            '<td><select class="accOwner" data-acc="' + attr(a.id) + '">' +
              (CFG.OWNER_ORDER || ['conjunta', 'esposa', 'yo']).map(function (o) {
                return '<option value="' + attr(o) + '"' + (o === a.owner ? ' selected' : '') + '>' +
                       esc((CFG.OWNERS || {})[o] || o) + '</option>';
              }).join('') + '</select></td>' +
            '<td><button class="btn btn-sm" data-accocultar="' + attr(a.id) + '">' +
              (a.hidden ? 'Mostrar' : 'Ocultar') + '</button></td>' +
            '<td>' + (a.custom && !n
              ? '<button class="btn btn-sm btn-danger" data-accborrar="' + attr(a.id) + '">Eliminar</button>'
              : '<span class="xs mut">' + (a.custom ? 'tiene movimientos' : 'del catálogo') + '</span>') + '</td></tr>';
        }).join('');
    }).join('');

    return '<div class="card"><h2>Cuentas de la casa' +
      U.info('Ocultar una cuenta la saca de las listas y de tu efectivo disponible, pero no borra nada: los ' +
             'movimientos que ya tiene se siguen viendo y contando en el mes, y si la vuelves a mostrar su saldo ' +
             'vuelve a sumar. Eliminar solo se puede si la cuenta es tuya y no tiene ni un movimiento.',
             'Qué pasa al ocultar o eliminar una cuenta') +
      ' <span class="mut sm">renombra, oculta o agrega · se comparte con el hogar</span></h2>' +
      '<div class="tscroll" style="max-height:460px;overflow-y:auto"><table><thead><tr>' +
      '<th>Cuenta</th><th>De quién</th><th></th><th></th></tr></thead><tbody>' + filas + '</tbody></table></div>' +
      '<div style="margin-top:.8rem;display:flex;gap:.5rem;flex-wrap:wrap;align-items:center">' +
      '<input id="accNueva" placeholder="nombre de la cuenta nueva" style="flex:1;min-width:200px">' +
      '<select id="accNuevaDueno">' +
        (CFG.OWNER_ORDER || ['conjunta', 'esposa', 'yo']).map(function (o) {
          return '<option value="' + attr(o) + '">' + esc((CFG.OWNERS || {})[o] || o) + '</option>';
        }).join('') + '</select>' +
      '<button class="btn btn-pri btn-sm" id="accAgregar">Agregar cuenta</button></div>' +
      '<p class="sm mut" style="margin:.5rem 0 0">Las cuentas que agregues aquí son de débito o efectivo. ' +
      'Una tarjeta de crédito necesita además su saldo y su APR: eso se captura en la pestaña Deudas.</p>' +
      '</div>';
  }

  /* ---------------------------------------------------------------
     GASOLINA: precio por galón
     Siempre cargan en Sam's porque les sale más barato. Esto lo comprueba
     con números: cuánto pagaron por galón cada vez, y si el precio subió.
     La app NO pide el precio: lo calcula del monto entre los galones, que
     es el único par de datos que sí viene en el recibo.
     --------------------------------------------------------------- */
  function fuelPanel(state) {
    var f = E.fuelReport(state);
    if (!f.months.length) {
      return '<div class="card"><h2>Gasolina — precio por galón</h2>' +
        '<div class="empty">Cuando registres una carga en <b>5.1 Gasolina</b> y escribas los galones del recibo, ' +
        'aquí verás a cómo te salió el galón cada vez y si el precio subió.</div></div>';
    }
    var ult = f.fills.slice(-12).reverse();
    var filas = ult.map(function (x) {
      var cls = f.minPpg != null && x.ppg === f.minPpg ? 'pos' : (f.maxPpg != null && x.ppg === f.maxPpg ? 'neg' : '');
      return '<tr><td class="b">' + esc(x.date) + '<br><span class="xs mut">' + esc(x.merchant || '') + '</span></td>' +
        '<td class="num">' + M(x.amount) + '</td><td class="num">' + x.gallons.toFixed(3) + '</td>' +
        '<td class="num b ' + cls + '">$' + x.ppg.toFixed(3) + '</td></tr>';
    }).join('');
    var meses = f.months.slice(-12).reverse().map(function (m) {
      return '<tr><td class="b">' + esc(E.monthLabel(m.month)) + '</td><td class="num">' + M(m.spent) + '</td>' +
        '<td class="num">' + (m.gallons > 0 ? m.gallons.toFixed(3) : '—') + '</td>' +
        '<td class="num">' + (m.ppg != null ? '$' + m.ppg.toFixed(3) : '—') + '</td>' +
        '<td class="num mut">' + m.fills +
          (m.sinGalones ? ' <span class="badge b-warn" title="' + attr(m.sinGalones + ' gasto(s) de gasolina sin galones anotados: no cuentan como carga medida') + '">+' + m.sinGalones + ' sin medir</span>' : '') +
        '</td></tr>';
    }).join('');

    /* El dato que faltaba: CUÁLES son los gastos de gasolina sin galones. Sin
       verlos no se puede saber si olvidaste anotarlos o si algo entró a
       gasolina que no era gasolina. */
    var sueltos = (f.sinGalones || []).slice(-12).reverse().map(function (x) {
      return '<tr><td class="xs">' + esc(x.date) + '<br><span class="mut">' + esc(x.merchant) + '</span></td>' +
        '<td class="num b">' + M(x.amount) + '</td>' +
        '<td><button class="btn btn-sm" data-edit="' + attr(x.id) + '">Revisar</button></td></tr>';
    }).join('');
    return '<div class="card"><h2>Gasolina — precio por galón' +
      '<span class="mut sm">' + (f.avgPpg != null ? 'promedio ponderado $' + f.avgPpg.toFixed(3) + '/galón' : 'faltan los galones') + '</span></h2>' +
      '<div class="tiles" style="margin:0 0 .7rem">' +
        '<div class="tile"><div class="lab">Lo más barato</div><div class="val pos">' + (f.minPpg != null ? '$' + f.minPpg.toFixed(3) : '—') + '</div><div class="hint">por galón</div></div>' +
        '<div class="tile"><div class="lab">Lo más caro</div><div class="val neg">' + (f.maxPpg != null ? '$' + f.maxPpg.toFixed(3) : '—') + '</div><div class="hint">por galón</div></div>' +
        '<div class="tile"><div class="lab">Última carga</div><div class="val">' + (f.lastPpg != null ? '$' + f.lastPpg.toFixed(3) : '—') + '</div><div class="hint">' +
          (f.lastPpg != null && f.avgPpg != null
            ? (f.lastPpg > f.avgPpg ? 'arriba de tu promedio' : 'abajo de tu promedio') : 'por galón') + '</div></div>' +
        '<div class="tile"><div class="lab">Galones registrados</div><div class="val">' + f.gallons.toFixed(1) + '</div><div class="hint">' +
          M(f.totalSpent) + ' en total' + (f.withoutGallons ? ' · ' + f.withoutGallons + ' carga(s) sin galones' : '') + '</div></div>' +
      '</div>' +
      '<div class="tscroll"><table><thead><tr><th>Mes</th><th class="num">Gasto</th><th class="num">Galones</th><th class="num">$/galón</th>' +
      '<th class="num">Cargas medidas' + U.info('Solo cuenta las cargas con galones anotados: de esas se sabe el precio. ' +
        'Lo que esté en gasolina sin galones aparece aparte, porque no se puede medir y puede que ni siquiera sea gasolina.',
        'Qué cuenta como carga medida') + '</th></tr></thead>' +
      '<tbody>' + meses + '</tbody></table></div>' +
      '<h3 class="sm mut" style="margin:.9rem 0 .3rem">Carga por carga (últimas 12)</h3>' +
      '<div class="tscroll"><table><thead><tr><th>Fecha</th><th class="num">Monto</th><th class="num">Galones</th><th class="num">$/galón</th></tr></thead>' +
      '<tbody>' + filas + '</tbody></table></div>' +
      (sueltos
        ? '<h3 class="sm" style="margin:.9rem 0 .3rem">Gastos en gasolina sin galones anotados (' + f.withoutGallons + ')' +
          U.info('O se te olvidó anotar los galones del recibo, o algo entró a gasolina que no era gasolina. ' +
                 'Toca Revisar para verlo y corregirlo: si no era gasolina, cámbiale la categoría.',
                 'Por qué aparecen aquí') + '</h3>' +
          '<div class="tscroll"><table><thead><tr><th>Fecha y comercio</th><th class="num">Monto</th><th></th></tr></thead>' +
          '<tbody>' + sueltos + '</tbody></table></div>'
        : '') +
      '</div>';
  }

  /* ===================== PESTAÑA HISTÓRICO ===================== */
  function historyPanel(state, mKey, monthRange) {
    var am = state.__amort;
    /* monthRange puede incluir meses anteriores al plan (estados de cuenta importados). */
    var months = monthRange && monthRange.length ? monthRange : E.monthList(CFG.PLAN.startMonth, CFG.PLAN.months);
    /* Treinta y siete renglones de números sin un titular arriba no le dicen
       nada a nadie. Mientras se arma la tabla se cuenta lo que importa. */
    var resumen = { conPlan: 0, enPlan: 0, exceso: 0, pasadas: 0 };

    var rows = months.map(function (m) {
      var i = E.monthDiff(CFG.PLAN.startMonth, m);
      var ro = E.rollup(state, m);
      var cf = E.cashflow(state, m);
      var r = am.schedule[i] || null;   /* null = mes histórico, sin proyección */
      var cat = function (id) { var c = ro.cats.filter(function (x) { return x.id === id; })[0]; return c || { planMax: 0, real: 0 }; };
      var has = ro.income.real > 0 || ro.operating.real > 0;
      var pasadas = 0;
      ro.cats.forEach(function (ca) {
        if (['2','3','4','5','6','7','8','9'].indexOf(ca.id) < 0) return;
        (ca.items || []).forEach(function (it) { if (it.real > it.plan.max + 0.009) pasadas++; });
      });
      if (has && r) {
        resumen.conPlan++;
        resumen.pasadas += pasadas;
        if (ro.operating.real <= ro.operating.planMax) resumen.enPlan++;
        else resumen.exceso = E.r2(resumen.exceso + (ro.operating.real - ro.operating.planMax));
      }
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
                       : ro.operating.real <= ro.operating.planMax ? '<span class="badge b-ok">dentro del total</span>'
                       : '<span class="badge b-over">pasaste el total</span>') +
          /* El total puede cuadrar y aun así haber categorías disparadas: un
             súper de $900 se compensa con un auto de $0 y el mes "cumple".
             Decir solo "cumpliste" ahí sería mentir por omisión. */
          (has && r && pasadas > 0 ? '<br><span class="xs mut">' + pasadas + ' categoría' +
             (pasadas > 1 ? 's' : '') + ' por encima de su tope</span>' : '') + '</td>' +
        '</tr>';
    }).join('');

    var titular = resumen.conPlan === 0
      ? 'Todavía no hay ningún mes del plan con movimientos capturados.'
      : 'De los ' + resumen.conPlan + ' mes' + (resumen.conPlan > 1 ? 'es' : '') + ' del plan que ya tienes capturados, ' +
        '<b>' + resumen.enPlan + '</b> cerraron dentro del gasto total planeado' +
        (resumen.exceso > 0 ? ' y en los otros te pasaste por <b class="neg">' + M(resumen.exceso) + '</b> en total.' : '.') +
        (resumen.pasadas > 0 ? ' Aun así hubo <b>' + resumen.pasadas + '</b> categoría' + (resumen.pasadas > 1 ? 's' : '') +
         ' por encima de su tope: el total puede cuadrar porque una se compensa con otra.' : '');

    return '<div class="card"><h2>' + months.length + ' meses — lo que planeaste contra lo que pasó' +
      U.info('Todos estos números se calculan con tus topes y tus días de pago reales: ninguno está escrito a mano. ' +
             'El plan arranca en ' + E.monthLabel(CFG.PLAN.startMonth) + '; lo de antes son estados de cuenta que ' +
             'importaste, y ahí no hay plan contra qué comparar.', 'De dónde salen estos números') +
      ' <span class="mut sm">' + esc(E.monthLabel(months[0])) + ' a ' + esc(E.monthLabel(months[months.length - 1])) + '</span></h2>' +

      '<p class="sm" style="margin:0 0 .5rem">' + titular + '</p>' +
      /* Sin esta línea hay que adivinar qué es el número de arriba y qué el de
         abajo. Dos números apilados sin nombre no son un dato, son un acertijo. */
      '<p class="xs mut" style="margin:0 0 .7rem">En cada casilla: arriba en gris <b>lo que planeaste</b>, ' +
      'abajo en negrita <b>lo que pasó de verdad</b>. Verde es que te sobró del tope; rojo, que te pasaste. ' +
      'Toca el mes para abrirlo.</p>' +

      '<div class="tscroll" style="max-height:640px;overflow-y:auto"><table><thead><tr>' +
      '<th>Mes</th><th class="num">Entró</th><th class="num">Casa</th><th class="num">Súper</th>' +
      '<th class="num">Comer fuera</th><th class="num">Auto, salud y lo demás</th>' +
      '<th class="num">Pagado a deuda</th>' +
      '<th class="num">Deuda que queda</th><th class="num">Ahorro</th><th>Cómo quedó</th>' +
      '</tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<p class="xs mut" style="margin:.6rem 0 0">' +
      '<span class="badge b-ok">dentro del total</span> todo el gasto de vivir cupo en el tope general · ' +
      '<span class="badge b-over">pasaste el total</span> lo rebasó · ' +
      '<span class="badge b-idle">histórico</span> es anterior al plan, no hay nada que comparar · ' +
      '<span class="badge b-idle">sin datos</span> no hay movimientos capturados.</p></div>';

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
