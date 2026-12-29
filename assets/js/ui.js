/* ============================================================================
   ui.js — Render. Todo el texto del usuario pasa por esc(): ni un innerHTML
   crudo. Devuelve cadenas HTML; app.js las monta y conecta los eventos.
   ============================================================================ */
(function (root) {
  'use strict';
  var CFG = root.FinConfig, E = root.FinEngine;
  var M = E.money;

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function attr(s) { return esc(s); }

  /* Icono de información. El texto no se pinta: se guarda en el atributo y lo
     muestra la burbuja al pasar el cursor o al tocarlo. Así la pantalla deja
     de estar llena de letra chica que nadie lee dos veces. */
  function info(texto, etiqueta) {
    if (!texto) return '';
    return '<button type="button" class="ayuda" data-info="' + attr(texto) + '"' +
           ' aria-label="' + attr(etiqueta || 'Qué significa esto') + '">i</button>';
  }
  function pct(a, b) { return b > 0 ? Math.min(100, (a / b) * 100) : (a > 0 ? 100 : 0); }
  function barCls(real, cap, kind) {
    if (kind === 'income' || kind === 'saving' || kind === 'debt') return 'g';
    if (cap <= 0) return real > 0 ? 'o' : '';
    if (real > cap) return 'o';
    if (real >= cap * 0.95) return 'w';
    return '';
  }
  var BADGE = { ok: 'b-ok', warn: 'b-warn', over: 'b-over', idle: 'b-idle', fund: 'b-fund' };
  function badge(st) { return '<span class="badge ' + (BADGE[st.code] || 'b-idle') + '">' + esc(st.text) + '</span>'; }
  function signed(n) { return (n < 0 ? '−' : '') + M(Math.abs(n)); }
  function cls(n) { return n < 0 ? 'neg' : n > 0 ? 'pos' : 'mut'; }

  /* ======================= TILES SUPERIORES ======================= */
  function tiles(state, mKey) {
    var cf = E.cashflow(state, mKey);
    var ro = E.rollup(state, mKey);
    var am = state.__amort;
    /* Un mes anterior al arranque del plan es histórico: no tiene fila de proyección. */
    var row = am.schedule[E.monthDiff(CFG.PLAN.startMonth, mKey)] || null;
    var inc = cf.income;

    var t = [];
    t.push(tile('Entró este mes', M(inc.realTotal),
      row ? inc.receivedChecks + ' de ' + inc.expectedChecks + ' cheques · proyección ' + M(inc.projected)
          : 'Lo que de verdad entró ese mes',
      row && inc.isFiveCheckMonth ? 'fine' : '',
      'Todo el dinero que entró y ya registraste: cheques, ventas, Zelle recibido. La proyección es lo que ' +
      'se espera del mes completo, contando los cheques que faltan por cobrar.'));
    /* "Gasto operativo" es palabra de contador. Lo que el usuario quiere saber
       es cuánto lleva gastado en vivir, que no incluye pagar deudas ni ahorrar. */
    t.push(tile('Gastado en vivir', M(ro.operating.real),
      row ? 'Tope del mes ' + M(ro.operating.planMax) + ' · usado ' + Math.round(pct(ro.operating.real, ro.operating.planMax)) + '%'
          : 'Lo que de verdad salió, sin pagos a deuda ni ahorro',
      row && ro.operating.real > ro.operating.planMax ? 'alarm' : '',
      'Renta, luz, súper, gasolina, salidas: las categorías 2 a 9. No cuenta lo que pagaste a deudas ni lo ' +
      'que ahorraste, porque eso no es gasto de vivir: es dinero que cambia de sitio.'));
    var pend = inc.pendingChecks;
    if (row) {
      t.push(tile('Te queda a hoy', signed(cf.realUnassigned),
        pend > 0 ? 'Faltan ' + pend + ' cheque(s) por cobrar: ' + M(E.r2(pend * inc.avgCheck))
                 : 'Mes completo: ya entró y salió todo',
        cf.realUnassigned < 0 && pend === 0 ? 'alarm' : '',
        'Lo que entró menos TODO lo que salió, incluidos los pagos a deuda y el ahorro. No es el saldo de tu ' +
        'cuenta en el banco: aquí solo cuenta lo de este mes, no lo que traías de antes.'));
    } else {
      var deuda = (ro.cats.filter(function (c) { return c.id === '10'; })[0] || { real: 0 }).real;
      t.push(tile('Pagado a deuda', M(deuda), 'Lo que salió a préstamos y tarjetas ese mes', deuda > 0 ? 'fine' : ''));
    }
    if (!row) {
      t.push(tile('Deuda total', '—',
        'Mes histórico: la proyección arranca en ' + E.monthLabel(CFG.PLAN.startMonth) + '. Aquí solo registras lo que pasó.', ''));
    } else {
      t.push(tile('Deuda total', row.totalDebt > 0 ? M(row.totalDebt) : '$0.00 — LIBRE',
        am.freeMonth ? 'Libre de deudas: ' + E.monthLabel(am.freeMonth) + ' (' + am.monthsToFree + ' meses)' : 'Con este plan no se liquida en el horizonte',
        row.totalDebt > 0 ? '' : 'fine',
        'Lo que deben entre los dos en este mes de la proyección: tarjetas y préstamos. Las deudas sin saldo ' +
        'capturado no están aquí, así que si falta alguna el número sale optimista.'));
    }
    if (row) {
      /* Un solo veredicto en toda la app. Antes esta casilla gritaba "FALTAN
         $257 para que el mes cuadre" mientras el aviso de abajo decía "mes
         ajustado": dos frases distintas para el mismo hecho, en la misma
         pantalla. El que manda es el del motor. */
      var v = cf.verdict;
      /* En un mes ajustado la cifra útil es la del mejor caso: eso es lo que
         te queda SI te portas bien, y es lo que puedes abonar. Enseñar el peor
         caso en negativo no le dice a nadie qué hacer. */
      t.push(tile(v.code === 'over' ? 'Falta para cerrar el mes' : 'Margen para abonar',
        v.code === 'over' ? M(cf.shortfall) : signed(v.code === 'warn' ? cf.headroomBest : cf.headroomWorst),
        v.code === 'ok'   ? 'Te sobra aunque gastes el máximo de tus topes'
        : v.code === 'warn' ? 'Solo si te quedas cerca del mínimo de tus topes; al máximo faltarían ' + M(cf.gap)
        : 'Ni gastando el mínimo alcanza: hay que recortar',
        v.code === 'ok' ? 'fine' : v.code === 'warn' ? '' : 'alarm',
        'Lo que sobra después de pagar todo lo del mes y los mínimos de las deudas. Es el dinero con el que ' +
        'puedes abonar de más y adelantar la fecha de salida; mándalo a 10.5 Abono extraordinario.'));
    } else {
      t.push(tile('Quedó en el mes', signed(cf.realUnassigned),
        'Todo lo que entró menos todo lo que salió', cf.realUnassigned < 0 ? 'alarm' : 'fine'));
    }
    return '<div class="tiles">' + t.join('') + '</div>';

    /* El cuarto argumento es el modificador de color; el quinto, la
       explicación larga, que va detrás del icono para no llenar la casilla. */
    function tile(lab, val, hint, mod, expl) {
      return '<div class="tile ' + mod + '"><div class="lab">' + esc(lab) + info(expl, 'Qué es ' + lab) + '</div>' +
             '<div class="val">' + esc(val) + '</div><div class="hint">' + esc(hint) + '</div></div>';
    }
  }

  /* ----------------------------------------------------------------
     CÓMO TE FUE ESTE MES
     Las cuatro cifras en orden y en una sola tarjeta: entró, viviste,
     pagaste de deuda, te quedó. Y debajo, lo único que de verdad mueve
     la deuda: si lo que cargaste en cada tarjeta lo cubriste o no.
     ---------------------------------------------------------------- */
  function resumenMes(state, mKey) {
    var r = E.resumenMes(state, mKey);
    if (!r.entro && !r.salio) return '';
    var n = r.normal;

    var fila = function (lab, val, cls2, nota) {
      return '<tr><td>' + esc(lab) + '</td>' +
             '<td class="num b ' + (cls2 || '') + '">' + val + '</td>' +
             '<td class="xs mut">' + esc(nota || '') + '</td></tr>';
    };

    /* Una sola columna y que cuadre. Todo lo que entró, todo lo que salió, y
       la diferencia con su nombre. El intento anterior partía la cuenta en dos
       bloques que no sumaban entre sí y el desfase había que explicarlo en un
       párrafo; un resumen que necesita un párrafo para cuadrar no cuadra. */
    var falto = r.deAhorros > 0;
    var flujo = '<table><tbody>' +
      fila('Entró', M(r.entro), 'pos', 'todo lo que ganaste este mes') +
      '<tr><td colspan="3" class="xs mut" style="padding-top:.5rem">Y salió:</td></tr>' +
      fila('Vivir', M(r.vivir), '', 'renta, luz, súper, gasolina, salidas') +
      (r.deuda ? fila('Pagar deudas', M(r.deuda), '', 'tarjetas y préstamos') : '') +
      (r.ahorro ? fila('Guardar', M(r.ahorro), '', 'lo apartaste, sigue siendo tuyo') : '') +
      fila('Salió en total', M(r.salio), '', '') +
      '<tr class="tot"><td>' + (falto ? 'TE FALTÓ' : 'TE SOBRÓ') + '</td>' +
      '<td class="num b ' + (falto ? 'neg' : 'pos') + '">' + signed(r.queda) + '</td>' +
      '<td class="xs mut">' + (falto ? 'salió más de lo que entró' : 'se quedó en tu cuenta') + '</td></tr>' +
      '</tbody></table>' +
      (falto
        ? '<p class="sm" style="margin:.5rem 0 0">Pagaste <b>' + M(r.salio) + '</b> y solo entraron <b>' + M(r.entro) +
          '</b>. Los <b class="neg">' + M(r.deAhorros) + '</b> que faltaron <b>salieron del dinero que ya tenías ' +
          'guardado</b>. No es deuda nueva, pero tampoco apareció solo: tu ahorro bajó eso.</p>'
        : '<p class="sm" style="margin:.5rem 0 0">Entró más de lo que salió: <b class="pos">' + M(r.sobrante) +
          '</b> se quedó en tu cuenta. Si no lo vas a necesitar, mándalo a <b>10.5 Abono extraordinario</b>.</p>');

    /* La pregunta de fondo, y la que no estaba en ningún lado: ¿da el sueldo?
       Un mes de 5 cheques disfraza el problema. El mes normal es el de 4. */
    var alcanza = n.queda >= 0;
    /* El número de "vivir" sale de sus propios meses, así que tiene que poder
       comprobarlo sin creerle nada a la app: aquí están los meses, uno por uno. */
    var detalle = (n.vivirDetalle && n.vivirDetalle.length)
      ? '<details class="sm" style="margin:.4rem 0 0"><summary>De qué meses sale este número</summary>' +
        '<table style="margin-top:.4rem"><tbody>' +
        n.vivirDetalle.map(function (m) {
          var raro = (n.vivirRaros || []).some(function (x) { return x.month === m.month; });
          /* En qué se fue ese mes. Sin esto el número es un misterio y no hay
             forma de encontrar el movimiento que lo está inflando. */
          var top = (m.top || []).map(function (x) {
            return esc(x.name) + ' ' + M(x.total);
          }).join(' · ');
          return '<tr><td>' + esc(m.label) + (raro ? ' <span class="badge b-over">raro</span>' : '') +
                 (top ? '<br><span class="xs mut">' + top + '</span>' : '') + '</td>' +
                 '<td class="num ' + (raro ? 'neg' : '') + '">' + M(m.total) + '</td>' +
                 '<td class="xs mut">' + (raro ? 'fuera de la cuenta' : '') + '</td></tr>';
        }).join('') + '</tbody></table>' +
        '<p class="xs mut" style="margin:.4rem 0 0">Debajo de cada mes están las categorías donde más se fue. ' +
        'Si una se repite mes tras mes con una cifra que no reconoces, ahí está el problema.</p></details>'
      : '';
    /* Si la cuenta dice que vive gastando mucho más de lo que ingresa, mes
       tras mes, el error no está en cómo gasta: está en los datos. Soltar
       "te faltan $11,352 cada mes" sobre datos sucios es peor que no decir
       nada, porque suena a sentencia y no lo es. */
    var aviso = n.vivirDudoso
      ? '<div class="note danger" style="margin:.6rem 0 0"><div><b>Estos números no son de fiar todavía.</b> ' +
        (n.vivirMotivo === 'tope'
          ? 'La cuenta dice que vives con ' + M(n.vivir) + ' al mes, más del doble de todo tu plan junto (' +
            M(n.topePlan) + '). Eso no se puede sostener: si fuera cierto, tu deuda habría crecido mucho más ' +
            'de lo que creció.'
          : 'La cuenta dice que vives con ' + M(n.vivir) + ' al mes cuando ingresas unos ' + M(n.ingresoTipico) +
            '. Eso no se puede sostener.') +
        ' Lo que falla son los movimientos capturados, no tu forma de gastar.<br><br>' +
        (function () {
          /* Si el cajón de sastre es el que infla el mes, decirlo y mandarlo
             directo a la herramienta, en vez de a buscar a ciegas. */
          var pc = E.pesoCajon(state, mKey);
          var sc = E.sinClasificar(state, 12, mKey);
          if (sc.count && (pc.parte > 25 || sc.total > n.vivir)) {
            return '<strong>Ya sé dónde está:</strong> tienes <strong>' + sc.count + ' movimientos sin clasificar</strong> por ' +
              M(sc.total) + ', y mientras estén ahí cuentan como dinero que gastaste en vivir. ' +
              'Casi seguro son pagos de tarjeta y traspasos entre tus cuentas, que no son gasto. ' +
              'Baja a la tarjeta <strong>"Lo que no está clasificado"</strong>, aquí mismo: están agrupados por ' +
              'comercio y los mueves todos de una vez, de todos los meses.</div></div>';
          }
          return '<strong>Qué hacer:</strong> abre <strong>De qué meses sale este número</strong> aquí arriba. Debajo de cada mes ' +
        'verás en qué categorías se fue. Busca la que se repite con cifras que no reconoces: ahí está el error. ' +
        'Cambia el mes arriba, entra a esa categoría y mira los movimientos uno por uno. ' +
        'Suele ser un estado de cuenta donde el saldo de la cuenta se leyó como el monto de una compra, ' +
        'o el mismo estado importado dos veces. Arregla esos movimientos y esta cuenta se arregla sola.</div></div>';
        })()
      : (n.vivirRaros && n.vivirRaros.length)
      ? '<div class="note warn" style="margin:.6rem 0 0"><div><b>Hay ' + n.vivirRaros.length + ' mes(es) con un gasto que no cuadra.</b> ' +
        n.vivirRaros.map(function (x) {
          return esc(x.label) + ' marca ' + M(x.total) + ', ' + x.veces + ' veces un mes normal tuyo';
        }).join('; ') + '. Casi siempre es un estado de cuenta mal leído, donde el saldo de la cuenta ' +
        'se tomó como si fuera el monto de una compra. Lo dejo <strong>fuera de esta cuenta</strong> para que no la ' +
        'ensucie, pero ve a ese mes en <strong>Histórico</strong> y búscalo: mientras esté ahí, ese mes miente en ' +
        'todos lados.</div></div>'
      : '';
    var normal = '<h3 class="sm" style="margin:1.1rem 0 .3rem">¿Y en un mes normal?' +
      info('Este mes tuvo ' + (r.entro > n.ingreso ? '5' : '4') + ' días de pago, pero la mayoría del año son meses de ' +
           n.cheques + '. Esta cuenta usa tu cheque promedio (' + M(n.cheque) + '), lo que de verdad gastas en vivir ' +
           (n.vivirReal ? 'según tus últimos ' + n.vivirMeses + ' mes(es) capturados' : 'según tus topes') +
           ', y los mínimos de tus deudas. Es la cuenta que dice si el sueldo da o no da.',
           'De dónde sale esta cuenta') + '</h3>' +
      '<table><tbody>' +
      fila(n.cheques + ' cheques de ' + M(n.cheque), M(n.ingreso), 'pos', 'un mes sin el cheque extra') +
      fila('− Vivir', M(n.vivir), '',
           n.vivirReal ? 'el mes de en medio de tus últimos ' + n.vivirMeses : 'la suma de tus topes') +
      fila('− Mínimos de deuda', M(n.minimos), '', 'lo que no se puede dejar de pagar') +
      /* Con datos sucios este renglón sería una sentencia falsa. Mejor decir
         que no se puede calcular que dar un número que asusta y no es cierto. */
      (n.vivirDudoso
        ? '<tr class="tot"><td>NO SE PUEDE CALCULAR</td><td class="num b mut">—</td>' +
          '<td class="xs mut">hay que arreglar los datos primero</td></tr>'
        : '<tr class="tot"><td>' + (alcanza ? 'TE QUEDA' : 'TE FALTA') + '</td>' +
          '<td class="num b ' + (alcanza ? 'pos' : 'neg') + '">' + signed(n.queda) + '</td>' +
          '<td class="xs mut">' + (alcanza ? 'para abonar de más a la deuda' : 'cada mes de ' + n.cheques + ' cheques') + '</td></tr>') +
      '</tbody></table>' + detalle + aviso +
      (n.vivirDudoso ? '' : '<p class="sm" style="margin:.5rem 0 0">' +
        (alcanza
          ? 'El sueldo da: en un mes normal te quedan <b class="pos">' + M(n.queda) + '</b> libres después de vivir y ' +
            'de los mínimos. Ahí está lo que puedes abonar de más sin tocar el ahorro.'
          : '<b class="neg">En un mes normal no alcanza.</b> Con ' + n.cheques + ' cheques, vivir y los mínimos se llevan ' +
            '<b>' + M(E.r2(n.vivir + n.minimos)) + '</b> y solo entran <b>' + M(n.ingreso) + '</b>: faltan <b class="neg">' +
            M(-n.queda) + '</b>. Los meses de 5 cheques tapan el hueco, y el ahorro tapa el resto — por eso baja. ' +
            'Esto no se arregla gastando menos en el súper: el hueco es más grande que el súper entero. ' +
            'Se arregla con más ingreso, o bajando los mínimos (refinanciar), o las dos.') + '</p>');

    /* Si el mes salió mal, dónde. Un número en rojo sin culpable no se corrige. */
    var culpables = (falto && r.excedidas.length)
      ? '<h3 class="sm" style="margin:1.1rem 0 .3rem">Dónde te pasaste del tope' +
        info('Las categorías que pasaron su tope este mes, de mayor a menor. Ojo: pasarte del tope no es ' +
             'la causa de que faltara dinero si el hueco es más grande que todo lo que te pasaste.',
             'Qué es esta lista') + '</h3>' +
        '<div class="tscroll"><table><thead><tr><th>Categoría</th><th class="num">Gastaste</th>' +
        '<th class="num">Tu tope</th><th class="num">De más</th></tr></thead><tbody>' +
        r.excedidas.slice(0, 6).map(function (x) {
          return '<tr><td>' + esc(x.name) + '<br><span class="xs mut">' + esc(x.catTitle) + '</span></td>' +
            '<td class="num b">' + M(x.real) + '</td><td class="num mut">' + M(x.cap) + '</td>' +
            '<td class="num b neg">+' + M(x.over) + '</td></tr>';
        }).join('') +
        (r.excedidas.length > 6 ? '<tr><td colspan="4" class="xs mut">y ' + (r.excedidas.length - 6) + ' más</td></tr>' : '') +
        '</tbody></table></div>' +
        (r.totalExceso < r.deAhorros
          ? '<p class="sm mut" style="margin:.5rem 0 0">Aunque hubieras cumplido todos tus topes al pie de la letra, ' +
            'solo habrías ahorrado ' + M(r.totalExceso) + ' de los ' + M(r.deAhorros) + ' que faltaron.</p>'
          : '')
      : '';

    /* Tarjetas: lo que cargaste contra lo que pagaste. Esto NO es la deuda
       entera —los préstamos van aparte—, así que no puede decir "tu deuda". */
    var tarjetas = r.tarjetas.length
      ? '<h3 class="sm" style="margin:1.1rem 0 .3rem">¿Cubriste lo que cargaste?' +
        info('Solo las TARJETAS: lo que cargaste en el mes contra lo que les pagaste. Los préstamos no salen aquí ' +
             'porque no se les puede cargar nada. Si cargas $500 y pagas $400, esa tarjeta sube $100 ese mes ' +
             'aunque hayas pagado el mínimo puntual. Lo único que baja una tarjeta es pagarle más de lo que le cargas.',
             'Por qué esto importa más que el mínimo') + '</h3>' +
        '<div class="tscroll"><table><thead><tr><th>Tarjeta</th><th class="num">Cargaste</th>' +
        '<th class="num">Pagaste</th><th class="num">Esa tarjeta</th></tr></thead><tbody>' +
        r.tarjetas.map(function (t) {
          return '<tr><td>' + esc(t.name) +
            (t.compras ? '<br><span class="xs mut">' + t.compras + ' compra' + (t.compras > 1 ? 's' : '') + '</span>' : '') + '</td>' +
            '<td class="num">' + M(t.cargado) + '</td>' +
            '<td class="num">' + M(t.pagado) + '</td>' +
            '<td class="num b ' + (t.cubierta ? 'pos' : 'neg') + '">' +
              (t.cubierta
                ? (t.movimiento < -0.009 ? 'bajó ' + M(-t.movimiento) : 'igual')
                : 'subió ' + M(t.movimiento)) + '</td></tr>';
        }).join('') + '</tbody></table></div>' +
        '<p class="sm" style="margin:.5rem 0 0">' +
          (r.todasCubiertas
            ? (r.bajo > 0 ? '<b class="pos">Las cubriste todas</b> y entre todas tus tarjetas bajaron <b class="pos">' +
                            M(r.bajo) + '</b> este mes.'
                          : '<b class="pos">Las cubriste todas:</b> ninguna tarjeta subió este mes.')
            : '<b class="neg">Tus tarjetas subieron ' + M(r.subio) + ' este mes.</b> Para que no suban, lo que cargues ' +
              'en cada una tiene que volver antes de que cierre el mes.') +
          ' <span class="mut">Los préstamos no entran en esta tabla; su saldo está en Deudas y simulador.</span></p>'
      : '';

    return '<div class="card"><h2>Cómo te fue en ' + esc(E.monthLabel(mKey)) +
      info('Todo lo que entró y todo lo que salió, en una sola columna que cuadra. Si salió más de lo que entró, ' +
           'la diferencia vino de tus cuentas: dinero que ya tenías. Abajo, la misma cuenta para un mes normal, ' +
           'que es la que dice si el sueldo da.',
           'Qué es esta tarjeta') +
      '<span class="mut sm">todo lo que entró contra todo lo que salió</span></h2>' +
      flujo + normal + culpables + tarjetas + '</div>';
  }


  /* ----------------------------------------------------------------
     VACIAR EL CAJÓN DE SASTRE
     Todo lo que el import no supo clasificar cae en "Gasto inoportuno /
     emergencia" y compañía, y desde ahí cuenta como gasto de vivir. Si lo que
     hay dentro son pagos de tarjeta o traspasos entre cuentas, el mes entero
     miente, y con él el colchón, el histórico y el plan.

     Va por COMERCIO y por todos los meses a la vez: el mismo nombre mal
     clasificado se repite mes tras mes, así que arreglarlo por comercio son
     unos cuantos clics y por movimiento son horas.
     ---------------------------------------------------------------- */
  function cajonSastre(state, mKey) {
    var c = E.sinClasificar(state, 12, mKey);
    if (!c.count) return '';

    var opts = CFG.CATALOG.map(function (cat) {
      return '<optgroup label="' + attr(cat.id + '. ' + cat.title) + '">' + cat.items.map(function (i) {
        return '<option value="' + attr(i.id) + '">' + esc(i.id + ' ' + i.name) + '</option>';
      }).join('') + '</optgroup>';
    }).join('');

    var filas = c.rows.slice(0, 25).map(function (r) {
      return '<tr><td>' + esc(r.merchant) +
        '<br><span class="xs mut">' + r.count + ' movimiento' + (r.count > 1 ? 's' : '') +
        ' · ' + r.meses.length + ' mes' + (r.meses.length > 1 ? 'es' : '') + '</span></td>' +
        '<td class="num b">' + M(r.total) + '</td>' +
        '<td><select class="cajonSel" data-m="' + attr(r.merchant) + '">' +
          '<option value="">Mover a…</option>' + opts + '</select></td>' +
        '<td><button class="btn xs" data-cajon="' + attr(r.merchant) + '">Mover los ' + r.count + '</button></td></tr>';
    }).join('');

    return '<div class="card"><h2>Lo que no está clasificado' +
      info('Son los movimientos que cayeron en "Gasto inoportuno / emergencia", en "Efectivo retirado" o en ' +
           '"Depósito sin identificar". Mientras estén ahí cuentan como dinero que gastaste en vivir, así que ' +
           'si lo que hay dentro son pagos de tarjeta o traspasos entre tus cuentas, todos los números del mes ' +
           'salen inflados. Están agrupados por comercio y de todos los meses a la vez: mueves un comercio y se ' +
           'arreglan sus movimientos de todos los meses de una vez.',
           'Por qué esto ensucia todo lo demás') +
      '<span class="mut sm">' + c.count + ' movimientos · ' + M(c.total) + ' en ' + c.comercios + ' comercios</span></h2>' +
      '<p class="sm">Empieza por los de arriba, que son los que más pesan. Si algo es un <b>pago de tarjeta</b> ' +
      'mándalo a <b>10.1–10.4</b>; si es dinero que moviste entre tus propias cuentas, a <b>1.10 Traspaso</b>; ' +
      'si fue un gasto de verdad, a la categoría que le toque.</p>' +
      '<div class="tscroll"><table><thead><tr><th>Comercio</th><th class="num">Total</th>' +
      '<th>¿Qué es?</th><th></th></tr></thead><tbody>' + filas + '</tbody></table></div>' +
      (c.rows.length > 25 ? '<p class="xs mut">Se muestran los 25 que más pesan de ' + c.rows.length + '.</p>' : '') +
      '</div>';
  }

  /* ======================= AVISOS ======================= */
  function notes(state, mKey, extra) {
    var list = E.alerts(state, mKey).concat(extra || []);
    if (!list.length) return '';
    var icon = { danger: '!', warn: '▲', good: '★', info: 'i' };
    return '<div class="notes">' + list.map(function (a) {
      return '<div class="note ' + esc(a.level) + '"><span class="ic">' + esc(icon[a.level] || 'i') + '</span>' +
             '<span><b>' + esc(a.title) + '</b><span class="sm mut">' + esc(a.text) + '</span>' +
             /* Si el aviso sabe exactamente qué movimientos arreglar, el
                botón los arregla: leerlo y no poder hacer nada cansa. */
             (a.traspasos && a.traspasos.length
               ? '<span class="sm" style="display:block;margin-top:.4rem"><button class="btn btn-sm" id="fixTraspasos">' +
                 'Marcarlos como traspaso (' + a.traspasos.length + ')</button></span>' : '') +
             '</span></div>';
    }).join('') + '</div>';
  }

  /* ======================= SEMÁFORO SEMANAL ======================= */
  function weekTraffic(state, mKey) {
    var ro = E.rollup(state, mKey);
    var wk = ro.weeks;
    var today = E.todayISO();
    var curWeek = E.monthKey(today) === mKey ? E.weekOfMonth(today) : 0;

    var blocks = [];
    for (var w = 1; w <= wk; w++) {
      var real = 0, cap = 0, rng = E.weekRange(mKey, w);
      ro.cats.forEach(function (c) {
        if (c.kind !== 'weekly') return;
        c.items.forEach(function (i) {
          var wd = i.weeks[w - 1];
          real += wd ? wd.real : 0;
          cap += i.plan.weekly ? i.plan.weekly.max : 0;
        });
      });
      real = E.r2(real); cap = E.r2(cap);
      var left = E.r2(cap - real);
      blocks.push('<div class="wk' + (w === curWeek ? ' cur' : '') + '">' +
        '<div class="wkh">Semana ' + w + ' <span class="mut">(' + rng.from + '–' + rng.to + ')</span></div>' +
        '<div class="wkv">' + M(real) + '</div>' +
        '<div class="xs ' + cls(left) + '">' + (left >= 0 ? 'quedan ' + M(left) : 'pasado ' + M(-left)) + ' de ' + M(cap) + '</div>' +
        '<div class="bar"><i class="' + barCls(real, cap) + '" style="width:' + pct(real, cap) + '%"></i></div>' +
        '</div>');
    }
    return '<div class="card"><h2>Semáforo semanal — súper y salidas a comer' +
      info('Solo cuenta súper y salidas a comer, que es donde se puede decidir día a día. La renta o la luz no ' +
           'entran aquí: ya están pagadas o van a llegar igual. Las semanas van del 1 al 7, del 8 al 14, etc., ' +
           'no de lunes a domingo, para que siempre sean las mismas en todos los meses.', 'Qué cuenta el semáforo') +
      '<span class="mut sm">tope de ' + M(weekCap(state, mKey)) + ' por semana</span></h2>' +
      '<div class="weeks">' + blocks.join('') + '</div></div>';
  }
  function weekCap(state, mKey) {
    var c = 0;
    CFG.CATALOG.forEach(function (cat) {
      if (cat.kind !== 'weekly') return;
      cat.items.forEach(function (i) {
        var p = E.effectivePlan(state, mKey, i.id);
        if (p.weekly) c += p.weekly.max;
      });
    });
    return E.r2(c);
  }

  /* ======================= FORMULARIO DE CAPTURA ======================= */
  function captureForm(state, mKey) {
    var opts = CFG.CATALOG.map(function (c) {
      return '<optgroup label="' + attr(c.id + '. ' + c.title) + '">' + c.items.map(function (i) {
        return '<option value="' + attr(i.id) + '">' + esc(i.id + ' ' + i.name) + '</option>';
      }).join('') + '</optgroup>';
    }).join('');
    /* Agrupadas: lo conjunto arriba, luego cada persona. Con once cuentas en
       una sola lista plana ya no se encontraba la propia. */
    var accs = E.accountGroups(state).map(function (g) {
      return '<optgroup label="' + attr(g.name) + '">' + g.accounts.map(function (a) {
        return '<option value="' + attr(a.id) + '">' + esc(a.name) + (a.affectsDebt ? ' — sube tu deuda' : '') + '</option>';
      }).join('') + '</optgroup>';
    }).join('');
    var today = E.todayISO();
    var def = E.monthKey(today) === mKey ? today : mKey + '-01';

    return '<div class="card">' +
      '<h2>Registrar movimiento <span class="mut sm">la fecha decide el mes y la semana</span></h2>' +
      '<form id="txForm" autocomplete="off">' +
      '<input type="hidden" id="fId" value="">' +
      '<div class="row2">' +
        '<div class="fld"><label for="fDate">Fecha</label><input type="date" id="fDate" value="' + attr(def) + '" required></div>' +
        '<div class="fld"><label for="fAmount">Monto ($)</label><input type="number" id="fAmount" step="0.01" min="0.01" placeholder="0.00" required inputmode="decimal"></div>' +
      '</div>' +
      '<div class="fld"><label for="fSub">¿Dónde se suma?</label><select id="fSub" required>' + opts + '</select>' +
        '<div class="chips" id="quickChips"></div></div>' +
      '<div class="fld"><label for="fMerchant">Comercio o descripción</label><input type="text" id="fMerchant" list="merchantList" placeholder="Sam\'s Club, Rocky Mountain Power, cheque de nómina…" required>' +
        '<datalist id="merchantList"></datalist></div>' +
      '<div class="fld"><label for="fAccount">Cuenta o método</label><select id="fAccount">' + accs + '</select></div>' +
      /* Solo para gasolina: con galones y precio se puede comparar Sam\'s contra
         cualquier gasolinera y ver si de verdad sale más barato. */
      '<div class="row2 fuel-box hide" id="fuelBox">' +
        '<div class="fld"><label for="fGal">Galones</label><input type="number" id="fGal" step="0.001" min="0" placeholder="0.000" inputmode="decimal"></div>' +
        '<div class="fld"><label for="fPpg">Precio por galón ($)</label><input type="number" id="fPpg" step="0.001" min="0" placeholder="se calcula solo" inputmode="decimal"></div>' +
      '</div>' +
      /* Dinero que vuelve por algo que ya pagaste no es ingreso: es un gasto
         que se cancela. Se guarda en la MISMA categoría del gasto, en negativo,
         y así baja lo gastado en vez de inflar lo que crees que ganas. */
      '<div class="fld check"><label><input type="checkbox" id="fRefund"> ' +
        'Me devolvieron este dinero (resta del gasto, no suma al ingreso)</label>' +
        info('Úsalo cuando alguien te paga algo que adelantaste: adelantaste un gasto con tu tarjeta y te lo reembolsaron, ' +
               'devolviste algo a la tienda, te cancelaron un cobro. Ponlo en la misma categoría en que pagaste y márcalo aquí: ' +
               'el gasto de esa categoría baja, y tu ingreso no se infla con dinero que no ganaste.', 'Qué es una devolución') + '</div>' +
      '<div class="fld"><label for="fNote">Nota (opcional)</label><input type="text" id="fNote" placeholder="compra de carne quincenal, abono con taxes…"></div>' +
      '<div class="row2"><button type="submit" class="btn btn-pri" style="justify-content:center">Guardar</button>' +
      '<button type="button" class="btn" id="fCancel" style="justify-content:center">Limpiar</button></div>' +
      '</form></div>';
  }

  /* ----------------------------------------------------------------
     LO ÚLTIMO QUE CAPTURASTE
     Ordenado por cuándo lo guardaste, no por la fecha del movimiento, y
     sin filtrar por mes. Si guardaste algo con la fecha equivocada —o
     creaste uno nuevo creyendo que editabas— en la lista del mes no
     aparece y no hay forma de encontrarlo. Aquí es lo primero.
     ---------------------------------------------------------------- */
  function lastEntered(state, mKey) {
    var ult = E.lastEntered(state, 15);
    if (!ult.length) return '';
    var hoy = E.todayISO();
    var filas = ult.map(function (t) {
      var it = CFG.itemsById[t.subId] || { name: '?', catId: '' };
      var acc = E.accountInfo(state, t.account) || { short: t.account };
      var mk = E.monthKey(t.date);
      var cuando = t.createdAt ? String(t.createdAt).slice(0, 10) : '';
      return '<tr' + (mk !== mKey ? ' class="now"' : '') + '>' +
        '<td class="xs"><span class="b">' + esc(t.date) + '</span>' +
          '<br><span class="mut">' + esc(E.monthLabel(mk)) + (mk !== mKey ? ' — otro mes' : '') + '</span></td>' +
        '<td><span class="b">' + esc(t.merchant || '—') + '</span>' +
          '<br><span class="xs mut">' + esc(t.subId + ' ' + it.name) + ' · ' + esc(acc.short) + '</span>' +
          (cuando && cuando !== t.date ? '<br><span class="xs mut">capturado el ' + esc(cuando) + '</span>' : '') + '</td>' +
        '<td class="num b ' + (it.catId === '1' ? 'pos' : '') + '">' + (it.catId === '1' ? '+' : '') + M(t.amount) + '</td>' +
        '<td style="white-space:nowrap"><button class="btn btn-sm" data-edit="' + attr(t.id) + '" title="Abrir y corregir">✎</button> ' +
          '<button class="btn btn-sm btn-danger" data-del="' + attr(t.id) + '" title="Borrar">✕</button></td></tr>';
    }).join('');
    var deOtroMes = ult.filter(function (t) { return E.monthKey(t.date) !== mKey; }).length;
    return '<div class="card"><details class="rules"' + (deOtroMes ? ' open' : '') + '>' +
      '<summary>Lo último que capturaste' + (deOtroMes ? ' · ' + deOtroMes + ' de otro mes' : '') + '</summary>' +
      '<p class="sm mut" style="margin:.5rem 0 .4rem">Los 15 más recientes por orden de captura, de todos los meses. ' +
      'Si guardaste algo con la fecha equivocada, aquí lo encuentras aunque no salga en la lista del mes.</p>' +
      '<div class="tscroll" style="max-height:340px;overflow-y:auto"><table><thead><tr>' +
      '<th>Fecha</th><th>Detalle</th><th class="num">Monto</th><th></th></tr></thead>' +
      '<tbody>' + filas + '</tbody></table></div></details></div>';
  }

  /* ======================= LISTA DE MOVIMIENTOS ======================= */
  function txList(state, mKey, filterSub, editId) {
    var txs = (state.transactions || []).filter(function (t) {
      return E.monthKey(t.date) === mKey && (!filterSub || t.subId === filterSub);
    }).sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; });

    /* Sumar ingresos y gastos en un solo número daba una cifra que no es
       ninguna de las dos: ni lo que entró ni lo que salió. Van separados. */
    var entro = E.sum(txs, function (t) {
      var ti = CFG.itemsById[t.subId];
      return (ti && ti.catId === '1') ? Math.abs(Number(t.amount) || 0) : 0;
    });
    var salio = E.sum(txs, function (t) {
      var ti = CFG.itemsById[t.subId];
      return (ti && ti.catId === '1') ? 0 : Math.abs(Number(t.amount) || 0);
    });
    var head = '<div class="card"><h2>Movimientos de ' + esc(E.monthLabel(mKey)) +
      ' <span class="mut sm">' + txs.length + (txs.length === 1 ? ' movimiento' : ' movimientos') +
      (entro ? ' · entró ' + M(entro) : '') + (salio ? ' · salió ' + M(salio) : '') + '</span></h2>';

    if (!txs.length) {
      return head + '<div class="empty">Sin movimientos en ' + esc(E.monthLabel(mKey)) +
        '.<br>Captura tu primer cheque o recibo en el formulario.</div></div>';
    }
    /* Si en el hogar capturan dos personas, cada movimiento dice quién lo
       registró. Con una sola mano sería ruido, así que no aparece. */
    var firmas = {};
    txs.forEach(function (t) { if (t.porNombre) firmas[t.porNombre] = 1; });
    var variasManos = Object.keys(firmas).length > 1;

    var rows = txs.map(function (t) {
      var it = CFG.itemsById[t.subId] || { name: '?' };
      var acc = E.accountInfo(state, t.account) || { short: t.account, affectsDebt: null };
      var isIn = it.catId === '1';
      return '<tr' + (editId && t.id === editId ? ' class="editing"' : '') + '>' +
        '<td class="xs"><span class="b">' + esc(t.date.slice(5)) + '</span><br><span class="mut">sem ' + E.weekOfMonth(t.date) + '</span></td>' +
        '<td><span class="b">' + esc(t.merchant || '—') + '</span>' +
          (t.needsReview ? ' <span class="badge b-warn">clasificar</span>' : '') +
          (t.amount < 0 ? ' <span class="badge b-ok">devolución</span>' : '') +
          '<br><span class="xs mut">' + esc(t.subId + ' ' + it.name) + '</span>' +
          '<br><span class="xs" style="color:' + (acc.affectsDebt ? 'var(--critical-text)' : 'var(--ink-2)') + '">' + esc(acc.short) +
          (acc.affectsDebt ? ' · sube deuda' : '') + '</span>' +
          (t.note ? '<br><span class="xs mut">' + esc(t.note) + '</span>' : '') +
          (variasManos && t.porNombre ? '<br><span class="xs mut">lo registró ' + esc(String(t.porNombre).split(' ')[0]) + '</span>' : '') + '</td>' +
        '<td class="num ' + (isIn || t.amount < 0 ? 'pos' : '') + '">' + (isIn ? '+' : '') + M(t.amount) + '</td>' +
        '<td style="white-space:nowrap">' +
          '<button class="btn btn-sm" data-edit="' + attr(t.id) + '" title="Editar">✎</button> ' +
          '<button class="btn btn-sm btn-danger" data-del="' + attr(t.id) + '" title="Borrar">✕</button></td>' +
        '</tr>';
    }).join('');
    /* id fijo: al repintar, app.js devuelve este cajón al punto donde estabas
       en vez de mandarte otra vez al primer movimiento del mes. */
    return head + '<div class="tscroll" id="txScroll" style="max-height:520px;overflow-y:auto"><table>' +
      '<thead><tr><th>Fecha</th><th>Detalle</th><th class="num">Monto</th><th></th></tr></thead><tbody>' +
      rows + '</tbody></table></div></div>';
  }

  /* ======================= DESGLOSE DEL MES ======================= */
  function monthBreakdown(state, mKey) {
    var ro = E.rollup(state, mKey);
    var rows = [];
    ro.cats.forEach(function (c) {
      var diff = c.kind === 'income' ? E.r2(c.real - c.planMax) : E.r2(c.planMax - c.real);
      rows.push('<tr class="cat"><td colspan="2">' + esc(c.id + '. ' + c.title) + '</td>' +
        '<td class="num">' + M(c.planMin) + '</td><td class="num">' + M(c.planMax) + '</td>' +
        '<td class="num cell-real">' + M(c.real) + '</td>' +
        '<td class="num ' + cls(diff) + '">' + signed(diff) + '</td><td></td></tr>');

      c.items.forEach(function (i) {
        var d = c.kind === 'income' ? E.r2(i.real - i.plan.max) : E.r2(i.plan.max - i.real);
        var wkTxt = i.plan.weekly ? M(i.plan.weekly.min) + '–' + M(i.plan.weekly.max) + '/sem × ' + i.plan.weeks : '';
        var fund = i.fundId ? ' <span class="badge b-fund">' + esc(CFG.fundById[i.fundId].name) + '</span>' : '';
        rows.push('<tr class="sub"><td style="min-width:260px">' +
          '<span>' + esc(i.id + ' ' + i.name) + '</span>' + info(i.hint, 'Qué entra en ' + i.name) + fund +
          (i.plan.max > 0 ? '<div class="bar"><i class="' + barCls(i.real, i.plan.max, c.kind) + '" style="width:' + pct(i.real, i.plan.max) + '%"></i></div>' : '') +
          /* El tope semanal va debajo de la barra, pequeño: es un dato de
             apoyo, y en su propia columna partía el renglón en tres líneas. */
          (wkTxt ? '<div class="semanal">' + esc(wkTxt) + '</div>' : '') +
          '</td>' +
          '<td class="xs mut num">' + (i.count ? i.count + ' mov.' : '') + '</td>' +
          '<td class="num">' + M(i.plan.min) + '</td><td class="num">' + M(i.plan.max) + '</td>' +
          '<td class="num cell-real">' + (i.real ? '<button class="btn btn-sm" data-drill="' + attr(i.id) + '">' + M(i.real) + '</button>' : M(0)) + '</td>' +
          '<td class="num ' + cls(d) + '">' + signed(d) + '</td>' +
          '<td>' + badge(i.status) + '</td></tr>');
      });
    });

    var opDiff = E.r2(ro.operating.planMax - ro.operating.real);
    rows.push('<tr class="tot"><td colspan="2">GASTO OPERATIVO TOTAL (2 a 9)</td>' +
      '<td class="num">' + M(ro.operating.planMin) + '</td><td class="num">' + M(ro.operating.planMax) + '</td>' +
      '<td class="num">' + M(ro.operating.real) + '</td><td class="num ' + cls(opDiff) + '">' + signed(opDiff) + '</td>' +
      '<td>' + (ro.operating.real <= ro.operating.planMax ? '<span class="badge b-ok">Bajo control</span>' : '<span class="badge b-over">Sobre tope</span>') + '</td></tr>');

    return '<div class="card"><h2>Plan contra real — ' + esc(E.monthLabelLong(mKey)) +
      '<span class="mut sm">' + ro.weeks + ' semanas · toca un monto real para ver los comercios</span></h2>' +
      '<div class="tscroll stickhead"><table><thead><tr>' +
      '<th>Categoría / sub-ítem</th><th class="num">Movs.</th><th class="num">Mín. plan</th><th class="num">Máx. plan</th>' +
      '<th class="num">Real</th><th class="num">Diferencia</th><th>Cómo va</th>' +
      '</tr></thead><tbody>' + rows.join('') + '</tbody></table></div></div>';
  }

  /* ======================= DE DÓNDE SALE CADA NÚMERO ======================= */
  function auditPanel(state, mKey) {
    var a = E.audit(state, mKey);
    if (!a.income.rows.length && !a.gastosRaros.length) return '';

    var filas = a.income.rows.map(function (r) {
      return '<tr' + (r.sospechoso ? ' class="now"' : '') + '>' +
        '<td class="xs">' + esc(r.date.slice(5)) + '</td>' +
        '<td><span class="b">' + esc(r.merchant || '—') + '</span>' +
          '<br><span class="xs mut">' + esc(r.subId + ' ' + r.name) + '</span>' +
          (r.porque.length ? '<br><span class="xs" style="color:var(--warning-text)">' + esc(r.porque.join(' · ')) + '</span>' : '') + '</td>' +
        '<td class="num b ' + (r.sospechoso ? '' : 'pos') + '">' + M(r.amount) + '</td>' +
        '<td style="white-space:nowrap">' +
          (r.sospechoso ? '<button class="btn btn-sm btn-danger" data-noing="' + attr(r.id) + '" title="Quitarlo del ingreso">No es ingreso</button> ' : '') +
          '<button class="btn btn-sm" data-edit="' + attr(r.id) + '" title="Reclasificar">✎</button></td></tr>';
    }).join('');

    var raros = a.gastosRaros.length
      ? '<h3 class="sm" style="margin:.9rem 0 .3rem">Gastos que parecen traspasos</h3>' +
        '<div class="tscroll"><table><tbody>' + a.gastosRaros.map(function (g) {
          return '<tr><td class="xs">' + esc(g.date.slice(5)) + '</td><td>' + esc(g.merchant || '—') +
            '<br><span class="xs mut">' + esc(g.subId) + '</span></td><td class="num b">' + M(g.amount) + '</td>' +
            '<td><button class="btn btn-sm btn-danger" data-noing="' + attr(g.id) + '">No es gasto</button></td></tr>';
        }).join('') + '</tbody></table></div>'
      : '';

    return '<div class="card"><h2>De dónde sale el ingreso de ' + esc(E.monthLabel(mKey)) +
      '<span class="mut sm">cada peso, con su nombre</span></h2>' +
      '<div class="tiles" style="margin:0 0 .7rem">' +
        '<div class="tile"><div class="lab">Lo que suma la app' +
          info('Todo lo que registraste como entrada, incluido lo que al final no es dinero ganado.',
               'Qué suma la app') + '</div><div class="val">' + M(a.income.total) + '</div>' +
          '<div class="hint">todas las entradas del mes</div></div>' +
        '<div class="tile fine"><div class="lab">Sueldo de verdad</div><div class="val pos">' + M(a.income.sueldo) + '</div>' +
          '<div class="hint">cheques de nómina del mes</div></div>' +
        '<div class="tile ' + (a.income.dudoso > 0 ? 'alarm' : '') + '"><div class="lab">No es dinero ganado' +
          info('Dinero tuyo que cambió de cuenta, un préstamo que te dieron, o algo que todavía no sabes qué es. ' +
               'Entró a tu banco, sí, pero no lo ganaste: contarlo como ingreso hace creer que el mes cerró ' +
               'mejor de lo que cerró.', 'Qué es dinero que no ganaste') + '</div>' +
          '<div class="val">' + M(a.income.dudoso) + '</div>' +
          '<div class="hint">' + (a.income.dudoso > 0 ? 'traspasos, préstamos o sin identificar' : 'nada de esto este mes') + '</div></div>' +
        '<div class="tile"><div class="lab">Ingreso de verdad</div><div class="val">' + M(a.income.limpio) + '</div>' +
          '<div class="hint">con lo que de verdad cuentas</div></div>' +
      '</div>' +
      (a.income.dudoso > 0
        ? '<div class="hint-box">Lo marcado en amarillo <b>no es dinero que ganaste</b>: es dinero tuyo cambiando de cuenta, prestado, ' +
          'o un depósito que nunca identificaste. "No es ingreso" lo quita del mes (con Deshacer, por si te equivocas).</div>'
        : '') +
      '<div class="tscroll"><table><thead><tr><th>Día</th><th>De dónde</th><th class="num">Monto</th><th></th></tr></thead>' +
      '<tbody>' + filas + '</tbody></table></div>' + raros +
      (!a.renta.hay
        ? '<div class="hint-box" style="margin-top:.8rem">En ' + esc(E.monthLabel(mKey)) + ' <b>no hay ningún pago de renta</b> registrado. ' +
          'Si la pagaron desde la cuenta de tu esposa, desde la conjunta o en efectivo, la columna "Vivienda" solo puede ' +
          'mostrar la luz y los seguros: regístrala a mano en <b>2.1</b> o sube el estado de esa cuenta.</div>'
        : '') +
      '</div>';
  }

  /* ======================= QUIÉN PUSO Y QUIÉN GASTÓ ======================= */
  function ownerPanel(state, mKey) {
    var o = E.ownerSplit(state, mKey);
    if (!o.rows.length) return '';
    var filas = o.rows.map(function (r) {
      return '<tr><td class="b">' + esc(r.name) + '<br><span class="xs mut">' + r.count + ' mov.</span></td>' +
        '<td class="num pos">' + M(r.income) + (r.incomeShare != null ? ' <span class="xs mut">' + r.incomeShare + '%</span>' : '') + '</td>' +
        '<td class="num">' + M(r.expense) + (r.expenseShare != null ? ' <span class="xs mut">' + r.expenseShare + '%</span>' : '') + '</td>' +
        '<td class="num b ' + cls(r.net) + '">' + signed(r.net) + '</td></tr>';
    }).join('');
    return '<div class="card"><h2>Quién puso y quién gastó' +
      '<span class="mut sm">sale de la cuenta de cada movimiento, no de una suposición</span></h2>' +
      '<div class="tscroll"><table><thead><tr><th>Cuenta de</th><th class="num">Entró</th><th class="num">Salió</th><th class="num">Neto</th></tr></thead>' +
      '<tbody>' + filas +
      '<tr class="tot"><td>TOTAL DEL MES</td><td class="num pos">' + M(o.income) + '</td><td class="num">' + M(o.expense) +
      '</td><td class="num b ' + cls(E.r2(o.income - o.expense)) + '">' + signed(E.r2(o.income - o.expense)) + '</td></tr>' +
      '</tbody></table></div>' +
      (o.onlyOne ? '<div class="hint-box">Aquí solo aparecen tus cuentas. Mientras no subas los estados de cuenta de tu esposa, ' +
        'este corte está incompleto: lo que ella gana y gasta no está contado.</div>' : '') +
      '<p class="xs mut" style="margin-top:.5rem">Las transferencias entre tus cuentas y las de ella no cuentan como ingreso ni como gasto: ' +
      'la app las marca como movimiento interno para no inflar los totales.</p></div>';
  }

  /* ======================= CUADRE ======================= */
  function reconcile(state, mKey) {
    var cf = E.cashflow(state, mKey), ro = E.rollup(state, mKey);
    var inc = cf.income;
    var lines = [
      ['Ingreso proyectado del mes', inc.projected, '+', inc.expectedChecks + ' cheques (' + inc.receivedChecks + ' cobrados) al promedio de ' + M(inc.avgCheck)],
      ['Gasto operativo al tope máximo', cf.plan.operatingMax, '−', 'Lo máximo que permite tu plan en las categorías 2 a 9'],
      ['Aporte a fondos de reserva', cf.plan.funds, '−', 'DMV, aceite, reparaciones, regalos, picos de luz, imprevistos'],
      ['Mínimos obligatorios de deuda', cf.plan.debtMin, '−', 'Lo que el banco exige cada mes sin falta']
    ];
    var body = lines.map(function (l) {
      return '<tr><td>' + esc(l[0]) + '<br><span class="xs mut">' + esc(l[3]) + '</span></td>' +
        '<td class="num b">' + esc(l[2]) + ' ' + M(l[1]) + '</td></tr>';
    }).join('');

    var verdict = cf.verdict.code === 'ok'
      ? '<tr class="tot"><td>MARGEN LIBRE PARA ABONO EXTRA<br><span class="xs mut">Mándalo a 10.5 y la fecha de salida se adelanta</span></td>' +
        '<td class="num b pos">' + M(cf.headroomWorst) + '</td></tr>'
      : cf.verdict.code === 'warn'
      ? '<tr class="tot"><td>MES AJUSTADO<br><span class="xs mut">Cuadra si te quedas cerca del mínimo de tus topes; gastando el máximo te faltarían ' +
        M(cf.gap) + '</span></td><td class="num b">cuidado</td></tr>'
      : '<tr class="tot"><td>NO ALCANZA<br><span class="xs mut">Ni gastando el mínimo de todos tus topes: hay que recortar o se cubre con tarjeta y la deuda sube</span></td>' +
        '<td class="num b neg">faltan ' + M(cf.shortfall) + '</td></tr>';

    var best = '<tr><td class="xs mut">Si gastas el mínimo en todo, el margen sube a</td><td class="num ' + cls(cf.headroomBest) + '">' + signed(cf.headroomBest) + '</td></tr>';

    /* Cuadre de lo REAL ya ocurrido */
    var realRows = '<tr><td>Cobrado real</td><td class="num pos">+ ' + M(inc.realTotal) + '</td></tr>' +
      '<tr><td>Gasto operativo real</td><td class="num">− ' + M(cf.real.operating) + '</td></tr>' +
      '<tr><td>Pagos a deuda registrados</td><td class="num">− ' + M(cf.real.debt) + '</td></tr>' +
      '<tr><td>Ahorro registrado</td><td class="num">− ' + M(cf.real.saving) + '</td></tr>' +
      '<tr class="tot"><td>SIN ASIGNAR</td><td class="num ' + cls(cf.realUnassigned) + '">' + signed(cf.realUnassigned) + '</td></tr>';

    return '<div class="card"><h2>Cuadre del mes <span class="mut sm">todo tiene que sumar; si no, lo dice</span></h2>' +
      '<div class="grid-3">' +
      '<div><div class="hint-box">Plan — con el ingreso proyectado</div><table>' + body + best + verdict + '</table></div>' +
      '<div><div class="hint-box">Real — lo que ya pasó</div><table>' + realRows + '</table></div>' +
      '<div><div class="hint-box">Días de pago de ' + esc(E.monthLabel(mKey)) + '</div>' +
      '<p class="sm">' + inc.paydays.map(function (d) { return '<span class="chip">día ' + d + '</span>'; }).join(' ') + '</p>' +
      '<p class="sm mut" style="margin-top:.5rem">' + (inc.isFiveCheckMonth
        ? 'Mes de <b>5 cheques</b>: el quinto no es para gastar. Mándalo completo a 10.5 Abono extraordinario.'
        : 'Mes de 4 cheques: es el mes apretado. Aquí no hay margen para extras.') + '</p></div>' +
      '</div></div>';
  }

  /* ======================= COMERCIOS ======================= */
  function merchants(state, mKey) {
    var rep = E.merchantReport(state, mKey).slice(0, 25);
    if (!rep.length) return '';
    var max = rep[0].total;
    return '<div class="card"><h2>¿En qué comercio se fue el dinero?' +
      info('El banco escribe el mismo sitio de varias maneras: "SAMS CLUB", "SAM\'S CLUB #4721 WEST JORDAN UT" ' +
           'y "Sam\'s Club" son el mismo. Aquí se juntan bajo un solo nombre; si pasas el cursor por el nombre ' +
           'ves con cuántas formas distintas venía escrito.', 'Cómo se agrupan los comercios') +
      ' <span class="mut sm">' + esc(E.monthLabel(mKey)) + '</span></h2>' +
      '<div class="tscroll"><table><thead><tr><th>Comercio</th><th class="num">Visitas</th><th class="num">Total</th><th>Peso</th></tr></thead><tbody>' +
      rep.map(function (r) {
        var vs = (r.variantes || []).length > 1
          ? info('El banco lo escribió de ' + r.variantes.length + ' maneras: ' + r.variantes.join(' · ') +
                 '. Aquí suman juntas.', 'Cómo venía escrito')
          : '';
        return '<tr><td>' + esc(r.merchant) + vs + '</td><td class="num">' + r.count + '</td>' +
          '<td class="num b">' + M(r.total) + '</td>' +
          '<td style="min-width:120px"><div class="bar"><i style="width:' + pct(r.total, max) + '%"></i></div></td></tr>';
      }).join('') + '</tbody></table></div>' +
      /* Lo que la tabla de nombres no acierte, lo une él. Dos listas y un
         botón: más simple que enseñarle a escribir una regla. */
      (rep.length > 1
        ? '<details class="rules" style="margin-top:.7rem"><summary>¿Dos nombres son el mismo sitio?</summary>' +
          '<p class="sm mut" style="margin:.5rem 0 .4rem">Elige el nombre que sobra y con cuál debe juntarse. ' +
          'Se aplica a todos los meses y se puede deshacer.</p>' +
          '<div class="row2">' +
          '<div class="fld"><label for="mgFrom">Este nombre…</label><select id="mgFrom">' + opcs(rep) + '</select></div>' +
          '<div class="fld"><label for="mgTo">…es en realidad</label><select id="mgTo">' + opcs(rep) + '</select></div>' +
          '</div><button class="btn btn-pri btn-sm" id="mgUnir">Unirlos</button>' +
          (Object.keys(state.merchantAliases || {}).length
            ? '<p class="sm mut" style="margin-top:.6rem">Ya uniste ' + Object.keys(state.merchantAliases).length +
              ' nombre(s). <button class="btn btn-sm" id="mgReset">Deshacer todo</button></p>' : '') +
          '</details>'
        : '') +
      '</div>';

    function opcs(lista) {
      return lista.map(function (r) {
        return '<option value="' + attr(r.merchant) + '">' + esc(r.merchant) + '</option>';
      }).join('');
    }
  }

  root.FinUI = {
    esc: esc, attr: attr, info: info, pct: pct, badge: badge, signed: signed, cls: cls, barCls: barCls,
    tiles: tiles, notes: notes, weekTraffic: weekTraffic, captureForm: captureForm,
    txList: txList, lastEntered: lastEntered, resumenMes: resumenMes, cajonSastre: cajonSastre, monthBreakdown: monthBreakdown, reconcile: reconcile, merchants: merchants,
    ownerPanel: ownerPanel, auditPanel: auditPanel,
    weekCap: weekCap
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
