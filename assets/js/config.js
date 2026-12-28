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
    /* balance = saldo que me diste el 19-dic-2026 (pantalla de MACU). Es el
       punto de partida: en la app lo puedes recapturar cuando quieras, no se
       queda viejo. owner decide en qué grupo sale en la lista. */

    /* --- Conjuntas (membresía 6221 y el loan de la 6041) --- */
    { id: 'conjunta',      name: 'Débito MACU J&A',            short: 'Débito J&A',   affectsDebt: null, owner: 'conjunta' },
    { id: 'macu_mm',       name: 'Money Market J&A',           short: 'Money Market', affectsDebt: null, owner: 'conjunta', balance: 2416.73 },
    { id: 'cash',          name: 'Efectivo',                   short: 'Efectivo',     affectsDebt: null, owner: 'conjunta' },
    { id: 'zelle',         name: 'Zelle / Venmo / Cash App',   short: 'Zelle/Venmo',  affectsDebt: null, owner: 'conjunta' },

    /* --- Antonella --- */
    { id: 'esposa_banco',  name: 'Débito MACU Anto',           short: 'Débito Anto',  affectsDebt: null, owner: 'esposa' },
    { id: 'esposa_card',   name: 'Visa Platinum MACU Anto',    short: 'Visa Anto',    affectsDebt: 'esposa_card', owner: 'esposa' },
    { id: 'apple_anto',    name: 'Apple Card Anto',            short: 'Apple Anto',   affectsDebt: 'apple_anto',  owner: 'esposa' },

    /* --- Jose --- */
    { id: 'macu_checking', name: 'Débito MACU Jose',           short: 'Débito Jose',  affectsDebt: null, owner: 'yo', balance: 165.95 },
    { id: 'macu_savings',  name: 'Primary Savings Jose',       short: 'Ahorro Jose',  affectsDebt: null, owner: 'yo', balance: 0 },
    { id: 'macu_visa',     name: 'Visa Platinum MACU Jose',    short: 'Visa Jose',    affectsDebt: 'visa_macu', owner: 'yo' },
    { id: 'apple_card',    name: 'Apple Card Jose',            short: 'Apple Jose',   affectsDebt: 'apple_card', owner: 'yo' }
  ];  /* Nombres propios, no "yo" y "mi esposa": en un hogar compartido cada quien
     mira la misma pantalla y "yo" cambia de persona según quién la abre.
     ORDEN: lo conjunto arriba, luego Antonella, luego Jose. */
  var OWNERS = { conjunta: 'Conjuntas (J&A)', esposa: 'Antonella', yo: 'Jose' };
  var OWNER_ORDER = ['conjunta', 'esposa', 'yo'];

  /* --------------------------------------------------------------------------
     DEUDAS — saldos al 30 de noviembre de 2026.
     priority: orden avalancha (menor número = se ataca primero).
     balance null + needsInput = la app pide el dato y no lo inventa.
     -------------------------------------------------------------------------- */
  var DEBTS = [
    { id: 'loan_02',   name: 'Signature Loan MACU · ID 02', short: 'Signature Loan', kind: 'loan',
      apr: 13.49, minPayment: 340.82, balance: 4052.59, priority: 1, payCatId: '10.2', owner: 'yo', dueDay: 24 },
    { id: 'visa_macu', name: 'Rewards Visa Platinum MACU · ID 01', short: 'Visa Platinum', kind: 'card',
      apr: 12.74, minPayment: 226.00, balance: 9416.88, priority: 2, payCatId: '10.1', owner: 'yo',
      limit: 15500, dueDay: 31 },
    /* Va bajo OTRA membresía (6041) y es conjunta: por eso nunca aparece en
       tus estados de la 6179. El "L01" de tus traspasos es la Visa, no esto. */
    { id: 'loan_01',   name: 'Signature Loan MACU · 6041 ID 01', short: 'Loan conjunto', kind: 'loan',
      apr: 12.74, minPayment: 370.51, balance: 6337.47, priority: 3, payCatId: '10.8', owner: 'conjunta',
      dueDay: 20, openedAt: '2026-07-31' },
    { id: 'auto_40',   name: 'Auto Hyundai Santa Fe MACU · ID 40', short: 'Auto Santa Fe', kind: 'loan',
      apr: 6.24, minPayment: 312.33, balance: 7676.34, priority: 5, payCatId: '10.3', owner: 'yo', dueDay: 5 },
    { id: 'apple_card',name: 'Apple Card · GS Bank', short: 'Apple Card', kind: 'card',
      apr: null, minPayment: 173.00, balance: null, priority: 4, payCatId: '10.4',
      needsInput: true,
      note: 'En los estados de cuenta solo se ven los pagos ($143–$208/mes). Falta el saldo y el APR reales: entra a tu Apple Card y captúralos. Mientras tanto se reserva $173/mes de tu flujo pero NO se proyecta su amortización.',
      owner: 'yo' },
    /* Aparece en tus estados desde 2024 y nunca estuvo en el plan. */
    { id: 'cfna',      name: 'Credit First · CFNA', short: 'Credit First', kind: 'card',
      apr: null, minPayment: null, balance: null, priority: 6, payCatId: '10.6',
      needsInput: true, owner: 'yo',
      note: 'En tus estados salen pagos de $100 a $1,000 (CFNA PYMT) desde 2024, pero nunca estuvo en el plan. Falta su saldo, su cupo y su APR: entra a tu cuenta de Credit First y captúralos.' },
    /* La tarjeta de tu esposa: en cero, y por eso estás comprando con ella.
       Que esté en cero no la hace gratis — la deuda de la casa es la suma. */
    { id: 'apple_anto', name: 'Apple Card Anto', short: 'Apple Anto', kind: 'card',
      apr: null, minPayment: null, balance: null, priority: 8, payCatId: '10.9',
      needsInput: true, owner: 'esposa', limit: null,
      note: 'Falta su saldo, su cupo y su APR. Si no la usan, déjala oculta desde Plan → Cuentas.' },
    { id: 'esposa_card', name: 'Visa Platinum MACU Anto', short: 'Visa Anto', kind: 'card',
      apr: null, minPayment: null, balance: 0, priority: 7, payCatId: '10.7',
      needsInput: true, owner: 'esposa', limit: null,
      note: 'Dijiste que está en $0 y que empezaste a usarla para que tu Visa no siga subiendo. Captura su cupo y su APR: si su APR es más alto que el de la Visa, mover el gasto ahí sale más caro, no más barato.' }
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
      hint: 'Lo que siempre aparece y no tiene nombre' },
    { id: 'f_hogar',    name: 'Arreglos del hogar',       monthly: 25,  annualTarget: 300,
      hint: 'Lavadora, plomería, lo que se rompa en casa' },
    /* Pon aquí lo que de verdad te cuesta el semestre: la app no lo inventa.
       Arranca en 0 para que tú lo captures con tu recibo en la mano. */
    { id: 'f_univ',     name: 'Colegiatura del semestre', monthly: 0,   annualTarget: 0,
      hint: 'Divide lo que pagas al año entre 12 y ponlo aquí: cuando llegue la inscripción ya está juntada' }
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
      { id: '1.1', name: 'Mi cheque de nómina', hint: 'Semanal o quincenal, monto variable. Hoy OX Glass; antes Merit Medical', kind: 'income', variable: true, owner: 'yo',
        estado: { si: ['ok', 'Cobrado'], no: ['idle', 'Sin cobrar'] } },
      { id: '1.2', name: 'Reembolso de impuestos IRS', hint: 'Anual, febrero (2026: $5,820)', kind: 'income', lump: true,
        estado: { si: ['ok', 'Reembolso recibido'], no: ['idle', '—'] } },
      { id: '1.3', name: 'Reembolso de impuestos Utah', hint: 'Anual, febrero (2026: $2,022)', kind: 'income', lump: true,
        estado: { si: ['ok', 'Reembolso recibido'], no: ['idle', '—'] } },
      /* Que te devuelvan lo tuyo NO es ganar dinero: el mes no cerró mejor. */
      { id: '1.4', name: 'Zelle / Venmo / Cash App recibido', hint: 'Dinero que te mandan o te devuelven', kind: 'income',
        estado: { si: ['warn', 'Te lo devolvieron o te lo mandaron'], no: ['idle', '—'] } },
      { id: '1.5', name: 'Ventas / proyectos / ingreso extra', hint: 'DoorDash, Uber, trabajos aparte', kind: 'income',
        estado: { si: ['ok', 'Ganado aparte'], no: ['idle', '—'] } },
      { id: '1.6', name: 'Cheque de nómina de mi esposa', hint: 'Para ver el ingreso de la casa completo, no solo el tuyo', kind: 'income', variable: true, owner: 'esposa',
        estado: { si: ['ok', 'Cobrado'], no: ['idle', 'Sin cobrar'] } },
      /* Lo que entra y NO es ingreso. Meterlo en "ventas" infla tu ingreso y
         hace creer que el mes cerró mejor de lo que cerró. */
      { id: '1.7', name: 'Depósito sin identificar', hint: 'Entró dinero y no sabes de qué: queda aquí hasta que lo averigües', kind: 'income', unknown: true,
        estado: { si: ['warn', 'Falta averiguar qué es'], no: ['idle', '—'] } },
      { id: '1.8', name: 'Efectivo depositado', hint: 'Efectivo que metiste al banco: normalmente ya lo contaste antes', kind: 'income',
        estado: { si: ['warn', 'Ojo: puede estar contado dos veces'], no: ['idle', '—'] } },
      { id: '1.9', name: 'Préstamo recibido (no es ingreso)', hint: 'El banco te presta: es deuda nueva, no dinero ganado', kind: 'income', notIncome: true,
        estado: { si: ['over', 'Deuda nueva, no ganancia'], no: ['idle', '—'] } },
      /* Mover dinero de tu cuenta a tu otra cuenta no es ingreso: es el mismo
         dinero cambiando de sitio. Contarlo infla lo que crees que ganas. */
      { id: '1.10', name: 'Traspaso entre tus cuentas (no es ingreso)', hint: 'Lo que sacaste de una cuenta tuya y entró en otra: el mismo dinero, otro bolsillo', kind: 'income', notIncome: true,
        estado: { si: ['idle', 'El mismo dinero, otro bolsillo'], no: ['idle', '—'] } }
    ]},

    { id: '2', title: 'VIVIENDA Y SERVICIOS', kind: 'fixed', items: [
      { id: '2.1', name: 'Renta Summerwood Apartments', hint: 'Día 1–4', kind: 'fixed', plan: { min: 1215, max: 1235 } },
      { id: '2.2', name: 'Electricidad Rocky Mountain Power', hint: 'Día 9–14 · real 2026: $88/mes. Lo que pase de $150 sale del fondo de picos de verano', kind: 'fixed', plan: { min: 90, max: 150 }, fundId: 'f_luz', fundOver: 150 },
      { id: '2.3', name: 'Gas natural Enbridge / Questar', hint: 'Día 6–14', kind: 'fixed', plan: { min: 8, max: 30 } },
      { id: '2.4', name: 'Internet Comcast / Xfinity', hint: 'Día 17–19', kind: 'fixed', plan: { min: 51.12, max: 51.12 } },
      { id: '2.5', name: 'Telefonía móvil', hint: 'Día 16–17 · hoy $85.48, migrable a $45', kind: 'fixed', plan: { min: 45, max: 85.48 } },
      { id: '2.6', name: 'Seguro de auto', hint: 'Hoy Allstate; antes Sun Coast / Unique y Bear River Mutual. La compañía cambia, el gasto no', kind: 'fixed', plan: { min: 153.54, max: 155.09 } },
      { id: '2.7', name: 'Otro pago fijo del hogar', hint: 'Lo que se agregue después', kind: 'fixed', plan: { min: 0, max: 0 } },
      /* El seguro del apartamento suele venir en el mismo cargo que el del auto.
         Separarlos es lo que deja comparar cotizaciones de cada uno. */
      { id: '2.8', name: 'Seguro del apartamento (renters)', hint: 'Muchas veces se cobra junto con el del auto: si viene en un solo cargo, pártelo', kind: 'fixed', plan: { min: 0, max: 25 } },
      /* La lavadora que se rompe un lunes no es un gasto fijo: es de los que
         aparecen sin avisar. Por eso sale de un fondo y no del mes. */
      { id: '2.9', name: 'Arreglos y reparaciones del hogar', hint: 'Lavadora, plomería, lo que se rompa en casa — sale del fondo', kind: 'fund', fundId: 'f_hogar' }
    ]},

    { id: '3', title: 'SUPERMERCADO (control semanal)', kind: 'weekly', items: [
      { id: '3.1', name: "Sam's Club — despensa", hint: 'Carnes y básicos, 1 vez al mes', kind: 'weekly', weeklyPlan: { min: 35, max: 55 } },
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
      /* Siempre cargan en Sam's porque sale más barato: por eso un cargo de
         Sam's puede ser despensa o gasolina, y la app pregunta en vez de adivinar.
         fuel: true habilita capturar galones y precio por galón. */
      { id: '5.1', name: 'Gasolina', hint: "Siempre en Sam's Club · se capturan galones y precio", kind: 'variable', plan: { min: 25, max: 75 }, fuel: true },
      { id: '5.2', name: 'Cambio de aceite', hint: 'Sale del fondo', kind: 'fund', fundId: 'f_aceite' },
      { id: '5.3', name: 'Reparación / refacciones', hint: "O'Reilly, AutoZone, taller — sale del fondo", kind: 'fund', fundId: 'f_repara' },
      { id: '5.4', name: 'Registro DMV / placas / inspección', hint: 'Pago único anual — sale del fondo', kind: 'fund', fundId: 'f_dmv' },
      { id: '5.5', name: 'Estacionamiento / peajes / lavado', hint: 'SLC Airport Parking', kind: 'variable', plan: { min: 0, max: 20 } },
      { id: '5.6', name: 'Pago del auto · otro', hint: 'Grúa, llanta de emergencia, trámites', kind: 'variable', plan: { min: 0, max: 0 } }
    ]},

    { id: '6', title: 'SALUD', kind: 'variable', items: [
      { id: '6.1', name: 'Copagos y consultas médicas', hint: 'Western GYN, Copperview, MyChart', kind: 'variable', plan: { min: 20, max: 60 } },
      { id: '6.2', name: 'Farmacia y medicamentos', hint: '', kind: 'variable', plan: { min: 0, max: 30 } },
      { id: '6.3', name: 'Dentista / óptica', hint: 'Sale del fondo de imprevistos', kind: 'fund', fundId: 'f_imprev' }
    ]},

    { id: '7', title: 'SUSCRIPCIONES DIGITALES', kind: 'variable', items: [
      { id: '7.1', name: 'IA y software', hint: 'Claude $21.49, Google One $21.48, Cloudflare $11.17', kind: 'variable', plan: { min: 43, max: 55 } },
      { id: '7.2', name: 'Streaming y entretenimiento', hint: '', kind: 'variable', plan: { min: 0, max: 20 } },
      { id: '7.3', name: 'Otra suscripción', hint: 'Revisar cada 3 meses', kind: 'variable', plan: { min: 0, max: 10 } },
      /* La membresía anual de Sam's no es despensa: es un cargo de una vez al año. */
      { id: '7.4', name: 'Membresías anuales', hint: "Sam's Club, Costco, gimnasio — una vez al año", kind: 'variable', plan: { min: 0, max: 0 } }
    ]},

    { id: '8', title: 'HOGAR, ROPA Y PERSONAL', kind: 'variable', items: [
      { id: '8.1', name: 'Artículos del hogar y limpieza', hint: '', kind: 'variable', plan: { min: 0, max: 30 } },
      { id: '8.2', name: 'Ropa y calzado', hint: '', kind: 'variable', plan: { min: 0, max: 30 } },
      { id: '8.3', name: 'Bebé / niños', hint: '', kind: 'variable', plan: { min: 0, max: 40 } },
      { id: '8.4', name: 'Amazon y compras en línea', hint: '14 pedidos por $360.86 en 2026 — regla de 48 h', kind: 'variable', plan: { min: 0, max: 40 } },
      { id: '8.5', name: 'Regalos y celebraciones', hint: 'Sale del fondo', kind: 'fund', fundId: 'f_regalos' }
    ]},

    { id: '9', title: 'IMPREVISTOS Y FUGAS', kind: 'variable', items: [
      { id: '9.1', name: 'Gasto inoportuno / emergencia', hint: 'Sale del fondo de imprevistos', kind: 'fund', fundId: 'f_imprev' },
      { id: '9.2', name: 'Multas, cargos bancarios e intereses', hint: 'Meta: $0.00 siempre', kind: 'variable', plan: { min: 0, max: 0 } },
      { id: '9.3', name: 'Viajes y vacaciones', hint: 'Turo $520, Bluegreen $329, vuelos $229 en 2026', kind: 'variable', plan: { min: 0, max: 0 } },
      { id: '9.4', name: 'Suplementos / membresías de terceros', hint: 'Fuxion $185 en 2026', kind: 'variable', plan: { min: 0, max: 0 } },
      /* Sacar efectivo no es gastarlo: queda aquí hasta que digas en qué se fue. */
      { id: '9.5', name: 'Efectivo retirado (sin clasificar)', hint: 'Sacaste del cajero y falta decir en qué se fue', kind: 'variable', plan: { min: 0, max: 0 }, unknown: true }
    ]},

    { id: '10', title: 'PAGOS A DEUDA', kind: 'debt', items: [
      { id: '10.1', name: 'Pago Visa Platinum MACU', hint: '12.74% APR · mín $226 · cupo $15,500', kind: 'debt', debtId: 'visa_macu' },
      { id: '10.2', name: 'Pago Signature Loan MACU', hint: '13.49% APR · mín $340.82', kind: 'debt', debtId: 'loan_02' },
      { id: '10.3', name: 'Pago Auto Hyundai Santa Fe', hint: '6.24% APR · mín $312.33', kind: 'debt', debtId: 'auto_40' },
      { id: '10.4', name: 'Pago Apple Card', hint: 'GS Bank · falta saldo y APR', kind: 'debt', debtId: 'apple_card' },
      { id: '10.5', name: 'Abono extraordinario a deuda', hint: 'Taxes, ventas, cheque extra de 5.ª semana', kind: 'debt', debtId: null, extra: true },
      { id: '10.6', name: 'Pago Credit First (CFNA)', hint: 'Aparece en tus estados desde 2024; falta saldo y APR', kind: 'debt', debtId: 'cfna' },
      { id: '10.7', name: 'Pago Visa Platinum MACU Anto', hint: 'Está en $0 hoy; lo que compres ahí hay que pagarlo igual', kind: 'debt', debtId: 'esposa_card' },
      { id: '10.8', name: 'Pago Signature Loan J&A (6041)', hint: '12.74% APR · mín $370.51 · conjunto', kind: 'debt', debtId: 'loan_01' },
      { id: '10.9', name: 'Pago Apple Card Anto', hint: 'Falta su saldo y su APR', kind: 'debt', debtId: 'apple_anto' }
    ]},

    { id: '11', title: 'AHORRO Y FONDOS', kind: 'saving', items: [
      { id: '11.1', name: 'Fondo de emergencia (Money Market ID 20)', hint: 'Meta: 3 meses de gastos', kind: 'saving' },
      { id: '11.2', name: 'Aporte a fondos de reserva', hint: 'Automático según los fondos activos', kind: 'saving', auto: true },
      { id: '11.3', name: 'Ahorro extra del mes', hint: 'Sobrante real al cierre', kind: 'saving' }
    ]},

    /* La universidad no es un gasto del mes: llega por semestre y en bloque.
       Por eso lleva fondo propio, igual que el DMV o el cambio de aceite:
       aportas cada mes y cuando toca inscripción ya está juntado. */
    { id: '12', title: 'UNIVERSIDAD', kind: 'variable', items: [
      { id: '12.1', name: 'Colegiatura / materias del semestre', hint: 'Llega 2–3 veces al año — sale del fondo', kind: 'fund', fundId: 'f_univ' },
      { id: '12.2', name: 'Libros y materiales', hint: 'Librería universitaria, textos, software de clase', kind: 'variable', plan: { min: 0, max: 60 } },
      { id: '12.3', name: 'Cuotas, laboratorio y trámites', hint: 'Inscripción, laboratorio, constancias', kind: 'variable', plan: { min: 0, max: 40 } }
    ]},

    /* El diezmo no se puede poner en un número fijo: se paga de cada dinero
       que entra, y el ingreso de esta casa cambia cada semana. Por eso su tope
       es un porcentaje de lo que entró, y se recalcula solo. */
    { id: '13', title: 'DIEZMOS Y OFRENDAS', kind: 'variable', items: [
      { id: '13.1', name: 'Diezmo', hint: 'El 10% de lo que entró. Se paga semanal o cada 15, como caiga el cheque', kind: 'variable', pctIncome: 10 },
      { id: '13.2', name: 'Ofrenda de ayuno', hint: 'Mensual, el monto lo deciden ustedes', kind: 'variable', plan: { min: 0, max: 40 } },
      { id: '13.3', name: 'Otras donaciones', hint: 'Misional, caridad, lo que se dé aparte', kind: 'variable', plan: { min: 0, max: 50 } }
    ]}
  ];

  var CFG = {
    PLAN: PLAN, ACCOUNTS: ACCOUNTS, OWNERS: OWNERS, OWNER_ORDER: OWNER_ORDER, DEBTS: DEBTS, FUNDS: FUNDS, CATALOG: CATALOG,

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
