/* Pantalla de revisión del estado de cuenta: lo que leyó, lo que supo clasificar
   y lo que necesita que tú decidas. Sin DOM propio: devuelve HTML. */
(function (root) {
  'use strict';
  var CFG = root.FinConfig || require('./config.js');
  var E   = root.FinEngine || require('./engine.js');
  /* esc propio: ui.js solo corre en el navegador y esto debe poder probarse en Node. */
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* El mismo icono de información que ui.js, repetido aquí a propósito: este
     archivo tiene que poder probarse en Node sin cargar la interfaz entera. */
  function info(texto, etiqueta) {
    if (!texto) return '';
    return '<button type="button" class="ayuda" data-info="' + esc(texto) + '"' +
           ' aria-label="' + esc(etiqueta || 'Qué significa esto') + '">i</button>';
  }

  function money(n) { return E.money(Math.abs(Number(n) || 0)); }

  /* Un <select> con todo el catálogo, agrupado por categoría. */
  var catOptionsCache = null;
  function catOptions(sel) {
    if (!catOptionsCache) {
      var h = '';
      CFG.CATALOG.forEach(function (c) {
        h += '<optgroup label="' + esc(c.id + '. ' + c.name) + '">';
        c.items.forEach(function (it) {
          h += '<option value="' + it.id + '">' + esc(it.id + ' ' + it.name) + '</option>';
        });
        h += '</optgroup>';
      });
      catOptionsCache = h;
    }
    var h2 = '<option value="">— sin clasificar —</option>' + catOptionsCache;
    return sel ? h2.replace('value="' + sel + '"', 'value="' + sel + '" selected') : h2;
  }

  /* El estado manda: las cuentas que el hogar renombró u ocultó valen aquí
     igual que en el formulario de captura. */
  var estado = null;
  function usarEstado(s) { estado = s || null; }

  function accOptions(sel) {
    return E.accountGroups(estado).map(function (g) {
      return '<optgroup label="' + esc(g.name) + '">' + g.accounts.map(function (a) {
        return '<option value="' + a.id + '"' + (a.id === sel ? ' selected' : '') + '>' +
               esc(a.short || a.name) + '</option>';
      }).join('') + '</optgroup>';
    }).join('');
  }

  function rowState(x) {
    if (x.internal)  return { cls: 'mut',      txt: 'Traspaso entre tus cuentas · no entra' };
    if (x.duplicate) return { cls: 'warn',     txt: 'Ya lo tienes · ' + x.dupReason };
    /* Primero lo del monto: una categoría mal puesta se corrige en un clic,
       un monto mal leído se queda mintiendo meses. */
    if (x.avisoMonto) return { cls: 'crit',    txt: x.avisoMonto };
    if (!x.subId)    return { cls: 'crit',     txt: 'Dime qué es' };
    if (x.confidence < 0.6) return { cls: 'warn', txt: 'Revísalo: ' + x.reason };
    if (x.refund)    return { cls: 'good',     txt: 'Devolución' };
    return { cls: 'good', txt: x.reason };
  }

  function reviewPanel(batch) {
    var s = batch.stats;
    var meses = Object.keys(s.months).sort();
    var rango = meses.length ? (E.monthLabel(meses[0]) + (meses.length > 1 ? ' a ' + E.monthLabel(meses[meses.length - 1]) : '')) : '—';
    var acc = CFG.accountById[s.fileAccount];

    var h = '<div class="imp-head">' +
      '<div class="imp-tiles">' +
        tile('Leídos', s.total, '',
          'Todas las líneas del archivo que la app entendió como un movimiento, con fecha y monto.') +
        tile('Entran solos', s.auto, s.auto ? 'good' : '',
          'Reconoció el comercio y ya les puso categoría y cuenta. Puedes cambiarlos igual antes de importar.') +
        tile('Por revisar', s.review, s.review ? 'warn' : 'good',
          'No está segura de la categoría. Corrígelos y lo aprende: ese comercio entra solo la próxima vez.') +
        tile('Traspasos', s.internal, 'mut',
          'Dinero tuyo moviéndose entre tus propias cuentas, o un pago a tu tarjeta desde tu banco. ' +
          'No es ingreso ni gasto, así que no entra: contarlo inflaría los dos lados.') +
        tile('Duplicados', s.duplicate, s.duplicate ? 'warn' : 'mut',
          'Ya están registrados, casi siempre porque el mismo movimiento sale en dos estados de cuenta. ' +
          'Entran una sola vez.') +
      '</div>' +
      '<p class="sm mut">' + (s.sections && Object.keys(s.sections).length > 1
          ? 'Estado con <b>' + Object.keys(s.sections).length + ' cuentas</b>: ' +
            esc(Object.keys(s.sections).map(function (k) { return s.sections[k]; }).join(', '))
          : 'Archivo de <b>' + esc(acc ? acc.name : s.fileAccount) + '</b>') + ' · ' + esc(rango) +
        (s.skipped ? ' · ' + s.skipped + (s.skipped === 1 ? ' línea que no era movimiento' : ' líneas que no eran movimientos') : '') + '</p>';

    /* Saldos reales que trae el estado: lo mejor que puede pasarle a la proyección. */
    var snaps = (s.snapshots || []).filter(function (x) { return x.debtId && CFG.debtById[x.debtId] && x.balance != null; });
    if (!snaps.length && s.newBalance != null && s.debtGuess && CFG.debtById[s.debtGuess]) {
      snaps = [{ debtId: s.debtGuess, balance: s.newBalance, apr: null }];
    }
    snaps.forEach(function (x, i) {
      h += '<label class="imp-bal"><input type="checkbox" class="impSaveBal" data-snap="' + i + '" checked> ' +
           'Guardar <b>' + money(x.balance) + '</b> como saldo real de <b>' + esc(CFG.debtById[x.debtId].name) + '</b>' +
           (x.apr ? ' y su tasa <b>' + x.apr.toFixed(2) + '%</b>' : '') + '</label>';
    });
    batch.__snaps = snaps;
    if (s.review) {
      h += '<p class="note warn sm">Revisa las filas en ámbar y rojo antes de importar. ' +
           'Lo que corrijas se aprende: el mismo comercio entrará solo la próxima vez.</p>';
    }
    h += '</div>';

    h += '<div class="imp-wrap"><table class="imp"><thead><tr>' +
         '<th><input type="checkbox" id="impAll" title="Marcar o desmarcar todo"></th>' +
         '<th>Fecha</th><th>Comercio</th><th class="r">Monto</th><th>Cuenta</th><th>Categoría</th><th>Qué es</th>' +
         '</tr></thead><tbody>';

    var lastMonth = '';
    batch.items.forEach(function (x) {
      var mk = E.monthKey(x.date);
      if (mk !== lastMonth) {
        lastMonth = mk;
        h += '<tr class="imp-month"><td colspan="7">' + esc(E.monthLabelLong(mk)) + '</td></tr>';
      }
      var st = rowState(x);
      h += '<tr data-idx="' + x.idx + '" class="' + (x.include ? '' : 'off') + '">' +
        '<td><input type="checkbox" class="impOn" data-idx="' + x.idx + '"' + (x.include ? ' checked' : '') + '></td>' +
        '<td class="nw">' + esc(x.date.slice(8) + '/' + x.date.slice(5, 7)) + '</td>' +
        '<td><div class="imp-m">' + esc(x.merchant) + '</div>' +
            (x.description && x.description !== x.merchant ? '<div class="imp-d">' + esc(x.description) + '</div>' : '') + '</td>' +
        '<td class="r nw ' + (x.sign === 'credit' ? 'good' : '') + '">' +
            (x.sign === 'credit' ? '+' : '') + money(x.amount) + '</td>' +
        '<td><select class="impAcc" data-idx="' + x.idx + '">' + accOptions(x.account) + '</select></td>' +
        '<td><select class="impCat" data-idx="' + x.idx + '">' + catOptions(x.subId) + '</select>' +
            '<button type="button" class="lnk impAllSame" data-idx="' + x.idx + '" ' +
              'title="Usar esta categoría para todos los movimientos de este comercio en el archivo">todo este comercio</button></td>' +
        '<td class="sm ' + st.cls + '">' + esc(st.txt) + '</td>' +
      '</tr>';
    });
    h += '</tbody></table></div>';
    return h;
  }

  function tile(label, val, cls, expl) {
    return '<div class="imp-tile"><div class="imp-tv ' + cls + '">' + val + '</div>' +
           '<div class="imp-tl">' + esc(label) + info(expl, 'Qué son los ' + label.toLowerCase()) + '</div></div>';
  }

  var API = { reviewPanel: reviewPanel, catOptions: catOptions, accOptions: accOptions, rowState: rowState, usarEstado: usarEstado };
  root.FinUIImport = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof globalThis !== 'undefined' ? globalThis : this);
