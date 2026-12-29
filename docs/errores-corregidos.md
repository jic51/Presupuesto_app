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


## Cuarta ronda: la casa es una sola (dos cuentas, dos tarjetas, un bolsillo)

Con lo que me contaste del hogar —cuenta tuya, cuenta de ella, cuenta conjunta,
tarjetas con cupos distintos, Merit Medical en vez de OX, Allstate que a veces es
el carro y a veces el apartamento, la gasolina siempre en Sam's, la colegiatura
cada semestre— salió otra tanda:

| # | Lo que fallaba | Corrección |
|---|---|---|
| 43 | **El saldo de deuda tomaba la foto más vieja, no la más nueva.** El comparador de los saldos capturados estaba escrito al derecho (`monthDiff(a, b)` mide de `a` hacia `b`), así que la lista quedaba al revés: con tus estados de dic-2024, ene y feb-2025 importados, en febrero la app mostraba el saldo de diciembre. | Comparador invertido y dos pruebas que lo fijan: el saldo de diciembre es el de diciembre y el de febrero es el de febrero. |
| 44 | La app contaba tu deuda como si fuera la única. Empezaste a usar la tarjeta de tu esposa (en $0) para que tu Visa no siguiera subiendo, y la app lo veía como una mejora. | `householdDebt` suma las dos columnas. Si una baja y la otra sube, sale en rojo: **"La deuda del hogar no bajó: solo cambió de tarjeta"**, con el total real. |
| 45 | Las tarjetas no tenían cupo, así que nada avisaba del uso del cupo (lo que de verdad mira el buró). | Cada deuda lleva `limit`. Barra de cupo en cada tarjeta, aviso pasando el 30% con el monto exacto al que hay que bajar, y aviso rojo si el saldo **no cabe** en el cupo. |
| 46 | El saldo de $9,040.42 que traía el plan no cabía en el cupo de $2,000 que decía el estado de feb-2025. | Se marcaba como dato imposible; **ya está resuelto**: el cupo real es $15,500 y el saldo $9,234.68, o sea 59.58 % usado. El aviso sigue para la próxima vez que un dato no cuadre. |
| 47 | No se veía de quién salía el dinero: todo era un montón. | "Quién puso y quién gastó" en el mes, por dueño de la cuenta (tuya, de ella, conjunta), con el porcentaje de cada uno. Y dice claro que mientras falten los estados de tu esposa el corte está **incompleto**. |
| 48 | `2.6` decía "Allstate" como si siempre hubiera sido tu seguro de carro. Antes fue Sun Coast/Unique, y Allstate también es el seguro del apartamento (muchas veces en el mismo cargo). | `2.6` ahora es "Seguro de auto" a secas, hay `2.8` para el del apartamento, y un cargo de Allstate entra con media confianza y la pregunta: *¿auto, apartamento o los dos?* |
| 49 | Zelle entraba, Venmo no. | Las categorías de entrada y salida dicen **Zelle / Venmo / Cash App**, y la cuenta también. |
| 50 | No había forma de saber si de verdad sale más barato cargar en Sam's. | Al registrar gasolina puedes anotar los galones del recibo. La app calcula el **$/galón** (no te lo pide: lo saca del monto entre los galones), y en el plan ves lo más barato, lo más caro, tu promedio ponderado y el precio mes a mes. |
| 51 | La universidad no existía en el catálogo: la colegiatura del semestre caía en "Educación", un gasto suelto. | Categoría **12 UNIVERSIDAD** (colegiatura con fondo propio, libros, cuotas). La colegiatura se junta mes a mes como el DMV. Lo que estaba en `8.6` se reasigna solo a `12.2`. |
| 52 | Un retiro de cajero o un depósito en efectivo se clasificaba como cualquier cosa. | `9.5 Efectivo retirado` y `1.8 Efectivo depositado`: se mueve de lugar, no aparece ni se desaparece. |
| 53 | Los depósitos que no reconoces se iban a "otro ingreso" y ensuciaban el total. | `1.7 Depósito sin identificar`, desmarcado por defecto: aparece aparte para que lo revises, no mezclado con tu sueldo. |

### Lo que falta de tu lado

- **Los estados de cuenta de tu esposa.** Sin ellos, "quién puso y quién gastó"
  solo cuenta lo tuyo, y la app lo dice en pantalla en vez de fingir que cuadra.
- **El cupo y el APR de la tarjeta de ella.** Si su tasa es más alta que la de tu
  Visa, mover el gasto a su tarjeta sale **más caro**, no más barato.
- **El APR y el mínimo del Loan MACU ID 01** ($6,627.02). Sin tasa no entra en el
  orden de avalancha: la app no puede saber si conviene pagarlo antes que la Visa.
- **Qué es "L01" en tus traspasos.** En MACU el 01 es el ID de tu Visa *y* el del
  Loan 0001. Los traspasos `TO L01` ahora se preguntan en vez de adivinarse: dilo
  una vez en la pantalla de revisión y queda aprendido.

## Quinta ronda: saldos reales del 17-dic-2026

| # | Lo que fallaba | Corrección |
|---|---|---|
| 54 | La app contaba las deudas pero no el dinero. Decir "debes $27,886" sin decir "y tienes $2,850" no es el cuadro completo. | `cashPosition`: saldo de cada cuenta (capturado por ti, no deducido de los movimientos), neto contra la deuda del hogar y colchón de un mes. |
| 55 | Nada avisaba si el colchón alcanza. | Aviso cuando el efectivo no cubre un mes completo (gasto al tope + mínimos), con cuánto falta. Y el aviso contrario: si sobra sobre el colchón, lo que cuesta al año tenerlo parado a la tasa de tu deuda más cara. |
| 56 | El **Loan MACU ID 01** ($6,627.02) no existía en el plan, y sus traspasos `TO L01` se contaban como pago a la Visa. | Deuda nueva con su categoría `10.8`. Los traspasos `TO L01` ya no se adivinan: en MACU el 01 es el ID de la Visa **y** el del Loan 0001, así que entran a media confianza con la pregunta. Los movimientos ya importados se marcan para revisión en vez de moverse solos. |
| 57 | Una deuda con saldo pero sin APR entraba al final del orden de pago sin decir nada, como si su tasa fuera 0 %. | Aviso propio: sin tasa no se puede saber a cuál pegarle primero. |
| 58 | En el estado de la tarjeta, el abono que la paga se leía como "devolución de un comercio". | Si el abono casa con una regla de pago a deuda, es el pago de esa misma tarjeta: interno, porque ya está registrado en la cuenta de donde salió. |

## Sexta ronda: lo que se ve mientras te mueves

