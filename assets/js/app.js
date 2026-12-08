/* ============================================================================
   app.js — Estado, eventos y arranque.
   ============================================================================ */
(function (root) {
  'use strict';
  var CFG = root.FinConfig, E = root.FinEngine, S = root.FinStore, U = root.FinUI, P = root.FinUIPlan;
  var M = E.money, esc = U.esc;

  var state = S.load();
  var MONTHS = E.monthList(CFG.PLAN.startMonth, CFG.PLAN.months);
  var active = pickActiveMonth();
  var tab = 'tHoy';
  var drill = null;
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
    var r = S.save(state);
    if (!r.ok) toast('No se pudo guardar: ' + r.error + ' — exporta tu respaldo ya.', 9000);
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

  /* ---------------- render ---------------- */
  function render() {
    recompute();
    document.getElementById('monthSel').value = active;
    document.getElementById('hdrSub').textContent =
      E.monthLabelLong(active) + ' · ' + E.weeksInMonth(active) + ' semanas · ' +
      E.paydaysInMonth(active, state.settings.paydayWeekday).length + ' días de pago';

    document.querySelectorAll('.tab').forEach(function (b) {
      b.setAttribute('aria-selected', String(b.dataset.tab === tab));
    });
    document.querySelectorAll('.panel').forEach(function (p) { p.classList.toggle('on', p.id === tab); });

    var warn = S.getWarnings().map(function (w) { return { level: 'warn', title: 'Aviso de datos', text: w }; });

    if (tab === 'tHoy') {
      document.getElementById('tHoy').innerHTML =
        U.tiles(state, active) + U.notes(state, active, warn) +
        U.weekTraffic(state, active) +
        '<div class="grid-2"><div>' + U.captureForm(state, active) + '</div><div>' +
        U.txList(state, active, drill) + (drill ? '<div class="card"><button class="btn" id="clearDrill">Ver todos los movimientos del mes</button></div>' : '') +
        '</div></div>';
      fillQuickChips(); fillMerchantList();
    } else if (tab === 'tMes') {
      document.getElementById('tMes').innerHTML =
        U.tiles(state, active) + U.reconcile(state, active) +
        U.monthBreakdown(state, active) + U.merchants(state, active);
    } else if (tab === 'tDeuda') {
      document.getElementById('tDeuda').innerHTML = P.debtPanel(state, active);
      wireChart();
    } else if (tab === 'tPlan') {
      document.getElementById('tPlan').innerHTML = P.planPanel(state, active);
    } else if (tab === 'tHist') {
      document.getElementById('tHist').innerHTML = P.historyPanel(state, active);
    }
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
  function toast(msg, ms, undoFn) {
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
    return {
      id: g('fId') || S.newId(), date: date, subId: subId,
      amount: Math.abs(E.r2(amount)),
      merchant: g('fMerchant').trim().slice(0, 120),
      account: CFG.accountById[g('fAccount')] ? g('fAccount') : 'macu_checking',
      note: g('fNote').trim().slice(0, 300),
      type: it.catId === '1' ? 'income' : it.catId === '10' ? 'debt' : it.catId === '11' ? 'saving' : 'expense',
      createdAt: new Date().toISOString()
    };
  }
  function clearForm() {
    ['fId', 'fAmount', 'fMerchant', 'fNote'].forEach(function (id) {
      var e = document.getElementById(id); if (e) e.value = '';
    });
    var b = document.querySelector('#txForm button[type=submit]');
    if (b) b.textContent = 'Guardar';
  }
  function loadIntoForm(t) {
    tab = 'tHoy'; render();
    var set = function (id, v) { var e = document.getElementById(id); if (e) e.value = v; };
    set('fId', t.id); set('fDate', t.date); set('fSub', t.subId); set('fAmount', t.amount);
    set('fMerchant', t.merchant); set('fAccount', t.account); set('fNote', t.note);
    var b = document.querySelector('#txForm button[type=submit]');
    if (b) b.textContent = 'Guardar cambios';
    document.getElementById('fAmount').focus();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /* ---------------- eventos globales ---------------- */
  document.addEventListener('submit', function (ev) {
    if (ev.target.id !== 'txForm') return;
    ev.preventDefault();
    var tx = readForm();
    if (!tx) return;
    var i = state.transactions.findIndex(function (x) { return x.id === tx.id; });
    var mk = E.monthKey(tx.date);
    if (i >= 0) { state.transactions[i] = tx; toast('Movimiento actualizado.'); }
    else { state.transactions.push(tx); toast('Guardado en ' + E.monthLabel(mk) + ', semana ' + E.weekOfMonth(tx.date) + '.'); }
    if (MONTHS.indexOf(mk) >= 0 && mk !== active) { active = mk; }
    persist(); clearForm(); render();
  });

  document.addEventListener('click', function (ev) {
    var t = ev.target.closest('[data-tab],[data-del],[data-edit],[data-quick],[data-drill],[data-goto],[data-debt],button');
    if (!t) return;

    if (t.dataset.tab) { tab = t.dataset.tab; drill = null; render(); return; }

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
    if (t.dataset.edit) {
      var tx = state.transactions.filter(function (x) { return x.id === t.dataset.edit; })[0];
      if (tx) loadIntoForm(tx);
      return;
    }
    if (t.dataset.quick) {
      var sel = document.getElementById('fSub');
      if (sel) { sel.value = t.dataset.quick; document.getElementById('fMerchant').focus(); }
      return;
    }
    if (t.dataset.drill) { drill = t.dataset.drill; tab = 'tHoy'; render(); return; }
    if (t.id === 'clearDrill') { drill = null; render(); return; }
    if (t.dataset.goto) { active = t.dataset.goto; tab = 'tMes'; render(); return; }
    if (t.dataset.debt) { openDebtDialog(t.dataset.debt); return; }
    if (t.id === 'fCancel') { clearForm(); return; }
    if (t.id === 'capReset') {
      if (!confirm('¿Volver a los topes sugeridos y borrar los que cambiaste?')) return;
      state.planOverrides = { global: {}, months: {} };
      persist(); render(); toast('Topes restaurados.');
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
  });

  document.addEventListener('change', function (ev) {
    var el = ev.target;
    if (el.id === 'monthSel') { active = el.value; drill = null; persist(); render(); return; }
    if (el.id === 'fileImport') { importFile(el.files[0], 'json'); el.value = ''; return; }
    if (el.id === 'fileCsv') { importFile(el.files[0], 'csv'); el.value = ''; return; }
    if (el.classList.contains('capMin') || el.classList.contains('capMax')) { saveCap(el); return; }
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
    toast('Respaldo .json descargado. Guárdalo fuera de este navegador.');
  }
  function doExportCsv() {
    download('finanzas_movimientos_' + stamp() + '.csv', S.exportCSV(state, E), 'text/csv;charset=utf-8');
    toast('CSV descargado (abre en Excel o Google Sheets).');
  }
  function importFile(file, kind) {
    if (!file) return;
    var fr = new FileReader();
    fr.onload = function () {
      try {
        if (kind === 'json') {
          var next = S.importJSON(String(fr.result));
          if (!confirm('El respaldo trae ' + next.transactions.length + ' movimientos y REEMPLAZA lo que tienes ahora (' +
                       state.transactions.length + '). ¿Continuar?')) return;
          state = next; active = pickActiveMonth(); persist(); render();
          toast('Respaldo importado: ' + state.transactions.length + ' movimientos.');
        } else {
          var rows = S.importBankCSV(String(fr.result));
          if (!rows.length) { toast('No se encontraron movimientos en ese CSV.'); return; }
          if (!confirm('Se agregarán ' + rows.length + ' movimientos del banco, marcados "clasificar" para que les pongas su categoría. ¿Continuar?')) return;
          var added = rows.length;
          state.transactions = state.transactions.concat(rows);
          persist(); render();
          toast(added + ' movimientos importados. Ordénalos desde la lista: tienen la etiqueta "clasificar".', 8000);
        }
      } catch (e) {
        toast('No se pudo leer el archivo: ' + (e && e.message || e), 8000);
      }
    };
    fr.readAsText(file);
  }
  function wipe() {
    if (!confirm('Esto borra TODOS tus movimientos y ajustes de este navegador. ¿Exportaste tu respaldo? Esta acción no se puede deshacer.')) return;
    if (!confirm('Última confirmación: ¿borrar todo?')) return;
    state = S.emptyState(); active = pickActiveMonth(); persist(); render();
    toast('Todo borrado. Empiezas de cero.');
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

  /* ---------------- selector de mes ---------------- */
  (function fillMonths() {
    var sel = document.getElementById('monthSel');
    sel.innerHTML = MONTHS.map(function (m) {
      return '<option value="' + U.attr(m) + '">' + esc(E.monthLabel(m)) + '</option>';
    }).join('');
  })();

  document.addEventListener('keydown', function (ev) {
    if (ev.target.matches('input,select,textarea')) return;
    if (ev.key === 'ArrowLeft') step(-1);
    if (ev.key === 'ArrowRight') step(1);
  });

  render();
  root.__FIN = { state: state, render: render, E: E, get active() { return active; }, set active(v) { active = v; } };
})(typeof globalThis !== 'undefined' ? globalThis : this);
