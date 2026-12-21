# Finanzas Pro — Control Maestro

App de control financiero personal para una familia con **ingreso semanal variable** y
**gastos que no son iguales todos los meses**. Libro diario, topes por semana, fondos de
reserva para lo que cae una vez al año, y un plan de salida de deudas por el método
avalancha que se recalcula con los saldos reales que captures.

**Abrir la app:** https://jic51.github.io/Presupuesto_app/

En el teléfono, ábrela en el navegador y elige **Agregar a pantalla de inicio**: queda
como una app y funciona sin internet. En la computadora también puedes bajar el
repositorio y abrir `index.html` con doble clic.

No hay servidor, no hay cuenta, no se envía nada a ningún lado. Los datos viven en el
`localStorage` de tu navegador y se respaldan con un archivo `.json` que tú descargas.

---

## 1. Para qué sirve, en concreto

| Lo que necesitas | Dónde está |
|---|---|
| Saber cuánto entra en total cada mes | Pestaña **Hoy**: cuenta los cheques reales y proyecta los que faltan |
| Cuánto va en cada categoría y en cada salida | Pestaña **Mes**: plan contra real por sub-ítem, y la tabla de comercios |
| No pasarme en el súper y en salir a comer | **Semáforo semanal** con lo que queda de la semana, no del mes |
| Que los arreglos de carro, el DMV y el aceite no me descuadren | **Fondos de reserva**: aportas poco al mes, el gasto sale del fondo |
| Ver cuánto debo de verdad y cuándo salgo | Pestaña **Deudas**: saldos reales + avalancha + gráfica |
| De dónde sacar para pagar más rápido | Pestaña **Plan**: compara tu promedio real contra tus topes y lo ordena |
| Qué pasa si recorto o si llega el reembolso | **Simulador**: te dice cuántos meses antes sales y cuánto interés ahorras |
| Cuánto debemos **entre los dos**, no solo yo | Pestaña **Deudas**: deuda del hogar por dueño, con cupo usado de cada tarjeta |
| Quién puso y quién gastó este mes | Pestaña **Mes**: corte por dueño de la cuenta (tuya, de ella, la conjunta) |
| Si de verdad sale más barato cargar en Sam's | Pestaña **Plan**: $/galón de cada carga, el más barato, el más caro y tu promedio |
| La colegiatura del semestre sin que descuadre el mes | Categoría **12 UNIVERSIDAD** con fondo propio, como el DMV |

## 2. El diagnóstico que la app te va a repetir cada mes

Con los datos de 23 estados de cuenta MACU (dic 2024 – nov 2026) y los topes que trae
por defecto, estas son las cuentas reales:

| | Mes de **5 cheques** | Mes de **4 cheques** |
|---|---|---|
| Ingreso proyectado | $3,503.00 | $2,802.40 |
| Gasto operativo al **mínimo** | −$2,025.66 | −$2,025.66 |
| Fondos de reserva | −$160.00 | −$160.00 |
| Mínimos de deuda (incluye Apple Card) | −$1,052.15 | −$1,052.15 |
| **Queda** | **+$265.19** | **−$435.41** |

**Ocho meses al año tienen 4 jueves de pago.** En esos meses el presupuesto no cierra ni
gastando el mínimo en todo: faltan entre $360 y $435. Eso —no un gasto puntual— es lo que
hizo que la Visa pasara de $421.12 en junio de 2026 a $9,234.68 en diciembre. La tarjeta
estaba tapando un hueco estructural.

Con los saldos reales del 17-dic-2026 ($27,886.45 entre cuatro deudas capturadas) y el
gasto al mínimo, sales de deudas en **abr 2029 (29 meses)** pagando $2,162.25 de interés.
Aplicando $5,000 del reembolso de febrero en 2027 y otros $5,000 en 2028 sales en
**jun 2028: 10 meses antes y $908.78 menos de interés**.

> Ese interés está **por debajo del real**: al Loan MACU ID 01 ($6,627.02) todavía le
> falta el APR, y mientras no lo captures la app lo proyecta como si no cobrara interés.
> Lo mismo con la Apple Card y Credit First, que ni siquiera tienen saldo capturado.

La app no esconde esto: si el mes no cuadra lo dice en rojo y te da el número exacto.

## 3. Cómo se usa cada día

1. **Captura el movimiento el mismo día.** La fecha decide el mes y la semana; no se
   eligen a mano, así que no se pueden desalinear.
2. **Elige bien la cuenta.** Si pagas con Visa MACU o Apple Card, el gasto *sube tu deuda*
   y la app te lo marca en rojo con el monto exacto en que subió.
