/* Invariantes del formulario de captura.
   -------------------------------------------------------------------------
   No hay DOM en estas pruebas: lo que se vigila aquí es que el código no
   vuelva a tomar el atajo que rompió las etiquetas. Elegir categoría con el
   menú abría la caja de galones; elegirla con una etiqueta no, porque escribir
   el .value de un <select> a mano no dispara su evento change y todo lo que
   cuelga de ese evento se quedaba sin hacer.

   La prueba de verdad, con dos navegadores, está en tests/manual/etiquetas.js.
   ------------------------------------------------------------------------- */
var fs = require('fs');
var path = require('path');

var pass = 0, fail = 0;
function group(n) { console.log('\n── ' + n); }
function ok(cond, msg, extra) {
  if (cond) { pass++; console.log('  ✓ ' + msg); }
  else { fail++; console.log('  ✗ ' + msg + (extra ? '  →  ' + JSON.stringify(extra) : '')); }
}

var app = fs.readFileSync(path.join(__dirname, '..', 'assets', 'js', 'app.js'), 'utf8');

group('Formulario: el menú y las etiquetas tienen que hacer lo mismo');

ok(/function elegirCategoria\s*\(/.test(app),
   'existe un solo camino para elegir categoría');

ok(/elegirCategoria[\s\S]{0,400}dispatchEvent\(new Event\('change'/.test(app),
   'y ese camino dispara el change del select, como si lo tocaras tú');

/* El atajo que causó el error: sel.value = ... sin disparar nada. */
var re = /getElementById\(['"]fSub['"]\)[\s\S]{0,120}?\.value\s*=/g, m, atajos = [];
while ((m = re.exec(app)) !== null) {
  /* El único que puede hacerlo es elegirCategoria, que acto seguido dispara
     el evento. Cualquier otro es el atajo que rompió las etiquetas. */
  var antes = app.slice(Math.max(0, m.index - 200), m.index);
  if (!/function elegirCategoria\s*\(/.test(antes)) atajos.push(m[0]);
}
ok(atajos.length === 0,
   'nadie escribe el valor del select por su cuenta', { encontrados: atajos });

/* Los dos sitios que eligen categoría pasan por ahí: la etiqueta y el editar. */
ok(/dataset\.quick\)\s*\{\s*\n\s*elegirCategoria\(/.test(app),
   'la etiqueta rápida pasa por ese camino');
ok(/elegirCategoria\(t\.subId\)/.test(app),
   'editar un movimiento también');

/* Y lo que cuelga del change sigue colgando: si esto se borra, la caja de
   galones deja de abrirse sola otra vez. */
ok(/el\.id === 'fSub'\s*\)\s*\{\s*syncFuelBox\(\)/.test(app),
   'el change de la categoría sigue abriendo la caja de galones');

group('Hojas de estilo: ninguna variable inventada');
(function () {
  /* La burbuja de información salió transparente e ilegible porque usaba
     var(--card), var(--fg) y var(--line), que no existen en este proyecto.
     El navegador no avisa: simplemente no pinta nada. Esto sí avisa. */
  var css = fs.readFileSync(path.join(__dirname, '..', 'assets', 'css', 'app.css'), 'utf8');

  var definidas = {};
  (css.match(/--[a-z0-9-]+\s*:/g) || []).forEach(function (d) {
    definidas[d.replace(/\s*:$/, '')] = true;
  });

  /* Algunas no están en el CSS porque las escribe el JavaScript al medir el
     encabezado. Esas valen igual: lo que no vale es inventarse una. */
  (app.match(/setProperty\(\s*['"](--[a-z0-9-]+)['"]/g) || []).forEach(function (d) {
    definidas[d.replace(/.*['"](--[a-z0-9-]+)['"]/, '$1')] = true;
  });

  var usadas = {};
  (css.match(/var\(\s*--[a-z0-9-]+/g) || []).forEach(function (u) {
    usadas[u.replace(/^var\(\s*/, '')] = true;
  });

  var faltan = Object.keys(usadas).filter(function (v) { return !definidas[v]; });
  ok(faltan.length === 0, 'toda variable que se usa está definida', { faltan: faltan });
  ok(Object.keys(usadas).length > 10, 'y de verdad se leyeron las variables', { n: Object.keys(usadas).length });

  /* La burbuja tiene que ser opaca: con fondo transparente el texto se lee
     encima de los números y no se entiende nada. */
  /* El icono NO puede llamarse .info: los avisos ya usan class="note info"
     para su nivel informativo, y la regla del icono se los comía —el aviso
     entero quedaba de 17px, encogido detrás de las casillas. Un nombre de
     clase nuevo tiene que ser nuevo de verdad. */
  ok(!/^\.info\s*\{/m.test(css), 'ningún estilo se apodera de la clase .info, que ya era de los avisos');
  ok(/^\.ayuda\s*\{/m.test(css), 'el icono usa su propia clase');
  ok(/\.note\.info\s*\{/.test(css), 'y la de los avisos sigue en pie');

  var bloque = css.slice(css.indexOf('.info-bubble {'), css.indexOf('.info-bubble[hidden]'));
  ok(/background:\s*var\(--surface-1\)/.test(bloque), 'la burbuja tiene fondo sólido', { bloque: bloque.slice(0, 200) });
  ok(/z-index:\s*\d+/.test(bloque), 'y va por encima de lo demás');
})();

group('Las preguntas las hace la app, no el navegador');
(function () {
  /* confirm() del navegador sale con el nombre del sitio arriba, con sus
     propios botones y sin nada de la app: parece un aviso de otra parte.
     Solo puede quedar uno, el de respaldo para un navegador sin <dialog>. */
  var usos = (app.match(/(?:^|[^.\w])confirm\s*\(/g) || []).length;
  ok(usos === 1, 'solo queda el confirm de respaldo', { encontrados: usos });

  var i = app.indexOf('function preguntar');
  var fin = app.indexOf('function toast');
  var helper = app.slice(i, fin);
  ok(/confirm\s*\(texto\)/.test(helper), 'y ese está dentro de preguntar(), para navegadores sin <dialog>');

  /* El foco empieza en Cancelar: si vienes dándole a Enter, no destruyes nada. */
  ok(/no\.focus\(\)/.test(helper), 'el foco empieza en Cancelar, no en el botón que borra');
  /* Escape y clic fuera cuentan como cancelar, nunca como aceptar. */
  ok(/addEventListener\('close', nada\)/.test(helper), 'cerrar con Escape cancela');

  var html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  ['dlgAsk', 'askTitle', 'askText', 'askYes', 'askNo'].forEach(function (id) {
    ok(html.indexOf('id="' + id + '"') >= 0, 'el diálogo trae su ' + id);
  });
})();

group('El simulador dice qué ganas, no solo números');
(function () {
  var plan = fs.readFileSync(path.join(__dirname, '..', 'assets', 'js', 'ui-plan.js'), 'utf8');

  /* Tres campos vacíos no invitan a nada. Un botón que dice "tu cheque extra"
     sí, y es justo la palanca que ya tiene en los meses de cinco cheques. */
  ok(/data-sim="50"/.test(plan) && /data-sim="100"/.test(plan), 'hay pruebas de un toque');
  ok(/cheque extra/.test(plan), 'y una con su propio cheque, calculado de sus cheques reales');
  ok(/data-sim="0"/.test(plan), 'y una para borrar la prueba');
  ok(/avgCheck/.test(plan), 'el monto del cheque sale del promedio real, no de un número escrito a mano');

  /* Sin nada escrito el simulador no enseñaba nada y parecía roto. */
  ok(/Escribe un número arriba/.test(plan), 'vacío, dice qué hacer para que pase algo');
  ok(/no cambia nada/.test(plan), 'y deja claro que no toca tu plan');

  var app2 = fs.readFileSync(path.join(__dirname, '..', 'assets', 'js', 'app.js'), 'utf8');
  ok(/t\.dataset\.sim/.test(app2), 'los botones están conectados');

  /* "Ganas 7 meses menos" no es español. */
  var vivo = plan.replace(/\/\*[\s\S]*?\*\//g, '');   /* los comentarios no son pantalla */
  ok(!/meses menos/.test(vivo), 'ya no dice "meses menos" en ninguna pantalla');
  ok(/Sales ' \+ meses \+ ' mes'/.test(plan), 'dice "sales N meses antes"', { });
  ok(/No adelanta ningún mes completo/.test(plan), 'y si no adelanta un mes entero, lo dice en vez de callar');
  ok(/no cambia nada: prueba con más/i.test(plan), 'y si no cambia nada, también');

  /* Avalancha es jerga: hay que explicar por qué se paga en ese orden. */
  ok(/Por qué se pagan en este orden/.test(plan), 'el orden de pago tiene su explicación');
  ok(!/Extinción de la deuda/.test(plan), 'y el título ya no dice "extinción"');
})();

group('El histórico: 37 renglones de números necesitan un titular y una leyenda');
(function () {
  var plan = fs.readFileSync(path.join(__dirname, '..', 'assets', 'js', 'ui-plan.js'), 'utf8');
  var hist = plan.slice(plan.indexOf('function historyPanel'));
  var vivo = hist.replace(/\/\*[\s\S]*?\*\//g, '');

  /* Dos números apilados sin nombre no son un dato, son un acertijo. */
  ok(/arriba en gris/.test(vivo) && /abajo en negrita/.test(vivo), 'dice qué es cada número de la casilla');
  ok(/cerraron dentro del gasto total planeado/.test(vivo), 'y arriba hay un titular, no solo la tabla');

  /* El total puede cuadrar con el súper disparado: un gasto compensa a otro.
     Decir "cumpliste" ahí sería mentir por omisión. */
  ok(!/>cumpliste</.test(vivo), 'el sello no dice "cumpliste" a secas');
  ok(/dentro del total/.test(vivo), 'dice qué se cumplió: el total');
  ok(/por encima de su tope/.test(vivo), 'y cuenta las categorías que se dispararon igual');
  ok(/se compensa con otra/.test(vivo), 'explicando por qué puede pasar');

  /* Los nombres de las columnas. "Deuda" y "Deuda total" eran el pago y el
     saldo: el mismo nombre para dos cosas distintas. */
  ok(/Pagado a deuda/.test(vivo) && /Deuda que queda/.test(vivo), 'el pago y el saldo tienen nombres distintos');
  ok(!/<th class="num">Deuda<\/th>/.test(vivo), 'ya no hay una columna llamada solo "Deuda"');
  ok(/Auto, salud y lo demás/.test(vivo), '"Auto y resto" dice qué es el resto');
  ok(/Cómo quedó/.test(vivo), 'y la última columna se llama como en el resto de la app');

  /* Cada sello de la tabla tiene que estar explicado abajo. */
  ['dentro del total', 'pasaste el total', 'histórico', 'sin datos'].forEach(function (b) {
    var leyenda = vivo.slice(vivo.indexOf('</tbody>'));
    ok(leyenda.indexOf(b) >= 0, 'la leyenda explica "' + b + '"');
  });
})();

console.log('\n' + '═'.repeat(60));
console.log(pass + ' pruebas pasadas, ' + fail + ' fallidas');
console.log('═'.repeat(60));
process.exit(fail ? 1 : 0);