| # | Lo que fallaba | Corrección |
|---|---|---|
| 59 | Al bajar en la tabla "Plan contra real" se perdían los títulos de las columnas: cada número quedaba sin saber si era mínimo, máximo, real o diferencia. | El renglón de títulos de **esa** tabla se queda pegado debajo del encabezado y las pestañas. Solo esa: las tablas cortas de arriba y de abajo siguen igual. |
| 60 | Para cambiar de sección había que subir hasta arriba. | Las pestañas se quedan pegadas debajo del encabezado. El alto del encabezado se mide de verdad (en el teléfono los botones se acomodan en dos renglones y mide el doble), así que nada queda tapado ni flotando. |

## Séptima ronda: la copia en la nube no se dejaba configurar

| # | Lo que fallaba | Corrección |
|---|---|---|
| 61 | **Pegabas lo que te da Firebase y no pasaba nada.** El lector agarraba desde la primera llave del texto —la de `import { initializeApp }`— hasta la última, así que intentaba leer como JSON medio archivo de código. Siempre fallaba, con cualquier proyecto. | Ahora se busca el objeto que **contiene `apiKey`** contando llaves, y si aun así no se puede, se arman los campos uno por uno. Acepta el bloque completo con imports y comentarios, solo el objeto, JSON pelado, comillas simples o una lista de variables de entorno. |
| 62 | **El error era invisible.** Un `<dialog>` modal vive en la "capa superior" del navegador: ningún `z-index` lo alcanza, así que el aviso salía *detrás* del diálogo. Desde fuera parecía que el botón Guardar no hacía nada. | Mientras haya un diálogo abierto, el aviso se escribe **dentro** del diálogo, en rojo, y al rato se devuelve el texto que estaba antes (por ejemplo el contador de "8 de 13 marcados"). |
| 63 | Al guardar, el panel se quedaba igual sin decir qué sigue. | Guardar ahora carga el SDK en ese momento (si algo está mal se ve ya, no al intentar entrar) y el diálogo avanza al paso 2 diciendo el nombre del proyecto. |
| 64 | Faltaba el paso del **dominio autorizado**. Firebase solo trae `localhost`, así que en GitHub Pages la entrada con Google falla con `unauthorized-domain` — y las instrucciones no lo mencionaban. | Paso propio en el asistente, con el dominio de donde está abierta la app y un botón para copiarlo. |
| 65 | En el teléfono con la app instalada no hay ventanas emergentes: el `signInWithPopup` fallaba y el `signInWithRedirect` de respaldo **se perdía**, porque nadie recogía el resultado al volver. | En modo instalado se entra por redirección desde el principio, y al arrancar se recoge el resultado (`getRedirectResult`). |
| 66 | Si una subida automática fallaba (reglas sin publicar, sin internet), no se enteraba nadie. | El botón **Nube** lleva un punto: verde al día, ámbar pendiente, rojo falla, azul falta entrar. Y los errores de Firebase se traducen: reglas sin publicar, base sin crear, Google sin habilitar, dominio sin autorizar. |
| 67 | No había forma de comprobar que las reglas quedaron bien antes de confiarle los datos. | Botón **Probar conexión**: escribe un documento de prueba, lo lee, lo borra y te dice qué pasó. |
| 68 | Una llave de **cuenta de servicio** (acceso total al proyecto) se habría guardado en el navegador sin decir nada. | Se rechaza a propósito, explicando que esa no se pega en ningún lado. |
| 69 | Si no configurabas la nube, nada te recordaba respaldar. | Aviso al abrir (una vez) cuando llevas 14 días sin respaldar o nunca lo has hecho, y "Respaldar" deja su marca de fecha. |

## Octava ronda: hogar compartido y de dónde sale cada número

| # | Lo que fallaba | Corrección |
|---|---|---|
| 70 | La nube guardaba **el estado completo en un solo documento**. Con dos personas capturando, el último en subir borraba lo del otro: ella registraba el súper, tú la gasolina, y uno de los dos desaparecía. | Cada movimiento es ahora su propio documento, firmado con quién lo registró. Dos personas pueden capturar a la vez sin pisarse; solo chocarían editando el mismo movimiento, y ahí gana la edición más reciente. |
| 71 | No había forma de que dos cuentas vieran lo mismo: las reglas ataban los datos a un solo `uid`. | Hogar compartido: se invita por correo, se entra con un código, y las reglas dejan entrar solo a los correos de la lista. Cada quien usa su cuenta de Google. |
| 72 | Al crear el hogar, lo que ya estaba capturado se marcaba como "ya subido" sin haberse subido: el otro nunca lo veía. | Solo se marca como subido lo que de verdad vino del hogar, y al crear el hogar se suben de una vez los movimientos que ya tenías. |
| 73 | **Los traspasos entre cuentas propias inflaban el ingreso.** La app solo reconocía `Transfer S50 TO S20`; MACU los escribe de cinco formas más (`Home Banking Transfer`, `Transfer To S20`, `Transfer From S50`, `Overdraft Transfer`). Todo lo demás entraba como ingreso o como gasto. | Vocabulario completo, y en los dos sentidos: entre dos cuentas que la app lleva, es interno. Un pago por Zelle de otra persona sigue contando como ingreso, porque ese sí es dinero que entró. |
| 74 | Un ingreso de $32,000 en un mes de $3,600 no se podía explicar sin revisar movimiento por movimiento. | Panel **"De dónde sale el ingreso"**: cada peso con su nombre, cuánto es sueldo de verdad, cuánto es dudoso (traspasos, préstamos, depósitos sin identificar) y cuánto quedaría limpio. Botón "No es ingreso" con Deshacer. |
| 75 | La columna Vivienda mostraba $181 cuando la renta es de $1,215, sin explicar por qué. | Si el mes no tiene ningún pago de renta registrado, la app lo dice: se pagó desde otra cuenta que la app no tiene, y hay que registrarla o subir ese estado. |
| 76 | **Editar un movimiento te mandaba al principio.** La app repintaba todo y la lista volvía al primer movimiento del mes: había que bajar y buscar otra vez dónde ibas. | Repintar ya no te mueve: se guarda dónde estabas (la página y el cajón de movimientos, que tiene su propio scroll) y se te devuelve ahí. En el teléfono, donde el formulario está muy arriba, sube lo mínimo para que lo veas y al guardar regresa exactamente al renglón que estabas leyendo, señalado un momento para que veas cuál cambió. |
| 77 | El "L01" de los traspasos se preguntaba en cada importación. | Resuelto con la pantalla de MACU: el L0001 de la membresía 6179 es la Visa, y el otro Signature Loan va bajo la membresía conjunta 6041, que nunca aparece en esos estados. Los que habían quedado marcados se devuelven solos a su sitio. |
| 78 | El Money Market figuraba como cuenta tuya y el loan 0001 como deuda tuya. | Son **J&A**: el Money Market y el Signature Loan de la 6041 son de los dos, y ahora salen en la columna conjunta del corte por dueño. |
| 79 | La tasa del loan conjunto estaba vacía y el préstamo se quedaba fuera del orden de pago. | Capturada del detalle de MACU: **12.740 %**, igual que la Visa. Ya no falta ninguna tasa, así que las siete deudas entran en la proyección. |
| 80 | Con dos deudas en la misma tasa, el orden lo decidía un número escrito a mano. | Empate de APR: primero la tarjeta. El préstamo se amortiza solo y su saldo solo baja; la tarjeta es revolvente, puede volver a subir, y es la que mide el buró por uso de cupo. |
| 81 | **Las reglas de Firestore solo se veían en el alta.** Quien ya tenía Firebase configurado no tenía ningún botón para volver a verlas, y las reglas cambiaron al llegar el hogar compartido: el error decía "publica las reglas nuevas" sin decir dónde estaban. | El bloque de reglas vive ahora en todas las pantallas de Nube: abierto como **Paso 1** antes de crear el hogar, y plegado cuando ya hay hogar o cuando todavía no has entrado. Con su botón de copiar. |
| 82 | Si al entrar fallaba en seco la búsqueda del hogar, se caía el resto del manejador y la pantalla de Nube se quedaba diciendo "entra con Google" con la sesión ya abierta. | Esa llamada va dentro de un `try`: pase lo que pase, la pantalla se repinta con tu sesión. |
| 83 | **`attr is not defined`.** Al agregar el correo de Antonella, el renglón de un miembro que no eres tú llamaba a `attr()` sin su módulo (`U.attr`). La invitación sí se guardaba, pero la pantalla reventaba al dibujarla y se quedaba el HTML viejo: parecía que el correo no se había agregado, y tras recargar decía "entra con Google" con la sesión abierta. | Corregido. Probado con un hogar de dos correos, uno dentro y otro invitado sin entrar: el renglón sale como "invitada, falta que entre". |
| 84 | Si dibujar la pantalla de Nube fallaba, el error salía como si viniera de la nube y la pantalla se quedaba con lo de antes. | Ahora el fallo se muestra donde pasó, con su mensaje, y el resto de la app sigue viva. |
| 85 | La nota de `unauthorized-domain` estaba suelta en la pantalla de entrada y se leía como un error, aun con el dominio bien puesto. | Plegada bajo "¿Google no te deja entrar?". |
| 86 | **El teléfono se quedaba con la versión vieja y no había cómo saberlo.** El service worker ya pedía red primero, pero una app instalada casi nunca se cierra del todo: nunca buscaba si había algo nuevo, y la pantalla no decía qué versión estaba sirviendo. | La app busca actualización al abrir, cada vez que vuelves a ella y cada media hora. Cuando hay una, sale una barra amarilla con **Actualizar ahora**. En Ayuda se ve la versión que de verdad está sirviendo el service worker (no la que dice el código) y hay un botón **Buscar actualización** para forzarlo. |
| 87 | **El teléfono arrancaba vacío aunque fuera la misma persona y la misma cuenta.** La configuración de Firebase vive en el `localStorage` de cada navegador: sin ella no hay sesión, sin sesión no hay nube, y la app no decía que faltaba ese paso. Había que volver a sacarla de la consola de Firebase. | Botón **Copiar configuración** en la pantalla de Nube, con la explicación de que cada dispositivo la necesita una vez. Se copia, se manda por WhatsApp y se pega en el otro aparato. |