3. **Antes del súper, mira el semáforo semanal.** Te dice cuánto queda de **esta** semana.
4. **Lo que no es mensual va a un fondo.** DMV, cambio de aceite, una llanta, regalos: si
   el gasto está en un sub-ítem con fondo, sale del fondo y no te rompe el mes.
5. **Una vez al mes captura el saldo real de cada deuda** (pestaña Deudas → *Capturar
   saldo real*). La proyección arranca de ese número, no de uno viejo.
6. **Los meses de 5 cheques son la palanca.** La app los marca. Ese cheque extra va
   completo a *10.5 Abono extraordinario*.
7. **Descarga el respaldo `.json` cada semana.** Es lo único que recupera tu historial si
   limpias el navegador o cambias de equipo.

## 4. Estructura del proyecto

```
index.html              una sola página, sin dependencias ni build
assets/css/app.css      estilos; paleta de series validada para daltonismo
assets/js/config.js     catálogo de categorías, cuentas, deudas y fondos  ← aquí se edita todo
assets/js/engine.js     motor de cálculo: funciones puras, sin DOM
assets/js/storage.js    persistencia, migración desde la versión anterior, import/export
assets/js/ui.js         pestañas Hoy y Mes
assets/js/ui-plan.js    pestañas Deudas, Plan e Histórico + gráfica
assets/js/app.js        estado, eventos y arranque
tests/                  321 pruebas que corren en Node, sin navegador
docs/                   diagnóstico financiero y lista de errores corregidos
```

El motor no toca el DOM y la vista no calcula nada. Por eso las mismas funciones que
pintan la pantalla se prueban en Node, y por eso este repositorio sirve como prototipo
exacto si más adelante se convierte en una app de verdad.

```bash
npm test          # o: node tests/engine.test.js && node tests/storage.test.js
```

## 5. Personalizarlo

Casi todo vive en `assets/js/config.js` y se puede cambiar **sin tocar código** desde la
pestaña *Plan*: los topes mínimo y máximo de cada sub-ítem, el aporte a cada fondo, y el
saldo, APR y pago mínimo de cada deuda. Lo que sí se edita en el archivo es agregar una
categoría, una cuenta o una deuda nueva: son listas de objetos con comentarios.

- El día de pago se cambia en `settings.paydayWeekday` (0 = domingo … 4 = jueves).
- El horizonte del plan está en `PLAN.startMonth` y `PLAN.months`.
- El orden de ataque de la avalancha **no se configura**: lo decide el APR que captures.

## 6. Importar y exportar

