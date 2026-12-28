/* ============================================================================
   classify.js — Entiende una línea de estado de cuenta.

   El problema que resuelve: un estado de cuenta solo trae fecha, descripción
   y monto. Esta capa decide, por cada línea:
     · en qué sub-categoría cae                (3.1 Sam's, 5.1 Gasolina, …)
     · de qué cuenta salió                     (débito, Visa, Apple Card)
     · qué tipo de movimiento es               (gasto, ingreso, pago a deuda)
     · si es un movimiento INTERNO que NO debe contarse dos veces
       (el pago de la Visa aparece en el estado de cheques Y en el de la Visa)

   Y aprende: cuando corriges una clasificación, el comercio queda guardado y
   la próxima vez entra solo.
   ============================================================================ */
(function (root) {
  'use strict';
  var CFG = root.FinConfig || (typeof require !== 'undefined' ? require('./config.js') : null);

  /* --------------------------------------------------------------------------
     Normalización del comercio.
     "SAMS CLUB #4721 WEST JORDAN UT 12/05"  ->  "sams club"
     Sirve para aprender reglas y para detectar duplicados.
     -------------------------------------------------------------------------- */
  var NOISE = [
    /\b(pos|ach|dbt|dda|crd|pur|purchase|payment|debit card|visa|mastercard)\b/g,
    /\b\d{2}\/\d{2}(\/\d{2,4})?\b/g,          // fechas pegadas
    /#\s*\d+/g,                                 // número de tienda
    /\bx{2,}\d+\b/gi,                           // xxxx1234
    /\b\d{6,}\b/g,                              // referencias largas
    /\b(ut|id|nv|az|ca|wy|co)\b\s*$/g,          // estado al final
    /\b(salt lake|slc|west jordan|taylorsville|kearns|sandy|murray|midvale|draper|lehi|provo|orem|south jordan|west valley|riverton|herriman)\b/g,
    /\s+/g
  ];
  /* ------------------------------------------------------------------
     NOMBRE CANÓNICO DEL COMERCIO
     El banco escribe el mismo sitio de cinco maneras: "SAMS CLUB",
     "SAM'S CLUB #4721 WEST JORDAN UT", "Sam's Club", "SAMS FUEL 4721".
     Agrupados por el texto crudo salen como cinco comercios distintos y
     no se puede ver cuánto se gasta de verdad en cada uno. Esto los
     reduce a un nombre, y lo que la tabla no acierte se corrige a mano
     con los alias del usuario.
     ------------------------------------------------------------------ */
  var CANON = [
    [/\bsam'?s?\b/,                              "Sam's Club"],
    [/\bwal\s?mart\b|\bwm\s*super|\bwalmart\.com\b/, 'Walmart'],
    [/\bsmith'?s?\b|\bsmiths\s*food\b/,         "Smith's"],
    [/\bharmons?\b/,                             'Harmons'],
    [/\bmacey'?s?\b/,                            "Macey's"],
    [/\bdollar\s*tree\b/,                        'Dollar Tree'],
    [/\bdollar\s*general\b/,                     'Dollar General'],
    [/\bcostco\b/,                               'Costco'],
    [/\bwinco\b/,                                'WinCo'],
    [/\brancho\s*mark/,                          'Rancho Markets'],
    [/\bh\s*mart\b/,                             'H Mart'],
    [/\bamazon\b|\bamzn\b/,                      'Amazon'],
    [/\bmcdonald/,                                "McDonald's"],
    [/\bsubway\b/,                               'Subway'],
    [/\blittle\s*caesar/,                         'Little Caesars'],
    [/\bdomino'?s?\b/,                           "Domino's"],
    [/\btaco\s*bell\b/,                          'Taco Bell'],
    [/\bwendy'?s?\b/,                            "Wendy's"],
    [/\bburger\s*king\b/,                        'Burger King'],
    [/\bchick[\s-]?fil[\s-]?a\b/,                 'Chick-fil-A'],
    [/\bdoordash\b|\bdoor\s*dash\b/,             'DoorDash'],
    [/\buber\s*eats\b/,                          'Uber Eats'],
    [/\buber\b/,                                 'Uber'],
    [/\bmaverik\b/,                              'Maverik'],
    [/\bchevron\b/,                              'Chevron'],
    [/\bsinclair\b/,                             'Sinclair'],
    [/\bholiday\s*oil\b/,                        'Holiday Oil'],
    [/\bo'?reilly\b/,                            "O'Reilly"],
    [/\bautozone\b/,                             'AutoZone'],
    [/\bles\s*schwab\b/,                         'Les Schwab'],
    [/\brocky\s*mountain\s*power\b|\brmp\b/,     'Rocky Mountain Power'],
    [/\bdominion\b|\bquestar\b|\benbridge\b/,    'Enbridge Gas'],
    [/\bcomcast\b|\bxfinity\b/,                  'Xfinity'],
    [/\ballstate\b/,                             'Allstate'],
    [/\bsummerwood\b/,                           'Summerwood Apartments'],
    [/\bchurch\s*of\s*jesus\b|\blds\b/,          'La Iglesia'],
    [/\bcredit\s*first\b|\bcfna\b/,              'Credit First (CFNA)'],
    [/\bmountain\s*america\b|\bmacu\b/,          'Mountain America'],
    [/\bapple\.com\b|\bapple\s*card\b/,          'Apple'],
    [/\bnetflix\b/,                              'Netflix'],
    [/\bspotify\b/,                              'Spotify'],
    [/\bwalgreens\b/,                            'Walgreens'],
    [/\bcvs\b/,                                  'CVS'],
    [/\btarget\b/,                               'Target'],
    [/\bhome\s*depot\b/,                         'Home Depot'],
    [/\blowe'?s\b/,                              "Lowe's"],
    [/\bventa\s*de\s*gas|\bsam'?s?\s*fuel\b/,    "Sam's Club"]
  ];

  /* Primera letra en mayúscula, el resto como estaba. Las siglas cortas sin
     vocales (dmv, cfna) se quedan en mayúsculas, que es como se leen. */
  function titulo(s) {
    return String(s || '').split(' ').map(function (w) {
      if (!w) return w;
      if (w.length <= 4 && !/[aeiouáéíóú]/.test(w)) return w.toUpperCase();
      return w.charAt(0).toUpperCase() + w.slice(1);
    }).join(' ');
  }

  /* El nombre con el que se agrupa y se enseña. Los alias del usuario mandan
     sobre la tabla: si él dice que dos nombres son el mismo sitio, lo son. */
  function canonMerchant(desc, alias) {
    var n = normMerchant(desc);
    if (!n) return '(sin nombre)';
    if (alias && alias[n]) return alias[n];
    for (var i = 0; i < CANON.length; i++) {
      if (CANON[i][0].test(n)) return CANON[i][1];
    }
    return titulo(n);
  }

  function normMerchant(desc) {
    var s = String(desc || '').toLowerCase()
      .replace(/[^a-z0-9#\/\s'&.-]/g, ' ');
    NOISE.forEach(function (re) { s = s.replace(re, re.source === '\\s+' ? ' ' : ' '); });
    s = s.replace(/\s+/g, ' ').trim();
    /* Se queda con las primeras 4 palabras útiles: el nombre del comercio. */
    return s.split(' ').filter(function (w) { return w.length > 1; }).slice(0, 4).join(' ');
  }

  /* Nombre bonito para mostrar: la descripción original, limpia de ruido. */
  function prettyMerchant(desc) {
    var s = String(desc || '').replace(/\s+/g, ' ').trim();
    s = s.replace(/\s+\d{2}\/\d{2}(\/\d{2,4})?$/, '');
    s = s.replace(/\s{2,}/g, ' ');
    if (s.length > 60) s = s.slice(0, 60).trim() + '…';
    return s || '(sin descripción)';
  }

  /* --------------------------------------------------------------------------
     REGLAS. Orden importa: la primera que coincide gana.
     score: 1.0 = inequívoca · 0.6 = probable · 0.35 = corazonada
     -------------------------------------------------------------------------- */
  function R(re, subId, score, note) { return { re: re, subId: subId, score: score == null ? 1 : score, note: note || '' }; }

  /* Movimientos internos entre cuentas propias: nunca son gasto ni ingreso. */
  /* "S50 TO S20", "Transfer To S20", "Transfer From S50": todas son dinero
     tuyo cambiando de cajón. Los préstamos (L01, L02) no entran aquí porque
     antes gana la regla de pago a deuda. */
  var ENTRE_MIAS = /\btransfer\s+(?:[SV]?\d+\s+)?(?:to|from)\s+[SV]?\d+\b/i;

  var INTERNAL = [
    { re: /\b(payment\s*[-–]?\s*thank\s*you|thank\s*you\s*for\s*your\s*payment|pymt\s*thank)\b/i, what: 'pago recibido en la tarjeta' },
    { re: /\b(online\s*banking\s*transfer|a2a\s*transfer|internal\s*transfer|transfer\s*(to|from)\s*(share|savings|checking|account)|xfer)\b/i, what: 'traspaso entre cuentas propias' },
    { re: /\b(autopay|auto\s*pay)\b.*\b(card|visa)\b/i, what: 'pago automático de tarjeta' },
    /* MACU mueve el dinero entre tus propias cuentas todo el tiempo:
       "Transfer S50 TO S20" es tu sueldo pasando de cheques a Money Market.
       Contarlo sería inventar un gasto y un ingreso que nunca existieron. */
    { re: /\btransfer\s+[SVL]?\d+\s+(to|from)\s+[SVL]?\d+\b/i, what: 'traspaso entre tus cuentas MACU' },
    /* MACU escribe el mismo traspaso de varias formas según la cuenta y el
       canal. Todas significan lo mismo: el dinero no entró ni salió de la
       casa, solo cambió de cajón. Contarlas infla el ingreso Y el gasto.
       Ojo: "Home Banking Transfer To Loan 02" NO cae aquí, porque antes gana
       la regla de pago a deuda, que sí es dinero que sale de verdad. */
    { re: /\bhome\s*banking\s*transfer\b/i,                      what: 'traspaso de banca en línea entre tus cuentas' },
    { re: /\boverdraft\s*(protection\s*)?transfer\b/i,           what: 'traspaso por sobregiro entre tus cuentas' },
    { re: /\btransfer\s*(to|from)\s*(money\s*market|mm\b|share|savings|checking|s\d+)/i, what: 'traspaso entre tus cuentas' },
    { re: /\b(deposit|withdrawal)\s+transfer\b/i,                 what: 'traspaso entre tus cuentas' }
  ];

  var RULES = [
    /* ---- 1 INGRESOS ---- */
    R(/\b(ox\s*glass|oxglass)s?\b/i, '1.1'),
    R(/\b(merit\s*medic\w*)\b/i, '1.1'),
    R(/\b(doordash|uber\s*(usa|eats|bv|trip)|lyft\s*driver|instacart|grubhub)\b/i, '1.5', 1, 'ingreso de apps'),
    R(/\bdeposit\s+by\s+check\b/i, '1.7', 0.6, 'cheque depositado — falta saber de qué fue'),
    R(/\b(payroll|direct\s*dep|dir\s*dep|salary|nomina|nómina)\b/i, '1.1', 0.75),
    R(/\b(irs\s*treas|irs\s*tax\s*ref|us\s*treasury|tax\s*ref.*irs)s?\b/i, '1.2'),
    R(/\b(state\s*of\s*utah|utah\s*state\s*tax|tax\s*commission|utah\s*tax\s*ref|utahtaxrfd)s?\b/i, '1.3'),
    R(/\b(zelle|venmo|cash\s*app)\b.*\b(from|recv|received|deposit)\b/i, '1.4', 0.8),
    R(/\b(zelle|venmo|cash\s*app)\b/i, '1.4', 0.5, 'Zelle/Venmo: si fue dinero que TÚ mandaste, dime en qué'),
    R(/\b(karl\s*godito|godito)\b/i, '1.4', 0.9),

    /* ---- 10 PAGOS A DEUDA (se detectan antes que los gastos) ---- */
    R(/\b(apple\s*card|goldman\s*sachs|gs\s*bank)s?\b/i, '10.4'),
    R(/\b(loan)\b.*\b(02|signature|personal)\b|\bsignature\s*loan\b/i, '10.2'),
    R(/\b(auto\s*loan|car\s*loan|hyundai|loan.*\b40\b)s?\b/i, '10.3'),
    R(/\b(visa|credit\s*card)\b.*\b(payment|pmt|pay)\b|\bpayment\b.*\bvisa\b/i, '10.1'),
    R(/\bloan\s*(payment|pmt)\b/i, '10.2', 0.5, 'préstamo sin identificar'),

    /* ---- 11 AHORRO ---- */
    R(/\b(money\s*market|savings|ahorro)\b/i, '11.1', 0.6),

    /* ---- 2 VIVIENDA Y SERVICIOS ---- */
    R(/\b(summerwood)s?\b/i, '2.1'),
    R(/\b(rockymtn|rocky\s*mtn|pacificorp|power\s*bill)\b/i, '2.2', 1, 'recibo de luz'),
    R(/\b(sun\s*coast|suncoast|unique\s*insurance|sun\s*coast\/unique)\b/i, '2.6', 1, 'seguro de auto anterior'),
    R(/\b(bear\s*river\s*mut\w*|bear\s*river)\b/i, '2.6', 1, 'seguro de auto anterior'),
    R(/\b(progressive|geico|state\s*farm|farmers\s*ins|usaa|liberty\s*mutual|safeco|the\s*general)\b/i, '2.6', 0.9, 'seguro de auto'),
    /* Allstate cubre el auto Y el apartamento, y muchas veces en un solo cargo:
       se manda al auto con confianza baja para que tú lo partas si toca. */
    R(/\b(allstate)\b/i, '2.6', 0.5, 'Allstate: ¿auto, apartamento o los dos en un cargo?'),
    R(/\b(renters?\s*ins\w*|lemonade|assurant|seguro\s*de\s*inquilino)\b/i, '2.8', 0.9, 'seguro del apartamento'),
    R(/\b(apartment|apts|rent|renta|leasing|property\s*mgmt)\b/i, '2.1', 0.55),
    R(/\b(rocky\s*mountain\s*power|rmp\s*utah|pacificorp)s?\b/i, '2.2'),
    R(/\b(enbridge|questar|dominion\s*energy|gas\s*company)s?\b/i, '2.3'),
    R(/\b(xfinity\s*mobile|comcast\s*mobile)s?\b/i, '2.5'),
    R(/\b(comcast|xfinity|centurylink|google\s*fiber)s?\b/i, '2.4'),
    R(/\b(t[-\s]?mobile|verizon|at&?t|visible|mint\s*mobile|boost|cricket|metro\s*pcs)s?\b/i, '2.5'),
    R(/\b(allstate|geico|progressive|state\s*farm|insurance|seguro)s?\b/i, '2.6'),

    /* ---- 5 AUTO (antes que súper: Maverik y Costco venden gasolina) ---- */
    R(/\b(maverik|chevron|sinclair|conoco|phillips\s*66|exxon|mobil|shell\s*oil|texaco|holiday\s*oil|7[-\s]?eleven\s*fuel|fuel|gas\s*station|pilot\s*travel|loves\s*travel)s?\b/i, '5.1'),
    R(/\b(jiffy\s*lube|valvoline|oil\s*change|grease\s*monkey)s?\b/i, '5.2'),
    R(/\b(o'?reilly|autozone|napa\s*auto|advance\s*auto|discount\s*tire|les\s*schwab|big\s*o\s*tires|tire|brake|muffler|transmission|collision|body\s*shop|mechanic|taller)s?\b/i, '5.3'),
    R(/\b(dmv|division\s*of\s*motor|motor\s*vehicle|dept\s*of\s*licensing|registration\s*fee|vehicle\s*reg|safety\s*inspection|emissions)s?\b/i, '5.4'),
    R(/\b(parking|airport\s*park|toll|car\s*wash|lavado)s?\b/i, '5.5'),

    /* ---- 3 SUPERMERCADO ---- */
    R(/\b(winco\s*foods?|wm\s*supercenter)\b/i, '3.2'),
    /* En Sam's cargan gasolina, hacen la despensa y pagan la membresía anual:
       el mismo nombre, tres categorías. Lo que se puede distinguir se distingue;
       lo demás se manda a despensa con confianza baja para que lo revises. */
    R(/\b(sam'?s|sams|costco)\b[^\n]*\b(fuel|gas|gasoline|pump)\b/i, '5.1', 1, 'gasolina en Sam\'s'),
    R(/\b(sam'?s|sams|costco)\b[^\n]*\b(renewal|membership|member\s*fee|annual\s*fee)\b/i, '7.4', 1, 'membresía anual'),
    R(/\b(sam'?s\s*club|sams\s*club|costco\s*whse|costco\s*wholesale)s?\b/i, '3.1', 0.55, "Sam's: ¿despensa o gasolina? Confírmalo"),
    R(/\b(wal[-\s]?mart|walmart|smith'?s\s*food|smiths|harmons|kroger|associated\s*food|macey'?s|lin'?s\s*market|winco|target\s*grocery)s?\b/i, '3.2'),
    R(/\b(rancho\s*markets?|h\s*mart|hmart|el\s*rancho|la\s*michoacana|carniceria|supermercado|mercado)s?\b/i, '3.3'),
    R(/\b(dollar\s*tree|dollar\s*general|family\s*dollar|7[-\s]?eleven|circle\s*k|convenience)s?\b/i, '3.4'),

    /* ---- 4 SALIDAS A COMER ---- */
    R(/\b(mcdonald'?s?|burger\s*king|wendy'?s|kfc|taco\s*bell|subway|little\s*caesar|arby'?s|jack\s*in\s*the\s*box|carl'?s\s*jr|chick[-\s]?fil[-\s]?a|in[-\s]?n[-\s]?out|panda\s*express|del\s*taco|sonic\s*drive|five\s*guys|wingstop|popeyes|apollo\s*burger|rancheritos|cafe\s*rio|costa\s*vida|crown\s*burger)s?\b/i, '4.1'),
    /* Los POS modernos anteponen su marca: TST* es Toast, SQ * es Square. */
    R(/(\btst\s*\*|\bsq\s*\*|\btoast\s*tab\b|\bbeto'?s\b|\bbetos\b)/i, '4.2', 0.8, 'restaurante'),
    R(/\b(buffet|carnival|steakhouse|restaurant|grill|cantina|taqueria|mariscos|sushi|thai|china\s*garden|olive\s*garden|applebee|chili'?s|ihop|denny'?s|village\s*inn|texas\s*roadhouse|red\s*lobster)s?\b/i, '4.2'),
    R(/\b(domino|pizza\s*hut|papa\s*john|pizza|doordash|uber\s*eats|ubereats|grubhub|postmates|instacart)s?\b/i, '4.3'),
    R(/\b(starbucks|dutch\s*bros|dunkin|panaderia|panadería|bakery|coffee|swig|sodalicious|baskin|cold\s*stone|alicia)s?\b/i, '4.4'),

    /* ---- 6 SALUD ---- */
    R(/\b(western\s*gyn|copperview|intermountain|mychart|univ.*medical|university\s*of\s*utah\s*health|clinic|medical\s*billing|hospital|urgent\s*care|physician|md\b|health\s*care)s?\b/i, '6.1'),
    R(/\b(walgreens|cvs|rite\s*aid|pharmacy|farmacia|good\s*rx|goodrx)s?\b/i, '6.2'),
    R(/\b(dental|dentist|orthodont|vision\s*center|optical|eye\s*care|lenscrafters|warby)s?\b/i, '6.3'),

    /* ---- 7 SUSCRIPCIONES ---- */
    R(/\b(anthropic|claude\.ai|openai|chatgpt|google\s*one|google\s*storage|google\s*\*?\s*one|cloudflare|github|adobe|microsoft\s*365|dropbox|notion|canva)s?\b/i, '7.1'),
    R(/\b(netflix|spotify|disney\s*plus|disney\+|hulu|hbo|max\.com|youtube\s*premium|paramount|peacock|apple\.com\/bill|apple\s*music|audible)s?\b/i, '7.2'),

    /* ---- 12 UNIVERSIDAD ----
       La colegiatura y la librería salen del mismo comercio (BYUI UNIVSTORE),
       así que el monto decide: una materia cuesta cientos, un libro decenas. */
    R(/\b(tuition|colegiatura|registration\s*fee|matricula|matrícula)s?\b/i, '12.1', 1, 'colegiatura del semestre'),
    R(/\b(lab\s*fee|course\s*fee|student\s*fee|transcript)s?\b/i, '12.3'),
    R(/\b(univstore|university\s*store|bookstore|byui|byu-i|byu\s*idaho|campus\s*store)s?\b/i, '12.2', 0.75,
      'universidad: ¿colegiatura, libros o cuotas? Mira el monto'),

    /* ---- 13 DIEZMOS Y OFRENDAS ----
       En el estado de cuenta casi siempre aparece como la iglesia, no como
       "diezmo". La ofrenda de ayuno suele ir en el mismo cargo: si el monto es
       redondo y chico, probablemente sea ofrenda, por eso no va a ciegas. */
    R(/\b(tithing|diezmo)s?\b/i, '13.1', 1, 'diezmo'),
    R(/\b(church\s*of\s*jesus\s*christ|lds\s*church|ldsphilanthropies|deseret\s*(donation|trust))\b/i, '13.1', 0.8,
      '¿diezmo u ofrenda? Revisa el monto'),
    R(/\b(fast\s*offering|ofrenda\s*de\s*ayuno)s?\b/i, '13.2', 1, 'ofrenda de ayuno'),
    R(/\b(donation|donacion|donación|caridad|charity|united\s*way|red\s*cross)s?\b/i, '13.3', 0.7,
      'donación: confirma a quién'),

    /* ---- 2.9 ARREGLOS DEL HOGAR ----
       Reparar la lavadora un lunes no es un gasto fijo del hogar: aparece sin
       avisar, por eso sale del fondo y no del mes. */
    R(/\b(appliance\s*repair|repair\s*service|plumb(er|ing)|handyman|hvac|furnace\s*repair|water\s*heater|pest\s*control)\b/i, '2.9', 0.85,
      'arreglo del hogar: sale del fondo'),

    /* ---- 8 HOGAR, ROPA Y PERSONAL ---- */
    R(/\b(credit\s*first|cfna)\b/i, '10.6', 1, 'pago a Credit First'),
    R(/\bhome\s*banking\s*transfer\s*to\s*loan\s*0?2\b/i, '10.2'),
    /* Resuelto con la pantalla de MACU del 19-dic-2026: el L0001 de TU
       membresía (6179) es la Visa. El otro Signature Loan va bajo la membresía
       conjunta 6041, así que nunca puede salir como "L01" en tus estados. */
    R(/\bhome\s*banking\s*transfer\s*to\s*loan\s*0?1\b/i, '10.1', 1, 'pago a la Visa (L0001 de la 6179)'),
    R(/\btransfer\s+S\d+\s+TO\s+L0?1\b/i, '10.1', 1, 'pago a la Visa (L0001 de la 6179)'),
    R(/\btransfer\s+S\d+\s+TO\s+L0?2\b/i, '10.2'),
    R(/\btransfer\s+S\d+\s+TO\s+L(0?4|40)\b/i, '10.3'),
    R(/\b(withdrawal\s+at\s+atm|atm\s*withdrawal|cash\s*withdrawal)\b/i, '9.5', 0.7, 'retiro de efectivo — falta decir en qué se fue'),
    R(/\b(deposit\s+at\s+atm|cash\s*deposit)\b/i, '1.8', 0.8, 'efectivo depositado'),
    R(/\b(new\s*loan|loan\s*advance|loan\s*disbursement|loan\s*proceeds)\b/i, '1.9', 0.9, 'el banco te prestó: es deuda, no ingreso'),
    R(/\b(amazon|amzn|amazon\s*mktp|amazon\s*prime)s?\b/i, '8.4'),
    R(/\b(home\s*depot|lowe'?s|ikea|bed\s*bath|wayfair|ace\s*hardware|harbor\s*freight)s?\b/i, '8.1'),
    R(/\b(ross\s*stores|ross\s*dress|tj\s*maxx|marshalls|old\s*navy|shein|temu|nike|adidas|foot\s*locker|burlington|dd'?s\s*discount)s?\b/i, '8.2'),
    R(/\b(babies\s*r\s*us|buy\s*buy\s*baby|carter'?s|pañal|panal|diaper|kid'?s|children'?s\s*place)s?\b/i, '8.3'),
    R(/\b(target)\b/i, '8.1', 0.5, 'Target vende de todo: revisa'),

    /* ---- 9 IMPREVISTOS Y FUGAS ---- */
    R(/\b(nsf\s*fee|overdraft|late\s*fee|returned\s*item|finance\s*charge|interest\s*charge|annual\s*fee|cargo\s*por\s*intereses|service\s*charge)s?\b/i, '9.2'),
    R(/\b(turo|bluegreen|american\s*airlines|delta\s*air|frontier\s*air|southwest\s*air|united\s*air|expedia|booking\.com|airbnb|hotel|marriott|hilton|resort|vacation)s?\b/i, '9.3'),
    R(/\b(fuxion|herbalife|it\s*works|young\s*living|doterra|arbonne)s?\b/i, '9.4')
  ];

  /* --------------------------------------------------------------------------
     CLASIFICAR
     row: { description, amount, sign:'debit'|'credit', date }
     ctx: { fileAccount, rules (aprendidas) }
     -------------------------------------------------------------------------- */
  function classify(row, ctx) {
    ctx = ctx || {};
    var desc = String(row.description || '');
    var key = normMerchant(desc);
    var isCredit = row.sign === 'credit';
    var fileAcc = ctx.fileAccount || 'macu_checking';
    var accMeta = CFG.accountById[fileAcc] || {};
    var isCardFile = !!accMeta.affectsDebt;

    /* 1. Regla aprendida: lo que tú corregiste manda sobre todo lo demás. */
    var learned = (ctx.rules || {})[key];
    if (learned && CFG.itemsById[learned]) {
      return done(learned, 1, 'regla tuya para "' + key + '"', false);
    }

    /* 2. Movimiento interno. En el estado de la TARJETA, un abono es el pago
          que ya registraste desde la cuenta de cheques: contarlo otra vez
          inflaría tus ingresos y borraría el pago. */
    for (var i = 0; i < INTERNAL.length; i++) {
      if (INTERNAL[i].re.test(desc)) {
        if (isCardFile && isCredit) return done(null, 1, 'Interno: ' + INTERNAL[i].what, true);
        if (!isCardFile) {
          /* Un traspaso a una deuda sí es un pago. */
          var hit = firstMatch(desc);
          if (hit && /^10\./.test(hit.subId)) return done(hit.subId, hit.score, hit.note || 'traspaso identificado', false);
          /* Entre dos cuentas tuyas que la app ya lleva (cheques, ahorro, Money
             Market) el dinero no entra ni sale: aparece en las dos secciones del
             mismo estado, así que contarlo lo duplicaría. Lo que ahorraste se ve
             en el saldo de la cuenta, no como movimiento. */
          /* Entre dos cuentas que la app ya lleva, da igual la dirección y da
             igual cómo lo escriba el banco: es interno en los dos sentidos.
             Si saliera como "ahorro", el dinero aparecería guardado dos veces. */
          if (ENTRE_MIAS.test(desc)) {
            return done(null, 1, 'Interno: ' + INTERNAL[i].what, true);
          }
          if (hit && /^11\./.test(hit.subId)) return done(hit.subId, hit.score, 'traspaso identificado', false);
          return done(isCredit ? null : '11.1', 0.5, 'traspaso entre cuentas propias', isCredit);
        }
      }
    }

    /* 3. Un abono en la tarjeta que no es pago: devolución de un comercio. */
    if (isCardFile && isCredit) {
      var ref = firstMatch(desc);
      /* Si el abono case con una regla de PAGO a deuda, es el pago de esta
         misma tarjeta visto desde su estado: ya lo registraste en la cuenta de
         donde salió el dinero. Contarlo aquí sería pagar dos veces. */
      if (ref && /^10\./.test(ref.subId)) {
        return done(null, 1, 'Interno: el pago de esta tarjeta ya está en la cuenta que lo hizo', true);
      }
      if (ref && ref.subId.indexOf('1.') === 0) {
        return done(ref.subId, 0.6, 'depósito identificado', false);   /* un ingreso no es devolución */
      }
      return done(ref ? ref.subId : null, ref ? 0.7 : 0.3,
                  'devolución o crédito del comercio — réstalo del gasto', false, true);
    }

    /* 4. Reglas por comercio. */
    var m = firstMatch(desc, isCredit);
    if (m) return done(m.subId, m.score, m.note || 'comercio reconocido', false);

    /* 5. Sin regla. Un depósito que no se reconoce NO es "ingreso extra":
          llamarlo así infla tu ingreso. Queda en 1.7 hasta que lo averigües. */
    if (isCredit) return done('1.7', 0.3, 'depósito sin identificar — dale categoría cuando sepas', false);
    if (/\b(zelle|venmo|cash\s*app|paypal)\b/i.test(desc)) {
      return done(null, 0, 'mandaste dinero por app: di en qué se fue', false);
    }
    return done(null, 0, 'no reconocido — clasifícalo tú', false);

    /* Busca la primera regla que case Y que tenga sentido con el signo:
       "DoorDash" es ingreso si entra dinero y comida a domicilio si sale. */
    function firstMatch(d, wantIncome) {
      var libre = null;
      for (var j = 0; j < RULES.length; j++) {
        if (!RULES[j].re.test(d)) continue;
        var esIngreso = RULES[j].subId.indexOf('1.') === 0;
        var neutra = /^(10|11)\./.test(RULES[j].subId);
        if (neutra) return RULES[j];
        if (wantIncome === undefined) return RULES[j];
        if (esIngreso === wantIncome) return RULES[j];
        if (!libre) libre = RULES[j];
      }
      return wantIncome === undefined ? libre : null;
    }
    function done(subId, score, reason, internal, isRefund) {
      var it = subId ? CFG.itemsById[subId] : null;
      return {
        subId: subId, confidence: score, reason: reason,
        internal: !!internal, refund: !!isRefund,
        merchantKey: key,
        merchant: prettyMerchant(desc),
        account: accountFor(subId, fileAcc),
        type: it ? (it.catId === '1' ? 'income' : it.catId === '10' ? 'debt' : it.catId === '11' ? 'saving' : 'expense')
                 : (isCredit ? 'income' : 'expense')
      };
    }
  }

  /* Un pago a deuda SIEMPRE sale de una cuenta de dinero, nunca de la tarjeta
     que se está pagando: si no, el saldo subiría en vez de bajar. */
  function accountFor(subId, fileAcc) {
    if (subId && subId.indexOf('10.') === 0) {
      var acc = CFG.accountById[fileAcc];
      if (acc && acc.affectsDebt) return 'macu_checking';
    }
    return fileAcc;
  }

  /* --------------------------------------------------------------------------
     APRENDIZAJE
     -------------------------------------------------------------------------- */
  function learn(state, merchantKey, subId) {
    if (!merchantKey || !CFG.itemsById[subId]) return state;
    state.merchantRules = state.merchantRules || {};
    state.merchantRules[merchantKey] = subId;
    return state;
  }
  function forget(state, merchantKey) {
    if (state.merchantRules) delete state.merchantRules[merchantKey];
    return state;
  }
  /* Aprende de lo que ya tienes capturado a mano: si siempre pones Maverik en
     5.1, la próxima importación lo sabe sin que configures nada. */
  function learnFromHistory(state) {
    var tally = {};
    (state.transactions || []).forEach(function (t) {
      if (!t.merchant || t.needsReview) return;
      var k = normMerchant(t.merchant);
      if (!k) return;
      tally[k] = tally[k] || {};
      tally[k][t.subId] = (tally[k][t.subId] || 0) + 1;
    });
    var out = {};
    Object.keys(tally).forEach(function (k) {
      var best = null, total = 0;
      Object.keys(tally[k]).forEach(function (s) {
        total += tally[k][s];
        if (!best || tally[k][s] > tally[k][best]) best = s;
      });
      /* Solo si es consistente: 2 veces o más y al menos 80% del total. */
      if (tally[k][best] >= 2 && tally[k][best] / total >= 0.8) out[k] = best;
    });
    return out;
  }

  var API = {
    canonMerchant: canonMerchant,
    normMerchant: normMerchant, prettyMerchant: prettyMerchant,
    classify: classify, learn: learn, forget: forget, learnFromHistory: learnFromHistory,
    RULES: RULES, INTERNAL: INTERNAL
  };
  root.FinClassify = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof globalThis !== 'undefined' ? globalThis : this);