## Novena ronda: la nube solo despertaba al abrir su ventana

| # | Lo que fallaba | Corrección |
|---|---|---|
| 88 | **La app solo se conectaba a Firebase al abrir la ventana de Nube.** Hasta entonces no subía lo que capturabas ni escuchaba lo que capturaba el otro. En un hogar compartido eso significa que el movimiento de ella no llegaba nunca si tú no abrías esa ventana, y lo que tú capturabas se quedaba esperando. | Se conecta al arrancar la app, siempre que haya configuración guardada. Sin internet no molesta: funciona igual y se reintenta solo. |
| 89 | **Si la sesión se caía, nada lo decía.** Solo cambiaba un puntito de color en un botón. Se podía capturar durante días creyendo que se compartía. | Barra roja arriba: *"No estás conectado a la nube: lo que captures aquí no lo verá nadie más"*, con botón para entrar. Sale solo cuando la sesión ya se resolvió, no mientras carga. |
| 90 | En un hogar, el puntito decía "al día" aunque nadie estuviera escuchando: no llegaba nada del otro y no se notaba. | Sin escucha viva, el puntito pasa a ámbar y lo dice. |
| 91 | Cuando no había nada que subir, la subida no anotaba que estaba al día: el puntito se quedaba ámbar para siempre tras recibir un cambio del otro. | Nada que subir también se anota como al día. |

## Décima ronda: las cuentas dejan de estar escritas en el código

| # | Lo que fallaba | Corrección |
|---|---|---|
| 92 | Los nombres de las cuentas eran genéricos y no decían de quién eran ("Cuenta de mi esposa", "Cuenta conjunta"): con once cuentas en una lista plana había que adivinar. | Nombres reales y **tres grupos**: conjuntas arriba, luego Antonella, luego Jose. En el formulario de captura y en la revisión de estados de cuenta. |
| 93 | `OWNERS` decía "Yo" y "Mi esposa". En un hogar compartido los dos miran la misma pantalla: "yo" cambia de persona según quién abra la app. | Nombres propios: Jose, Antonella, Conjuntas (J&A). |
| 94 | **Las cuentas vivían solo en el código.** Para renombrar una, ocultar la que no usan o agregar un banco nuevo había que editar `config.js` y publicar. | Tarjeta **Cuentas de la casa** en la pestaña Plan: renombrar, cambiar de dueño, ocultar y agregar. Se guarda en el estado, así que viaja a la nube y al respaldo, y se une por id entre los dos (si él renombra una y ella oculta otra, quedan las dos cosas). |
| 95 | Faltaba la Apple Card de Antonella. | Agregada como cuenta y como deuda (falta su saldo y su APR), con su sub-ítem de pago 10.9. |

## Ronda 11 — 24-dic-2026

**96. "Ingreso extra" servía para todo y por eso no decía nada.** La columna
Estado marcaba igual el cheque de nómina, el Zelle que te devuelven, la venta
de DoorDash y el préstamo del banco. Tres de esos cuatro no son dinero ganado.
Ahora cada renta de ingreso trae su propio texto en el catálogo: *Cobrado*,
*Ganado aparte*, *Te lo devolvieron o te lo mandaron*, *Deuda nueva, no
ganancia*, *Falta averiguar qué es*, *Ojo: puede estar contado dos veces*. La
columna dejó de llamarse **Estado** y se llama **Cómo va**, porque lo que ahí
aparece no son estados sino comentarios de distinta naturaleza.

**97. Editar un tope en "Plan, fondos y recortes" te devolvía al principio.**
El repintado guardaba el scroll de la página y el del cajón de movimientos,
pero no el de las otras seis tablas con scroll propio (topes, cuentas, fondos,
recortes, gasolina). Ahora se guardan todos, en orden, y se devuelven igual.
Verificado: página en 1600 px y tabla en 420 px, antes y después de guardar un
tope; el valor queda escrito.

