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
