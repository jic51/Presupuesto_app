/* ============================================================================
   app.js — Estado, eventos y arranque.
   ============================================================================ */
(function (root) {
  'use strict';
  var CFG = root.FinConfig, E = root.FinEngine, S = root.FinStore, U = root.FinUI, P = root.FinUIPlan;
  var IMP = root.FinImport, UIM = root.FinUIImport, CLS = root.FinClassify, PDF = root.FinPDF, SY = root.FinSync;
  var M = E.money, esc = U.esc;

  var state = S.load();
  /* Meses navegables: el plan arranca en PLAN.startMonth, pero si importas
     estados de cuenta viejos la app tiene que dejarte verlos. El rango crece
     hacia atrás hasta el movimiento más antiguo que tengas. */
  var MONTHS = browsableMonths();
  function browsableMonths() {
    var first = CFG.PLAN.startMonth;
    (state.transactions || []).forEach(function (t) {
      var mk = E.monthKey(t.date);
      if (E.monthDiff(mk, first) > 0) first = mk;
    });
    return E.monthList(first, E.monthDiff(first, CFG.PLAN.startMonth) + CFG.PLAN.months);
  }
  var active = pickActiveMonth();
  var tab = 'tHoy';
  var drill = null;
  var editId = null;      /* el movimiento que estás corrigiendo, para no perderlo de vista */
  var editReturn = null;  /* dónde estabas leyendo cuando le diste a editar */
  var undoBuf = null;

  function pickActiveMonth() {
    var saved = state.settings && state.settings.activeMonth;
    if (saved && MONTHS.indexOf(saved) >= 0) return saved;
    var now = E.monthKey(E.todayISO());
    return MONTHS.indexOf(now) >= 0 ? now : MONTHS[0];
  }

  /* ---------------- persistencia ---------------- */
  function persist() {
    state.settings.activeMonth = active;
    state.settings.updatedAt = new Date().toISOString();
    var r = S.save(state);
    if (!r.ok) toast('No se pudo guardar: ' + r.error + ' — exporta tu respaldo ya.', 9000);
    /* La nube es un extra: si no está configurada o falla, aquí no pasa nada. */
    if (SY && SY.currentUser && SY.currentUser()) SY.pushSoon(state);
  }

  /* ---------------- recálculos cacheados ---------------- */
  function recompute() {
    state.__amort = E.amortize(state, { basis: state.settings.planBasis || 'worst' });
    var lumps = {};
    if (state.__simLump > 0 && state.__simLumpMonth) lumps[state.__simLumpMonth] = Number(state.__simLump);
    if (state.__simExtra > 0 || state.__simLump > 0) {
      state.__whatIf = E.whatIf(state, {
        basis: state.settings.planBasis || 'worst',
        extraPerMonth: Number(state.__simExtra) || 0, lumps: lumps
      });
    } else { state.__whatIf = null; }
  }

  /* ---------------- burbuja de información ----------------
     Una sola burbuja pegada al <body>. Dentro de la tabla la cortaría el
     scroll, y ponerle una a cada icono serían setenta nodos de más. En la
     computadora aparece al pasar el cursor; en el teléfono, al tocar. */
  var burbuja = null, infoActivo = null;
  function cajaInfo() {
    if (!burbuja) {
      burbuja = document.createElement('div');
      burbuja.className = 'info-bubble';
      burbuja.setAttribute('role', 'tooltip');
      burbuja.hidden = true;
      document.body.appendChild(burbuja);
    }
    return burbuja;
  }
  function mostrarInfo(btn) {
    var txt = btn.getAttribute('data-info');
    if (!txt) return;
    var b = cajaInfo();
    b.textContent = txt;
    b.hidden = false;
    if (infoActivo && infoActivo !== btn) infoActivo.classList.remove('on');
    infoActivo = btn;
    btn.classList.add('on');

    /* Debajo del icono si cabe, encima si no; y siempre dentro de la pantalla,
       que en el teléfono es lo que se sale por el lado. */
    var r = btn.getBoundingClientRect();
    var bb = b.getBoundingClientRect();
    var margen = 8;
    var x = Math.min(Math.max(margen, r.left + r.width / 2 - bb.width / 2),
                     window.innerWidth - bb.width - margen);
    var y = r.bottom + 6;
    if (y + bb.height > window.innerHeight - margen) y = Math.max(margen, r.top - bb.height - 6);
    b.style.left = Math.round(x) + 'px';
    b.style.top = Math.round(y) + 'px';
  }
  function ocultarInfo() {
    if (burbuja) burbuja.hidden = true;
    if (infoActivo) infoActivo.classList.remove('on');
    infoActivo = null;
  }

  /* ---------------- render ---------------- */
  /* Repintar no debe moverte de sitio. Antes de rehacer el HTML se guarda dónde
     estabas (la página y el cajón de movimientos, que tiene su propio scroll) y
     después se te devuelve exactamente ahí. Sin esto, corregir un movimiento del
     día 3 te mandaba al principio del mes y había que buscarlo otra vez. */
  function render(opts) {
    var keepY = (opts && opts.top) ? 0 : window.scrollY;
    /* No solo el cajón de movimientos: las tablas de topes, de cuentas y de
       fondos también tienen su propio scroll. Editar un tope en "Plan, fondos
       y recortes" devolvía la lista al principio y había que buscar otra vez
       dónde ibas. Se guardan todos, en orden, y se devuelven igual. */
    var cajones = [].map.call(document.querySelectorAll('.tscroll'), function (c) { return c.scrollTop; });
    recompute();
    fillMonths();
    document.getElementById('monthSel').value = active;
    document.getElementById('hdrSub').textContent =
      E.monthLabelLong(active) + ' · ' + E.weeksInMonth(active) + ' semanas · ' +
      E.paydaysInMonth(active, state.settings.paydayWeekday).length + ' días de pago';

    document.querySelectorAll('.tab').forEach(function (b) {
      b.setAttribute('aria-selected', String(b.dataset.tab === tab));
    });
    document.querySelectorAll('.panel').forEach(function (p) { p.classList.toggle('on', p.id === tab); });
    syncBadge();

    var warn = S.getWarnings().map(function (w) { return { level: 'warn', title: 'Aviso de datos', text: w }; });

    if (tab === 'tHoy') {
      document.getElementById('tHoy').innerHTML =
        U.tiles(state, active) + U.notes(state, active, warn) +
        U.weekTraffic(state, active) +
        '<div class="grid-2"><div>' + U.captureForm(state, active) + '</div><div>' +
        U.txList(state, active, drill, editId) + (drill ? '<div class="card"><button class="btn" id="clearDrill">Ver todos los movimientos del mes</button></div>' : '') +
        U.lastEntered(state, active) +
        '</div></div>';
      fillQuickChips(); fillMerchantList(); syncFuelBox();
    } else if (tab === 'tMes') {
      document.getElementById('tMes').innerHTML =
        U.tiles(state, active) + U.resumenMes(state, active) + U.cajonSastre(state, active) +
        U.reconcile(state, active) +
        U.monthBreakdown(state, active) + U.auditPanel(state, active) +
        U.ownerPanel(state, active) + U.merchants(state, active);
    } else if (tab === 'tDeuda') {
      document.getElementById('tDeuda').innerHTML = P.debtPanel(state, active);
      wireChart();
    } else if (tab === 'tPlan') {
      document.getElementById('tPlan').innerHTML = P.planPanel(state, active);
    } else if (tab === 'tHist') {
      document.getElementById('tHist').innerHTML = P.historyPanel(state, active, MONTHS);
    }

    /* Y de vuelta al punto donde estabas. El cajón de movimientos primero,
       porque es el que se nota: ahí estabas leyendo. */
    [].forEach.call(document.querySelectorAll('.tscroll'), function (c, i) {
      if (cajones[i]) c.scrollTop = cajones[i];
    });
    if (window.scrollY !== keepY) window.scrollTo(0, keepY);
  }

  /* El selector se repinta en cada render: al importar meses viejos el rango crece. */
  function fillMonths() {
    var sel = document.getElementById('monthSel');
    var html = MONTHS.map(function (m) {
      return '<option value="' + U.attr(m) + '">' + esc(E.monthLabel(m)) + '</option>';
    }).join('');
    if (sel.innerHTML !== html) sel.innerHTML = html;
  }

  /* ---------------- atajos de captura ---------------- */
  var QUICK = ['1.1', '3.1', '3.2', '3.3', '4.1', '5.1', '2.1', '2.2', '10.5'];
  function fillQuickChips() {
    var box = document.getElementById('quickChips');
    if (!box) return;
    box.innerHTML = QUICK.map(function (id) {
      var it = CFG.itemsById[id];
      return '<button type="button" class="chip" data-quick="' + U.attr(id) + '">' + esc(shortName(it)) + '</button>';
    }).join('');
  }
  function shortName(it) {
    return it.name.replace(/ \(.*\)/, '').replace(/ —.*/, '').slice(0, 26);
  }
  function fillMerchantList() {
    var dl = document.getElementById('merchantList');
    if (!dl) return;
    var seen = {}, out = [];
    (state.transactions || []).slice().reverse().forEach(function (t) {
      var k = (t.merchant || '').trim();
      if (!k || seen[k.toLowerCase()]) return;
      seen[k.toLowerCase()] = 1; out.push(k);
    });
    dl.innerHTML = out.slice(0, 60).map(function (m) { return '<option value="' + U.attr(m) + '"></option>'; }).join('');
  }

  /* ---------------- toast con deshacer ---------------- */
  /* Preguntar sí o no con la cara de la app.
     La ventana del navegador no se puede dar estilo: sale con el nombre del
     sitio arriba, con sus propios botones, y parece un aviso de otra parte.
     Esta es un <dialog> normal, así que se ve como todo lo demás.

     Como no se puede detener la ejecución esperando, lo que sigue va en una
     función: preguntar('...', function () { ...lo que pasa si dice que sí... }).
     Si dice que no, no pasa nada, que es justo lo que quiere decir "cancelar". */
  function preguntar(texto, alAceptar, opciones) {
    var o = opciones || {};
    var dlg = document.getElementById('dlgAsk');
    if (!dlg || !dlg.showModal) {           /* navegador sin <dialog>: no se pierde la función */
      if (confirm(texto)) alAceptar();
      return;
    }
    var tit = document.getElementById('askTitle');
    var cue = document.getElementById('askText');
    var si  = document.getElementById('askYes');
    var no  = document.getElementById('askNo');
    tit.textContent = o.titulo || '¿Seguro?';
    cue.textContent = texto;
    si.textContent  = o.si || 'Sí, hazlo';
    no.textContent  = o.no || 'Cancelar';
    si.className    = 'btn ' + (o.peligro ? 'btn-danger' : 'btn-pri');

    var listo = false;
    function cerrar(acepta) {
      if (listo) return;
      listo = true;
      si.removeEventListener('click', vale);
      no.removeEventListener('click', nada);
      dlg.removeEventListener('close', nada);
      if (dlg.open) dlg.close();
      /* En la cola, no aquí mismo: cerrar un <dialog> deja un evento "close"
         pendiente, y si la respuesta abre otra pregunta —borrar todo pide dos—
         ese evento llegaría a la nueva y la cerraría sola. */
      var seguir = acepta ? alAceptar : o.alCancelar;
      if (seguir) setTimeout(seguir, 0);
    }
    function vale() { cerrar(true); }
    function nada() { cerrar(false); }

    si.addEventListener('click', vale);
    no.addEventListener('click', nada);
    dlg.addEventListener('close', nada);   /* Escape y clic fuera también cancelan */
    dlg.showModal();
    /* El foco empieza en Cancelar: si vienes dándole a Enter, no destruyes nada. */
    no.focus();
  }

  function toast(msg, ms, undoFn) {
    /* Un <dialog> modal vive en la "capa superior" del navegador: NINGÚN
       z-index lo alcanza, así que un aviso de abajo queda tapado y parece que
       la app no hizo nada. Si hay un diálogo abierto, el aviso va DENTRO. */
    var modal = document.querySelector('dialog[open]');
    if (modal) {
      var slot = modal.querySelector('.df > span');
      if (slot) {
        /* Guarda lo que decía (por ejemplo "8 de 13 marcados") y lo devuelve:
           el aviso no debe borrar el contador del diálogo. */
        if (slot.__t) clearTimeout(slot.__t);
        else slot.__prev = slot.textContent;
        slot.textContent = msg;
        slot.__msg = msg;
        slot.classList.add('note-inline');
        slot.__t = setTimeout(function () {
          slot.classList.remove('note-inline');
          /* Solo devuelve el texto anterior si el aviso sigue ahí: si mientras
             tanto la pantalla se repintó con otra cosa, esa otra cosa manda. */
          if (slot.textContent === slot.__msg && slot.__prev != null) slot.textContent = slot.__prev;
          slot.__prev = null; slot.__t = null;
        }, ms || 8000);
      }
    }
    var host = document.getElementById('toast');
    var el = document.createElement('div');
    el.className = 'toast';
    el.appendChild(document.createTextNode(msg));
    if (undoFn) {
      var b = document.createElement('button');
      b.textContent = 'Deshacer';
      b.onclick = function () { undoFn(); el.remove(); };
      el.appendChild(b);
    }
    host.appendChild(el);
    setTimeout(function () { el.remove(); }, ms || 4200);
  }

  /* ---------------- formulario ---------------- */
  function readForm() {
    var g = function (id) { var e = document.getElementById(id); return e ? e.value : ''; };
    var subId = g('fSub');
    var it = CFG.itemsById[subId];
    if (!it) return null;
    var amount = parseFloat(g('fAmount'));
    if (!isFinite(amount) || amount <= 0) { toast('El monto tiene que ser mayor que cero.'); return null; }
    var date = g('fDate');
    if (!E.monthKey(date)) { toast('Falta la fecha.'); return null; }
    /* Una devolución se guarda en negativo dentro de su misma categoría: así
       baja lo gastado ahí en vez de inflar el ingreso con dinero no ganado.
       En una categoría de ingreso no tiene sentido y se ignora. */
    var chk = document.getElementById('fRefund');
    var dev = !!(chk && chk.checked) && it.catId !== '1';
    return {
      id: g('fId') || S.newId(), date: date, subId: subId,
      amount: dev ? -Math.abs(E.r2(amount)) : Math.abs(E.r2(amount)),
      refund: dev || undefined,
      merchant: g('fMerchant').trim().slice(0, 120),
      account: E.accountInfo(state, g('fAccount')) ? g('fAccount') : 'macu_checking',
      note: g('fNote').trim().slice(0, 300),
      type: it.catId === '1' ? 'income' : it.catId === '10' ? 'debt' : it.catId === '11' ? 'saving' : 'expense',
      gallons: it.fuel ? (parseFloat(g('fGal')) || null) : null,
      createdAt: new Date().toISOString()
    };
  }
  /* Los campos de galones solo aparecen cuando la categoría es gasolina. */
  /* Elegir categoría con el menú y elegirla con una etiqueta tienen que hacer
     exactamente lo mismo. Escribir el valor del <select> a mano NO dispara su
     evento change, así que todo lo que cuelga de elegir categoría —hoy la caja
     de galones y precio— se quedaba sin hacer: por el menú aparecía y por la
     etiqueta no. Esto lo dispara como si lo hubieras elegido tú, y así lo que
     se le cuelgue mañana también funciona por los dos caminos. */
  function elegirCategoria(id) {
    var sel = document.getElementById('fSub');
    if (!sel) return;
    sel.value = id;
    sel.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function syncFuelBox() {
    var box = document.getElementById('fuelBox'), sel = document.getElementById('fSub');
    if (!box || !sel) return;
    var it = CFG.itemsById[sel.value];
    box.classList.toggle('hide', !(it && it.fuel));
    if (it && it.fuel) calcPpg();
  }
  /* El precio por galón no se teclea: sale del monto entre los galones. */
  function calcPpg() {
    var gal = parseFloat((document.getElementById('fGal') || {}).value);
    var amt = parseFloat((document.getElementById('fAmount') || {}).value);
    var out = document.getElementById('fPpg');
    if (!out) return;
    out.value = (gal > 0 && amt > 0) ? (amt / gal).toFixed(3) : '';
  }
  function clearForm() {
    editId = null;
    ['fId', 'fAmount', 'fMerchant', 'fNote', 'fGal', 'fPpg'].forEach(function (id) {
      var e = document.getElementById(id); if (e) e.value = '';
    });
    var r = document.getElementById('fRefund'); if (r) r.checked = false;
    var b = document.querySelector('#txForm button[type=submit]');
    if (b) b.textContent = 'Guardar';
    syncFuelBox();
  }
  function loadIntoForm(t) {
    editId = t.id;
    /* Dónde estabas ANTES de editar. En el teléfono el formulario está muy por
       encima de la lista y hay que subir; al guardar se vuelve aquí, al renglón
       que estabas leyendo, en vez de dejarte perdido arriba. */
    editReturn = { y: window.scrollY, list: (document.getElementById('txScroll') || {}).scrollTop || 0 };
    if (tab !== 'tHoy') { tab = 'tHoy'; render({ top: true }); } else { render(); }
    var set = function (id, v) { var e = document.getElementById(id); if (e) e.value = v; };
    set('fId', t.id); set('fDate', t.date); set('fAmount', Math.abs(t.amount));
    var chk = document.getElementById('fRefund');
    if (chk) chk.checked = t.amount < 0;
    set('fMerchant', t.merchant); set('fAccount', t.account); set('fNote', t.note);
    set('fGal', t.gallons || '');
    elegirCategoria(t.subId);   /* abre la caja de galones si la categoría la pide */
    calcPpg();
    var b = document.querySelector('#txForm button[type=submit]');
    if (b) b.textContent = 'Guardar cambios';
    /* En el escritorio el formulario ya se ve al lado de la lista: ahí no hay
       que mover nada. En el teléfono va muy por encima, así que quedarse
       quieto te dejaba mirando el movimiento sin ver dónde corregirlo. Se
       sube al formulario, completo y no de refilón, y al guardar se vuelve
       exactamente al renglón que estabas leyendo. */
    document.getElementById('fAmount').focus({ preventScroll: true });
    var form = document.getElementById('txForm');
    if (form) {
      var r = form.getBoundingClientRect();
      var alto = window.innerHeight || document.documentElement.clientHeight;
      var fuera = r.bottom < 80 || r.top > alto - 80;
      var cortado = r.top < 0 || r.bottom > alto;   /* se ve a medias */
      if (fuera || cortado) {
        var hdr = document.querySelector('header');
        var tope = (hdr ? hdr.getBoundingClientRect().height : 0) + 8;
        window.scrollTo({ top: Math.max(0, window.scrollY + r.top - tope), behavior: 'smooth' });
      }
    }
  }

  /* ---------------- eventos globales ---------------- */
  document.addEventListener('submit', function (ev) {
    if (ev.target.id !== 'txForm') return;
    ev.preventDefault();
    var tx = readForm();
    if (!tx) return;
    var i = state.transactions.findIndex(function (x) { return x.id === tx.id; });

    /* Antes de guardar uno nuevo: ¿ya está? Mismo día, mismo monto y la misma
       categoría. No se bloquea, se pregunta: dos cafés de $4.50 el mismo día
       sí existen, pero capturar dos veces el mismo cheque también. */
    if (i < 0) {
      var dups = E.possibleDuplicates(state, tx);
      if (dups.length) {
        var d = dups[0];
        var det = E.monthLabel(E.monthKey(d.date)) + ' · ' + d.date.slice(5) + ' · ' + E.money(d.amount) +
                  (d.merchant ? ' · ' + d.merchant : '') +
                  (d.imported ? ' (vino de un estado de cuenta)' : '');
        var msg = dups.length === 1
          ? 'Ya tienes un movimiento igual:\n\n' + det + '\n\nMismo día, mismo monto y la misma categoría.'
          : 'Ya tienes ' + dups.length + ' movimientos iguales. El primero:\n\n' + det;
        preguntar(msg, function () { guardar(tx, i); },
                  { titulo: 'Esto ya lo tienes', si: 'Guardarlo igual', no: 'No guardarlo' });
        return;
      }
    }
    guardar(tx, i);
  });

  /* Guardar de verdad. Separado del formulario porque, cuando hay que
     preguntar antes, esto ocurre después de que el usuario conteste. */
  function guardar(tx, i) {
    var mk = E.monthKey(tx.date);
    /* Firma: quién lo capturó y cuándo. Sin esto, en un hogar de dos no se
       puede saber de quién es el movimiento ni cuál edición es la buena. */
    tx.updatedAt = new Date().toISOString();
    var yo = SY && SY.currentUser && SY.currentUser();
    if (i >= 0) {
      tx.porUid = state.transactions[i].porUid || (yo && yo.uid) || null;
      tx.porNombre = state.transactions[i].porNombre || (yo ? (yo.displayName || yo.email) : '');
      state.transactions[i] = tx; toast('Movimiento actualizado.');
    }
    else {
      tx.porUid = (yo && yo.uid) || null;
      tx.porNombre = yo ? (yo.displayName || yo.email || '') : '';
      state.transactions.push(tx); toast('Guardado en ' + E.monthLabel(mk) + ', semana ' + E.weekOfMonth(tx.date) + '.');
    }
    if (MONTHS.indexOf(mk) >= 0 && mk !== active) { active = mk; }
    var vuelve = (i >= 0) ? editReturn : null;
    var editado = (i >= 0) ? tx.id : null;
    editReturn = null;
    if (MONTHS.indexOf(mk) >= 0 && mk !== active) vuelve = null;
    persist(); clearForm(); render();
    if (vuelve) {
      var cajon = document.getElementById('txScroll');
      if (cajon) cajon.scrollTop = vuelve.list;
      window.scrollTo(0, vuelve.y);
    }
    /* El renglón corregido se queda señalado un momento: así ves cuál cambió
       sin tener que buscarlo. No repinta nada, solo le pone el color. */
    if (editado) {
      var fila = document.querySelector('[data-edit="' + editado + '"]');
      fila = fila && fila.closest('tr');
      if (fila) { fila.classList.add('editing'); setTimeout(function () { fila.classList.remove('editing'); }, 2500); }
    }
  }

  /* Hover solo donde hay cursor de verdad: en el teléfono el "hover" se queda
     pegado después de tocar y la burbuja no se iría nunca. */
  if (window.matchMedia && window.matchMedia('(hover: hover)').matches) {
    document.addEventListener('mouseover', function (ev) {
      var b = ev.target.closest && ev.target.closest('.ayuda');
      if (b) mostrarInfo(b);
    });
    document.addEventListener('mouseout', function (ev) {
      var b = ev.target.closest && ev.target.closest('.ayuda');
      if (b && infoActivo === b) ocultarInfo();
    });
  }
  window.addEventListener('scroll', ocultarInfo, true);
  window.addEventListener('resize', ocultarInfo);

  document.addEventListener('click', function (ev) {
    var t = ev.target.closest('[data-tab],[data-del],[data-edit],[data-quick],[data-drill],[data-goto],[data-debt],[data-quitar],[data-noing],[data-cerrar],button');
    if (!t) { ocultarInfo(); return; }
    if (infoActivo && infoActivo !== t) ocultarInfo();

    if (t.dataset.tab) { tab = t.dataset.tab; drill = null; render({ top: true }); return; }

    if (t.dataset.del) {
      var id = t.dataset.del;
      var idx = state.transactions.findIndex(function (x) { return x.id === id; });
      if (idx < 0) return;
      var removed = state.transactions.splice(idx, 1)[0];
      persist(); render();
      toast('Borrado: ' + (removed.merchant || removed.subId) + ' ' + M(removed.amount), 7000, function () {
        state.transactions.splice(idx, 0, removed); persist(); render();
        toast('Restaurado.');
      });
      return;
    }
    if (t.id === 'fixTraspasos') {
      var pares = E.crossAccountPairs(state, active);
      if (!pares.length) { toast('Ya no queda ninguno.'); return; }
      preguntar('Voy a pasar ' + pares.length + ' movimiento(s) a "1.10 Traspaso entre tus cuentas", ' +
                'para que dejen de contarse como dinero que ganaste.', function () {
        var sello = new Date().toISOString();
        pares.forEach(function (p) {
          var ix = state.transactions.findIndex(function (x) { return x.id === p.entrada.id; });
          if (ix >= 0) { state.transactions[ix].subId = '1.10'; state.transactions[ix].updatedAt = sello; }
        });
        persist(); render();
        toast(pares.length + ' movimiento(s) ya no cuentan como ingreso.');
      }, { titulo: 'Marcar como traspaso', si: 'Sí, marcarlos' });
      return;
    }
    if (t.dataset.edit) {
      var tx = state.transactions.filter(function (x) { return x.id === t.dataset.edit; })[0];
      if (tx) {
        /* Puede ser de otro mes: desde "lo último que capturaste" se abre
           cualquiera. Sin esto el formulario cargaba el movimiento pero la
           pantalla seguía en el mes de antes y no se veía dónde cayó. */
        var mkE = E.monthKey(tx.date);
        if (mkE !== active && MONTHS.indexOf(mkE) >= 0) active = mkE;
        loadIntoForm(tx);
      }
      return;
    }
    if (t.classList && t.classList.contains('ayuda')) {
      if (infoActivo === t) ocultarInfo(); else mostrarInfo(t);
      return;
    }
    /* Mover de golpe todo lo de un comercio que cayó en el cajón de sastre.
       Por comercio y por todos los meses: el mismo nombre mal clasificado se
       repite mes tras mes, y arreglarlo de uno en uno son horas. */
    var cj = t.getAttribute && t.getAttribute('data-cajon');
    if (cj) {
      var sel = document.querySelector('.cajonSel[data-m="' + cj.replace(/"/g, '\\"') + '"]');
      var destino = sel && sel.value;
      if (!destino) { toast('Elige primero qué es, en la lista de al lado.'); return; }
      var it = CFG.itemsById[destino];
      var afectados = (state.transactions || []).filter(function (x) {
        return E.CAJON.indexOf(x.subId) >= 0 &&
               E.canon(x.merchant, state.merchantAliases || {}) === cj;
      });
      if (!afectados.length) { toast('No encontré esos movimientos.'); return; }
      preguntar('Vas a mover ' + afectados.length + ' movimiento(s) de "' + cj + '" a "' + it.id + ' ' + it.name +
                '". Afecta a todos los meses donde aparezcan.', function () {
        afectados.forEach(function (x) {
          x.subId = destino;
          x.type = it.catId === '1' ? 'income' : (it.catId === '10' ? 'debt' : (it.catId === '11' ? 'saving' : 'expense'));
          if (it.catId === '1') x.amount = Math.abs(x.amount);
        });
        persist(); render();
        toast(afectados.length + ' movimiento(s) movidos a ' + it.name + '.');
      }, { titulo: 'Mover todos los de ' + cj, si: 'Moverlos' });
      return;
    }
    if (t.id === 'mgUnir') {
      var de = (document.getElementById('mgFrom') || {}).value;
      var a  = (document.getElementById('mgTo') || {}).value;
      if (!de || !a || de === a) { toast('Elige dos nombres distintos.'); return; }
      /* El alias se guarda por cada forma cruda en que venía escrito, porque
         es lo que la agrupación mira; el valor es el nombre bueno. */
      var reps = E.merchantReport(state, active);
      var grupo = reps.filter(function (r) { return r.merchant === de; })[0];
      var formas = grupo ? grupo.variantes : [de];
      state.merchantAliases = state.merchantAliases || {};
      formas.forEach(function (bruto) { state.merchantAliases[CLS.normMerchant(bruto)] = a; });
      persist(); render();
      toast('"' + de + '" ahora suma con "' + a + '".');
      return;
    }
    if (t.id === 'mgReset') {
      preguntar('Esto deshace todas las uniones de nombres que hiciste. Los comercios vuelven a ' +
                'contarse por separado.', function () {
        state.merchantAliases = {}; persist(); render(); toast('Uniones deshechas.');
      }, { titulo: 'Deshacer las uniones', si: 'Sí, deshacerlas', peligro: true });
      return;
    }
    if (t.dataset.nodebt) {
      var idD = t.dataset.nodebt;
      var nomD = (CFG.debtById[idD] || {}).name || idD;
      preguntar('"' + nomD + '" deja de contar: no se reserva su mínimo cada mes, no sale en la proyección ' +
                'y deja de pedirte su saldo. Si algún día la usas, vuelve a capturar su saldo y regresa.',
                function () {
        state.debtOverrides = state.debtOverrides || {};
        state.debtOverrides[idD] = Object.assign({}, state.debtOverrides[idD], { noLaTengo: true });
        persist(); render(); toast(nomD + ' ya no cuenta como deuda.');
      }, { titulo: 'No tengo esta deuda', si: 'Sí, quítala' });
      return;
    }
    if (t.dataset.sim) {
      var cuanto = Number(t.dataset.sim) || 0;
      state.__simExtra = cuanto;
      if (!cuanto) { state.__simLump = 0; }
      render();
      toast(cuanto ? 'Probando con ' + E.money(cuanto) + ' al mes.' : 'Prueba borrada.');
      return;
    }
    if (t.dataset.quick) {
      elegirCategoria(t.dataset.quick);
      var com = document.getElementById('fMerchant');
      if (com) com.focus({ preventScroll: true });
      return;
    }
    if (t.dataset.drill) { drill = t.dataset.drill; tab = 'tHoy'; render({ top: true }); return; }
    if (t.id === 'clearDrill') { drill = null; render(); return; }
    if (t.dataset.goto) { active = t.dataset.goto; tab = 'tMes'; render({ top: true }); return; }
    if (t.dataset.accocultar) {
      var idH = t.dataset.accocultar;
      var ovH = state.accountOverrides[idH] || (state.accountOverrides[idH] = {});
      ovH.hidden = !ovH.hidden;
      var oculta = ovH.hidden;
      if (!oculta) delete ovH.hidden;
      if (!Object.keys(ovH).length) delete state.accountOverrides[idH];
      persist(); render();
      var saldoH = (state.cashBalances || {})[idH];
      toast(oculta
        ? 'Cuenta oculta.' + (saldoH && saldoH.balance != null
            ? ' Ojo: su saldo de ' + M(saldoH.balance) + ' deja de contar en tu efectivo disponible.' : '')
        : 'Cuenta visible otra vez.', oculta && saldoH ? 9000 : 5000);
      return;
    }
    if (t.dataset.accborrar) {
      var idB = t.dataset.accborrar;
      var usada = state.transactions.some(function (x) { return x.account === idB; });
      if (usada) { toast('Esa cuenta tiene movimientos: ocúltala en vez de borrarla.', 8000); return; }
      var info = E.accountInfo(state, idB) || {};
      preguntar('La cuenta "' + (info.name || idB) + '" no tiene movimientos, así que no se pierde nada.',
                function () {
        state.customAccounts = (state.customAccounts || []).filter(function (a) { return a.id !== idB; });
        delete state.accountOverrides[idB];
        persist(); render(); toast('Cuenta eliminada.');
      }, { titulo: 'Eliminar la cuenta', si: 'Sí, eliminarla', peligro: true });
      return;
    }
    if (t.id === 'accAgregar') {
      var nom = String((document.getElementById('accNueva') || {}).value || '').trim();
      if (!nom) { toast('Escribe el nombre de la cuenta.'); return; }
      var dueno = (document.getElementById('accNuevaDueno') || {}).value || 'conjunta';
      /* id propio y estable: el nombre puede cambiar mañana, el id no. */
      var slug = nom.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 18) || 'cuenta';
      var nid = 'c_' + slug + '_' + Date.now().toString(36);
      state.customAccounts = (state.customAccounts || []).concat([
        { id: nid, name: nom, short: nom, owner: dueno, affectsDebt: null, custom: true }
      ]);
      persist(); render();
      toast('Cuenta "' + nom + '" agregada en ' + ((CFG.OWNERS || {})[dueno] || dueno) + '.');
      return;
    }
    if (t.dataset.debt) { openDebtDialog(t.dataset.debt); return; }
    if (t.id === 'fCancel') { clearForm(); return; }
    if (t.id === 'capReset') {
      preguntar('Vuelven los topes sugeridos y se borran los que cambiaste a mano.', function () {
        state.planOverrides = { global: {}, months: {} };
        persist(); render(); toast('Topes restaurados.');
      }, { titulo: 'Restaurar los topes', si: 'Sí, restaurar', peligro: true });
      return;
    }
    if (t.id === 'btnPrev') { step(-1); return; }
    if (t.id === 'btnNext') { step(1); return; }
    if (t.id === 'btnExport') { doExport(); return; }
    if (t.id === 'btnExportCsv') { doExportCsv(); return; }
    if (t.id === 'btnImport') { document.getElementById('fileImport').click(); return; }
    if (t.id === 'btnImportCsv') { document.getElementById('fileCsv').click(); return; }
    if (t.id === 'btnTheme') { toggleTheme(); return; }
    if (t.id === 'btnWipe') { wipe(); return; }
    if (t.id === 'btnHelp') { document.getElementById('dlgHelp').showModal(); return; }
    if (t.id === 'btnSync' || t.id === 'syncBarIn') { openSync(); return; }
    /* La ✕ de arriba cierra cualquier diálogo, como cualquier ventana. */
    if (t.dataset.cerrar) {
      var dcl = document.getElementById(t.dataset.cerrar);
      if (dcl) dcl.close();
      return;
    }
    if (t.id === 'syncSave') {
      var cfgTxt = document.getElementById('syncCfg').value;
      try {
        var guardada = SY.setConfig(SY.parseConfig(cfgTxt));
        paintSync('Proyecto "' + guardada.projectId + '" guardado. Ahora entra con Google aquí abajo.');
        /* Carga el SDK de una vez: si algo está mal (configuración inventada,
           sin internet) se ve AHORA y no cuando intentes entrar. */
        SY.init().then(function () { paintSync('Proyecto "' + guardada.projectId + '" listo. Entra con Google para empezar a sincronizar.'); })
                 .catch(function (e) { paintSync(''); toast('Guardé la configuración, pero no pude conectar: ' + (e.message || e), 10000); });
      } catch (e) { toast(e.message, 12000); }
      return;
    }
    if (t.id === 'hogarNuevo') {
      SY.crearHogar('Nuestra casa').then(function (hg) {
        firmarNuevos();
        /* Sube lo que ya tienes de una vez: el hogar nace con tu historia
           dentro, no vacío esperando el siguiente cambio. */
        return SY.pushHogar(state).then(function (r) {
          SY.escuchar();
          paintSync('Hogar creado con ' + r.subidos + ' movimiento(s) tuyos dentro. ' +
                    'Agrega el correo de ella y pásale el código.');
        });
      }).catch(syncErr);
      return;
    }
    if (t.id === 'hogarUnir') {
      SY.unirseAHogar(document.getElementById('hogarCodigo').value).then(function () {
        SY.escuchar();
        paintSync('Listo: estás dentro del hogar. Lo que capture cada quien se ve en los dos.');
      }).catch(syncErr);
      return;
    }
    if (t.id === 'hogarInvitar') {
      SY.invitar(document.getElementById('hogarCorreo').value).then(function (hg) {
        paintSync('Agregada. Pásale el código ' + hg.id + ' para que lo pegue en su app.');
      }).catch(syncErr);
      return;
    }
    /* "No es ingreso": lo saca del mes sin preguntar dos veces, pero con
       Deshacer a la mano. Es lo contrario de pelear con la tabla. */
    if (t.dataset.noing) {
      var idx = state.transactions.findIndex(function (x) { return x.id === t.dataset.noing; });
      if (idx < 0) return;
      var fuera = state.transactions.splice(idx, 1)[0];
      persist(); render();
      toast('Quitado: ' + (fuera.merchant || fuera.subId) + ' (' + E.money(fuera.amount) + ') ya no cuenta como tuyo.', 9000, function () {
        state.transactions.splice(idx, 0, fuera); persist(); render();
      });
      return;
    }
    if (t.dataset.quitar) {
      var aQuien = t.dataset.quitar;
      preguntar(aQuien + ' dejará de ver y de capturar aquí.', function () {
        SY.quitarMiembro(aQuien).then(function () { paintSync('Listo, ya no está en el hogar.'); }).catch(syncErr);
      }, { titulo: 'Quitar del hogar', si: 'Sí, quitarlo', peligro: true });
      return;
    }
    if (t.id === 'hogarSalir') {
      preguntar('Tus movimientos se quedan en este dispositivo, pero dejas de ver y de subir lo compartido.',
                function () { SY.salirDelHogar().then(function () { paintSync('Saliste del hogar.'); }); },
                { titulo: 'Salir del hogar', si: 'Sí, salir', peligro: true });
      return;
    }
    if (t.id === 'copyHogar') { copyText((SY.hogarLocal() || {}).id || '', 'Código copiado: mándaselo y que lo pegue en su app, en Nube → Unirme.'); return; }
    if (t.id === 'copyDom')   { copyText(location.hostname || 'localhost', 'Dominio copiado: pégalo en Firebase → Authentication → Settings.'); return; }
    if (t.id === 'copyCfg') {
      var c = SY.getConfig();
      copyText(c ? JSON.stringify(c, null, 2) : '',
        'Configuración copiada. Pégala en el otro dispositivo, en Nube → el recuadro grande, y dale a Guardar configuración.');
      return;
    }
    if (t.id === 'copyRules') { copyText(REGLAS, 'Reglas copiadas: pégalas en Firestore → Reglas y pulsa Publicar.'); return; }
    if (t.id === 'syncTest') {
      toast('Probando: escribo un dato de prueba y lo leo de vuelta…', 8000);
      SY.testConnection().then(function () {
        paintSync('Conexión probada: escribí y leí en tu Firestore. La copia en la nube funciona.');
      }).catch(syncErr);
      return;
    }
    if (t.id === 'syncForget') {
      preguntar('Este dispositivo deja de usar TU proyecto de Firebase y vuelve al de la app. ' +
                'Tus movimientos no se tocan.', function () {
        SY.setConfig(null); paintSync('Listo: este dispositivo vuelve al proyecto de la app.');
      }, { titulo: 'Volver al proyecto de la app', si: 'Sí, volver' });
      return;
    }
    if (t.id === 'syncIn')   { toast('Abriendo la ventana de Google…', 6000); SY.signIn().then(function () { paintSync(''); }).catch(syncErr); return; }
    if (t.id === 'syncOut')  { SY.signOut().then(function () { loginSynced = false; paintSync('Sesión cerrada. Tus datos siguen aquí.'); syncBadge(); }); return; }
    if (t.id === 'syncUp')   {
      if (SY.hogarLocal()) {
        SY.pushHogar(state).then(function (r) {
          paintSync(r.subidos || r.borrados
            ? 'Subidos ' + r.subidos + ' movimiento(s)' + (r.borrados ? ' y ' + r.borrados + ' borrado(s)' : '') + ' al hogar.'
            : 'Ya estaba todo arriba.');
        }).catch(syncErr);
        return;
      }
      syncUp(); return;
    }
    if (t.id === 'syncDown') { syncDown(); return; }
    if (t.id === 'dlgImpCancel') {
      document.getElementById('dlgImport').close(); impBatch = null;
      if (impQueue.length) {
        preguntar('Faltan ' + impQueue.length + ' archivo(s) por revisar.',
                  function () { impQueue = []; },
                  { titulo: 'Cancelar la importación', si: 'Cancelarlos todos',
                    no: 'Seguir con el siguiente', peligro: true,
                    alCancelar: function () { if (impQueue.length) setTimeout(nextBankFile, 300); } });
      }
      return;
    }
    if (t.id === 'dlgImpOk') { commitBatch(); return; }
    if (t.classList.contains('impAllSame')) {
      var base = impRow(t.dataset.idx);
      if (!base.subId) { toast('Primero elige la categoría de esta fila.'); return; }
      var n = 0;
      impBatch.items.forEach(function (y) {
        if (y.merchantKey !== base.merchantKey || y.internal || y.duplicate) return;
        y.subId = base.subId; y.corrected = true; y.include = true;
        y.confidence = 1; y.reason = 'lo clasificaste tú'; n++;
      });
      paintBatch();
      toast(n + ' movimiento(s) de ' + base.merchant + ' quedaron en ' + base.subId + '.');
      return;
    }
  });

  document.addEventListener('change', function (ev) {
    var el = ev.target;
    if (el.id === 'monthSel') { active = el.value; drill = null; persist(); render(); return; }
    if (el.id === 'impAll') {
      impBatch.items.forEach(function (x) { x.include = el.checked && !x.internal && !x.duplicate; });
      paintBatch(); return;
    }
    if (el.classList.contains('impOn')) { impRow(el.dataset.idx).include = el.checked; impRowRepaint(el.dataset.idx); updateImpCount(); return; }
    if (el.classList.contains('impAcc')) { impRow(el.dataset.idx).account = el.value; return; }
    if (el.classList.contains('impCat')) {
      var x = impRow(el.dataset.idx);
      x.subId = el.value || null;
      x.corrected = !!el.value;
      if (el.value) { x.include = true; x.confidence = 1; x.reason = 'lo clasificaste tú'; }
      var chk = document.querySelector('#dlgImpBody .impOn[data-idx="' + el.dataset.idx + '"]');
      if (chk) chk.checked = x.include;
      impRowRepaint(el.dataset.idx); updateImpCount(); return;
    }
    if (el.id === 'fileImport') { importFile(el.files[0], 'json'); el.value = ''; return; }
    if (el.id === 'fileCsv') { queueBankFiles(el.files); el.value = ''; return; }
    if (el.classList.contains('accName')) {
      var idN = el.dataset.acc, v = String(el.value).trim();
      var base = (CFG.ACCOUNTS.filter(function (a) { return a.id === idN; })[0]) ||
                 (state.customAccounts || []).filter(function (a) { return a.id === idN; })[0] || {};
      var ovN = state.accountOverrides[idN] || (state.accountOverrides[idN] = {});
      if (!v || v === base.name) { delete ovN.name; delete ovN.short; el.value = base.name || v; }
      else { ovN.name = v; ovN.short = v; }
      if (!Object.keys(ovN).length) delete state.accountOverrides[idN];
      persist(); render(); toast('Cuenta renombrada.');
      return;
    }
    if (el.classList.contains('accOwner')) {
      var idO = el.dataset.acc;
      var ovO = state.accountOverrides[idO] || (state.accountOverrides[idO] = {});
      ovO.owner = el.value;
      persist(); render(); toast('Cuenta movida a ' + ((CFG.OWNERS || {})[el.value] || el.value) + '.');
      return;
    }
    if (el.id === 'fSub') { syncFuelBox(); return; }
    if (el.id === 'fGal' || el.id === 'fAmount') { calcPpg(); return; }
    if (el.classList.contains('capMin') || el.classList.contains('capMax')) { saveCap(el); return; }
    /* Saldo de una cuenta: lo dice el banco, no se calcula. Vacío = sin dato,
       que no es lo mismo que cero. */
    if (el.classList.contains('cashBal')) {
      var aid = el.dataset.cash, txt = String(el.value).trim();
      if (!txt) { delete state.cashBalances[aid]; }
      else { state.cashBalances[aid] = { balance: E.r2(Number(txt) || 0), at: E.todayISO() }; }
      persist(); render(); toast(txt ? 'Saldo actualizado.' : 'Saldo borrado.');
      return;
    }
    if (el.classList.contains('fundMo')) {
      var fid = el.dataset.fund, v = Math.max(0, Number(el.value) || 0);
      state.fundOverrides[fid] = Object.assign({}, state.fundOverrides[fid], { monthly: v });
      persist(); render(); toast('Aporte actualizado.');
      return;
    }
    if (['simExtra', 'simLump', 'simLumpMonth'].indexOf(el.id) >= 0) {
      state.__simExtra = Number(document.getElementById('simExtra').value) || 0;
      state.__simLump = Number(document.getElementById('simLump').value) || 0;
      state.__simLumpMonth = document.getElementById('simLumpMonth').value;
      render();
      return;
    }
  });

  function saveCap(el) {
    var id = el.dataset.item;
    var it = CFG.itemsById[id];
    var row = el.closest('tr');
    var mn = Math.max(0, Number(row.querySelector('.capMin').value) || 0);
    var mx = Math.max(mn, Number(row.querySelector('.capMax').value) || 0);
    state.planOverrides.global = state.planOverrides.global || {};
    state.planOverrides.global[id] = it.weeklyPlan ? { weeklyMin: mn, weeklyMax: mx } : { min: mn, max: mx };
    persist(); render(); toast('Tope de ' + shortName(it) + ' guardado.');
  }

  function step(d) {
    var i = MONTHS.indexOf(active) + d;
    if (i < 0 || i >= MONTHS.length) return;
    active = MONTHS[i]; drill = null; persist(); render();
  }

  /* ---------------- diálogo de saldo real de deuda ---------------- */
  function openDebtDialog(debtId) {
    var d = CFG.debtById[debtId];
    var bal = E.debtBalanceAt(state, debtId, active);
    var dlg = document.getElementById('dlgDebt');
    document.getElementById('dlgDebtTitle').textContent = d.name;
    document.getElementById('dlgDebtBody').innerHTML =
      '<p class="sm mut">Captura el saldo tal como lo ves hoy en tu banca en línea. La proyección se recalcula desde este número.</p>' +
      '<div class="row2">' +
      '<div class="fld"><label>Mes del saldo</label><select id="dBalMonth">' +
        MONTHS.map(function (m) { return '<option value="' + U.attr(m) + '"' + (m === active ? ' selected' : '') + '>' + esc(E.monthLabel(m)) + '</option>'; }).join('') +
      '</select></div>' +
      '<div class="fld"><label>Saldo real ($)</label><input type="number" id="dBal" step="0.01" min="0" value="' + (bal ? bal.balance : '') + '"></div>' +
      '</div><div class="row2">' +
      '<div class="fld"><label>APR (%)</label><input type="number" id="dApr" step="0.01" min="0" value="' + (E.apr(state, debtId) == null ? '' : E.apr(state, debtId)) + '"></div>' +
      '<div class="fld"><label>Pago mínimo ($)</label><input type="number" id="dMin" step="0.01" min="0" value="' + E.minPay(state, debtId) + '"></div>' +
      '</div>' + (d.note ? '<p class="xs mut">' + esc(d.note) + '</p>' : '');
    dlg.returnValue = '';
    dlg.showModal();
    document.getElementById('dlgDebtSave').onclick = function () {
      var bv = document.getElementById('dBal').value;
      var av = document.getElementById('dApr').value;
      var mv = document.getElementById('dMin').value;
      var mo = document.getElementById('dBalMonth').value;
      state.debtOverrides[debtId] = state.debtOverrides[debtId] || {};
      if (av !== '') state.debtOverrides[debtId].apr = Number(av);
      if (mv !== '') state.debtOverrides[debtId].minPayment = E.r2(mv);
      if (bv !== '') {
        state.debtOverrides[debtId].balance = E.r2(bv);
        state.debtSnapshots = (state.debtSnapshots || []).filter(function (s) { return !(s.debtId === debtId && s.month === mo); });
        state.debtSnapshots.push({ debtId: debtId, month: mo, balance: E.r2(bv), at: new Date().toISOString() });
      }
      persist(); dlg.close(); render(); toast('Saldo de ' + d.name.split('·')[0].trim() + ' actualizado.');
    };
  }

  /* ---------------- respaldos ---------------- */
  function download(name, text, mime) {
    var blob = new Blob([text], { type: mime || 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
  }
  function stamp() { return E.todayISO().replace(/-/g, ''); }
  function doExport() {
    var clean = JSON.parse(JSON.stringify(state));
    Object.keys(clean).forEach(function (k) { if (k.indexOf('__') === 0) delete clean[k]; });
    download('finanzas_respaldo_' + stamp() + '.json', S.exportJSON(clean));
    state.settings.lastBackupAt = new Date().toISOString();
    persist();
    toast('Respaldo .json descargado. Guárdalo fuera de este navegador.');
  }
  function doExportCsv() {
    download('finanzas_movimientos_' + stamp() + '.csv', S.exportCSV(state, E), 'text/csv;charset=utf-8');
    toast('CSV descargado (abre en Excel o Google Sheets).');
  }
  function importFile(file, kind) {
    /* Solo respaldos .json. Los estados de cuenta van por queueBankFiles. */
    if (!file) return;
    var fr = new FileReader();
    fr.onload = function () {
      try {
        if (kind === 'json') {
          var next = S.importJSON(String(fr.result));
          preguntar('El respaldo trae ' + next.transactions.length + ' movimientos y REEMPLAZA los ' +
                    state.transactions.length + ' que tienes ahora en este navegador.', function () {
            state = next; MONTHS = browsableMonths(); active = pickActiveMonth(); persist(); render();
            toast('Respaldo importado: ' + state.transactions.length + ' movimientos.');
          }, { titulo: 'Importar el respaldo', si: 'Sí, reemplazar', peligro: true });
        }
      } catch (e) {
        toast('No se pudo leer el archivo: ' + (e && e.message || e), 8000);
      }
    };
    fr.readAsText(file);
  }

  /* ======================= ESTADOS DE CUENTA ======================= */
  /* Un archivo se lee, se clasifica solo y se muestra para que lo revises.
     Nada entra al libro sin que tú lo confirmes. */
  var impQueue = [], impBatch = null, impFileName = '';

  function queueBankFiles(list) {
    if (!list || !list.length) return;
    impQueue = Array.prototype.slice.call(list);
    nextBankFile();
  }

  function nextBankFile() {
    if (!impQueue.length) return;
    var file = impQueue.shift();
    impFileName = file.name || 'archivo';
    var esPdf = /\.pdf$/i.test(impFileName) || file.type === 'application/pdf';
    toast('Leyendo ' + impFileName + '…', 2500);
    (esPdf ? PDF.readPDF(file, function (p, n) { if (n > 2) toast('Página ' + p + ' de ' + n + '…', 1200); })
           : file.text())
      .then(function (text) { showBatch(text, impFileName); })
      .catch(function (e) {
        toast('No pude leer ' + impFileName + ': ' + (e && e.message || e), 11000);
        nextBankFile();
      });
  }

  function showBatch(text, name) {
    var parsed;
    try {
      /* Un PDF de MACU trae "DATE DESCRIPTION AMOUNT" en su encabezado de tabla,
         que se parece a un encabezado de CSV. Por eso manda el formato, no el
         texto suelto: primero el estado de cuenta, el CSV solo si de verdad
         viene separado por comas. */
      var esEstado = /(STATEMENT OF ACCOUNT|VISA CREDIT CARD|MOUNTAIN AMERICA|STATEMENT PERIOD)/i.test(text.slice(0, 3000));
      var esCSV = /\.csv$/i.test(name) || (!esEstado && /[,;\t][^\n]*[,;\t]/.test(text.slice(0, 600)));
      if (esCSV) {
        parsed = IMP.parseCSV(text);
        parsed.meta = Object.assign({}, IMP.readMeta(text), parsed.meta || {});
      } else {
        var meta = IMP.readMeta(text);
        parsed = IMP.parseStatementText(text, {
          year: meta.year,
          accountKind: (E.accountInfo(state, meta.accountGuess) || {}).affectsDebt ? 'card' : 'checking'
        });
      }
    } catch (e) {
      toast('No entendí el formato de ' + name + ': ' + (e && e.message || e), 11000);
      return nextBankFile();
    }
    if (!parsed.rows.length) {
      toast('No encontré movimientos en ' + name + '. Si es un PDF escaneado (una foto), el banco también ofrece el CSV: ese sí se puede leer.', 12000);
      return nextBankFile();
    }
    var cuenta = (parsed.meta && parsed.meta.accountGuess) || IMP.detectAccount(name) || 'macu_checking';
    impBatch = IMP.buildBatch(state, parsed, { fileAccount: cuenta, debtGuess: IMP.detectDebt(text) || IMP.detectDebt(name) });
    impBatch.stats.fileName = name;
    paintBatch();
    document.getElementById('dlgImpTitle').textContent = 'Revisar: ' + name;
    document.getElementById('dlgImport').showModal();
  }

  function paintBatch() {
    if (UIM.usarEstado) UIM.usarEstado(state);
    document.getElementById('dlgImpBody').innerHTML = UIM.reviewPanel(impBatch);
    updateImpCount();
  }

  function updateImpCount() {
    var on = impBatch.items.filter(function (x) { return x.include && x.subId; }).length;
    var sin = impBatch.items.filter(function (x) { return x.include && !x.subId; }).length;
    document.getElementById('dlgImpCount').textContent =
      on + ' listos' + (sin ? ' · ' + sin + ' sin categoría se quedarán fuera' : '') +
      (impQueue.length ? ' · faltan ' + impQueue.length + ' archivo(s)' : '');
    document.getElementById('dlgImpOk').disabled = on === 0;
  }

  function impRow(idx) { return impBatch.items[Number(idx)]; }

  function impRowRepaint(idx) {
    var x = impRow(idx), tr = document.querySelector('#dlgImpBody tr[data-idx="' + idx + '"]');
    if (!tr) return;
    tr.className = x.include ? '' : 'off';
    var st = UIM.rowState(x), td = tr.lastElementChild;
    td.className = 'sm ' + st.cls; td.textContent = st.txt;
  }

  function commitBatch() {
    var res = IMP.commit(state, impBatch, { note: 'Importado de ' + (impBatch.stats.fileName || 'estado de cuenta') });

    /* Saldos y tasas reales del estado: sustituyen a los números supuestos. */
    var meses = Object.keys(impBatch.stats.months).sort();
    var mo = meses[meses.length - 1] || E.monthKey(E.todayISO());
    var snaps = impBatch.__snaps || [];
    var guardados = 0;
    Array.prototype.forEach.call(document.querySelectorAll('#dlgImpBody .impSaveBal'), function (chk) {
      if (!chk.checked) return;
      var x = snaps[Number(chk.dataset.snap)];
      if (!x) return;
      state.debtSnapshots = (state.debtSnapshots || []).filter(function (s) {
        return !(s.debtId === x.debtId && s.month === mo);
      });
      state.debtSnapshots.push({ debtId: x.debtId, month: mo, balance: E.r2(x.balance), at: new Date().toISOString() });
      if (x.apr) {
        state.debtOverrides[x.debtId] = Object.assign({}, state.debtOverrides[x.debtId], { apr: x.apr });
      }
      guardados++;
    });
    /* Lo importado también lleva firma: en el hogar se ve quién subió cuál estado. */
    firmarNuevos();
    document.getElementById('dlgImport').close();
    impBatch = null;
    MONTHS = browsableMonths();
    active = pickActiveMonth(); persist(); render();
    toast(res.added + ' movimientos importados' +
          (guardados ? ' · ' + guardados + ' saldo(s) real(es) guardado(s)' : '') +
          (res.learned ? ' · aprendí ' + res.learned + ' comercio(s)' : '') + '.', 7000);
    if (impQueue.length) setTimeout(nextBankFile, 400);
  }


  /* ======================= COPIA EN LA NUBE ======================= */
  /* Firebase es opcional y perezoso: si no lo activas, su SDK ni se descarga.
     La app nunca depende de la nube para funcionar. */
  /* Dos espacios: tu copia personal (solo tú) y el hogar (los correos que
     estén en su lista). Nadie más, ni siquiera otro usuario con sesión. */
  /* La puerta del proyecto es una colección "permitidos": un documento por
     correo, creados a mano en la consola. Sin eso no se entra ni a leer ni a
     escribir, aunque entres con Google. Agregar a alguien NO requiere volver a
     publicar reglas, y así los correos de la casa no viven en el código. */
  var REGLAS = [
    'rules_version = "2";',
    'service cloud.firestore {',
    '  match /databases/{database}/documents {',
    '',
    '    // Tu correo, solo si Google lo dio por verificado.',
    '    function correo() {',
    '      return request.auth != null && request.auth.token.email_verified == true',
    '        ? request.auth.token.email.lower() : "sin-correo";',
    '    }',
    '',
    '    // La puerta: un documento con tu correo de nombre en "permitidos".',
    '    function invitado() {',
    '      return exists(/databases/$(database)/documents/permitidos/$(correo()));',
    '    }',
    '',
    '    // Esa lista solo se toca desde la consola de Firebase.',
    '    match /permitidos/{quien} {',
    '      allow read, write: if false;',
    '    }',
    '',
    '    match /usuarios/{uid}/{documento=**} {',
    '      allow read, write: if invitado() && request.auth.uid == uid;',
    '    }',
    '',
    '    match /hogares/{hogar} {',
    '      allow read, update: if invitado() && correo() in resource.data.correos;',
    '      allow create: if invitado() &&',
    '        correo() in request.resource.data.correos;',
    '',
    '      match /{documento=**} {',
    '        allow read, write: if invitado() && correo() in',
    '          get(/databases/$(database)/documents/hogares/$(hogar)).data.correos;',
    '      }',
    '    }',
    '  }',
    '}'
  ].join('\n');

  /* Las reglas no pueden vivir solo en el alta: cambian (el hogar compartido
     las cambió) y quien ya configuró Firebase hace meses no tiene cómo volver a
     verlas. Este bloque se arma una vez y se muestra en todas las pantallas. */
  function reglasBlock(abierto, titulo) {
    return '<details class="rules"' + (abierto ? ' open' : '') + '>' +
      '<summary>' + esc(titulo || 'Reglas de Firestore — cópialas y publícalas') + '</summary>' +
      '<p class="sm mut" style="margin:.5rem 0 .4rem">En Firebase: <b>Firestore Database → Reglas</b>, ' +
      'borra lo que haya, pega esto y pulsa <b>Publicar</b>. Dejan entrar solo a quien tenga su documento ' +
      'en la colección <code>permitidos</code> <i>y</i> esté en los correos de su hogar. ' +
      'Un desconocido puede entrar con su Google y no lee ni escribe nada.</p>' +
      '<button class="btn btn-sm" id="copyRules">Copiar reglas</button>' +
      '<pre class="code">' + esc(REGLAS) + '</pre></details>';
  }

  function syncPanel() {
    var cfg = SY.getConfig(), propia = SY.configPropia(), u = SY.currentUser(), last = SY.lastPushed();
    var h = '';

    /* El dominio desde donde se abre la app tiene que estar autorizado en
       Firebase o Google rechaza la entrada. En GitHub Pages NO viene puesto. */
    var dominio = location.hostname || 'localhost';

    /* Los siete pasos de alta solo le interesan a quien quiera SU proyecto.
       Para esta casa la app ya trae el suyo: entrar y ya. */
    function altaPropia() {
      return '<p class="sm">Con tu propio proyecto de Firebase los datos quedan en tu cuenta de Google, ' +
           'no en la de nadie más. Plan gratuito: te sobra muchísimo para esto.</p>' +
           '<ol class="sm" style="padding-left:1.1rem;display:grid;gap:.45rem;margin:.8rem 0">' +
           '<li>Entra a <b>console.firebase.google.com</b> y crea un proyecto (sin Analytics).</li>' +
           '<li>Dentro, <b>Compilación → Authentication → Comenzar → Google → Habilitar</b>.</li>' +
           '<li>Ahí mismo, <b>Authentication → Settings → Dominios autorizados → Agregar dominio</b>, ' +
           'y agrega este: <code>' + esc(dominio) + '</code> ' +
           '<button class="btn btn-sm" id="copyDom">Copiar</button><br>' +
           '<span class="mut">Sin este paso Google rechaza la entrada con "unauthorized-domain".</span></li>' +
           '<li><b>Compilación → Firestore Database → Crear base de datos</b> (modo producción).</li>' +
           '<li>Crea la colección <code>permitidos</code> con un documento por persona: ' +
           'el <b>nombre del documento es el correo</b>, en minúsculas. Sin eso no entra nadie, ni tú.</li>' +
           '<li>En <b>Reglas</b>, pega esto y publica:' + reglasBlock(true, 'Reglas de Firestore') + '</li>' +
           '<li>En <b>⚙ Configuración del proyecto → Tus apps → Web (&lt;/&gt;)</b>, registra la app y ' +
           'copia el bloque <code>firebaseConfig</code>. Pégalo aquí tal cual, con todo y los ' +
           '<code>import</code> y los comentarios: yo saco lo que sirve.</li>' +
           '</ol>' +
           '<textarea id="syncCfg" rows="7" placeholder="const firebaseConfig = { apiKey: ... };"></textarea>' +
           '<div class="df" style="padding:.6rem 0 0;border:0;flex-wrap:wrap">' +
           '<button class="btn btn-pri" id="syncSave">Guardar configuración</button>' +
           (propia ? '<button class="btn btn-danger btn-sm" id="syncForget">Volver al proyecto de la app</button>' : '') +
           '</div>' +
           '<p class="sm mut">Esa configuración no es una contraseña: identifica tu proyecto. Quien protege ' +
           'tus datos son las reglas. Lo que <b>nunca</b> debes pegar aquí es una llave de ' +
           '"cuenta de servicio": esa sí da acceso total, y la app la rechaza a propósito.</p>';
    }

    /* Sin configuración de fábrica ni propia (el archivo no cargó): el alta es
       lo único que se puede ofrecer. */
    if (!cfg) {
      h += '<p class="sm">Tus datos viven solo en este navegador. Si lo limpias o cambias de teléfono, ' +
           'solo el respaldo <b>.json</b> los recupera.</p>' + altaPropia();
      return h;
    }

    /* La configuración vive en el localStorage de CADA navegador: el teléfono
       arranca en blanco aunque sea la misma persona y la misma cuenta. Sin este
       botón había que ir a buscarla otra vez a la consola de Firebase. */
    if (!u) {
      h += propia
        ? '<p class="sm">Proyecto <b>' + esc(cfg.projectId) + '</b> (el tuyo). ' +
          '<button class="btn btn-sm" id="copyCfg">Copiar configuración</button></p>'
        : '<p class="sm">No hay nada que configurar: entra con tu cuenta de Google y listo, ' +
          'en este y en cualquier otro aparato.</p>';
      h += '<div class="df" style="padding:.6rem 0 0;border:0;flex-wrap:wrap">' +
           '<button class="btn btn-pri" id="syncIn">Entrar con Google</button></div>' +
           '<details class="rules"><summary>¿Google no te deja entrar?</summary>' +
           '<p class="sm mut" style="margin:.5rem 0 0">Si dice <b>unauthorized-domain</b>, falta agregar <code>' +
           esc(dominio) + '</code> en Firebase → Authentication → Settings → Dominios autorizados. ' +
           '<button class="btn btn-sm" id="copyDom">Copiar dominio</button></p>' +
           '<p class="sm mut">Si dice que no tienes permiso, tu correo todavía no está en la lista ' +
           '<code>permitidos</code> del proyecto.</p></details>' +
           '<details class="rules"><summary>Usar mi propio proyecto de Firebase</summary>' +
           altaPropia() + '</details>';
      return h;
    }

    h += '<p class="sm">Proyecto <b>' + esc(cfg.projectId) + '</b>' + (propia ? ' (el tuyo)' : '') + '. ' +
         (propia ? '<button class="btn btn-sm" id="copyCfg">Copiar configuración</button>' : '') + '</p>';

    h += hogarPanel(u);
    h += '<p class="sm">Sesión de <b>' + esc(u.email || u.uid) + '</b>. ' +
         (last ? 'Última subida: ' + esc(new Date(last.at).toLocaleString('es-MX')) + ' · ' + last.count + ' movimientos.'
               : 'Todavía no has subido nada.') + '</p>' +
         '<div id="syncMsg" class="note info sm" style="margin:.6rem 0"><span class="ic">i</span><span>' +
         (SY.hogarLocal()
           ? 'En hogar compartido cada movimiento viaja solo, firmado con quién lo capturó: los dos pueden registrar al mismo tiempo sin borrarse.'
           : 'Cada cambio se sube solo unos segundos después. Aquí puedes forzarlo o traer lo de la nube.') + '</span></div>' +
         '<div class="df" style="padding:.6rem 0 0;border:0;flex-wrap:wrap">' +
         '<button class="btn btn-pri" id="syncUp">Subir ahora</button>' +
         (SY.hogarLocal() ? '' : '<button class="btn" id="syncDown">Traer de la nube</button>') +
         '<button class="btn btn-sm" id="syncTest">Probar conexión</button>' +
         '<button class="btn btn-sm" id="syncOut">Cerrar sesión</button></div>';
    return h;
  }

  /* ---------------------------------------------------------------
     HOGAR COMPARTIDO
     Dos cuentas de Google, una sola base. Cada movimiento queda firmado con
     quién lo capturó, así que se suma sin confundirse y sin pisarse.
     --------------------------------------------------------------- */
  function hogarPanel(u) {
    var hg = SY.hogarLocal();
    if (!hg) {
      return '<div class="card" style="box-shadow:none;border:1px solid var(--grid);margin:0 0 .9rem">' +
        '<h2 style="font-size:.95rem">Hogar compartido <span class="mut sm">para que los dos capturen en la misma base</span></h2>' +
        '<p class="sm">Cada quien entra con su propio correo y ve lo mismo: los movimientos de los dos, ' +
        'el plan, las deudas. Cada movimiento queda firmado con quién lo registró.</p>' +
        '<p class="sm"><b>Antes de crear el hogar, publica estas reglas.</b> Las de tu proyecto son ' +
        'las viejas, de cuando la app guardaba todo bajo tu usuario: con ellas Firestore rechaza el ' +
        'hogar con "permiso denegado".</p>' +
        reglasBlock(true, 'Paso 1 · Reglas de Firestore (cópialas y publícalas)') +
        '<div class="df" style="padding:.5rem 0 0;border:0;flex-wrap:wrap">' +
        '<button class="btn btn-pri btn-sm" id="hogarNuevo">Paso 2 · Crear nuestro hogar</button></div>' +
        '<p class="sm mut" style="margin:.7rem 0 .3rem">¿Te pasaron un código? Pégalo aquí para unirte:</p>' +
        '<div class="df" style="padding:0;border:0;flex-wrap:wrap">' +
        '<input id="hogarCodigo" placeholder="código del hogar" style="flex:1;min-width:200px">' +
        '<button class="btn btn-sm" id="hogarUnir">Unirme</button></div>' +
        '</div>';
    }
    var correos = hg.correos || [];
    var miembros = hg.miembros || {};
    var dentro = {};
    Object.keys(miembros).forEach(function (uid) { dentro[String(miembros[uid].correo || '').toLowerCase()] = miembros[uid]; });
    var filas = correos.map(function (c) {
      var m = dentro[c];
      var yo = c === String(u.email || '').toLowerCase();
      return '<tr><td>' + esc(c) + (yo ? ' <span class="badge b-ok">tú</span>' : '') + '</td>' +
        '<td class="xs mut">' + (m ? 'dentro desde ' + esc(String(m.desde || '').slice(0, 10)) : 'invitada, falta que entre') + '</td>' +
        '<td>' + (yo ? '' : '<button class="btn btn-sm btn-danger" data-quitar="' + U.attr(c) + '">Quitar</button>') + '</td></tr>';
    }).join('');

    return '<div class="card" style="box-shadow:none;border:1px solid var(--grid);margin:0 0 .9rem">' +
      '<h2 style="font-size:.95rem">' + esc(hg.nombre || 'Nuestro hogar') +
      '<span class="mut sm">' + (SY.escuchando() ? 'conectado en vivo' : 'sin escuchar todavía') + '</span></h2>' +
      '<p class="sm">Código del hogar: <code>' + esc(hg.id) + '</code> ' +
      '<button class="btn btn-sm" id="copyHogar">Copiar código</button></p>' +
      '<table><tbody>' + filas + '</tbody></table>' +
      '<p class="sm mut" style="margin:.7rem 0 .3rem">Para que ella entre: agrega aquí su correo de Google, ' +
      'pásale el código y que lo pegue en su app (Nube → Unirme).</p>' +
      '<div class="df" style="padding:0;border:0;flex-wrap:wrap">' +
      '<input id="hogarCorreo" type="email" placeholder="correo de Google de ella" style="flex:1;min-width:220px">' +
      '<button class="btn btn-sm btn-pri" id="hogarInvitar">Agregar al hogar</button>' +
      '<button class="btn btn-sm btn-danger" id="hogarSalir">Salir del hogar</button></div>' +
      reglasBlock(false, 'Reglas de Firestore (si a alguien le dice "permiso denegado")') +
      '</div>';
  }

  /* Llega algo del hogar (de ella o de otro dispositivo tuyo): se une con lo
     de aquí sin pisar nada y se repinta. */
  var hogarAplicando = false;
  function aplicarHogar(datos) {
    if (!datos || !datos.movimientos) return;
    hogarAplicando = true;
    try {
      var antes = state.transactions.length;
      var remotos = datos.movimientos.map(function (d) { return S.normalizeTx(d); }).filter(Boolean);
      state.transactions = SY.mergeTx(state.transactions, remotos, datos.borrados || []);
      if (datos.config) {
        var mio = SY.configOf(state);
        mio.at = (state.settings || {}).updatedAt || null;
        var cfg = SY.mergeConfig(mio, datos.config);
        SY.CONFIG_KEYS.forEach(function (k) {
          if (k === 'settings') {
            state.settings = Object.assign({}, state.settings, cfg.settings || {}, { activeMonth: active });
          } else if (cfg[k] !== undefined) state[k] = cfg[k];
        });
      }
      /* Marcar como "ya está arriba" SOLO lo que de verdad vino del hogar.
         Marcar todo incluiría lo que este dispositivo todavía no ha subido —
         y entonces no se subiría nunca: el otro jamás lo vería. */
      SY.marcarSincronizado(remotos);
      S.save(state);
      /* Y si aquí hay algo que allá no está, se sube ahora. */
      if (state.transactions.length > remotos.length) SY.pushSoon(state, 800);
      MONTHS = browsableMonths();
      if (MONTHS.indexOf(active) < 0) active = pickActiveMonth();
      render();
      var dif = state.transactions.length - antes;
      if (dif > 0) toast(dif + ' movimiento(s) nuevos del hogar.', 5000);
    } finally { hogarAplicando = false; }
  }

  function paintSync(msg) {
    /* Si armar la pantalla falla, antes se quedaba el HTML viejo y el error
       parecía venir de la nube: decía "entra con Google" con la sesión abierta.
       Ahora el fallo se ve donde pasó y el resto de la app sigue viva. */
    try {
      document.getElementById('dlgSyncBody').innerHTML = syncPanel();
    } catch (e) {
      document.getElementById('dlgSyncBody').innerHTML =
        '<p class="sm">No se pudo dibujar esta pantalla: <b>' + esc(e && e.message || String(e)) + '</b></p>' +
        '<p class="sm mut">Tus datos están a salvo. Cierra y vuelve a abrir; si sigue, mándame este texto.</p>';
    }
    var st = document.getElementById('dlgSyncState');
    st.classList.remove('note-inline');
    st.textContent = msg || '';
  }
  /* Copiar sin depender del portapapeles moderno: en file:// y en navegadores
     viejos no existe, y quedarse sin decir nada es peor que el fallo. */
  function copyText(txt, ok) {
    function viejo() {
      var ta = document.createElement('textarea');
      ta.value = txt; ta.setAttribute('readonly', '');
      ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      var hecho = false;
      try { hecho = document.execCommand('copy'); } catch (e) {}
      ta.remove();
      toast(hecho ? ok : 'No pude copiar solo. Selecciónalo y cópialo a mano.', 7000);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(txt).then(function () { toast(ok, 6000); }).catch(viejo);
    } else { viejo(); }
  }
  /* Pone tu firma en lo que todavía no la tiene (importaciones, datos viejos). */
  function firmarNuevos() {
    var yo = SY && SY.currentUser && SY.currentUser();
    if (!yo) return;
    state.transactions.forEach(function (t) {
      if (!t.porUid) { t.porUid = yo.uid; t.porNombre = yo.displayName || yo.email || ''; }
    });
  }

  /* --------- estado visible de la nube ---------
     Un respaldo que falla en silencio es peor que no tenerlo: el botón "Nube"
     lleva un punto de color que dice si estás al día, si falta subir algo o si
     algo tronó. */
  var syncLastError = '';
  function syncBadge() {
    var b = document.getElementById('btnSync');
    if (!b || !SY) return;
    var st = 'off', t = 'Copia en la nube: no configurada todavía';
    if (SY.getConfig()) {
      if (!SY.currentUser()) { st = 'cfg'; t = 'Configurada, pero falta entrar con Google'; }
      else {
        var hg = SY.hogarLocal(), last = SY.lastPushed();
        if (hg && !SY.escuchando()) {
          /* En un hogar, estar al día no basta: si nadie está escuchando, lo
             que capture el otro no llega nunca y aquí no se nota. */
          st = 'pend'; t = 'Hogar sin escuchar: no te llegaría lo que capture el otro. Abre Nube.';
        } else if (last && last.hash === SY.hashState(state)) {
          st = 'on';
          t = (hg ? 'Hogar "' + (hg.nombre || 'compartido') + '" al día · ' : 'Al día en la nube · ') +
              new Date(last.at).toLocaleString('es-MX');
        } else { st = 'pend'; t = 'Hay cambios que todavía no suben'; }
      }
    }
    if (syncLastError) { st = 'err'; t = 'Nube: ' + syncLastError; }
    b.dataset.sync = st;
    b.title = t;
    /* Un puntito azul no alcanza: si la sesión se cayó, lo que captures se
       queda en este aparato y nadie se entera hasta que falta un movimiento. */
    var bar = document.getElementById('syncBar');
    if (bar) bar.hidden = !(st === 'cfg' && authResuelta);
  }

  var loginSynced = false, hadUser = false, authResuelta = false;
  if (SY && SY.on) {
    SY.on(function (ev) {
      if (ev.type === 'auth') {
        syncLastError = '';
        authResuelta = true;
        if (ev.user && !loginSynced) {
          loginSynced = true;
          /* Si ya perteneces a un hogar, manda el hogar: nada de bajar el
             estado completo encima de lo que los dos están capturando. */
          /* try: si esto revienta en seco (SDK a medias, red caída al arrancar)
             se llevaba por delante el resto del manejador y la pantalla de Nube
             se quedaba diciendo "entra con Google" con la sesión ya abierta. */
          try {
            SY.recuperarHogar().then(function (hg) {
              if (hg) { firmarNuevos(); SY.escuchar(); if (document.getElementById('dlgSync').open) paintSync(''); }
              else syncOnLogin();
            }).catch(function () { syncOnLogin(); });
          } catch (e) { syncOnLogin(); }
        }
        if (!ev.user) loginSynced = false;
        /* Firebase avisa "sin sesión" en cuanto arranca. Repintar ahí borraría
           el mensaje de "configuración guardada" que acabas de leer, así que
           solo se repinta cuando la sesión de verdad cambia. */
        var abierto = document.getElementById('dlgSync').open;
        if (abierto && ev.user) paintSync('Sesión iniciada como ' + (ev.user.email || ev.user.uid) + '.');
        else if (abierto && hadUser) paintSync('Sesión cerrada. Tus datos siguen aquí.');
        hadUser = !!ev.user;
      }
      if (ev.type === 'hogar')    { aplicarHogar(ev.datos); }
      if (ev.type === 'miembros') { if (document.getElementById('dlgSync').open) paintSync(''); }
      if (ev.type === 'pushed') syncLastError = '';
      if (ev.type === 'error') { syncLastError = (ev.error && ev.error.message) || String(ev.error); syncErr(ev.error); }
      syncBadge();
    });
  }

  function syncErr(e) {
    var m = (e && e.message) || String(e);
    var code = (e && e.code) || '';
    var txt = m + ' ' + code;
    if (/popup-blocked/.test(txt))        m = 'El navegador bloqueó la ventana de Google. Permite las ventanas emergentes de este sitio y vuelve a intentar.';
    else if (/unauthorized-domain/.test(txt)) m = 'Google no reconoce este dominio. Agrega "' + (location.hostname || 'localhost') +
                                                  '" en Firebase → Authentication → Settings → Dominios autorizados.';
    else if (/operation-not-allowed/.test(txt)) m = 'Falta habilitar el acceso con Google: Firebase → Authentication → Sign-in method → Google → Habilitar.';
    else if (/permission-denied/.test(txt))     m = 'Firestore rechazó la operación: publica las reglas del paso 5 (el "modo producción" vacío bloquea todo).';
    else if (/not-found|does not exist/i.test(txt)) m = 'Falta crear la base de datos: Firebase → Firestore Database → Crear base de datos.';
    else if (/network|unavailable|failed to get/i.test(txt)) m = 'Sin conexión con Firebase. Tus datos siguen seguros aquí; vuelve a intentar con internet.';
    toast('Nube: ' + m, 12000);
  }

  function openSync() {
    paintSync('');
    document.getElementById('dlgSync').showModal();
    if (SY.getConfig()) {
      SY.init().then(function () { paintSync(''); }).catch(function () {});
    }
  }

  /* Trae la copia de la nube: solo reemplaza lo local si tú lo confirmas. */
  function syncDown() {
    SY.fetchRemote().then(function (r) {
      if (!r || !r.state) { toast('La nube está vacía todavía.'); return; }
      var d = SY.decide(SY.metaOf(state, (state.settings || {}).updatedAt), r);
      var txt = d.why + '\n\nBajar REEMPLAZA lo que hay en este dispositivo (' +
                state.transactions.length + ' movimientos) por los ' + r.count + ' de la nube. ¿Continuar?';
      preguntar(txt, function () {
        var next = S.importJSON(JSON.stringify(r.state));
        state = next; MONTHS = browsableMonths(); active = pickActiveMonth(); persist(); render();
        paintSync('');
        toast('Bajados ' + state.transactions.length + ' movimientos de la nube.', 6000);
      }, { titulo: 'Bajar de la nube', si: 'Sí, bajarlos', peligro: true });
    }).catch(syncErr);
  }

  function syncUp() {
    SY.push(state).then(function (m) { paintSync(''); toast('Subidos ' + m.count + ' movimientos a tu nube.', 5000); })
                  .catch(syncErr);
  }

  /* Al entrar: si la nube tiene algo y aquí no, se baja sin preguntar;
     en cualquier otro caso manda la copia más reciente, y si hay duda, pregunta. */
  function syncOnLogin() {
    SY.fetchRemote().then(function (r) {
      var d = SY.decide(SY.metaOf(state), r);
      if (d.action === 'push') return syncUp();
      if (d.action === 'pull' && !state.transactions.length) {
        var next = S.importJSON(JSON.stringify(r.state));
        state = next; MONTHS = browsableMonths(); active = pickActiveMonth(); persist(); render();
        paintSync(''); toast('Traídos ' + state.transactions.length + ' movimientos de tu nube.', 6000);
        return;
      }
      paintSync(d.why);
    }).catch(syncErr);
  }

  function wipe() {
    /* Dos preguntas, no una: esto no se puede deshacer. */
    preguntar('Se borran TODOS tus movimientos y ajustes de este navegador. ¿Exportaste tu respaldo?',
              function () {
      preguntar('Última confirmación. Esto no se puede deshacer.', function () {
        state = S.emptyState(); MONTHS = browsableMonths(); active = pickActiveMonth(); persist(); render();
        toast('Todo borrado. Empiezas de cero.');
      }, { titulo: 'Borrar todo', si: 'Sí, borrar todo', peligro: true });
    }, { titulo: 'Borrar todo', si: 'Continuar', peligro: true });
  }

  /* ---------------- tema ---------------- */
  function toggleTheme() {
    var cur = document.documentElement.getAttribute('data-theme');
    var next = cur === 'dark' ? 'light' : cur === 'light' ? '' : 'dark';
    if (next) document.documentElement.setAttribute('data-theme', next);
    else document.documentElement.removeAttribute('data-theme');
    try { localStorage.setItem('finanzas_theme', next); } catch (e) {}
    render();
  }
  (function initTheme() {
    try {
      var th = localStorage.getItem('finanzas_theme');
      if (th) document.documentElement.setAttribute('data-theme', th);
    } catch (e) {}
  })();

  /* ---------------- tooltip de la gráfica ---------------- */
  var tip = null;
  function wireChart() {
    var svg = document.getElementById('debtChart');
    if (!svg) return;
    var am = state.__amort;
    svg.addEventListener('mousemove', onMove);
    svg.addEventListener('mouseleave', hideTip);
    svg.addEventListener('touchstart', onMove, { passive: true });
    svg.addEventListener('touchmove', onMove, { passive: true });

    function onMove(ev) {
      var pt = ev.touches ? ev.touches[0] : ev;
      var el = document.elementFromPoint(pt.clientX, pt.clientY);
      if (!el || !el.classList.contains('hot')) { hideTip(); return; }
      var i = Number(el.dataset.i);
      var r = am.schedule[i];
      if (!r) { hideTip(); return; }
      var cross = svg.querySelector('.cross');
      var xx = Number(el.getAttribute('x')) + Number(el.getAttribute('width')) / 2;
      cross.setAttribute('x1', xx); cross.setAttribute('x2', xx);
      cross.classList.remove('hide');

      if (!tip) { tip = document.createElement('div'); tip.className = 'tipbox'; document.body.appendChild(tip); }
      var rows = P.SERIES.map(function (s) {
        var b = r.balances[s.id];
        if (b == null) return '';
        return '<tr><td><i class="swatch" style="background:' + s.color + '"></i></td><td>' + esc(s.label.split(' ')[0]) +
               '</td><td class="num">' + M(b) + '</td></tr>';
      }).join('');
      tip.innerHTML = '<div class="tt">' + esc(r.label) + '</div><table>' + rows +
        '<tr><td></td><td class="b">Total</td><td class="num b">' + M(r.totalDebt) + '</td></tr>' +
        '<tr><td></td><td class="mut">Interés</td><td class="num">' + M(r.interest) + '</td></tr>' +
        '<tr><td></td><td class="mut">Ahorro</td><td class="num">' + M(r.savings) + '</td></tr></table>';
      var pad = 14;
      var w = 240, left = Math.min(window.innerWidth - w - 8, pt.clientX + pad);
      tip.style.left = Math.max(8, left) + 'px';
      tip.style.top = Math.max(8, pt.clientY - 60) + 'px';
      tip.style.display = 'block';
    }
    function hideTip() {
      if (tip) tip.style.display = 'none';
      var c = svg.querySelector('.cross'); if (c) c.classList.add('hide');
    }
  }


  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape') ocultarInfo();
    if (ev.target.matches('input,select,textarea')) return;
    if (ev.key === 'ArrowLeft') step(-1);
    if (ev.key === 'ArrowRight') step(1);
  });

  /* El encabezado y las pestañas cambian de alto según el ancho de la pantalla
     (los botones se acomodan en dos renglones). Se miden de verdad en vez de
     adivinar un número fijo, para que lo pegajoso quede justo debajo. */
  function measureSticky() {
    var h = document.querySelector('header');
    var t = document.querySelector('.tabs');
    if (!h || !t) return;
    var hh = Math.round(h.getBoundingClientRect().height);
    var th = Math.round(t.getBoundingClientRect().height);
    var st = document.documentElement.style;
    st.setProperty('--hdr-h', hh + 'px');
    st.setProperty('--stick-top', (hh + th) + 'px');
  }
  window.addEventListener('resize', measureSticky);
  if (window.ResizeObserver) {
    var ro = new ResizeObserver(measureSticky);
    ro.observe(document.querySelector('header'));
    ro.observe(document.querySelector('.tabs'));
  }

  /* Recordatorio de respaldo: sin nube configurada, estos datos viven en un
     solo navegador. Si se borra, no hay de dónde sacarlos. Se avisa una vez al
     abrir, no cada rato. */
  function avisoRespaldo() {
    if (!state.transactions.length) return;
    if (SY && SY.getConfig() && SY.lastPushed()) return;        /* la nube ya respalda */
    var last = state.settings.lastBackupAt;
    var dias = last ? Math.floor((Date.now() - Date.parse(last)) / 86400000) : null;
    if (dias != null && dias < 14) return;
    toast(dias == null
      ? 'Nunca has respaldado estos ' + state.transactions.length + ' movimientos. Pulsa "Respaldar" (o configura la Nube): si este navegador se limpia, no hay de dónde sacarlos.'
      : 'Llevas ' + dias + ' días sin respaldar. Pulsa "Respaldar" o configura la Nube.', 11000);
  }

  render();
  measureSticky();
  setTimeout(avisoRespaldo, 1200);

  /* Conectar al arrancar, no al abrir la ventana de Nube. Antes la app solo
     se enlazaba cuando entrabas a esa pantalla: hasta entonces no subía lo que
     capturabas ni escuchaba lo que capturaba el otro. En un hogar compartido
     eso significa que el movimiento de ella no llegaba nunca si tú no abrías
     esa ventana. */
  if (SY && SY.getConfig()) {
    SY.init().then(function () { syncBadge(); }).catch(function (e) {
      /* Sin internet no es un error que valga la pena gritar: la app funciona
         igual y se reintenta solo cuando vuelva la red. */
      syncBadge();
    });
  }
  root.__FIN = { state: state, render: render, E: E, get active() { return active; }, set active(v) { active = v; } };
})(typeof globalThis !== 'undefined' ? globalThis : this);