**98. Faltaba el diezmo, y no se puede poner en un número fijo.** Nueva
categoría **13. DIEZMOS Y OFRENDAS**. El tope del diezmo no es una cantidad:
es el **10% de lo que entró**, y se recalcula solo cuando entra más dinero.
Para eso el catálogo acepta `pctIncome` y el motor calcula el *ingreso limpio*
del mes — lo que de verdad se ganó, sin préstamos, sin depósitos por
identificar y sin lo que solo te devolvieron. El estado dice *Falta $80.00* o
*Al día*, no "excedido", porque lo que importa es si ya está pagado todo lo que
corresponde.

**99. Arreglar la lavadora no es un gasto fijo del hogar.** Nueva renta **2.9
Arreglos y reparaciones del hogar**, que sale del nuevo fondo `f_hogar`
($25/mes). Antes esto caía en "2.7 Otro pago fijo del hogar" y ensuciaba el
promedio de gastos fijos con algo que aparece sin avisar. El aporte total a
fondos pasa de $160 a $185 al mes.

**100. El importador no conocía ninguna de las dos.** Reglas nuevas: *tithing*
y *diezmo* a 13.1 con certeza; la iglesia a 13.1 con 0.8 (porque el mismo
cargo puede ser ofrenda); *fast offering* a 13.2; donaciones a 13.3 con 0.7; y
plomería, electrodomésticos, HVAC y calentador de agua a 2.9 con 0.85.

**101. "No cuadra" en rojo los 37 meses, y sin decir qué significa.** La
etiqueta salía cuando el ingreso proyectado no cubría el **máximo** de todos
los topes a la vez — gastar el tope de la renta *y* el del teléfono *y* el de
comida rápida *y* el de todo lo demás, el mismo mes. Eso casi nunca pasa, así
que la etiqueta salía siempre y dejó de significar nada. Encima estaba pegada
a la columna **Presupuesto**, que es otra cosa (lo que va a deudas), así que
se leía como "este número está mal".

Ahora son tres situaciones, no dos:

- **holgado** (sin etiqueta): cuadra aunque gastes el máximo de todo.
- **ajustado** (ámbar): cuadra si te quedas cerca del mínimo de tus topes.
  Antes esto se marcaba en rojo igual que el caso de abajo.
- **faltan $X** (rojo): no alcanza ni gastando el mínimo. Ese es el único caso
  en el que de verdad hay que recortar, y ahora dice cuánto.

El tooltip de cada mes trae las cuentas completas, y debajo de la tabla hay
una leyenda que explica la columna. El aviso de la pestaña Hoy se partió
igual: alarma roja solo cuando no alcanza ni portándose bien, y aviso ámbar
("mes ajustado: cuida los topes") en el caso de en medio.

**102. Las etiquetas rápidas no hacían lo mismo que el menú.** Elegir
"Gasolina" en el menú de categorías abría la caja de **galones** y **precio
por galón**; elegirla tocando la etiqueta de abajo, no. La causa: escribir el
`.value` de un `<select>` desde el código **no dispara su evento `change`**, y
de ese evento cuelga todo lo que depende de la categoría. El menú lo dispara
porque lo toca una persona; la etiqueta lo escribía a mano.

Arreglado con un solo camino, `elegirCategoria()`, que escribe el valor *y*
dispara el evento. Lo usan la etiqueta y el editar de un movimiento, así que
lo que se cuelgue mañana del cambio de categoría funciona por los dos lados
sin tocar nada más.

El error no estaba en más sitios: la única etiqueta que llena el formulario es
esa (las de días de pago son decorativas). Pero para que no vuelva, hay dos
guardianes: `tests/ui.test.js` falla si alguien escribe el valor del select
por su cuenta, y `tests/manual/etiquetas.js` lo comprueba en un navegador de
verdad, incluido guardar por etiqueta y volver a editar.

## Ronda 12 — 26-dic-2026 · primera pasada de "que se entienda"

**103. Tres frases distintas para el mismo hecho, en la misma pantalla.** La
casilla de arriba gritaba *"FALTAN $257.12 para que el mes cuadre"*, el cuadre
decía *"EL MES NO CUADRA"* y el aviso de abajo decía *"Mes ajustado: cuida los
topes"*. Las tres hablaban del mismo mes. Quedó una sola fuente: el veredicto
del motor manda en los tres sitios. Y en un mes **ajustado** la casilla ahora
enseña el margen del **mejor** caso ($189.34, lo que te queda si te portas
bien) en vez del peor en negativo, porque esa es la cifra con la que se puede
hacer algo.

**104. La pantalla llena de letra chica que nadie lee dos veces.** Cada
renglón de la tabla del mes llevaba su pista debajo: **62 líneas** de texto
permanente solo en esa tabla, más las de los fondos y los párrafos de "cómo
funciona esto" al principio de cada tarjeta. Todo eso pasó detrás de un icono
**i**: se pasa el cursor en la computadora, se toca en el teléfono. La burbuja
vive pegada al `<body>` y no dentro de la tabla, porque dentro la cortaría el
scroll; se coloca sola arriba o abajo según el espacio y nunca se sale por el
lado en el teléfono.

Lo que **no** se escondió: los avisos que dependen de tus datos (falta un
saldo, el fondo quedó sobregirado, hay cargas de gasolina sin galones). Esos
tienen que verse.

**105. Los diálogos se cerraban con una palabra al fondo.** Ahora cada uno
tiene su **✕** arriba a la derecha, como cualquier ventana. "Cerrar" en la
nube desapareció; "Cancelar" se quedó solo donde cancelar significa algo
distinto de cerrar (importar, capturar un saldo).

**106. En el teléfono, editar te dejaba mirando el movimiento.** La corrección
de la ronda 7 arregló que la pantalla saltara hasta arriba, pero se pasó al
otro extremo: quedabas viendo el renglón y el formulario estaba muy por
encima, fuera de vista. Ahora sube al formulario con el campo del monto
visible bajo el encabezado, y al guardar vuelve exactamente al renglón que
estabas leyendo. En la computadora no se mueve nada, porque ahí el formulario
ya está al lado.

## Ronda 13 — 28-dic-2026 · segunda pasada de "que se entienda"

**107. La lista del mes enseñaba un número que no significaba nada.** El
encabezado decía *"15 registros · $5,229.36"*, y esa cifra era la suma de
ingresos **y** gastos juntos: ni lo que entró ni lo que salió. Ahora son dos:
*"15 movimientos · entró $3,055.81 · salió $2,173.55"*.

**108. Nombres de contador en las casillas.** *"Gasto operativo real"* no le
dice nada a nadie fuera de una contabilidad. Quedaron así, con la explicación
larga detrás del icono **i**:

