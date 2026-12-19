/* Pruebas de la copia en la nube. Correr: node tests/sync.test.js
   Solo la lógica pura: decidir qué copia gana, la huella y leer la config.
   La parte de red se verifica a mano contra un proyecto real de Firebase. */
var S  = require('../assets/js/storage.js');
var SY = require('../assets/js/sync.js');

var pass = 0, fail = 0;
function group(n) { console.log('\n── ' + n); }
function ok(c, m, x) { if (c) { pass++; console.log('  ✓ ' + m); } else { fail++; console.log('  ✗ ' + m + (x !== undefined ? '  →  ' + JSON.stringify(x) : '')); } }
function meta(count, at, hash) { return { count: count, at: at, hash: hash || ('h' + count) }; }

group('Nunca se pisa lo más nuevo con lo más viejo');
ok(SY.decide(meta(5, '2026-12-10T10:00:00Z'), null).action === 'push', 'nube vacía → sube');
ok(SY.decide(meta(0, '2026-12-10T10:00:00Z'), meta(40, '2026-12-01T10:00:00Z')).action === 'pull',
   'dispositivo vacío → baja, aunque la nube sea más vieja');
ok(SY.decide(meta(9, '2026-12-12T10:00:00Z', 'nuevo'), meta(9, '2026-12-10T10:00:00Z', 'viejo')).action === 'push',
   'lo local más reciente → sube');
ok(SY.decide(meta(9, '2026-12-10T10:00:00Z'), meta(12, '2026-12-12T10:00:00Z')).action === 'pull',
   'la nube más reciente y con más datos → baja');

group('Cuando bajar borraría trabajo, pregunta');
var d = SY.decide(meta(40, '2026-12-10T10:00:00Z'), meta(3, '2026-12-12T10:00:00Z'));
ok(d.action === 'ask', 'nube más reciente pero con MENOS movimientos → pregunta', d);
ok(/MENOS/.test(d.why), 'y dice por qué', d.why);
ok(SY.decide(meta(5, '2026-12-10T10:00:00Z'), meta(5, '2026-12-10T10:00:00Z', 'otro')).action === 'ask',
   'misma marca de tiempo con contenido distinto → pregunta');

group('Si no cambió nada, no se sube nada');
ok(SY.decide(meta(5, '2026-12-10T10:00:00Z', 'igual'), meta(5, '2026-12-01T10:00:00Z', 'igual')).action === 'none',
   'misma huella → no hace nada');

group('La huella cambia solo con lo que importa');
var a = S.emptyState();
a.transactions.push(S.normalizeTx({ date: '2026-12-01', subId: '3.1', amount: 50, merchant: 'Sams' }));
var h1 = SY.hashState(a);
a.settings.activeMonth = '2027-05';
ok(SY.hashState(a) === h1, 'cambiar el mes que estás viendo no cuenta como cambio de datos');
a.transactions.push(S.normalizeTx({ date: '2026-12-02', subId: '3.1', amount: 50, merchant: 'Sams' }));
ok(SY.hashState(a) !== h1, 'un movimiento nuevo sí cambia la huella');
a.transactions.pop();
ok(SY.hashState(a) === h1, 'y al quitarlo vuelve a ser la misma');

group('Leer la configuración tal como la da la consola de Firebase');
var c = SY.parseConfig('const firebaseConfig = {\n  apiKey: "AIza-X",\n  authDomain: "mi.firebaseapp.com",\n' +
                       '  projectId: "mi-proyecto",\n  storageBucket: "mi.appspot.com",\n' +
                       '  messagingSenderId: "123",\n  appId: "1:123:web:abc"\n};');
ok(c.projectId === 'mi-proyecto' && c.apiKey === 'AIza-X', 'acepta el bloque pegado con claves sin comillas', c);
ok(SY.parseConfig("{'apiKey':'x','authDomain':'a','projectId':'p','appId':'q',}").appId === 'q',
   'tolera comillas simples y la coma final');
try { SY.parseConfig('no hay nada aquí'); ok(false, 'debe rechazar un texto sin objeto'); }
catch (e) { ok(/bloque que empieza/.test(e.message), 'rechaza un texto sin configuración con un mensaje útil'); }

group('No se guarda una configuración incompleta');
global.localStorage = { d: {}, getItem: function (k) { return this.d[k] || null; },
  setItem: function (k, v) { this.d[k] = v; }, removeItem: function (k) { delete this.d[k]; } };
