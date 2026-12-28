# Pruebas que necesitan navegador

Las de `tests/` corren en Node y entran en CI. Estas no: abren Chromium de
verdad y tardan. Se corren a mano cuando se toca la sincronización.

## sync-vivo.js — ¿aparece solo en la pantalla del otro?

Dos navegadores de verdad (dos contextos de Chromium, con su propio
`localStorage` cada uno) y un Firestore falso compartido en Node. Nadie toca
"Subir ahora" en ningún momento: solo se captura y se espera.

```bash
python3 -m http.server 8099        # desde la raíz del repo
node tests/manual/sync-vivo.js
```

Comprueba, en este orden: que Antonella entra al hogar con el código, que lo
que captura Jose le aparece sola a ella, que lo de ella le aparece solo a él,
que los dos pueden capturar al mismo tiempo sin pisarse, que una corrección de
ella llega a la pantalla de él, y que lo que él borra desaparece del lado de
ella. También mide cuánto tarda.

Última medición: **1.6 s** de la captura de uno a la pantalla del otro.

## etiquetas.js — el menú y las etiquetas hacen lo mismo

Comprueba que elegir una categoría con una etiqueta rápida abre los mismos
campos que elegirla en el menú (hoy: galones y precio por galón), que al
cambiar a otra categoría se cierran, que lo capturado por etiqueta se guarda
con sus galones, y que al editar ese movimiento la caja vuelve a aparecer con
sus datos.

```
python3 -m http.server 8099
node tests/manual/etiquetas.js
```

El guardián en CI es `tests/ui.test.js`: vigila que nadie vuelva a escribir el
valor del select por su cuenta, que es lo que causó el error.

## ux.js — cómo se ve y se entiende

Cuatro cosas que no se pueden revisar sin navegador:

- el icono **i** reemplaza las pistas sueltas (62 en la tabla del mes, 0 líneas
  de letra chica), aparece al pasar el cursor y se va al salir, y en el
  teléfono se abre y se cierra al tocarlo, siempre dentro de la pantalla;
- el **veredicto del mes** dice lo mismo en la casilla de arriba, en el cuadre
  y en el aviso: antes había tres frases distintas para el mismo hecho;
- cada diálogo cierra con la **✕** de la esquina;
- al **editar en el teléfono** la pantalla sube al formulario con el campo del
  monto visible, en vez de dejarte mirando el movimiento.

```
python3 -m http.server 8099
node tests/manual/ux.js
```

## comercios.js — un comercio, un nombre

Con cinco formas de escribir Sam's Club y Walmart, y cinco movimientos de
gasolina de los que solo dos traen galones, comprueba que la tabla de
comercios los junta (y dice con cuántas formas venían), que el mes enseña
**2 cargas medidas +3 sin medir** en vez de 5, y que la lista de "sin galones"
deja abrirlos para revisarlos.

```
python3 -m http.server 8099
node tests/manual/comercios.js
```