| antes | ahora |
|---|---|
| Ingreso del mes | **Entró este mes** |
| Gasto operativo real | **Gastado en vivir** |
| Saldo real a hoy | **Te queda a hoy** |
| Dudoso | **No es dinero ganado** |
| Ingreso limpio | **Ingreso de verdad** |

*Te queda a hoy* aclara en su icono lo que más se presta a confusión: **no es
el saldo de tu cuenta en el banco**, solo cuenta lo de este mes.

**109. "S3" en la lista de movimientos.** Era la semana del mes y no lo decía.
Ahora pone *sem 3*, y el semáforo explica en su icono por qué las semanas van
del 1 al 7, del 8 al 14 — y no de lunes a domingo.

**110. Tres avisos seguidos diciendo lo mismo.** *"Falta el saldo de Apple
Card"*, *"Falta el saldo de Credit First"*, *"Falta el saldo de Apple Card
Anto"*: tres renglones idénticos en un muro de nueve avisos. Ahora es uno:
*"Faltan 3 saldos por capturar: Apple Card, Credit First, Apple Card Anto"*,
con lo que de verdad importa — que sin ellos la proyección y la fecha de
salida salen optimistas. Con una sola pendiente vuelve el aviso detallado de
esa deuda, con su nota completa.

**111. El importador hablaba en su propio idioma.** *"Internos"* pasó a
**Traspasos**, con su explicación; *"Interno · no es gasto"* a *"Traspaso
entre tus cuentas · no entra"*; *"Duplicado"* a *"Ya lo tienes"*; y la columna
*Estado* a **Qué es**, igual que en la tabla del mes. Las cinco casillas de
arriba llevan ahora su icono **i**.

## Ronda 14 — 28-dic-2026 · los datos de Jose

**112. "6 cargas" cuando solo cargó 2.** La columna *Cargas* contaba **todos**
los movimientos de gasolina del mes, trajeran galones o no. En diciembre había
6 movimientos y solo 2 con galones anotados, así que la app decía que había
cargado seis veces. Ahora la columna se llama **Cargas medidas** y cuenta solo
las que traen galones; las demás salen al lado como *+4 sin medir*.

Y, lo que faltaba para poder resolverlo: debajo aparece **la lista de esos
gastos**, con fecha, comercio, monto y un botón *Revisar* que abre cada uno.
Así se ve de una vez si se te olvidó anotar los galones o si algo entró a
gasolina que no era gasolina. Sin esa lista la pregunta no tenía respuesta
dentro de la app.

El precio por galón del mes ya se calculaba bien (solo con lo medido); lo que
mentía era el conteo.

**113. El mismo comercio contado como cinco.** El banco escribe *SAMS CLUB*,
*SAM'S CLUB #4721 WEST JORDAN UT*, *Sam's Club* y *SAMS FUEL 4721*, y la tabla
de comercios agrupaba por el texto crudo en minúsculas: cuatro filas para un
solo sitio, y ninguna decía cuánto se gasta de verdad ahí. Igual con *WM
SUPERCENTER* y *WALMART.COM*.

Ahora hay un **nombre canónico**: se le quita el ruido (número de tienda,
ciudad, estado, fechas pegadas), se pasa por una tabla de unos 45 comercios
conocidos, y lo que no esté en la tabla se queda con su nombre limpio y en
mayúscula inicial. *SAMS CLUB* y *Sam's Club* suman juntos; *SAMSUNG* no se
traga por *Sam's*.

Cada fila lleva su icono: *"El banco lo escribió de 4 maneras: …"*.

**114. Y lo que la tabla no acierte, lo une él.** Bajo la tabla de comercios,
*"¿Dos nombres son el mismo sitio?"*: dos listas y un botón. Se guarda en el
estado, viaja a la nube y al respaldo, vale para todos los meses y se puede
deshacer. Ningún catálogo de nombres va a cubrirlo todo; esto sí.

## Ronda 16 — 28-dic-2026

**120. La versión no llegaba a los navegadores.** El `sw.js` se quedó con el
número de caché anterior, así que el contenido nuevo estaba publicado pero el
service worker seguía sirviendo la copia vieja. Regla para la próxima: **el
número del `CACHE` se sube en su propio paso**, antes del commit, nunca dentro
del mismo comando. Si ese paso falla, se ve.

**121. El ingreso del mes salía ordenado por monto.** Los cheques de una
quincena quedaban mezclados con los de otra y no se podía seguir el hilo de lo
que fue entrando. Ahora va por fecha, lo último arriba; si dos cayeron el mismo
día, primero el mayor, para que no bailen al repintar. Igual la tabla de
"gastos que parecen traspasos".

**122. Devoluciones: que te paguen lo que adelantaste no es ganar dinero.**
Adelantas un gasto con tu tarjeta y te lo reembolsan después. Contarlo como
ingreso hace creer que ganaste de más, y sobre el ingreso se calcula el
diezmo, el margen y todo lo demás.

Lo correcto es que **cancele el gasto**, no que sume al ingreso. En el
formulario hay una casilla: *"Me devolvieron este dinero (resta del gasto, no
suma al ingreso)"*. Se guarda en la **misma categoría en que pagaste**, en
negativo: si en una categoría hay $200 de gastos y entra una devolución de
$130, esa categoría queda en $70, el ingreso no se mueve, y el dinero vuelve a
estar disponible solo. En la lista sale con su insignia *devolución*.

Un negativo en una categoría de ingreso no significa nada, así que ahí se
endereza al guardar.

## Ronda 17 — 28-dic-2026

**123. El texto que no estaba dentro de ningún sitio.** En un mes histórico, el
aviso *"Mes histórico — Esto ya pasó: aquí solo ves en qué se fue el dinero…"*
salía desarmado: una columna de letras de 17 píxeles de ancho, pegada al borde
izquierdo y medio tapada por las casillas de arriba.

La causa es de las que dan rabia: el icono de ayuda que se añadió en la ronda
13 se llamaba `.info`. Los avisos ya usaban `class="note info"` para su nivel
informativo desde mucho antes. El aviso casaba con las dos reglas, así que se
quedaba con el tamaño del **iconito redondo**: 17 píxeles. Ningún error en la
consola, ninguna prueba en rojo; solo un aviso aplastado que parecía texto
suelto.

El icono ahora se llama `.ayuda`, que no choca con nada. Verificado: el aviso
pasó de 17 px a los 1068 px de su tarjeta en escritorio y a 371 px en el
teléfono.

Y una prueba nueva **falla si algún estilo vuelve a apoderarse de `.info`**,
porque esa clase ya tenía dueño. Un nombre de clase nuevo tiene que ser nuevo
de verdad: en un proyecto sin framework no hay nada que avise de un choque.

**124. La casilla de devolución estaba sin estilo.** El cuadrito y su texto
salían uno encima del otro, como el resto de los campos del formulario, que
ponen la etiqueta arriba. Ahora van en la misma línea.

## Ronda 18 — 28-dic-2026

