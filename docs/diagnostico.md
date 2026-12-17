# Diagnóstico financiero — base del plan

Números tomados del análisis de 23 estados de cuenta únicos de Mountain America Credit
Union (dic 2024, todo 2025, ene–nov 2026) en cuenta de cheques, préstamos y Rewards Visa
Platinum. Esto es lo que alimenta los valores por defecto de `assets/js/config.js`.

## Deudas y cuentas al 17 de diciembre de 2026

Saldos que me dio Jose ese día, no estimaciones. Son los valores por defecto de
`assets/js/config.js`; dentro de la app se recapturan cuando cambien.

| Deuda | Saldo | Cupo | APR | Mínimo |
|---|---:|---:|---:|---:|
| Rewards Visa Platinum · ID 01 | $9,234.68 | $15,500.00 | 12.74 % | $226.00 |
| Signature Loan · ID 02 | $4,348.41 | — | 13.49 % | $340.82 |
| Auto Hyundai Santa Fe 2018 · ID 40 | $7,676.34 | — | 6.24 % | $312.33 |
| Loan MACU · ID 01 | $6,627.02 | — | *falta* | *falta* |
| **Total capturado** | **$27,886.45** | | | |
| Apple Card · GS Bank | *falta capturar* | *falta* | *falta* | ~$173.00 |
| Credit First · CFNA | *falta capturar* | *falta* | *falta* | *falta* |
| Tarjeta de la esposa | $0.00 | *falta* | *falta* | *falta* |

| Cuenta | Saldo |
|---|---:|
| Money Market · ID 20 | $2,316.73 |
| My Checking · ID 50 | $533.90 |
| **Efectivo disponible** | **$2,850.63** |

Dos cosas que saltan al ponerlo junto:

- **El neto es −$25,035.82.** Por cada dólar que tienen, deben casi diez.
- **El colchón no llega a un mes.** Un mes completo (gasto operativo al tope +
  mínimos de deuda) cuesta $4,053.84, y hay $2,850.63. Faltan $1,203.21. Por eso
  cualquier imprevisto termina en la Visa: no hay de dónde más.
- **El uso del cupo de la Visa es 59.58 %.** Ya no es el dato imposible de antes
  ($9,040 en un cupo de $2,000), pero sigue muy arriba del 30 % que el buró
  premia. Para volver a 30 % habría que bajar a $4,650.

La Apple Card solo aparece en los estados de cuenta como pagos de $143 a $208 al mes. El
saldo y el APR hay que capturarlos desde la app; mientras tanto su mínimo se reserva del
flujo pero no se proyecta su amortización.

## Lo que pasó en 2026

- **Ingreso neto:** $33,395.36 en 11 meses = **$3,035.94/mes** (+17.2 % contra 2025 tras
  el cambio a OX Glass LLC), más $7,842.00 de reembolso de impuestos en febrero.
  A 52 semanas eso da **$700.60 por cheque**.
- **La Visa se disparó:** de $421.12 en junio a $9,040.42 en noviembre (y $9,234.68 a mediados de diciembre). $8,409.75 en
  compras nuevas contra $1,950.00 en abonos. El interés pasó de $2.82 a $86.87 al mes.
- **Se perdió la división de la renta.** Hasta mediados de 2026 había transferencias de
  $688–$770 y reembolsos por Zelle ($6,887.58 en 2025). Desde junio la renta se paga
  completa: $1,215–$1,235. Ese es el cambio que abrió el hueco.

## Gasto real promedio 2026 (11 meses)

| Categoría | Total | Al mes |
|---|---:|---:|
| Renta | $11,346.61 | $1,031.51 |
| Supermercado | $3,572.45 | $324.77 |
| Servicios (luz, gas, internet, móvil) | $2,354.51 | $214.05 |
| Compras en línea, viajes y varios | $1,945.40 | $176.85 |
| Seguro Allstate | $922.58 | $83.87 |
| Comida rápida y restaurantes | $742.56 | $67.51 |
| Salud | $662.06 | $60.19 |
| Gasolina y mantenimiento | $318.01 | $28.91 |
| Suscripciones | $139.04 | $12.64 |

Detalle útil para los topes: Rocky Mountain Power promedió $87.97 pero llegó a $249 en
agosto y $227 en septiembre — por eso existe el fondo de picos de verano. McDonald's
sumó $265.10 en 17 visitas. Amazon, $360.86 en 14 pedidos.

## Dónde está la palanca

1. **Los meses de 5 cheques.** Cuatro al año, con un excedente de ~$265 cada uno.
2. **El reembolso de febrero.** $5,000 aplicados en feb 2027 y feb 2028 adelantan la
   salida de deudas 7 meses y ahorran $917.90 de interés.
3. **Telefonía.** $85.48/mes hoy; un plan prepago de dos líneas baja a $45–$50.
4. **Comida rápida y Amazon.** Las dos categorías con más distancia entre el promedio
   real y un tope razonable. La pestaña *Plan* las ordena sola con los datos que captures.

## Advertencia

Estos números vienen del resumen de un análisis previo, no de una lectura directa de los
estados de cuenta dentro de este proyecto. Trátalos como punto de partida: en cuanto
captures tus saldos reales y un par de meses de movimientos, la app deja de depender de
ellos y calcula todo con tus datos.
