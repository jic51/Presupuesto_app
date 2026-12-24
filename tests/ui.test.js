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

console.log('\n' + '═'.repeat(60));
console.log(pass + ' pruebas pasadas, ' + fail + ' fallidas');
console.log('═'.repeat(60));
process.exit(fail ? 1 : 0);
