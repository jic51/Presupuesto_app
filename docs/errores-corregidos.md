# Errores del archivo anterior y cómo quedaron

Lista de lo que se encontró en `Finanzas_Pro_Control_Maestro_2026_2029.html` (la versión
generada antes) y qué hace esta versión en su lugar. Cada punto verificado: los de modelo
con el cálculo corrido en Node, los de código reproducidos en Chromium.

## Modelo financiero

| # | Error | Ahora |
|---|---|---|
| 1 | **El presupuesto no cerraba.** Con topes al máximo faltaban $315.83/mes; al mínimo sobraban $29.68, no los "$0–$50" prometidos. | El cuadre es una sección propia. Si falta dinero, lo dice con el monto exacto y en rojo. |
| 2 | **Faltaba la Apple Card** (~$173/mes detectados en los estados de cuenta). Con ella el déficit era de −$143 a −$489. | Es la cuarta deuda del catálogo. Si no capturas su saldo, su mínimo igual se reserva del flujo y la app avisa que falta el dato. |
| 3 | **Ingreso fijo de $3,200** con nómina semanal. Ocho meses al año tienen 4 cheques (~$2,802): déficit de $368 en cada uno. | El ingreso se proyecta contando los días de pago reales del mes y promediando tus últimos cheques. Los meses de 5 cheques se marcan como palanca. |
| 4 | **Pagar con tarjeta no subía la deuda.** Podías "cumplir" el presupuesto en verde mientras la Visa crecía. | Cada cuenta declara qué deuda afecta. Una compra con tarjeta sube el saldo y dispara un aviso con el monto exacto. |
| 5 | **La amortización ignoraba tus pagos reales**: solo leía la sub-categoría 7.4. | Los pagos a cualquier deuda (10.1 a 10.5) entran en la proyección del mes en que los registras. |
| 6 | **Saldos escritos en el código**, siempre desde dic 2026. A los 6 meses la tabla era ficción. | Capturas el saldo real cuando quieras; la proyección arranca del último capturado y lo dice en pantalla. |
| 7 | **$15,360 de presupuesto se evaporaban**: tras liquidar la deuda la tabla seguía mostrando $1,050 con $0 pagados. | El excedente de cada mes se acumula como ahorro, mes a mes, en su propia columna. |
| 8 | **Tres fuentes de verdad distintas** para el ahorro y los topes (schema, cuadro maestro y acumulado, con umbrales en meses distintos). | Todo sale del mismo catálogo y del mismo motor. En el histórico no hay un solo número escrito a mano. |
| 9 | **Topes en $0** para DMV, imprevistos y regalos: cualquier gasto normal dejaba el mes "Sobre Tope". | Fondos de reserva: aportas al mes y el gasto sale del fondo. La luz solo manda al fondo lo que pase de $150. |
| 10 | El orden de la avalancha estaba escrito a mano. | Lo decide el APR que captures. Con la Apple Card al 24.74% pasa a ser el objetivo número uno automáticamente. |

## Código

| # | Error | Ahora |
|---|---|---|
| 11 | **Inyección de HTML**: `merchant` y `note` entraban crudos a `innerHTML`. Con `<img src=x onerror=…>` el script se ejecutaba; un apóstrofo rompía la tabla. | Todo el texto del usuario pasa por `esc()`. Probado con la misma carga: se muestra literal y no se ejecuta. |
| 12 | **Un JSON corrupto dejaba la app en blanco** (`JSON.parse` sin `try/catch`). | Se archiva una copia del texto corrupto, la app arranca limpia y avisa. Probado: sigue abriendo. |
| 13 | **"Respaldar Datos" sin importar.** El respaldo no servía para nada. | Importar `.json`, exportar CSV e importar CSV del banco. |
| 14 | **La fecha no validaba contra el mes activo**: un movimiento con fecha de dic 2026 se guardaba en ago 2028. | No existe campo de mes. El mes y la semana se derivan de la fecha, siempre. |
| 15 | **El campo "Semana" era decorativo**: un gasto marcado "Semana 4" sumaba en "Semana 1". | No existe. La semana se calcula de la fecha (días 1–7, 8–14, 15–21, 22–28, 29–31). |
| 16 | **Pagar bien una factura fija salía en ámbar** (`real >= max*0.85`). | La regla del 95 % solo aplica a categorías variables y semanales. Un fijo dentro de su rango dice "Pagado". |
| 17 | **Ingresos en $0 decían "Meta cumplida"**, y un faltante de −$2,500 se pintaba en verde. | Estados propios para ingreso, y el color sigue el signo real. |
| 18 | **"Tope Máximo: $2,326.71"** escrito a mano; el real era $2,465.83. | No hay totales escritos a mano en ninguna parte. |
| 19 | Sin editar, sin confirmar al borrar, `id: Date.now()` colisionable, object URL sin liberar, fecha por defecto fija, mes activo no persistido. | Editar en el mismo formulario, borrar con **Deshacer**, ids con sufijo aleatorio, URL liberada, fecha de hoy, mes recordado. |
| 20 | Una sola vista, sin modo oscuro, tablas de 7 columnas sin scroll propio. | Cinco pestañas, claro/oscuro, tablas con scroll y encabezado fijo, y estilos de impresión. |

## Migración

Si tenías datos en la versión anterior, `storage.js` los traduce: los ids viejos
**chocan** con los nuevos (el antiguo `7.1 Pago Signature Loan` es hoy `7.1 IA y software`),
así que se detecta el formato por la presencia de los campos `month` y `method` y se
traduce antes de buscar en el catálogo. Un movimiento sin fecha recupera el mes de su
etiqueta, se le estima el día por la semana que tenía y queda avisado en pantalla para
que lo revises.