- **Respaldar / Importar** — archivo `.json` con todo (movimientos, topes, saldos, fondos).
- **CSV** — exporta los movimientos con mes y semana ya calculados, para Excel o Sheets.
- **Subir estado** — arrastra uno o varios estados de cuenta de MACU, en **PDF o CSV**.
  La app los lee, reconoce el comercio y propone categoría, cuenta y tipo de movimiento.
  Después te enseña **todo lo que entendió, antes de guardar nada**:

  | Lo que hace | Por qué importa |
  |---|---|
  | Entiende el formato real de MACU: un PDF con **varias cuentas** (Checking ID 50, Savings ID 01, Money Market ID 20, Signature Loan ID 02) y cada movimiento va a la suya | Un solo archivo deja todo en su lugar |
  | Pega las **líneas de abajo**, donde MACU pone el comercio de verdad (`Withdrawal Debit Card` → `GOOGLE *Google One`) | Sin eso, la mitad de los movimientos no se pueden clasificar |
  | Los traspasos entre tus propias cuentas (`Transfer S50 TO S20`) se marcan internos | Son el mismo dinero: contarlos inventaría ingresos y gastos |
  | Lee el **APR y el saldo final** de la sección del préstamo | La proyección usa la tasa del banco, no una supuesta |
  | Reconoce ~100 comercios por nombre (Sam's, Winco, Maverik, Rocky Mountain Power, Merit Medical, IRS…) | No tienes que clasificar fila por fila |
  | Sabe de qué cuenta es el archivo leyendo **el encabezado**, no los movimientos | Un "APPLE CARD PAYMENT" dentro del estado de cheques no convierte el archivo en estado de Apple Card |
  | Marca los movimientos **internos** (el "PAYMENT – THANK YOU" de la tarjeta) y los deja fuera | Si entraran, tu ingreso saldría inflado y el pago contado dos veces |
  | Detecta **duplicados** contra lo que ya tienes y dentro del mismo archivo | Puedes volver a subir el mismo PDF sin miedo |
  | Un pago a deuda nunca se carga a la tarjeta que se está pagando | El saldo no se mueve en la dirección equivocada |
  | Lee el **saldo nuevo** del estado y te ofrece guardarlo como saldo real de esa deuda | La proyección arranca del número del banco, no de uno viejo |
  | **Aprende de tus correcciones**: lo que tú clasifiques, el mismo comercio entra solo la próxima vez | Cada mes que pasa hay menos que revisar |

  Botón *todo este comercio*: clasificas una fila y se aplica a todas las del mismo
  comercio en el archivo.

  Los PDF se leen con [pdf.js](https://mozilla.github.io/pdf.js/) incluido en el repo
  (`assets/vendor/`, Apache-2.0): el archivo **no sale de tu navegador**. Eso sí, los
  módulos ES no cargan desde `file://`, así que para PDF hay que abrir la app desde su
  dirección web o instalada en el teléfono; el CSV funciona en los dos casos.

### Meses anteriores al plan

El plan arranca en **Dic 2026**, pero si importas estados de 2025 y 2026 la app extiende
el selector de meses hacia atrás hasta tu movimiento más antiguo. Esos meses se marcan
**histórico**: ves en qué se fue el dinero, sin metas ni regaños sobre algo que ya pasó.

## 7. Copia en la nube (opcional)

Botón **Nube**. Usa *tu* proyecto de Firebase en el plan gratuito: la app no tiene
servidor propio ni cuenta de nadie más.

- El diálogo trae los 6 pasos para crear el proyecto, **incluidas las reglas de
  seguridad** que hay que publicar: `allow read, write: if request.auth.uid == uid`.
  Sin esas reglas cualquiera podría leer la base; con ellas, solo tu cuenta.
- Uno de esos pasos es **autorizar el dominio** (`jic51.github.io`) en
  Authentication → Settings. Firebase solo trae `localhost` de fábrica, así que sin
  ese paso Google rechaza la entrada con `unauthorized-domain`.
- El bloque `firebaseConfig` se pega **tal cual sale de la consola**: con los
  `import`, los comentarios y el `initializeApp` de abajo. También acepta solo el
  objeto, JSON pelado o una lista de variables de entorno.
- Botón **Probar conexión**: escribe un documento de prueba y lo lee de vuelta, que
  es la única forma de saber si las reglas quedaron publicadas de verdad.
- El botón **Nube** lleva un punto de color: verde al día, ámbar con cambios sin
  subir, rojo si algo falló, azul si falta entrar con Google.
- Entras con Google en cada dispositivo y esa cuenta es lo que une tus copias.
- Cada cambio se sube solo unos segundos después, y solo si **de verdad cambió algo**
  (se compara una huella del contenido; cambiar de mes en pantalla no cuenta).
- **Nunca se pisa lo más nuevo con lo más viejo.** Si la copia de la nube es más
  reciente pero tiene *menos* movimientos, la app se detiene y te pregunta.
- El SDK de Firebase (708 KB) está en `assets/vendor/` y **solo se descarga si
  activas esto**. Si no lo activas, la app no hace ni una petición de red.
- La configuración web de Firebase no es una contraseña: identifica el proyecto.
  Lo que protege los datos son las reglas.

### Hogar compartido (dos personas, una sola base)

En **Nube → Hogar compartido** se crea el hogar, se invita por correo y se entra con
un código. Cada quien usa su propia cuenta de Google y ve lo mismo: movimientos, plan,
deudas y fondos.

- Cada movimiento es un documento propio **firmado con quién lo registró**, así que los
  dos pueden capturar al mismo tiempo sin borrarse. Solo chocarían editando el mismo
  movimiento, y ahí gana la edición más reciente.
- Lo que uno borra desaparece en el otro, pero un borrado viejo nunca se lleva una
  corrección nueva.
- El plan (topes, fondos) es uno solo y gana el cambio más reciente; los **saldos de
  cuentas capturados por cada quien se suman** en vez de pelearse.
- En la lista de movimientos, cuando capturan dos personas, cada renglón dice quién lo
  registró.

Esto **no sustituye** al respaldo `.json`: una cuenta se puede perder igual que un
navegador. Lo ideal son los dos.

## 8. Privacidad

Todo es local salvo que tú actives la nube, y entonces va a **tu** proyecto de Firebase,
no a un servidor de este repositorio. No hay analítica. El HTML solo carga sus propios
archivos. Si publicas este repositorio, se publica el **código**, nunca tus datos.