**125. Las preguntas las hacía el navegador.** `confirm()` sale con el nombre
del sitio arriba —*"jic51.github.io says"*—, con los botones del sistema y sin
nada de la app: parece un aviso de otra parte, y en un momento delicado
("¿borro todo?") eso es justo lo contrario de lo que quieres.

Ahora hay un `<dialog>` propio: mismo tipo de letra, mismos botones, mismo
borde que el resto. Cada pregunta trae su título, su texto, y el botón de
aceptar dice lo que va a hacer —*"Sí, marcarlos"*, *"Sí, eliminarla"*,
*"Guardarlo igual"*— en vez de un "OK" que no dice nada. Lo que destruye sale
en rojo.

Doce preguntas convertidas: guardar un duplicado, marcar traspasos, deshacer
uniones de nombres, eliminar una cuenta, restaurar topes, quitar a alguien del
hogar, salir del hogar, volver al proyecto de la app, cancelar una importación,
importar un respaldo, bajar de la nube y borrar todo.

Tres detalles que no se ven pero importan:

- **El foco empieza en Cancelar.** Si vienes dándole a Enter, no destruyes nada.
- **Escape y el clic fuera cancelan**, nunca aceptan.
- **La respuesta se ejecuta en la cola, no en el mismo instante.** Cerrar un
  `<dialog>` deja un evento `close` pendiente; si la respuesta abre otra
  pregunta —borrar todo pide dos— ese evento llegaría a la nueva y la cerraría
  sola. Con un `setTimeout(…, 0)` la segunda pregunta sobrevive.

Queda un `confirm()`, dentro de `preguntar()`, para un navegador sin `<dialog>`:
mejor una ventana fea que perder la función. Una prueba falla si aparece
cualquier otro.

## Ronda 19 — 28-dic-2026 · el simulador

**126. El simulador no decía para qué servía.** Tres campos vacíos y nada más.
Nadie escribe un número en un campo que no sabe qué hace, y menos en la
pestaña de deudas. Ahora el encabezado dice *"no cambia nada: solo te enseña el
resultado"*, y detrás del icono está lo demás: que es para ver si vale la pena
el esfuerzo **antes** de hacerlo, y que nada se guarda.

**127. Vacío parecía roto.** Sin un número escrito no aparecía ninguna tabla,
así que la pantalla no reaccionaba. Ahora dice: *"Escribe un número arriba —o
toca uno de los botones— y aquí abajo te digo cuántos meses te adelanta y
cuánto interés te ahorra."*

**128. Nadie va a teclear para probar.** Cuatro botones de un toque: $50 al
mes, $100 al mes, **tu cheque extra** y borrar la prueba. El del cheque sale
del promedio real de sus cheques, no de un número escrito a mano, y es
exactamente la palanca de los meses de cinco cheques que el instructivo
menciona desde el principio sin dar forma de probarla.

**129. El resultado era una tabla de números sueltos.** Decía *"Ganas · 7 meses
menos · $2,884.00 de interés"*, que ni es español ni dice qué hacer. Ahora:

```
Como vas hoy     27 meses más, hasta Feb 2029     $5,670.76 de interés
Si abonas eso    25 meses más, hasta Dic 2028     $5,006.45 de interés

Sales 2 meses antes y te ahorras $664.31 de interés.
Para hacerlo de verdad, registra ese abono en 10.5 Abono extraordinario
cuando lo pagues.
```

