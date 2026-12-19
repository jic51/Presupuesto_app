# Diagnóstico financiero — base del plan

Números tomados del análisis de 23 estados de cuenta únicos de Mountain America Credit
Union (dic 2024, todo 2025, ene–nov 2026) en cuenta de cheques, préstamos y Rewards Visa
Platinum. Esto es lo que alimenta los valores por defecto de `assets/js/config.js`.

## Deudas y cuentas al 19 de diciembre de 2026

Saldos leídos de la pantalla de MACU, no estimaciones. Son los valores por
defecto de `assets/js/config.js`; dentro de la app se recapturan cuando cambien.

| Deuda | Membresía | Saldo | Cupo | APR | Mínimo | Vence |
|---|---|---:|---:|---:|---:|---|
| Rewards Visa Platinum · L0001 | 6179 (Jose) | $9,416.88 | $15,500.00 | 12.74 % | $226.00 | 31 |
| Signature Loan · L0002 | 6179 (Jose) | $4,052.59 | — | 13.49 % | $340.82 | 24 |
| Auto Hyundai Santa Fe 2018 · L0040 | 6179 (Jose) | $7,676.34 | — | 6.24 % | $312.33 | 5 |
| Signature Loan · L0001 | **6041 (conjunta)** | $6,337.47 | — | 12.74 % | $370.51 | 20 |
| **Total capturado** | | **$27,483.28** | | | **$1,249.66** | |
| Apple Card · GS Bank | *falta capturar* | *falta* | *falta* | ~$173.00 |
| Credit First · CFNA | *falta capturar* | *falta* | *falta* | *falta* |
| Tarjeta de la esposa | $0.00 | *falta* | *falta* | *falta* |

| Cuenta | Saldo |
|---|---:|
| Money Market J&A · S0020 (conjunta) | $2,416.73 |
| MyFree Checking · S0050 | $165.95 |
| Primary Savings · S0001 | $0.00 |
| **Efectivo disponible** | **$2,582.68** |

El **"L01"** de los traspasos queda resuelto: el L0001 de la membresía 6179 es la
Visa. El otro Signature Loan vive bajo la membresía conjunta 6041, que nunca
aparece en los estados de la 6179, así que un `Transfer S20 TO L01 0001` solo
puede ser un pago a la tarjeta.

Dos cosas que saltan al ponerlo junto:

- **El neto es −$24,900.60.** Por cada dólar que tienen, deben casi diez.
- **La Visa y el loan conjunto tienen la misma tasa (12.740 %).** En empate, el
  plan ataca primero la tarjeta: el préstamo se amortiza solo y su saldo solo
  baja, mientras que la tarjeta es revolvente, puede volver a subir y además es
  la que mide el buró por uso de cupo.
- **El colchón no llega a un mes.** Un mes completo (gasto operativo al tope +
  mínimos de deuda) cuesta $4,424.35, y hay $2,582.68. Faltan $1,841.67. Por eso
  cualquier imprevisto termina en la Visa: no hay de dónde más.
- **El uso del cupo de la Visa es 60.75 %.** Ya no es el dato imposible de antes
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
