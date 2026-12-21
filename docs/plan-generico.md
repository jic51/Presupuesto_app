# De "la app de Jose y Antonella" a una app que cualquiera pueda usar

El objetivo no es reescribirla. Es ir sacando de `config.js` lo que es de
ustedes y dejarlo en el estado, que es lo que ya viaja a la nube y al respaldo.
Cada paso tiene que dejar la app funcionando igual que el día anterior.

**La regla que no se rompe:** nada de lo que ya tienen capturado se pierde ni
cambia de sitio. Si un paso no puede garantizar eso, no se hace: se parte en
dos pasos más pequeños.

## Lo que ya está hecho

**Paso 0 — Las cuentas.** Hecho en la versión 3.15.0. El catálogo de
`config.js` es el arranque; `state.accountOverrides` y `state.customAccounts`
mandan. El motor resuelve la lista con `E.accounts(state)` y nadie más lee
`CFG.ACCOUNTS` directamente. Es el molde para todo lo que sigue.

## Los pasos, en orden de riesgo

### 1. Las personas (fácil, sin riesgo)
Hoy `OWNERS` dice Jose, Antonella y J&A, escrito en el código.

Pasa a `state.personas = [{id:'p1', nombre:'Jose'}, ...]`, con `conjunta`
siempre presente. Los ids que ya existen (`yo`, `esposa`, `conjunta`) se
quedan como están: solo cambia de dónde sale el nombre que se muestra.

Al crear el hogar, la app pregunta los dos nombres en vez de suponerlos.

### 2. Las deudas (medio)
Mismo patrón que las cuentas: `state.debtOverrides` ya existe para saldos y
tasas; falta poder **agregar y quitar** deudas, no solo corregirlas. Una deuda
nueva necesita su sub-ítem de pago, así que este paso y el 3 van juntos.

Lo delicado: `payCatId` ata cada deuda a una categoría. Hay que generar ese
sub-ítem al crear la deuda, y al borrarla dejar los movimientos viejos
apuntando a un ítem que ya no existe. Solución: no borrar nunca el sub-ítem,
solo marcarlo como retirado.

### 3. El catálogo de categorías (el más grande)
Las doce categorías y sus sub-ítems son de ustedes: *Renta Summerwood*,
*Universidad*, *Pago Loan MACU ID 01*. Otra familia querrá las suyas.

Se parte en tres:

- **3a.** Renombrar sub-ítems sin tocar ids. Un movimiento guarda `subId`, no
  el nombre, así que renombrar no mueve nada. Riesgo casi cero.
- **3b.** Ocultar sub-ítems que no usan. Igual que ocultar cuentas: no borra.
- **3c.** Agregar sub-ítems propios, con su categoría y su tope. Aquí hay que
  decidir qué pasa con las reglas de clasificación automática, que hoy apuntan
  a ids fijos (`4.1` es comida rápida en el código).

Lo que **no** se toca: los ids. `4.1` seguirá siendo `4.1` aunque se llame de
otra forma. Es lo que permite que el histórico de ustedes siga cuadrando.

### 4. Las reglas de clasificación (medio)
`classify.js` tiene Sam's Club, MACU, Merit Medical, Summerwood. Para otra
familia eso no sirve de nada, pero tampoco estorba: son reglas, no datos.

El plan: separar el archivo en dos. Un **núcleo** con lo que es de cualquier
banco (traspasos internos, depósitos de nómina, devoluciones, el formato de
fecha y monto de MACU) y un **paquete de reglas** que sea datos, no código.
Las reglas que la app aprende sola (`state.merchantRules`) ya funcionan así.

Una familia nueva empieza sin reglas y la app aprende de sus correcciones:
que es exactamente como ya funciona para ustedes.

### 5. Los saldos de arranque (fácil, al final)
`config.js` trae sus saldos del 19-dic-2026. Una familia nueva no los quiere.
Pasan a ser lo que de verdad son: la primera captura de cada deuda y cada
cuenta, en el estado. `config.js` queda con `balance: null` en todo.

Se deja para el final porque, hasta entonces, esos números son su punto de
partida real y sirven de prueba viva de que nada se descuadró.

### 6. El arranque de una casa nueva (al final)
Con 1 a 5 hechos, falta la primera pantalla: ¿quiénes viven aquí?, ¿qué
cuentas tienen?, ¿qué deudas? Un asistente de cuatro pasos que llena el estado.
Hasta aquí no hace falta: ustedes ya tienen todo cargado.

## Qué NO se va a genericizar

- **El motor.** Avalancha, fondos, semáforo semanal, días de pago, cuadre del
  mes: eso no es de ustedes, es de cualquiera.
- **Los ids internos.** Son el pegamento del histórico.
- **El formato del respaldo `.json`.** Cada paso debe poder leer un respaldo
  viejo. Si no puede, el paso incluye su migración, como ya hace `storage.js`
  con el esquema v2 → v3.

## Cómo se verifica cada paso

El mismo método de siempre: las pruebas en Node tienen que seguir verdes antes
y después, y hay que abrir un respaldo de ustedes de antes del cambio y
comprobar que da los mismos números. Si un paso no se puede probar así, el
paso está mal planteado.
