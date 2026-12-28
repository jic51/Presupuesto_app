/* ============================================================================
   storage.js — Persistencia a prueba de errores.
   - Un JSON corrupto NUNCA puede dejar la app en blanco: se respalda aparte
     y se arranca limpio avisando al usuario.
   - Export e IMPORT de JSON (el respaldo sirve para algo) y export CSV.
   - Papelera: borrar un movimiento se puede deshacer.
   ============================================================================ */
(function (root) {
  'use strict';
  var CFG = root.FinConfig || (typeof require !== 'undefined' ? require('./config.js') : null);

  var KEY = 'finanzas_pro_v3';
  var KEY_BAD = 'finanzas_pro_v3_corrupto';
  var SCHEMA = 3;

  function emptyState() {
    return {
      schemaVersion: SCHEMA,
      createdAt: new Date().toISOString(),
      settings: {
        paydayWeekday: 4,          // jueves
        planBasis: 'worst',        // 'worst' = presupuestar el techo de gasto
        activeMonth: CFG.PLAN.startMonth,
        updatedAt: null,
        owner: ''
      },
      transactions: [],
      planOverrides: { global: {}, months: {} },
      debtOverrides: {},
      debtSnapshots: [],
      /* Saldo de las cuentas de efectivo: { macu_mm: {balance, at} }.
         No se calcula de los movimientos porque nunca vas a capturar TODO:
         el saldo lo dice el banco y tú lo recapturas cuando quieras. */
      cashBalances: {},
      /* Las cuentas de la casa no son las del código: aquí se renombran, se
         ocultan y se agregan. Viaja en la nube y en el respaldo. */
      accountOverrides: {},     /* { id: {name, short, owner, hidden} } */
      customAccounts: [],       /* cuentas que no vienen en el catálogo */
      /* "SAMS FUEL" y "Sam's Club" son el mismo sitio y la tabla de nombres no
         lo sabe: aquí él los une a mano. Clave: el nombre normalizado. */
      merchantAliases: {},      /* { 'sams fuel': "Sam's Club" } */
      fundOverrides: {},
      trash: []
    };
  }

  var warnings = [];
  function getWarnings() { var w = warnings.slice(); warnings = []; return w; }

  function migrate(s) {
    if (!s || typeof s !== 'object') return emptyState();
    var v = Number(s.schemaVersion) || 0;

    /* v2 (la app anterior): movimientos con campo "month" y "week" manuales. */
    if (v < 3 && Array.isArray(s) === false && Array.isArray(s.transactions) === false && Array.isArray(s.tx)) {
      s.transactions = s.tx; delete s.tx;
    }
    var base = emptyState();
    var out = Object.assign(base, s);
    out.schemaVersion = SCHEMA;
    out.settings = Object.assign(base.settings, s.settings || {});
    out.planOverrides = Object.assign({ global: {}, months: {} }, s.planOverrides || {});
    /* Los ids del catálogo v2 CHOCAN con los del v3 (el viejo "7.1 Pago
       Signature Loan" es hoy "7.1 IA y software"). Por eso se detecta el
       formato antiguo y se traduce ANTES de buscar en el catálogo. */
    var legacy = v < 3 && (s.transactions || []).some(function (t) {
      return t && (t.month !== undefined || t.method !== undefined);
    });
    out.transactions = (s.transactions || []).map(function (t) { return normalizeTx(t, legacy); }).filter(Boolean);
    out.debtSnapshots = (s.debtSnapshots || []).filter(function (x) { return x && x.debtId && x.month; });
    out.cashBalances = Object.assign({}, s.cashBalances || {});
    out.accountOverrides = Object.assign({}, s.accountOverrides || {});
    /* Una cuenta propia sin id o sin nombre no se puede pintar ni referenciar:
       se descarta en vez de dejar un hueco en la lista. */
    out.customAccounts = (s.customAccounts || []).filter(function (a) {
      return a && a.id && a.name;
    }).map(function (a) {
      return { id: String(a.id), name: String(a.name), short: String(a.short || a.name),
               owner: a.owner || 'yo', affectsDebt: a.affectsDebt || null, custom: true };
    });
    out.merchantAliases = {};
    var ma = s.merchantAliases || {};
    Object.keys(ma).forEach(function (k) {
      var v = String(ma[k] || '').trim();
      if (k && v) out.merchantAliases[String(k).toLowerCase()] = v;
    });

    /* Los traspasos "TO L01" quedaron marcados (o movidos al 10.8) cuando no se
       sabía si el "01" era la Visa o el otro loan. Ya se sabe: el L0001 de la
       membresía 6179 es la Visa, y el loan conjunto va bajo la 6041, que nunca
       aparece en esos estados. Se devuelven a su sitio y se quita la marca. */
    out.transactions.forEach(function (t) {
      if (!/\bL0?1\b/i.test(t.merchant || '')) return;
      if (t.subId === '10.8') {
        t.subId = '10.1';
        warnings.push('El traspaso "' + t.merchant + '" volvió a ser pago de la Visa: el L0001 de tu membresía es la tarjeta, no el loan conjunto.');
      }
      if (t.subId === '10.1' && t.needsReview) t.needsReview = false;
    });
    out.trash = s.trash || [];
    return out;
  }

  /* Un movimiento legacy del archivo anterior traía month/week manuales.
     Aquí se descartan: la fecha es la única verdad. */
  function normalizeTx(t, legacy) {
    if (!t) return null;
    var date = t.date;
    if (!date && t.month) date = guessDateFromLegacyMonth(t.month, t.week);
    if (!date) return null;
    var subId = t.subId || t.subcat || '';
    if (legacy) {
      var mapped = legacyMap(subId);
      if (mapped) {
        if (mapped !== subId) warnings.push('El movimiento "' + (t.merchant || subId) + '" se reasignó de la categoría ' + subId + ' a ' + mapped + ' (' + (CFG.itemsById[mapped] || {}).name + ').');
        subId = mapped;
      }
    }
    var it = CFG.itemsById[subId];
    if (!it) { subId = legacyMap(subId); it = CFG.itemsById[subId]; }
    if (!it) return null;
    var type = t.type || (it.catId === '1' ? 'income' : it.catId === '10' ? 'debt' : it.catId === '11' ? 'saving' : 'expense');
    return {
      id: t.id != null ? String(t.id) : newId(),
      date: date,
      subId: subId,
      /* Un monto negativo es una devolución: dinero que volvió por algo que ya
         habías pagado. Se guarda tal cual, en su misma categoría, para que
         reste del gasto. En una categoría de ingreso no tiene sentido. */
      amount: it.catId === '1' ? Math.abs(Number(t.amount) || 0) : (Number(t.amount) || 0),
      merchant: String(t.merchant || '').slice(0, 120),
      account: CFG.accountById[t.account] ? t.account : mapLegacyMethod(t.method),
      note: String(t.note || '').slice(0, 300),
      type: type,
      gallons: Number(t.gallons) > 0 ? Number(t.gallons) : null,
      imported: !!t.imported,
      needsReview: !!t.needsReview,
      createdAt: t.createdAt || new Date().toISOString(),
      /* Quién lo registró y cuándo se tocó por última vez. En un hogar con dos
         personas esto es lo que distingue sus movimientos de los tuyos, y lo
         que decide quién gana si los dos editan el mismo. */
      updatedAt: t.updatedAt || t.createdAt || new Date().toISOString(),
      porUid: t.porUid || null,
      porNombre: t.porNombre || ''
    };
  }
  var LEGACY_MONTHS = { 'Ene': 1, 'Feb': 2, 'Mar': 3, 'Abr': 4, 'May': 5, 'Jun': 6, 'Jul': 7, 'Ago': 8, 'Sep': 9, 'Oct': 10, 'Nov': 11, 'Dic': 12 };
  function guessDateFromLegacyMonth(label, week) {
    var p = String(label).split(' ');
    var m = LEGACY_MONTHS[p[0]], y = +p[1];
    if (!m || !y) return null;
    var w = /([1-5])/.exec(String(week || '')), day = w ? (+w[1] - 1) * 7 + 3 : 15;
    warnings.push('Un movimiento antiguo ("' + label + '", ' + (week || 'sin semana') + ') se fechó el día ' + day + ': revísalo.');
    return y + '-' + String(m).padStart(2, '0') + '-' + String(Math.min(28, day)).padStart(2, '0');
  }
  /* Mapa de los ids del archivo v2 al catálogo nuevo. */
  var LEGACY = {
    '8.6': '12.2',   /* 'Educación' pasó a ser la categoría 12 UNIVERSIDAD */
    '1.1': '1.1', '1.2': '1.2', '1.3': '1.5',
    '2.1': '2.1', '2.2': '2.2', '2.3': '2.3', '2.4': '2.4', '2.5': '2.5', '2.6': '2.6', '2.7': '2.7',
    '3.1': '3.2', '3.2': '3.2', '3.3': '3.2', '3.4': '3.2', '3.5': '3.2',
    '4.1': '4.1', '4.2': '4.1', '4.3': '4.1', '4.4': '4.1', '4.5': '4.2',
    '5.1': '5.1', '5.2': '5.3', '5.3': '5.5', '5.4': '5.3',
    '6.1': '6.1', '6.2': '7.1', '6.3': '8.1', '6.4': '8.4', '6.5': '9.1',
    '7.1': '10.2', '7.2': '10.1', '7.3': '10.3', '7.4': '10.5',
    '8.1': '11.1', '8.2': '11.3'
  };
  function legacyMap(id) { return LEGACY[id] || null; }
  function mapLegacyMethod(m) {
    m = String(m || '');
    if (/Visa/i.test(m)) return 'macu_visa';
    if (/Apple/i.test(m)) return 'apple_card';
    if (/Efectivo/i.test(m)) return 'cash';
    if (/Zelle|Venmo/i.test(m)) return 'zelle';
    return 'macu_checking';
  }

  function newId() {
    return 'T' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  function load() {
    var raw = null;
    try { raw = root.localStorage ? root.localStorage.getItem(KEY) : null; } catch (e) { raw = null; }
    if (!raw) return emptyState();
    try {
      return migrate(JSON.parse(raw));
    } catch (e) {
      /* No se pierde nada ni se muere la app: se guarda el original aparte. */
      try { root.localStorage.setItem(KEY_BAD + '_' + Date.now(), raw); } catch (e2) {}
      warnings.push('Los datos guardados estaban corruptos. Se archivó una copia del texto original y la app arrancó limpia. Usa "Importar respaldo" si tienes un archivo .json.');
      return emptyState();
    }
  }

  function save(state) {
    try {
      root.localStorage.setItem(KEY, JSON.stringify(state));
      return { ok: true };
    } catch (e) {
      return { ok: false, error: String(e && e.message || e) };
    }
  }

  function exportJSON(state) {
    return JSON.stringify({
      app: 'Finanzas Pro', schemaVersion: SCHEMA,
      exportedAt: new Date().toISOString(), state: state
    }, null, 2);
  }

  function importJSON(text) {
    var parsed = JSON.parse(text);
    var st = parsed && parsed.state ? parsed.state : parsed;
    var migrated = migrate(st);
    if (!migrated.transactions) throw new Error('El archivo no contiene movimientos.');
    return migrated;
  }

  function csvCell(v) {
    var s = String(v == null ? '' : v);
    return /[",\n;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function exportCSV(state, E) {
    var head = ['Fecha', 'Mes', 'Semana', 'Tipo', 'Categoria', 'SubID', 'SubCategoria', 'Comercio', 'Monto', 'Cuenta', 'Nota'];
    var rows = (state.transactions || []).slice().sort(function (a, b) { return a.date < b.date ? -1 : 1; })
      .map(function (t) {
        var it = CFG.itemsById[t.subId] || {};
        var acc = CFG.accountById[t.account] || {};
        return [t.date, E.monthKey(t.date), 'S' + E.weekOfMonth(t.date), t.type,
                it.catTitle || '', t.subId, it.name || '', t.merchant,
                t.amount.toFixed(2), acc.short || t.account, t.note].map(csvCell).join(',');
      });
    return head.join(',') + '\n' + rows.join('\n');
  }

  function splitCSV(line, sep) {
    var out = [], cur = '', q = false;
    for (var i = 0; i < line.length; i++) {
      var ch = line[i];
      if (q) { if (ch === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
      else if (ch === '"') q = true;
      else if (ch === sep) { out.push(cur); cur = ''; }
      else cur += ch;
    }
    out.push(cur);
    return out;
  }
  function findCol(head, names) {
    for (var i = 0; i < head.length; i++) for (var j = 0; j < names.length; j++) if (head[i].indexOf(names[j]) >= 0) return i;
    return -1;
  }
  function normDate(s) {
    s = String(s || '').trim();
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
    if (m) return m[1] + '-' + m[2] + '-' + m[3];
    m = /^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/.exec(s);
    if (m) {
      var y = m[3].length === 2 ? '20' + m[3] : m[3];
      return y + '-' + String(m[1]).padStart(2, '0') + '-' + String(m[2]).padStart(2, '0');
    }
    return null;
  }

  var API = {
    KEY: KEY, SCHEMA: SCHEMA, emptyState: emptyState, migrate: migrate,
    normalizeTx: normalizeTx, newId: newId, load: load, save: save,
    exportJSON: exportJSON, importJSON: importJSON, exportCSV: exportCSV,
     getWarnings: getWarnings
  };
  root.FinStore = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof globalThis !== 'undefined' ? globalThis : this);
