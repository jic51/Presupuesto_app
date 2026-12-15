/* ============================================================================
   config.js — Catálogo, cuentas, deudas y fondos.
   Todo lo que aquí se define es EDITABLE desde la app (pestaña Plan).
   Los valores iniciales salen del análisis de 23 estados de cuenta MACU
   (Dic 2024 – Nov 2026). Donde el dato real no se conoce, se marca
   needsInput:true en lugar de inventar un número.
   ============================================================================ */
(function (root) {
  'use strict';

  /* Mes de arranque del plan y horizonte. */
  var PLAN = {
    startMonth: '2026-12',
    months: 37,                    // Dic 2026 … Dic 2029
    // Ingreso: NO es estable. Se proyecta con el promedio de los últimos
    // cheques registrados. Este valor solo se usa hasta que haya historial.
    checkSeed: 700.60,             // promedio real 2026: $33,395.36 / 11 meses / 4.333
    checkSeedNote: 'Promedio real 2026 (11 meses): $3,035.94/mes = $700.60 por cheque semanal.'
  };

  /* --------------------------------------------------------------------------
     CUENTAS Y MÉTODOS DE PAGO
     affectsDebt: id de la deuda cuyo saldo SUBE al pagar con este medio.
     Es la corrección central: comprar con tarjeta es endeudarse, no gastar.
     -------------------------------------------------------------------------- */
  var ACCOUNTS = [
    { id: 'macu_checking', name: 'Débito MACU · Checking ID 50', short: 'Débito MACU', affectsDebt: null },
    { id: 'macu_visa',     name: 'Visa Platinum MACU',              short: 'Visa MACU',   affectsDebt: 'visa_macu' },
    { id: 'apple_card',    name: 'Apple Card · GS Bank',         short: 'Apple Card',  affectsDebt: 'apple_card' },
    { id: 'cash',          name: 'Efectivo',                      short: 'Efectivo',    affectsDebt: null },
    { id: 'zelle',         name: 'Zelle / Venmo',                 short: 'Zelle',       affectsDebt: null },
    { id: 'macu_savings', name: 'Primary Savings MACU · ID 01', short: 'Ahorro MACU', affectsDebt: null },
    { id: 'macu_mm',       name: 'Money Market MACU · ID 20',     short: 'Money Market',affectsDebt: null }
  ];

  /* --------------------------------------------------------------------------
     DEUDAS — saldos al 30 de noviembre de 2026.
     priority: orden avalancha (menor número = se ataca primero).
     balance null + needsInput = la app pide el dato y no lo inventa.
     -------------------------------------------------------------------------- */
  var DEBTS = [
    { id: 'loan_02',   name: 'Signature Loan MACU · ID 02', short: 'Signature Loan', kind: 'loan',
      apr: 13.49, minPayment: 340.82, balance: 4348.41, priority: 1, payCatId: '10.2' },
    { id: 'visa_macu', name: 'Rewards Visa Platinum MACU · ID 01', short: 'Visa Platinum', kind: 'card',
      apr: 12.74, minPayment: 226.00, balance: 9040.42, priority: 2, payCatId: '10.1' },
    { id: 'auto_40',   name: 'Auto Hyundai Santa Fe MACU · ID 40', short: 'Auto Santa Fe', kind: 'loan',
      apr: 6.24, minPayment: 312.33, balance: 7949.26, priority: 4, payCatId: '10.3' },
    { id: 'apple_card',name: 'Apple Card · GS Bank', short: 'Apple Card', kind: 'card',
      apr: null, minPayment: 173.00, balance: null, priority: 3, payCatId: '10.4',
      needsInput: true,
      note: 'En los estados de cuenta solo se ven los pagos ($143–$208/mes). Falta el saldo y el APR reales: entra a tu Apple Card y captúralos. Mientras tanto se reserva $173/mes de tu flujo pero NO se proyecta su amortización.' }
  ];

  /* --------------------------------------------------------------------------
     FONDOS DE RESERVA (sinking funds)
     Resuelven los gastos que NO son mensuales: DMV, aceite, reparaciones,
     regalos, picos de luz, imprevistos. Aportas poco cada mes y cuando llega
     el gasto sale del fondo, no del presupuesto del mes.
     -------------------------------------------------------------------------- */
  var FUNDS = [
    { id: 'f_aceite',   name: 'Cambios de aceite',        monthly: 12,  annualTarget: 144,
      hint: '2–3 cambios al año (~$55 cada uno)' },
    { id: 'f_repara',   name: 'Reparaciones del auto',    monthly: 50,  annualTarget: 600,
      hint: 'Santa Fe 2018: llantas, frenos, batería' },
    { id: 'f_dmv',      name: 'Registro DMV e inspección',monthly: 13,  annualTarget: 156,
      hint: 'Pago único anual de placas/registro en Utah' },
    { id: 'f_luz',      name: 'Picos de luz (verano)',    monthly: 25,  annualTarget: 300,
      hint: 'Jul–Sep la luz llegó a $249; el resto del año ~$90' },
    { id: 'f_regalos',  name: 'Regalos y celebraciones',  monthly: 20,  annualTarget: 240,
      hint: 'Cumpleaños, Navidad, bautizos' },
    { id: 'f_imprev',   name: 'Imprevistos / emergencia', monthly: 40,  annualTarget: 480,
      hint: 'Lo que siempre aparece y no tiene nombre' }
  ];

  /* --------------------------------------------------------------------------
     CATÁLOGO DE CATEGORÍAS
     kind: 'income' | 'fixed' | 'weekly' | 'variable' | 'fund' | 'debt' | 'saving'
     plan: {min,max} tope mensual por defecto (editable en la app)
     weeklyPlan: {min,max} tope POR SEMANA (las categorías semanales se
       controlan por semana y el tope mensual se deriva de las semanas del mes)
     fundId: el gasto se descuenta de ese fondo de reserva
     -------------------------------------------------------------------------- */
  var CATALOG = [
    { id: '1', title: 'INGRESOS', kind: 'income', items: [
      { id: '1.1', name: 'Cheque de nómina', hint: 'Semanal o quincenal, monto variable', kind: 'income', variable: true },
      { id: '1.2', name: 'Reembolso de impuestos IRS', hint: 'Anual, febrero (2026: $5,820)', kind: 'income', lump: true },
      { id: '1.3', name: 'Reembolso de impuestos Utah', hint: 'Anual, febrero (2026: $2,022)', kind: 'income', lump: true },
      { id: '1.4', name: 'Zelle / reembolsos de terceros', hint: 'Dinero que te devuelven, no es ingreso nuevo', kind: 'income' },
      { id: '1.5', name: 'Ventas / proyectos / ingreso extra', hint: 'Trabajos aparte', kind: 'income' }
    ]},

    { id: '2', title: 'VIVIENDA Y SERVICIOS', kind: 'fixed', items: [
      { id: '2.1', name: 'Renta Summerwood Apartments', hint: 'Día 1–4', kind: 'fixed', plan: { min: 1215, max: 1235 } },
      { id: '2.2', name: 'Electricidad Rocky Mountain Power', hint: 'Día 9–14 · real 2026: $88/mes. Lo que pase de $150 sale del fondo de picos de verano', kind: 'fixed', plan: { min: 90, max: 150 }, fundId: 'f_luz', fundOver: 150 },
      { id: '2.3', name: 'Gas natural Enbridge / Questar', hint: 'Día 6–14', kind: 'fixed', plan: { min: 8, max: 30 } },
      { id: '2.4', name: 'Internet Comcast / Xfinity', hint: 'Día 17–19', kind: 'fixed', plan: { min: 51.12, max: 51.12 } },
      { id: '2.5', name: 'Telefonía móvil', hint: 'Día 16–17 · hoy $85.48, migrable a $45', kind: 'fixed', plan: { min: 45, max: 85.48 } },
      { id: '2.6', name: 'Seguro de auto Allstate (2 pólizas)', hint: 'Día 4–10', kind: 'fixed', plan: { min: 153.54, max: 155.09 } },
      { id: '2.7', name: 'Otro pago fijo del hogar', hint: 'Lo que se agregue después', kind: 'fixed', plan: { min: 0, max: 0 } }
    ]},

    { id: '3', title: 'SUPERMERCADO (control semanal)', kind: 'weekly', items: [
      { id: '3.1', name: "Sam's Club — mayoreo", hint: 'Carnes y básicos, 1 vez al mes', kind: 'weekly', weeklyPlan: { min: 35, max: 55 } },
      { id: '3.2', name: "Walmart / Smith's / Harmons", hint: 'Relleno semanal', kind: 'weekly', weeklyPlan: { min: 25, max: 35 } },
      { id: '3.3', name: 'Rancho Markets / H Mart', hint: 'Frutas y verduras', kind: 'weekly', weeklyPlan: { min: 15, max: 25 } },
      { id: '3.4', name: 'Conveniencia / Dollar Tree', hint: 'Compras de paso — la fuga más clara', kind: 'weekly', weeklyPlan: { min: 0, max: 5 } }
    ]},

    { id: '4', title: 'SALIDAS A COMER (control semanal)', kind: 'weekly', items: [
      { id: '4.1', name: 'Comida rápida', hint: "McDonald's, Subway, Little Caesars — $265 en 17 visitas", kind: 'weekly', weeklyPlan: { min: 0, max: 10 } },
      { id: '4.2', name: 'Restaurante / buffet (salida planeada)', hint: 'Carnival Buffet, Apollo Burger', kind: 'weekly', weeklyPlan: { min: 0, max: 12 } },
      { id: '4.3', name: 'Delivery', hint: "Domino's, DoorDash", kind: 'weekly', weeklyPlan: { min: 0, max: 5 } },
      { id: '4.4', name: 'Café / antojos', hint: 'Panadería, snacks', kind: 'weekly', weeklyPlan: { min: 0, max: 5 } }
    ]},

    { id: '5', title: 'AUTO Y TRANSPORTE', kind: 'variable', items: [
      { id: '5.1', name: 'Gasolina', hint: 'Maverik, Chevron · real 2026: $23/mes', kind: 'variable', plan: { min: 25, max: 75 } },
      { id: '5.2', name: 'Cambio de aceite', hint: 'Sale del fondo', kind: 'fund', fundId: 'f_aceite' },
      { id: '5.3', name: 'Reparación / refacciones', hint: "O'Reilly, AutoZone, taller — sale del fondo", kind: 'fund', fundId: 'f_repara' },
      { id: '5.4', name: 'Registro DMV / placas / inspección', hint: 'Pago único anual — sale del fondo', kind: 'fund', fundId: 'f_dmv' },
      { id: '5.5', name: 'Estacionamiento / peajes / lavado', hint: 'SLC Airport Parking', kind: 'variable', plan: { min: 0, max: 20 } }
    ]},

    { id: '6', title: 'SALUD', kind: 'variable', items: [
      { id: '6.1', name: 'Copagos y consultas médicas', hint: 'Western GYN, Copperview, MyChart', kind: 'variable', plan: { min: 20, max: 60 } },
      { id: '6.2', name: 'Farmacia y medicamentos', hint: '', kind: 'variable', plan: { min: 0, max: 30 } },
      { id: '6.3', name: 'Dentista / óptica', hint: 'Sale del fondo de imprevistos', kind: 'fund', fundId: 'f_imprev' }
    ]},

    { id: '7', title: 'SUSCRIPCIONES DIGITALES', kind: 'variable', items: [
      { id: '7.1', name: 'IA y software', hint: 'Claude $21.49, Google One $21.48, Cloudflare $11.17', kind: 'variable', plan: { min: 43, max: 55 } },
      { id: '7.2', name: 'Streaming y entretenimiento', hint: '', kind: 'variable', plan: { min: 0, max: 20 } },
      { id: '7.3', name: 'Otra suscripción', hint: 'Revisar cada 3 meses', kind: 'variable', plan: { min: 0, max: 10 } }
    ]},

    { id: '8', title: 'HOGAR, ROPA Y PERSONAL', kind: 'variable', items: [
      { id: '8.1', name: 'Artículos del hogar y limpieza', hint: '', kind: 'variable', plan: { min: 0, max: 30 } },
      { id: '8.2', name: 'Ropa y calzado', hint: '', kind: 'variable', plan: { min: 0, max: 30 } },
      { id: '8.3', name: 'Bebé / niños', hint: '', kind: 'variable', plan: { min: 0, max: 40 } },
      { id: '8.4', name: 'Amazon y compras en línea', hint: '14 pedidos por $360.86 en 2026 — regla de 48 h', kind: 'variable', plan: { min: 0, max: 40 } },
      { id: '8.5', name: 'Regalos y celebraciones', hint: 'Sale del fondo', kind: 'fund', fundId: 'f_regalos' },
      { id: '8.6', name: 'Educación, libros y escuela', hint: 'Colegiaturas, librería universitaria, materiales', kind: 'variable', plan: { min: 0, max: 0 } }
    ]},

    { id: '9', title: 'IMPREVISTOS Y FUGAS', kind: 'variable', items: [
      { id: '9.1', name: 'Gasto inoportuno / emergencia', hint: 'Sale del fondo de imprevistos', kind: 'fund', fundId: 'f_imprev' },
      { id: '9.2', name: 'Multas, cargos bancarios e intereses', hint: 'Meta: $0.00 siempre', kind: 'variable', plan: { min: 0, max: 0 } },
      { id: '9.3', name: 'Viajes y vacaciones', hint: 'Turo $520, Bluegreen $329, vuelos $229 en 2026', kind: 'variable', plan: { min: 0, max: 0 } },
      { id: '9.4', name: 'Suplementos / membresías de terceros', hint: 'Fuxion $185 en 2026', kind: 'variable', plan: { min: 0, max: 0 } }
    ]},

    { id: '10', title: 'PAGOS A DEUDA', kind: 'debt', items: [
      { id: '10.1', name: 'Pago Visa Platinum MACU', hint: '12.74% APR · mín $226', kind: 'debt', debtId: 'visa_macu' },
      { id: '10.2', name: 'Pago Signature Loan MACU', hint: '13.49% APR · mín $340.82', kind: 'debt', debtId: 'loan_02' },
      { id: '10.3', name: 'Pago Auto Hyundai Santa Fe', hint: '6.24% APR · mín $312.33', kind: 'debt', debtId: 'auto_40' },
      { id: '10.4', name: 'Pago Apple Card', hint: 'GS Bank · falta saldo y APR', kind: 'debt', debtId: 'apple_card' },
      { id: '10.5', name: 'Abono extraordinario a deuda', hint: 'Taxes, ventas, cheque extra de 5.ª semana', kind: 'debt', debtId: null, extra: true },
      { id: '10.6', name: 'Pago Credit First (CFNA)', hint: 'Aparece en tus estados desde 2024; falta saldo y APR', kind: 'debt', debtId: null }
    ]},

    { id: '11', title: 'AHORRO Y FONDOS', kind: 'saving', items: [
      { id: '11.1', name: 'Fondo de emergencia (Money Market ID 20)', hint: 'Meta: 3 meses de gastos', kind: 'saving' },
      { id: '11.2', name: 'Aporte a fondos de reserva', hint: 'Automático según los fondos activos', kind: 'saving', auto: true },
      { id: '11.3', name: 'Ahorro extra del mes', hint: 'Sobrante real al cierre', kind: 'saving' }
    ]}
  ];

  var CFG = {
    PLAN: PLAN, ACCOUNTS: ACCOUNTS, DEBTS: DEBTS, FUNDS: FUNDS, CATALOG: CATALOG,

    /* Índices de búsqueda rápida */
    itemsById: (function () {
      var m = {};
      CATALOG.forEach(function (c) {
        c.items.forEach(function (it) { it.catId = c.id; it.catTitle = c.title; m[it.id] = it; });
      });
      return m;
    })(),
    catById: (function () { var m = {}; CATALOG.forEach(function (c) { m[c.id] = c; }); return m; })(),
    accountById: (function () { var m = {}; ACCOUNTS.forEach(function (a) { m[a.id] = a; }); return m; })(),
    debtById: (function () { var m = {}; DEBTS.forEach(function (d) { m[d.id] = d; }); return m; })(),
    fundById: (function () { var m = {}; FUNDS.forEach(function (f) { m[f.id] = f; }); return m; })()
  };

  root.FinConfig = CFG;
  if (typeof module !== 'undefined' && module.exports) module.exports = CFG;
})(typeof globalThis !== 'undefined' ? globalThis : this);
