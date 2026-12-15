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


## Segunda ronda: importación de estados de cuenta

El primer importador solo leía título y monto y dejaba todo marcado *clasificar*:
subir un estado costaba más trabajo que capturar a mano. Se reemplazó por
`classify.js` + `import.js`, y en el camino salieron estos errores:

| # | Error | Corrección |
|---|---|---|
| 21 | El importador no sabía de qué cuenta venía el archivo, ni el tipo de movimiento. | `detectAccount` lee el **encabezado** del estado; `classify` asigna categoría, cuenta y tipo (gasto / ingreso / pago de deuda / ahorro). |
| 22 | Buscar la cuenta en todo el texto hacía que un movimiento `APPLE CARD GSBANK PAYMENT` dentro del estado de **cheques** marcara el archivo entero como Apple Card: los 8 movimientos quedaban en la tarjeta equivocada. | `headerText()` descarta las líneas que empiezan con fecha antes de buscar. Probado en `tests/import.test.js`. |
| 23 | Un abono en la cuenta de cheques (la nómina) se marcaba *devolución*. | La devolución solo existe en un archivo de tarjeta, y nunca para una categoría de ingreso. |
| 24 | El abono `PAYMENT - THANK YOU` del estado de la tarjeta habría entrado como ingreso: inflaba el ingreso y contaba el pago dos veces. | Se marca **interno** y queda fuera por defecto. |
| 25 | Nada impedía importar dos veces el mismo archivo. | Clave `fecha + monto + comercio normalizado` contra lo ya capturado y dentro del propio lote. |
| 26 | `\bmcdonald\b` no reconocía `MCDONALDS`, ni `rancho market` a `RANCHO MARKETS`. | Las 37 reglas de comercio aceptan plural; auditado con un script sobre todas. |
| 27 | `New Balance` con más de 24 espacios hasta el número no se leía. | Se amplió el hueco permitido y el saldo se ofrece como *snapshot* de la deuda. |
| 28 | El selector de meses se construía **una sola vez** al cargar: aunque importaras 2025, el rango seguía en Dic 2026 y los movimientos quedaban invisibles. | `fillMonths()` se repinta en cada `render()` y el rango nace del movimiento más antiguo. |
| 29 | Un mes histórico mostraba fila de amortización ajena (`schedule[0]`), tope del plan y avisos tipo *"manda el cheque extra a deuda"* sobre algo que ya pasó. | Los meses anteriores a `PLAN.startMonth` muestran **—** en plan y deuda proyectada, y un aviso *Mes histórico*. |
| 30 | En el teléfono la tabla de revisión obligaba a arrastrar de lado para llegar a la categoría. | Cada movimiento se vuelve una ficha en pantallas ≤700 px. |
| 31 | El ámbar `#7a4e00` quedaba casi negro sobre fondo oscuro. | `--warning-text` por tema (contraste 8.7:1 o mejor en oscuro, 7.2:1 en claro). |
| 32 | Los diálogos se pegaban al borde izquierdo. | `margin: auto`. |

## Copia en la nube

No es un error corregido sino una pieza nueva, pero la decisión de diseño importa:
la nube es un **respaldo**, no la fuente de la verdad. Por eso:

- El SDK de Firebase (708 KB) vive en `assets/vendor/` y **no se descarga** si no
  activas la función: al abrir la app no sale ni una petición de red (verificado
  en Chromium interceptando el tráfico).
- `decide(local, remoto)` es una función pura y probada: nunca sobrescribe lo más
  nuevo con lo más viejo, y **se detiene a preguntar** si la copia remota es más
  reciente pero tiene menos movimientos — el caso en el que sincronizar a ciegas
  borraría trabajo.
- Una huella del contenido evita escrituras inútiles: cambiar el mes que estás
  viendo no es un cambio de datos.
- Las reglas de seguridad van en el diálogo, no en un enlace: sin
  `request.auth.uid == uid` la base quedaría abierta.


## Tercera ronda: contra los estados de cuenta reales

El lector anterior se probó contra estados que yo mismo armé imitando el formato.
Con cinco PDF reales de MACU (dic-2024, ene-2025, feb-2025, y dos de la Visa)
quedó claro que el formato verdadero es otro:

| # | Lo que fallaba | Corrección |
|---|---|---|
| 33 | Un PDF de MACU **no es una cuenta**: trae `PRIMARY SAVINGS - ID 01`, `MONEY MARKET - ID 20`, `MYFREE CHECKING - ID 50` y `SIGNATURE LOAN - ID 02` en ssecciones dentro del mismo archivo. El lector asumía una sola cuenta por archivo. | `parseMACU` sigue las secciones y cada movimiento sale con **su** cuenta. |
| 34 | El nombre del comercio **casi nunca está en el renglón del monto**. `Withdrawal Debit Card -3.21` no dice nada; el comercio viene en la línea siguiente (`GOOGLE *Google One`), igual que `TYPE: POWER BILL CO: ROCKYMTN/PACIFIC`. | Las líneas de continuación se pegan a la descripción antes de clasificar, y se tira la basura (`Entry Class Code`, números de referencia). |
| 35 | Las tablas de resumen del final (`Withdrawals and Other Charges`) repiten cada cargo con fecha y monto: se habrían contado dos veces. | Marcadores de fin de sección. |
| 36 | MACU mueve el sueldo entre cuentas propias todo el tiempo (`Transfer S50 TO S20`). Como las dos cuentas están en el mismo estado, importarlo inventaba un gasto y un ingreso que nunca existieron. | Traspaso entre cuentas propias = **interno**, en los dos sentidos. Lo ahorrado se ve en el saldo, no como movimiento. |
| 37 | El pago del préstamo aparece en la cuenta que pagó **y** en la sección del préstamo. | El de la sección del préstamo se marca interno: el pago se cuenta una vez. |
| 38 | El encabezado de tabla de MACU dice `DATE DESCRIPTION AMOUNT BALANCE`, que se parecía a un encabezado de CSV: los tres estados de cheques se iban por el lector de CSV y fallaban **en silencio**. | El formato del archivo manda; el CSV solo si de verdad viene separado por comas. |
| 39 | La sección del préstamo trae `***Annual Percentage Rate 13.490%***` y `Ending Principal Balance`: la app usaba un APR supuesto. | Se leen y se guardan como tasa y saldo reales de esa deuda. |
| 40 | Un depósito que no se entiende (p. ej. el desembolso de $10,000 de un préstamo) entraba como ingreso. | Lo que no llega a 0.4 de confianza **empieza desmarcado**: mejor que falte a que mienta. |
| 41 | `1.1` se llamaba "Cheque de nómina OX Glass LLC", pero los estados de 2024–2025 son de **Merit Medical**. | La categoría es genérica; el patrón va en el comercio. Y se agregaron `10.6 Pago Credit First (CFNA)` y `8.6 Educación` porque aparecen en tus movimientos reales. |
| 42 | `DoorDash` estaba como comida a domicilio; en tus estados es **ingreso** (trabajas con la app). | Las reglas miran el signo: DoorDash que entra es ingreso, DoorDash que sale es comida. |

### Sobre tus PDF

No están en el repositorio y no van a estarlo: traen tu nombre, tu dirección y
cada movimiento. Las pruebas de `tests/fixtures/` son **textos inventados** que
copian renglón por renglón la forma del estado, sin un solo dato tuyo.
