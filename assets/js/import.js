/* ============================================================================
   import.js — Convierte un estado de cuenta (CSV o PDF) en movimientos.

   Flujo: leer archivo → detectar cuenta y periodo → extraer líneas →
   clasificar cada una → marcar duplicados e internos → PREVISUALIZAR →
   tú confirmas → se guardan y la app aprende de tus correcciones.

   Nada entra sin que lo veas. Ese es el punto.
   ============================================================================ */
(function (root) {
  'use strict';
  var CFG = root.FinConfig || (typeof require !== 'undefined' ? require('./config.js') : null);
  var E   = root.FinEngine || (typeof require !== 'undefined' ? require('./engine.js') : null);
  var C   = root.FinClassify || (typeof require !== 'undefined' ? require('./classify.js') : null);

  function r2(n) { return Math.round((Number(n) || 0) * 100) / 100; }

  /* ========================= CSV ========================= */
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
  function guessSep(line) {
    var c = (line.match(/,/g) || []).length, s = (line.match(/;/g) || []).length, t = (line.match(/\t/g) || []).length;
    return t > c && t > s ? '\t' : s > c ? ';' : ',';
  }
  function findCol(head, names) {
    for (var i = 0; i < head.length; i++) {
      for (var j = 0; j < names.length; j++) if (head[i].indexOf(names[j]) >= 0) return i;
    }
    return -1;
  }
  function num(v) {
    var s = String(v == null ? '' : v).replace(/[$\s]/g, '').replace(/,/g, '');
    var neg = /^\(.*\)$/.test(s);
    s = s.replace(/[()]/g, '');
    var n = parseFloat(s);
    if (!isFinite(n)) return null;
    return neg ? -n : n;
  }
  function normDate(s) {
    s = String(s || '').trim();
    var m = /(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
    if (m) return m[1] + '-' + p2(m[2]) + '-' + p2(m[3]);
    m = /(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})/.exec(s);
    if (m) {
      var y = m[3].length === 2 ? '20' + m[3] : m[3];
      return y + '-' + p2(m[1]) + '-' + p2(m[2]);           // formato de EE. UU.
    }
    var MES = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
                ene: 1, abr: 4, ago: 8, dic: 12 };
    m = /([a-záéí]{3})\w*\s+(\d{1,2}),?\s*(\d{4})/i.exec(s);
    if (m && MES[m[1].toLowerCase()]) return m[3] + '-' + p2(MES[m[1].toLowerCase()]) + '-' + p2(m[2]);
    return null;
  }
  function p2(n) { return String(n).padStart(2, '0'); }

  function parseCSV(text) {
    var lines = String(text).split(/\r?\n/).filter(function (l) { return l.trim(); });
    if (lines.length < 2) throw new Error('El archivo no tiene filas.');

    /* El encabezado no siempre está en la línea 1: algunos bancos ponen
       nombre, cuenta y periodo arriba. Se busca la primera línea con fecha+monto. */
    var sep = guessSep(lines[0]), headIdx = -1, head = null;
    for (var i = 0; i < Math.min(12, lines.length); i++) {
      var h = splitCSV(lines[i], guessSep(lines[i])).map(function (x) { return x.toLowerCase().trim(); });
      if (findCol(h, ['date', 'fecha', 'posted', 'posting']) >= 0 &&
          findCol(h, ['amount', 'monto', 'importe', 'debit', 'credit', 'cargo', 'abono']) >= 0) {
        headIdx = i; head = h; sep = guessSep(lines[i]); break;
      }
    }
    if (headIdx < 0) throw new Error('No encontré columnas de fecha y monto. Exporta de nuevo el CSV desde el banco sin modificarlo.');

    var iDate = findCol(head, ['transaction date', 'posted date', 'post date', 'date', 'fecha']);
    var iDesc = findCol(head, ['description', 'descripcion', 'descripción', 'payee', 'merchant', 'memo', 'name', 'concepto', 'detalle']);
    var iAmt  = findCol(head, ['amount', 'monto', 'importe']);
    var iDeb  = findCol(head, ['debit', 'withdrawal', 'cargo', 'retiro']);
    var iCred = findCol(head, ['credit', 'deposit', 'abono', 'deposito', 'depósito']);
    var iBal  = findCol(head, ['balance', 'saldo']);

    var rows = [], skipped = 0;
    lines.slice(headIdx + 1).forEach(function (l) {
      var c = splitCSV(l, sep);
      var d = normDate(c[iDate]);
      if (!d) { skipped++; return; }
      var amt = null;
      if (iAmt >= 0 && num(c[iAmt]) != null) amt = num(c[iAmt]);
      else {
        var deb = iDeb >= 0 ? num(c[iDeb]) : null, cre = iCred >= 0 ? num(c[iCred]) : null;
        if (deb) amt = -Math.abs(deb);
        else if (cre) amt = Math.abs(cre);
      }
      if (amt == null || amt === 0) { skipped++; return; }
      rows.push({
        date: d,
        description: String(iDesc >= 0 ? c[iDesc] : '').trim() || '(sin descripción)',
        amount: Math.abs(amt),
        sign: amt < 0 ? 'debit' : 'credit',
        balance: iBal >= 0 ? num(c[iBal]) : null,
        raw: l
      });
    });
    if (!rows.length) throw new Error('Encontré el encabezado pero ninguna fila con fecha y monto válidos.');
    return { rows: rows, skipped: skipped, source: 'csv',
             columns: { fecha: head[iDate], descripcion: iDesc >= 0 ? head[iDesc] : '(ninguna)',
                        monto: iAmt >= 0 ? head[iAmt] : (head[iDeb] || '') + '/' + (head[iCred] || '') } };
  }

  /* ===================== ESTADOS DE MACU (formato real) =====================
     Un PDF de MACU NO es una sola cuenta: trae secciones, una por cuenta.
       PRIMARY SAVINGS - ID 01 / MONEY MARKET - ID 20 / MYFREE CHECKING - ID 50
       SIGNATURE LOAN - FIXED - ID 02      (con su APR y su saldo real)
       01 REWARDS VISA PLATINUM            (en el estado de la Visa, aparte)
     Y el nombre del comercio casi nunca está en el renglón del monto: viene en
     las líneas de abajo ("TYPE: POWER BILL CO: ROCKYMTN/PACIFIC"), así que hay
     que pegarlas antes de clasificar.
     ========================================================================= */
  var MACU_MARK  = /(STATEMENT OF ACCOUNT|VISA CREDIT CARD STATEMENT|MOUNTAIN AMERICA)/i;
  var SECTION_RE = /^(.+?)\s+(?:Continued\s+)?[-–]\s*ID\s*(\d+)\s*$/;
  var VISA_SEC   = /^\d{2}\s+(REWARDS\s+VISA[\w \-]*|VISA[\w \-]*)$/i;
  var STOP_RE    = /^(ending\s+(principal\s+)?balance|dividend\s+earned|interest\s+paid|year-to-date|atm\s+(withdrawals|advances)|withdrawals?\s+and\s+other|deposits?\s+and\s+other|\d+\s+(withdrawals|deposits)|statement\s+legend|payment\s+due:|cpi\s+fee|total\s+due|due\s+date:|in\s+case\s+of\s+errors|special\s+rule|how\s+to\s+compute)/i;
  var FURNITURE  = [
    /^page\s+\d+\s+of\s+\d+/i, /^statement\s+of\s+account$/i, /^account\s+number:/i,
    /^statement\s+date:/i, /^credit\s+card\s+no\./i, /^member\s+number/i, /^statement$/i,
    /^(www\.)?macu\.com$/i, /^\d{3}-\d{3}-\d{4}/i, /^1-800-/, /^p\.?o\.?\s*box/i,
    /^posting\s+transaction/i, /^date\s+description/i, /^post\s+tran\s+reference/i,
    /^amount$/i, /^questions\?/i, /^call\s+go\s+to\s+access/i, /^transactions$/i,
    /^entry\s+class\s+code:/i, /^acceptable\s+payment\s+methods/i, /^[_\s]{10,}$/,
    /^visa\s+credit\s+card\s+statement$/i, /^payment\s+information/i, /^account\s+summary/i,
    /^total\s+(shares|loans)/i, /^date\s+amount\s+description/i, /^\*{3}annual/i,
    /^(late|minimum)\s+(fee|payment)\s+warning/i, /^for\s+information\s+about\s+credit/i,
    /^please\s+make\s+any\s+address/i, /^payment\s+coupon/i, /^a\s+late\s+charge/i
  ];
  /* Renglón de cuenta de depósito o préstamo: monto del movimiento + saldo nuevo. */
  var SHARE_TX = /^(\d{1,2}\/\d{1,2})\s+(.*?)[\s.]*\.{2,}\s*(-?[\d,]+\.\d{2})\s+(-?[\d,]+\.\d{2})\s*$/;
  /* Renglón de la Visa: fecha de registro, fecha real, referencia, comercio, monto. */
  var VISA_TX  = /^(\d{1,2}\/\d{1,2})\s+(?:(\d{1,2}\/\d{1,2})\s+)?(?:(\d{8,})\s+)?(.*?)[\s.]*\.{2,}\s*(-?[\d,]+\.\d{2})\s*$/;

  function isFurniture(l) {
    for (var i = 0; i < FURNITURE.length; i++) if (FURNITURE[i].test(l)) return true;
    return false;
  }

  function sectionFor(name, id) {
    var n = String(name).toUpperCase();
    if (/VISA/.test(n))         return { kind: 'card',  account: 'macu_visa',     debtId: 'visa_macu', label: name };
    if (/LOAN|AUTO|VEHICLE/.test(n)) {
      var debt = id === '02' ? 'loan_02' : id === '40' ? 'auto_40' : null;
      if (!debt) debt = /AUTO|VEHICLE|HYUNDAI/.test(n) ? 'auto_40' : 'loan_02';
      /* El movimiento del préstamo es el reflejo del traspaso que ya está en la
         cuenta que pagó: se marca interno para no contar el pago dos veces. */
      return { kind: 'loan', account: 'macu_checking', debtId: debt, label: name, mirror: true };
    }
    if (/CHECKING/.test(n) || id === '50') return { kind: 'share', account: 'macu_checking', label: name };
    if (/MONEY\s*MARKET/.test(n) || id === '20') return { kind: 'share', account: 'macu_mm', label: name };
    if (/SAVINGS/.test(n) || id === '01')  return { kind: 'share', account: 'macu_savings', label: name };
    return { kind: 'share', account: 'macu_checking', label: name };
  }

  function parseMACU(text) {
    var all = String(text).replace(/\r/g, '').replace(/ /g, ' ');
    var lines = all.split('\n');
    var meta = macuMeta(all);
    var rows = [], snapshots = [], skipped = 0;
    var sec = null, cur = null, seenSections = {};

    function close() {
      if (!cur) return;
      cur.description = clean(cur.main + ' ' + cur.extra.join(' '));
      delete cur.main; delete cur.extra;
      montoEnElNombre(cur);
      rows.push(cur);
      cur = null;
    }

    /* El estado imprime "monto  saldo" al final del renglón. Cuando el patrón
       de una sección se come solo el último número, el monto de verdad se
       queda pegado al nombre del comercio y el saldo pasa por monto: así
       sale "Deposit ACH Empresa Payroll Nombre - 100.00" con monto $450.00,
       cuando el depósito fue de $100.00 y $450.00 era el saldo de la cuenta.
       Aquí se detecta, se usa el número del nombre —que es la columna del
       monto— y se marca para que lo verifique: una cifra mal leída es dinero
       inventado, y eso no puede entrar callado. */
    function pesos(n) {
      return '$' + Number(n).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    }

    function montoEnElNombre(r) {
      var m = /[-–—]?\s*\$?((?:\d{1,3}(?:,\d{3})+|\d+)\.\d{2})\s*$/.exec(r.description || '');
      if (!m) return;
      var n = num(m[1]);
      if (n == null || n === 0) return;
      if (Math.abs(Math.abs(n) - Math.abs(r.amount)) <= 0.01) return;   /* es el mismo: nada raro */
      r.description = clean(r.description.slice(0, m.index));
      r.montoDescartado = Math.abs(r.amount);
      r.amount = Math.abs(n);
      r.avisoMonto = 'La línea traía dos números: uso ' + pesos(r.amount) + ' como monto y dejo fuera ' +
                     pesos(r.montoDescartado) + ', que parece el saldo de la cuenta. Verifícalo.';
    }

    for (var i = 0; i < lines.length; i++) {
      var l = lines[i].replace(/\s+$/, '').replace(/^\s+/, '');
      if (!l) continue;

      /* ¿Empieza una sección de cuenta? */
      var ms = SECTION_RE.exec(l);
      if (ms && !/^\d{1,2}\/\d{1,2}/.test(l)) {
        close(); sec = sectionFor(ms[1], ms[2]);
        seenSections[sec.debtId || sec.account] = sec.label;
        continue;
      }
      if (VISA_SEC.test(l)) { close(); sec = sectionFor(l.replace(/^\d+\s+/, ''), '01'); seenSections[sec.debtId || sec.account] = sec.label; continue; }

      /* Saldos que valen la pena guardar. */
      var sn = /^(?:\d{1,2}\/\d{1,2}\s+)?Ending\s+Principal\s+Balance[\s.]*([\d,]+\.\d{2})/i.exec(l);
      if (sn && sec && sec.debtId) { snapshots.push({ debtId: sec.debtId, balance: num(sn[1]), apr: meta.apr || null }); close(); sec = null; continue; }

      if (STOP_RE.test(l)) { close(); if (/statement\s+legend|in\s+case\s+of\s+errors|special\s+rule|how\s+to\s+compute/i.test(l)) sec = null; else sec = sec && sec.kind === 'card' ? null : sec; continue; }
      if (isFurniture(l)) continue;
      if (!sec) continue;

      var m = sec.kind === 'card' ? VISA_TX.exec(l) : SHARE_TX.exec(l);
      if (m) {
        close();
        var dstr  = m[1];
        var desc  = sec.kind === 'card' ? m[4] : m[2];
        var amtS  = sec.kind === 'card' ? m[5] : m[3];
        var bal   = sec.kind === 'card' ? null : num(m[4]);
        var date  = macuDate(dstr, meta);
        var amt   = num(amtS);
        if (!date || amt == null || amt === 0) { skipped++; continue; }
        /* En MACU el signo del monto ya dice todo: negativo sale, positivo entra.
           En la Visa, un cargo es positivo y un abono viene con signo. */
        var esCargo = sec.kind === 'card' ? amt > 0 : amt < 0;
        cur = {
          date: date, main: desc, extra: [],
          amount: Math.abs(amt), sign: esCargo ? 'debit' : 'credit',
          account: sec.account, section: sec.label, sectionKind: sec.kind,
          debtId: sec.debtId || null, mirror: !!sec.mirror, balance: bal, raw: l
        };
        continue;
      }

      /* Línea de continuación: aquí viene el nombre real del comercio. */
      if (cur && !/^\d{1,2}\/\d{1,2}\/\d{2}/.test(l)) {
        if (/^-?[\d,]+\.\d{2}\s+Principal/i.test(l)) { cur.split = l; continue; }
        var t = l.replace(/^\d{1,2}\/\d{1,2}\s+/, '').replace(/^\d{8,}\s+/, '');
        if (t && cur.extra.join(' ').length < 160) cur.extra.push(t);
        continue;
      }
      if (/[\d,]+\.\d{2}\s*$/.test(l)) skipped++;
    }
    close();

    meta.snapshots = snapshots;
    meta.sections = seenSections;
    /* El saldo nuevo de la Visa también es un saldo real de deuda. */
    if (meta.newBalance != null && seenSections.visa_macu) {
      snapshots.push({ debtId: 'visa_macu', balance: meta.newBalance, apr: meta.apr || null });
    }
    meta.accountGuess = rows.length ? rows[0].account : detectAccount(all);
    return { rows: rows, skipped: skipped, source: 'macu', meta: meta };
  }

  function clean(s) {
    return String(s)
      .replace(/\.{2,}/g, ' ')
      .replace(/\bTYPE:\s*\d+\b/gi, '')             /* TYPE: 0000579879 no dice nada */
      .replace(/\bEntry Class Code:.*$/i, '')
      .replace(/\bXXXXXXXXXX\b/g, '')
      .replace(/\s{2,}/g, ' ')
      .trim()
      .slice(0, 160) || '(sin descripción)';
  }

  /* Fecha MM/DD dentro del periodo del estado, respetando el cambio de año. */
  function macuDate(mmdd, meta) {
    var p = mmdd.split('/'), mo = Number(p[0]), da = Number(p[1]);
    if (!mo || !da) return null;
    var y = meta.year || new Date().getFullYear();
    if (meta.period && meta.crossesYear) {
      var moIni = Number(meta.period[0].slice(5, 7));
      y = mo >= moIni ? Number(meta.period[0].slice(0, 4)) : Number(meta.period[1].slice(0, 4));
    }
    return normDate(mo + '/' + da + '/' + y);
  }

  function macuMeta(all) {
    var out = { year: null, period: null, crossesYear: false, endMonth: null,
                newBalance: null, accountGuess: null, aprBySection: {}, member: null };
    var per = /STATEMENT\s+DATE:\s*(\d{1,2}\/\d{1,2}\/\d{2,4})\s*[-–]\s*(\d{1,2}\/\d{1,2}\/\d{2,4})/i.exec(all)
           || /Statement\s+Closing\s+Date\s+(\d{1,2}\/\d{1,2}\/\d{2,4})/i.exec(all);
    if (per && per[2]) {
      out.period = [normDate(per[1]), normDate(per[2])];
      if (out.period[0] && out.period[1]) {
        out.crossesYear = out.period[0].slice(0, 4) !== out.period[1].slice(0, 4);
        out.endMonth = Number(out.period[1].slice(5, 7));
        out.year = Number(out.period[1].slice(0, 4));
      }
    } else if (per) {
      var d1 = normDate(per[1]);
      if (d1) { out.period = [d1, d1]; out.year = Number(d1.slice(0, 4)); out.endMonth = Number(d1.slice(5, 7)); }
    }
    var nb = /New\s+Balance\s*\$?([\d,]+\.\d{2})/i.exec(all);
    if (nb) out.newBalance = num(nb[1]);
    var ap = /Annual\s+Percentage\s+Rate\s*([\d.]+)\s*%/i.exec(all);
    if (ap) { out.apr = Number(ap[1]); }
    var mem = /ACCOUNT\s+NUMBER:\s*X*(\d{4})/i.exec(all) || /MEMBER\s+NUMBER[^\n]*\n?\s*X*(\d{4})/i.exec(all);
    if (mem) out.member = mem[1];
    return out;
  }

  /* ========================= PDF (texto ya extraído) =========================
     pdf.js devuelve el texto; aquí se reconstruyen las transacciones.
     Un renglón típico de estado de cuenta:
       12/05  12/06  SAMS CLUB #4721 WEST JORDAN UT        132.40
     Puede traer una o dos fechas y el monto al final, a veces con signo.
     ========================================================================= */
  var LINE_RE = /^\s*(\d{1,2}[\/\-]\d{1,2}(?:[\/\-]\d{2,4})?)\s+(?:(\d{1,2}[\/\-]\d{1,2}(?:[\/\-]\d{2,4})?)\s+)?(.+?)\s{1,}(-?\$?\(?\d[\d,]*\.\d{2}\)?-?)\s*$/;

  function parseStatementText(text, hints) {
    hints = hints || {};
    /* Si es un estado de MACU, se usa el lector que entiende sus secciones. */
    if (MACU_MARK.test(String(text).slice(0, 4000))) {
      var r = parseMACU(text);
      if (r.rows.length) return r;
    }
    var all = String(text).replace(/\r/g, '');
    var meta = readMeta(all);
    var year = hints.year || meta.year || new Date().getFullYear();
    var lines = all.split('\n');
    var rows = [], skipped = 0;

    lines.forEach(function (ln) {
      var line = ln.replace(/ /g, ' ').replace(/\s+$/, '');
      if (!line.trim() || isNoise(line)) return;
      var m = LINE_RE.exec(line);
      if (!m) { if (/\d\.\d{2}\s*$/.test(line)) skipped++; return; }
      var dstr = m[1], desc = m[3].trim(), amtRaw = m[4];
      if (!/[a-z]/i.test(desc)) { skipped++; return; }

      var d = normDate(/\d{2,4}$/.test(dstr.split(/[\/\-]/)[2] || '') ? dstr : dstr + '/' + year);
      if (!d) { skipped++; return; }
      /* Un estado que cruza el año: diciembre pertenece al año anterior. */
      if (meta.crossesYear && /^(12|11)[\/\-]/.test(dstr) && meta.endMonth <= 2) {
        d = (Number(d.slice(0, 4)) - 1) + d.slice(4);
      }
      var neg = /^-|-$|^\(/.test(amtRaw);
      var amt = num(amtRaw.replace(/[-()]/g, ''));
      if (amt == null || amt === 0) { skipped++; return; }

      rows.push({
        date: d, description: desc, amount: Math.abs(amt),
        /* En un estado de TARJETA los cargos son positivos y los abonos traen
           signo o la palabra PAYMENT/CREDIT. En uno de CHEQUES es al revés. */
        sign: decideSign(desc, neg, hints.accountKind),
        raw: line
      });
    });

    return { rows: rows, skipped: skipped, source: 'pdf', meta: meta };
  }
  function decideSign(desc, hasNegSign, kind) {
    var looksCredit = /\b(payment|credit|refund|reversal|deposit|thank\s*you|devoluci)/i.test(desc);
    if (kind === 'card') return (hasNegSign || looksCredit) ? 'credit' : 'debit';
    if (hasNegSign) return 'debit';
    return looksCredit ? 'credit' : 'debit';
  }
  function isNoise(line) {
    return /\b(page\s*\d|statement\s*period|account\s*summary|previous\s*balance|minimum\s*payment|total\s*fees|annual\s*percentage|member\s*fdic|ncua|continued|interest\s*charge\s*calculation)\b/i.test(line);
  }
  function readMeta(text) {
    var out = { year: null, period: null, newBalance: null, accountGuess: null, crossesYear: false, endMonth: null };
    var y = /\b(20\d{2})\b/.exec(text);
    if (y) out.year = Number(y[1]);
    var per = /(\d{1,2}\/\d{1,2}\/\d{2,4})\s*(?:-|–|through|a|to)\s*(\d{1,2}\/\d{1,2}\/\d{2,4})/i.exec(text);
    if (per) {
      out.period = [normDate(per[1]), normDate(per[2])];
      if (out.period[0] && out.period[1]) {
        out.crossesYear = out.period[0].slice(0, 4) !== out.period[1].slice(0, 4);
        out.endMonth = Number(out.period[1].slice(5, 7));
        out.year = Number(out.period[1].slice(0, 4));
      }
    }
    var nb = /\b(new\s*balance|statement\s*balance|ending\s*balance|principal\s*balance|saldo\s*(?:nuevo|final))\b[^0-9\-]{0,40}(-?\$?[\d,]+\.\d{2})/i.exec(text);
    if (nb) out.newBalance = num(nb[2]);
    out.accountGuess = detectAccount(text);
    return out;
  }

  /* ¿De qué cuenta es este archivo? */
  /* El encabezado del estado: las líneas que NO son movimientos. Buscar la cuenta
     en todo el texto es un error — "APPLE CARD PAYMENT" es un movimiento de la
     cuenta de cheques, no el nombre del archivo. */
  function headerText(text) {
    var out = [], lines = String(text).split(/\r?\n/);
    for (var i = 0; i < lines.length && out.length < 30; i++) {
      var l = lines[i];
      if (/^\s*\d{1,2}[\/-]\d{1,2}/.test(l)) continue;              /* línea con fecha = movimiento */
      if (/[\d,]+\.\d{2}\s*-?$/.test(l) && /\d{1,2}[\/-]\d{1,2}/.test(l)) continue;
      out.push(l);
    }
    return out.join('\n').slice(0, 2500);
  }

  function detectAccount(text) {
    var t = headerText(text);
    if (/\b(rewards\s*visa|visa\s*platinum|visa\s*credit\s*card)\b/i.test(t)) return 'macu_visa';
    if (/\b(apple\s*card|goldman\s*sachs|gs\s*bank)\b/i.test(t)) return 'apple_card';
    if (/\b(money\s*market|id\s*20)\b/i.test(t)) return 'macu_mm';
    if (/\b(checking|share\s*draft|id\s*50)\b/i.test(t)) return 'macu_checking';
    return null;
  }
  /* ¿Y de qué deuda, si es un estado de préstamo o tarjeta? */
  function detectDebt(text) {
    var t = headerText(text);
    if (/\b(rewards\s*visa|visa\s*platinum|visa\s*credit\s*card)\b/i.test(t)) return 'visa_macu';
    if (/\b(apple\s*card|goldman|gs\s*bank)\b/i.test(t)) return 'apple_card';
    if (/\b(signature\s*loan|personal\s*loan|loan\s*id\s*02|\bid\s*02\b)\b/i.test(t)) return 'loan_02';
    if (/\b(hyundai|santa\s*fe|auto\s*loan|loan\s*id\s*40|\bid\s*40\b)\b/i.test(t)) return 'auto_40';
    return null;
  }

  /* ========================= LOTE DE REVISIÓN ========================= */
  function buildBatch(state, parsed, ctx) {
    ctx = ctx || {};
    var fileAccount = ctx.fileAccount || (parsed.meta && parsed.meta.accountGuess) || 'macu_checking';
    var rules = Object.assign({}, C.learnFromHistory(state), state.merchantRules || {});

    /* Índice de lo que ya existe, para no duplicar. */
    var seen = {};
    (state.transactions || []).forEach(function (t) {
      seen[dupKey(t.date, t.amount, C.normMerchant(t.merchant))] = t.id;
    });

    var inBatch = {};
    var items = parsed.rows.map(function (row, i) {
      /* Cada renglón trae su propia cuenta cuando el archivo tiene secciones. */
      var rowAcc = row.account && CFG.accountById[row.account] ? row.account : fileAccount;
      var cl = C.classify(row, { fileAccount: rowAcc, rules: rules });
      /* El movimiento de la sección del préstamo o la tarjeta es el reflejo del
         traspaso que ya está en la cuenta que pagó: contarlo sería pagar dos veces. */
      if (row.mirror) { cl.internal = true; cl.reason = 'Interno: el pago ya está en la cuenta que lo hizo'; }
      var k = dupKey(row.date, row.amount, cl.merchantKey);
      var dupExisting = !!seen[k];
      var dupBatch = !!inBatch[k];
      inBatch[k] = true;
      return {
        idx: i,
        date: row.date,
        description: row.description,
        merchant: cl.merchant,
        merchantKey: cl.merchantKey,
        amount: r2(row.amount),
        sign: row.sign,
        subId: cl.subId,
        account: cl.account,
        section: row.section || null,
        type: cl.type,
        /* Un monto que hubo que rescatar del nombre nunca entra como seguro:
           aunque la categoría esté clarísima, el número hay que mirarlo. */
        confidence: row.avisoMonto ? Math.min(cl.confidence, 0.35) : cl.confidence,
        reason: row.avisoMonto ? row.avisoMonto : cl.reason,
        avisoMonto: row.avisoMonto || null,
        montoDescartado: row.montoDescartado != null ? r2(row.montoDescartado) : null,
        internal: cl.internal,
        refund: cl.refund,
        duplicate: dupExisting || dupBatch,
        dupReason: dupExisting ? 'ya está capturado' : dupBatch ? 'repetido dentro de este archivo' : '',
        /* Entra marcado lo que no es interno ni duplicado Y se entendió bien.
           Lo dudoso empieza desmarcado: es mejor que falte a que mienta. */
        include: !cl.internal && !dupExisting && !dupBatch && !!cl.subId && cl.confidence >= 0.4
      };
    });

    var stats = {
      total: items.length,
      auto: items.filter(function (x) { return x.include && x.confidence >= 0.6 && x.subId; }).length,
      review: items.filter(function (x) { return x.include && (!x.subId || x.confidence < 0.6); }).length,
      internal: items.filter(function (x) { return x.internal; }).length,
      duplicate: items.filter(function (x) { return x.duplicate; }).length,
      months: {},
      fileAccount: fileAccount,
      debtGuess: ctx.debtGuess || null,
      newBalance: parsed.meta ? parsed.meta.newBalance : null,
      snapshots: (parsed.meta && parsed.meta.snapshots) || [],
      sections: (parsed.meta && parsed.meta.sections) || null,
      skipped: parsed.skipped || 0,
      source: parsed.source
    };
    items.forEach(function (x) {
      var mk = E.monthKey(x.date);
      stats.months[mk] = (stats.months[mk] || 0) + 1;
    });
    return { items: items, stats: stats };
  }
  function dupKey(date, amount, merchantKey) {
    return date + '|' + r2(amount).toFixed(2) + '|' + (merchantKey || '');
  }

  /* Aplica el lote ya revisado. Devuelve cuántos entraron y qué aprendió. */
  function commit(state, batch, opts) {
    opts = opts || {};
    var added = 0, learnedKeys = {};
    batch.items.forEach(function (x) {
      if (!x.include || !x.subId) return;
      var it = CFG.itemsById[x.subId];
      if (!it) return;
      state.transactions.push({
        id: 'T' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
        date: x.date,
        subId: x.subId,
        amount: r2(x.amount),
        merchant: x.merchant,
        account: CFG.accountById[x.account] ? x.account : 'macu_checking',
        note: x.refund ? 'Devolución del comercio' : (opts.note || 'Importado'),
        type: it.catId === '1' ? 'income' : it.catId === '10' ? 'debt' : it.catId === '11' ? 'saving' : 'expense',
        needsReview: false,
        imported: true,
        createdAt: new Date().toISOString()
      });
      added++;
      /* Aprende solo de lo que tú tocaste: así no fosiliza sus propios errores. */
      if (x.corrected && x.merchantKey) { C.learn(state, x.merchantKey, x.subId); learnedKeys[x.merchantKey] = 1; }
    });
    return { added: added, learned: Object.keys(learnedKeys).length };
  }

  var API = {
    parseCSV: parseCSV, parseStatementText: parseStatementText,
    detectAccount: detectAccount, detectDebt: detectDebt, readMeta: readMeta, headerText: headerText,
    buildBatch: buildBatch, commit: commit, normDate: normDate, num: num, parseMACU: parseMACU
  };
  root.FinImport = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof globalThis !== 'undefined' ? globalThis : this);