Y los casos que antes quedaban mudos: si no adelanta un mes completo lo dice
igual ("No adelanta ningún mes completo, pero te ahorras $X"), y si la cantidad
no alcanza para nada, lo dice ("Con esa cantidad no cambia nada: prueba con
más") en vez de enseñar ceros.

**130. "Extinción de la deuda — método avalancha".** *Extinción* suena a
trámite y *avalancha* es jerga que nadie tiene por qué saber. El título es
**"Cómo se va acabando la deuda"**, y detrás del icono está el método en
palabras: se paga el mínimo de todas, lo que sobra va completo a la de tasa
más alta, y cuando esa cae su pago entero pasa a la siguiente — cada deuda que
muere engorda el pago de la que sigue. Incluye por qué, en un empate de tasa,
primero la tarjeta: su cupo se libera y eso ayuda al score.

## Ronda 20 — 28-dic-2026 · el histórico y la tabla del mes

**131. El tope semanal partía el renglón en tres.** La columna *Detalle* traía
*"$30.00–$40.00/sem × 5"* y debajo *"2 mov."*: tres líneas de texto en una
columna estrecha, al lado de un nombre y una barra que tenían sitio de sobra.

El tope semanal se fue **debajo de la barra azul**, en letra pequeña: es un
dato de apoyo, no un titular. La columna se quedó solo con el número de
movimientos y pasó a llamarse **Movs.** Pedido suyo, y tenía razón.

**132. El histórico eran 37 renglones de números sin una palabra.** Cada
casilla trae dos cifras apiladas —el plan arriba en gris, lo real abajo en
negrita— y en ningún lado se decía cuál era cuál. Dos números sin nombre no son
un dato, son un acertijo.

Ahora, encima de la tabla: un **titular** (*"De los 2 meses del plan que ya
tienes capturados, 2 cerraron dentro del gasto total planeado"*) y una
**leyenda** que dice qué es cada cifra y qué significa cada color. Debajo, la
leyenda de los cuatro sellos.

**133. "En plan" podía estar mintiendo.** El sello comparaba el gasto total
contra el tope total, así que un súper de $900 contra un tope de $150 se
compensaba con un auto en $0 y el mes salía *"en plan"*. Cierto en el total,
falso en lo que importa.

Ahora el sello dice **"dentro del total"** o **"pasaste el total"** —lo que de
verdad mide— y debajo cuenta las categorías disparadas: *"2 categorías por
encima de su tope"*. El titular lo explica: *"el total puede cuadrar porque una
se compensa con otra"*.

**134. Dos columnas se llamaban casi igual.** *Deuda* era el pago del mes y
*Deuda total* el saldo que quedaba: el mismo nombre para dos cosas distintas.
Ahora son **Pagado a deuda** y **Deuda que queda**. *Auto y resto* pasó a
**Auto, salud y lo demás**, *Ingreso* a **Entró**, *Vivienda* a **Casa** y
*Estado* a **Cómo quedó**, que es como se llama en la tabla del mes.

## Ronda 21 — 28-dic-2026 · "no entiendo esta sección"

**135. Deudas que no existen.** El catálogo traía tarjetas vistas en los
estados de cuenta que resultaron no ser deudas. Mientras la app las daba por
vivas reservaba su mínimo cada mes, pedía su saldo una y otra vez y dejaba la
proyección marcada como optimista para siempre.

Ahora cada deuda sin saldo trae un botón **"No tengo esta deuda"**. Al
marcarla: deja de reservarse su mínimo, sale de la proyección y el aviso de
saldos faltantes deja de nombrarla. Se guarda en los ajustes y viaja a la nube.
Si algún día la usa, captura su saldo y vuelve.

**136. "Recuperable al mes" prometía algo imposible.** La tabla comparaba su
promedio contra el tope que él mismo puso y llamaba *recuperable* a la
diferencia. Él lo dijo mejor que nadie:

> *"es obvio que si no gasto puedo ahorrar eso, pero necesito comer y necesito
> la gasolina para ir al trabajo"*

Y tenía razón dos veces. Un tope de $40/semana en el súper cuando lleva medio
año gastando $142 no es un plan, es un deseo: prometerle $509 al mes de ahí es
prometerle algo que nunca ha hecho ni una vez.

**Lo que sustituye al deseo: su propio mejor mes.** Si en agosto gastó $310 de
gasolina y su promedio es $388, esos $78 son alcanzables — ya los alcanzó, y la
app dice en qué mes, para que pueda comprobarlo. No hay que creerle nada a
nadie: está en sus datos.

La tabla ahora es: **Gastas al mes · Tu mejor mes · Si lo repites**, y el total
se llama **"al mes, sin dejar de vivir"**.

**137. Y lo que el tope dice de ti.** De la misma cuenta salen las dos
recomendaciones que él pidió, en una tarjeta nueva, *"Topes que no cuadran con
tu realidad"*:

- **El tope no es real** — *"Ni en tu mejor mes bajaste de $520 y el tope son
  $275. Sube el tope a $104/semana y recorta donde sí puedas: un tope que nunca
  cumples no te avisa de nada."*
- **Te sobra** — *"Llevas 5 meses gastando $18.80 con un tope de $25. Baja el
  tope a $20 y manda $6.20 al mes a la deuda: ese dinero ya está libre, solo
  que apartado."*

Nada se aplica solo. Son cuentas; las decide él.

**138. Un mes sin capturar no es un mes sin gastar.** El promedio dividía entre
los 6 meses de la ventana aunque solo 5 tuvieran movimientos, y eso bajaba la
cuenta y hacía parecer que gasta menos de lo que gasta. Ahora solo cuentan los
meses con datos. Y con un solo mes registrado no se inventa un "mejor mes":
ese mes es a la vez el promedio y el mejor.

**139. "Cómo te fue en Dic 2026".** Lo que pidió: cuánto ganó, cuánto gastó,
cuánto pagó de deuda y si alcanzó. Los datos ya estaban, repartidos en cuatro
pantallas — y repartidos no se leen. Ahora, una tarjeta:

```
Entró                 $3,600.00   todo lo que de verdad ganaste
− Viviste con         $1,715.00   renta, luz, súper, gasolina, salidas
− Pagaste a deudas      $150.00   tarjetas y préstamos
− Ahorraste             $100.00   lo que apartaste
TE QUEDÓ              $1,635.00   de este mes, sin contar lo que traías
```

Y debajo, **¿cubriste lo que cargaste?**, tarjeta por tarjeta: cargaste $500,
pagaste $150, **tu deuda subió $350**. Pagar el mínimo a tiempo no basta para
que una deuda baje; esto es lo único que la mueve, y hasta hoy había que
deducirlo de tres avisos sueltos.

## Ronda 22 — 29-dic-2026 · pagar deuda no es perder dinero

**140. "TE QUEDÓ" salía en rojo en un mes que cerró bien.** Número negativo en
un mes en que las tres tarjetas **bajaron**. La pregunta que lo destapó fue la
correcta: *¿lo que tengo ahora es más deuda o no?*

No. El error era de concepto: la resta metía los pagos de deuda y el ahorro
junto con el gasto de vivir. Pero **pagar una deuda no es perder dinero**: el
dinero sale de la cuenta y la deuda baja exactamente lo mismo. Y ahorrar
tampoco: el dinero sigue siendo tuyo, solo cambia de sitio. Sumarlos a la resta
hacía que un mes bueno se viera como un desastre.

Ahora la tarjeta tiene **dos preguntas separadas**, porque son dos preguntas:

1. **¿Ganaste o perdiste?** — *Entró* menos *viviste con*, y nada más. El
   resultado se llama **te sobró** (o *te faltó*), y es lo único que dice si el
   mes avanzó.
2. **¿Y a dónde fue?** — los pagos a deuda, el ahorro, y lo que se quedó en la
   cuenta. Si se mandó a deuda más de lo que sobró, lo dice: esa diferencia
   salió del dinero que ya había en el banco, **no es deuda nueva**.

La diferencia existía y era real; lo que estaba mal era llamarla "lo que te
quedó" y pintarla de rojo. Es dinero que ya se tenía y se usó para bajar deuda,
que es exactamente lo que se quiere hacer.

**141. Un número en rojo sin culpable no se puede corregir.** Cuando *te sobró*
sale negativo aparece **"Dónde se fue de más"**: las categorías que pasaron su
tope ese mes, de mayor a menor, con lo gastado, el tope y la diferencia.

**142. Y el párrafo de abajo tenía que cambiar con el mes.** *"Es tu colchón
pagando deuda"* es verdad en un mes que cerró bien. En un mes en que se gastó
más de lo que entró sería mentira: ahí lo que no alcanzó se quedó cargado en la
tarjeta, y el texto lo dice así, remitiendo a la lista de categorías de arriba.

Y si sobra y no se usa, también lo dice, con el recordatorio de mandarlo a
*10.5 Abono extraordinario*.

## Ronda 23 — 29-dic-2026 · el resumen que no cuadraba

**143. Dos bloques que no sumaban entre sí.** La tarjeta mostraba un subtotal
arriba y otro abajo, y los dos no cuadraban; el desfase se explicaba en un
párrafo. Un resumen que necesita un párrafo para cuadrar no cuadra. Y el
encabezado podía anunciar un sobrante en un mes donde salió más de lo que
entró.

Ahora es **una sola columna**: entradas arriba, salidas abajo, y la diferencia
con su nombre. Cuando sale más de lo que entra, el renglón se llama **TE FALTÓ**
y el texto dice que esa diferencia salió del saldo que ya había en las cuentas.
Hay una prueba que verifica que la columna cuadra sola.

**144. Faltaba la cuenta del mes típico.** Un mes con cinco días de pago da un
resultado mejor que la mayoría de los meses, que tienen cuatro. La tarjeta hace
ahora esa segunda cuenta: cheque promedio × días de pago típicos, menos el
gasto real de vivir, menos los mínimos de deuda. El gasto de vivir sale del
promedio de los meses capturados, no de la suma de los topes.

**145. "Tu deuda" cuando solo eran las tarjetas.** La tabla compara cargos
contra pagos, y los préstamos no admiten cargos, así que quedan fuera. El texto
decía "tu deuda" y no cuadraba con el total de la pestaña de deudas. Ahora dice
**"tus tarjetas"** y remite al resto.

**146. El cambio de deuda se medía contra el saldo de arranque.** Cuando el mes
anterior no tiene saldo capturado, `debtBalanceAt` cae al saldo inicial del
plan, que puede ser muy anterior. Restarlo y rotularlo *este mes* inventa un
salto que no ocurrió en ese mes.

Ahora `householdDebt` expone `previousIsSnapshot`, `changeIsMonth` y
`changeAllSnapshots`, y solo se dice *este mes* cuando todo lo comparado es una
medición real del mes anterior. Si no, se nombra el punto de comparación y
debajo se aclara qué mide.

**147. El colchón sumaba topes.** Los topes no describen ningún mes real: unos
quedan por debajo del gasto y otros por encima, y la suma salía por encima de
un mes completo de ingreso. Ahora `cashPosition` usa `vivirTipico` —el promedio
de los meses con movimientos capturados— más los mínimos, y la burbuja dice de
cuántos meses salió.

**148. "Neto" no se explicaba.** Pasa a llamarse **"Si pagaras todo hoy"**, con
una burbuja que explica que es el saldo de las cuentas menos la deuda total,
que en negativo es lo que quedaría debiendo, y que no es un gasto del mes.

**149. La tabla mes a mes se explicaba debajo de 37 filas.** Las dos preguntas
que genera —por qué el presupuesto es el mismo cada mes y por qué marca
*faltan* desde el primero— se contestan ahora **encima** de la tabla.

**150. Retirado `cutPlan`.** La UI ya usa `recortes`; `cutPlan` solo conservaba
el concepto de *recuperable* descartado en la ronda 21. Sus dos pruebas se
reescribieron contra `recortes`.

## Ronda 24 — 29-dic-2026 · un mes malo no puede mandar en la cuenta

**151. El promedio era el eslabón débil.** `vivirTipico` promediaba el gasto
operativo de los meses capturados. Un solo mes con un dato mal importado —un
estado de cuenta donde el saldo corriente se leyó como monto— se llevaba la
cuenta entera: cinco meses normales y uno disparado daban un "mes típico" que
no se parecía a ningún mes vivido, y de ahí salían tanto la fila *Vivir* del
mes normal como el colchón.

Ahora va por **mediana**. Un mes malo no la mueve. `recortes` tenía el mismo
promedio y el mismo riesgo —prometía recortar un dinero que nunca se gastó— y
también pasa a mediana.

**152. Y el mes malo se señala, en vez de esconderse.** Un mes que se sale más
del doble de la mediana queda **fuera de la cuenta** y se reporta aparte, con
cuántas veces un mes normal representa, y con la instrucción de ir a buscarlo
al histórico. La app no lo borra: eso lo decide el usuario.

**153. La comprobación de lógica, para cuando la mediana tampoco salva.** Si el
import ensució muchos meses, la mediana queda sucia también. Hay un invariante
que no depende de los datos: **nadie gasta en vivir mucho más de lo que ingresa,
mes tras mes, sin que la deuda explote.** `vivirTipico` compara ahora su
mediana contra la mediana del ingreso de esos mismos meses; si la supera en más
de 1.5×, marca `dudoso`.

Con `dudoso`, la app **se calla el número** en vez de soltar una sentencia
falsa: el renglón final dice *NO SE PUEDE CALCULAR*, el tile del colchón
muestra *—*, y en su lugar sale qué revisar y dónde. Dar una cifra alarmante
sacada de datos malos es peor que no dar ninguna.

**154. El número es auditable.** La fila *Vivir* trae un desplegable con los
meses que entraron en la cuenta, uno por uno, con el mes descartado marcado.
Nadie tiene por qué creerle a la app un número que sale de sus propios datos.

## Ronda 25 — 29-dic-2026 · el ancla no podía venir del import

**155. La comprobación de la ronda 24 no detectaba el caso real.** Comparaba el
gasto típico contra el ingreso típico de esos mismos meses. Pero **el mismo
error de import que infla una compra infla también un depósito**: si una línea
mal leída mete un saldo donde va un monto, lo hace en los dos sentidos. Gasto e
ingreso suben a la vez, la proporción entre ellos se mantiene, y la
comprobación no salta. Un histórico entero inflado pasaba por sano.

Hacía falta un ancla que **no venga del import**, y la hay: **los topes que el
usuario puso a mano**. Gastar más del doble de todo el plan junto, mes tras
mes, no es gastar de más: es que los movimientos no son lo que dicen ser.
`vivirTipico` marca `dudoso` por cualquiera de las dos vías y reporta en
`motivo` cuál saltó.

**156. Y la mediana tampoco bastaba.** Aguanta un mes malo, no seis. Cuando el
histórico viene inflado de punta a punta, la mediana queda tan sucia como el
promedio. Por eso la comprobación de lógica no es un extra del caso raro: es lo
único que separa un dato malo de una sentencia falsa.

**157. Desglose por mes, para poder encontrar al culpable.** Saber que un mes
marca una cifra imposible no sirve si no se puede ir a por el movimiento que la
causa. Cada mes del desplegable trae ahora **sus cuatro categorías con más
gasto**, con importes. Una categoría que se repite mes tras mes con cifras que
no se reconocen es el error, y se ve de un vistazo en vez de abrir seis meses
uno por uno.

## Ronda 26 — 29-dic-2026 · el cajón de sastre

**158. Encontrado el origen de los meses imposibles.** El desglose por mes de
la ronda anterior lo señaló a la primera: en los seis meses del histórico, la
categoría que más pesa es **"Gasto inoportuno / emergencia"**, con cifras de
miles cada mes. Ahí cae todo lo que el import no supo clasificar.

El problema no es que esa categoría exista: es que **cuenta como gasto de
vivir**. Si lo que hay dentro son pagos de tarjeta y traspasos entre cuentas
propias —que no son gasto, solo dinero cambiando de sitio— el mes entero
miente, y con él el colchón, el mes típico, el histórico y el plan.

**159. Herramienta para vaciarlo: por comercio, no por movimiento.** Tarjeta
nueva **"Lo que no está clasificado"**, que junta `9.1`, `9.5` y `1.7` de
**todos los meses a la vez** y los agrupa por comercio canónico, ordenados por
lo que pesan. Cada fila trae el selector de categorías y un botón *Mover los N*.

El mismo nombre mal clasificado se repite mes tras mes, así que arreglarlo por
comercio son unos cuantos clics y por movimiento son horas. Al mover, el `type`
se recalcula según la categoría destino (`debt`, `saving`, `income`,
`expense`), que es lo que hace que deje de contar como gasto de vivir.

**160. Y el diagnóstico apunta ahí.** Cuando los números salen `dudoso` y hay
algo en el cajón, el aviso deja de decir "busca el error" y pasa a decir **"ya
sé dónde está"**, con el número de movimientos, el total y la instrucción de
bajar a la tarjeta. Un diagnóstico que no dice dónde ir no sirve de nada.

`pesoCajon(state, mKey)` expone qué parte de lo que la app llama *vivir* viene
en realidad de ese cajón.