try { SY.setConfig({ apiKey: 'x' }); ok(false, 'debe faltar authDomain'); }
catch (e) { ok(/authDomain/.test(e.message), 'avisa exactamente qué campo falta'); }
var saved = SY.setConfig({ apiKey: 'x', authDomain: 'a', projectId: 'p', appId: 'q', basura: 'no' });
ok(saved.basura === undefined, 'solo guarda los campos que Firebase necesita', saved);
ok(SY.getConfig().projectId === 'p', 'y los vuelve a leer');
SY.setConfig(null);
ok(SY.getConfig() === null, 'olvidarla la borra');

console.log('\n── Pegar la configuración tal como la da Firebase');
/* Esto es EXACTAMENTE lo que entrega la consola: imports, comentarios y
   llamadas alrededor del objeto. El lector viejo agarraba desde la llave de
   "import { initializeApp }" y fallaba siempre. */
var BLOQUE = [
  '// Import the functions you need from the SDKs you need',
  'import { initializeApp } from "firebase/app";',
  'import { getAnalytics } from "firebase/analytics";',
  '// https://firebase.google.com/docs/web/setup#available-libraries',
  '',
  '// Your web app\'s Firebase configuration',
  'const firebaseConfig = {',
  '  apiKey: "AIza-de-mentiras",',
  '  authDomain: "proyecto.firebaseapp.com",',
  '  projectId: "proyecto",',
  '  storageBucket: "proyecto.firebasestorage.app",',
  '  messagingSenderId: "123456789012",',
  '  appId: "1:123456789012:web:abc",',
  '  measurementId: "G-ABC"',
  '};',
  '',
  '// Initialize Firebase',
  'const app = initializeApp(firebaseConfig);',
  'const analytics = getAnalytics(app);'
].join('\n');
var cfgBloque = SY.parseConfig(BLOQUE);
ok(cfgBloque.projectId === 'proyecto' && cfgBloque.apiKey === 'AIza-de-mentiras',
   'lee el bloque completo de la consola, con imports y comentarios');
ok(cfgBloque.appId === '1:123456789012:web:abc', 'y no se come el appId');

ok(SY.parseConfig('{ apiKey: "k", authDomain: "a", projectId: "p", appId: "q" }').projectId === 'p',
   'acepta solo el objeto');
ok(SY.parseConfig('{"apiKey":"k","authDomain":"a","projectId":"p","appId":"q"}').projectId === 'p',
   'acepta JSON pelado');
ok(SY.parseConfig("const c = { apiKey: 'k', projectId: 'p', appId: 'q', authDomain: 'a' };").appId === 'q',
   'acepta comillas simples');
ok(SY.parseConfig('NEXT_PUBLIC_FIREBASE_API_KEY=k\nNEXT_PUBLIC_FIREBASE_PROJECT_ID=p\nNEXT_PUBLIC_FIREBASE_APP_ID=q\nNEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=a').projectId === 'p',
   'y hasta una lista de variables de entorno');

/* Lo que NO debe pasar nunca: guardar una llave de cuenta de servicio, que da
   acceso total al proyecto. */
try {
  SY.parseConfig('{"type":"service_account","project_id":"p","private_key":"-----BEGIN PRIVATE KEY-----"}');
  ok(false, 'debe rechazar una llave de cuenta de servicio');
} catch (e) { ok(/cuenta de servicio/.test(e.message), 'rechaza una llave de cuenta de servicio y dice por qué'); }

try { SY.parseConfig('   '); ok(false, 'vacío debe fallar'); }
catch (e) { ok(/Pega aquí/.test(e.message), 'con el texto vacío dice qué pegar'); }
try { SY.parseConfig('hola'); ok(false, 'basura debe fallar'); }
catch (e) { ok(/No encontré/.test(e.message), 'con texto cualquiera dice que copie el bloque completo'); }
try { SY.parseConfig('{ projectId: "p", appId: "q" }'); ok(false, 'sin apiKey debe fallar'); }
catch (e) { ok(/apiKey/.test(e.message), 'si falta apiKey lo nombra'); }

console.log('\n' + '═'.repeat(60));
console.log(pass + ' pruebas pasadas, ' + fail + ' fallidas');
console.log('═'.repeat(60));
process.exit(fail ? 1 : 0);
