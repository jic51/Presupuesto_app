/* ¿De verdad aparece solo en el navegador del otro?
   Dos navegadores de verdad (dos contextos de Chromium), un Firestore falso
   compartido en Node. Nadie toca "Subir ahora": solo se captura y se espera. */
const { chromium } = require('playwright');

const store = {};                       // path -> data
let rev = 0;
function set(path, data) { store[path] = JSON.parse(JSON.stringify(data)); rev++; }
function del(path) { delete store[path]; rev++; }
function dump() { return { rev, store }; }

const FAKE = ({ uid, email, nombre }) => {
  let cb = null;
  const watchers = [];
  let visto = -1;

  function docsDe(prefijo) {
    return Object.keys(window.__S.store)
      .filter(p => p.startsWith(prefijo + '/') && p.slice(prefijo.length + 1).indexOf('/') < 0)
      .map(p => ({ id: p.split('/').pop(), data: () => window.__S.store[p] }));
  }
  function docRef(path) {
    return {
      path,
      id: path.split('/').pop(),
      get() { const d = window.__S.store[path]; return Promise.resolve({ exists: !!d, id: path.split('/').pop(), data: () => d }); },
      set(data) { return window.__set(path, data).then(refresh); },
      update(data) {
        const cur = Object.assign({}, window.__S.store[path] || {});
        Object.keys(data).forEach(k => {
          const v = data[k];
          if (v && v.__union) cur[k] = (cur[k] || []).concat(v.__union.filter(x => (cur[k] || []).indexOf(x) < 0));
          else if (v && v.__remove) cur[k] = (cur[k] || []).filter(x => v.__remove.indexOf(x) < 0);
          else cur[k] = v;
        });
        return window.__set(path, cur).then(refresh);
      },
      collection(n) { return collRef(path + '/' + n); },
      onSnapshot(f) { watchers.push(() => f({ exists: !!window.__S.store[path], data: () => window.__S.store[path] })); return () => {}; }
    };
  }
  function collRef(path) {
    return {
      path,
      doc(id) { return docRef(path + '/' + id); },
      where() { return { get() { return Promise.resolve({ empty: true, docs: [] }); } }; },
      onSnapshot(f) { watchers.push(() => f({ docs: docsDe(path) })); return () => {}; }
    };
  }
  function refresh() { return window.__dump().then(s => { window.__S = s; }); }

  window.__S = { rev: -1, store: {} };
  /* Sondeo: así se entera este navegador de lo que escribió el otro, igual que
     Firestore avisaría por su canal. */
  setInterval(() => {
    refresh().then(() => {
      if (window.__S.rev === visto) return;
      visto = window.__S.rev;
      watchers.forEach(w => { try { w(); } catch (e) {} });
    });
  }, 150);

  window.firebase = {
    apps: [],
    initializeApp(c) { const a = { options: c }; this.apps.push(a); return a; },
    app() { return this.apps[0]; },
    auth() {
      return {
        useDeviceLanguage() {},
        getRedirectResult() { return Promise.resolve({ user: null }); },
        onAuthStateChanged(f) { cb = f; setTimeout(() => f({ uid, email, displayName: nombre }), 40); },
        signOut() { return Promise.resolve(); }
      };
    },
    firestore() {
      const api = {
        enablePersistence() { return Promise.resolve(); },
        collection(n) { return collRef(n); },
        batch() {
          const ops = [];
          return {
            set(ref, data) { ops.push(['set', ref.path, data]); },
            delete(ref) { ops.push(['del', ref.path]); },
            commit() {
              return ops.reduce((ch, o) => ch.then(() =>
                o[0] === 'set' ? window.__set(o[1], o[2]) : window.__del(o[1])), Promise.resolve()).then(refresh);
            }
          };
        }
      };
      return api;
    }
  };
  window.firebase.auth.GoogleAuthProvider = function () { this.setCustomParameters = () => {}; };
  window.firebase.firestore.FieldValue = {
    arrayUnion: (...v) => ({ __union: v }),
    arrayRemove: (...v) => ({ __remove: v })
  };
  localStorage.setItem('finanzas_firebase_cfg', JSON.stringify({ apiKey: 'k', projectId: 'demo', appId: 'a' }));
};

(async () => {
  const b = await chromium.launch();
  const errs = [];
  async function abrir(uid, email, nombre) {
    const ctx = await b.newContext({ viewport: { width: 1200, height: 900 } });
    const p = await ctx.newPage();
    p.on('pageerror', e => errs.push(nombre + ': ' + e));
    p.on('console', m => { if (m.type() === 'error') errs.push(nombre + ': ' + m.text()); });
    await p.exposeFunction('__set', (path, data) => { set(path, data); return true; });
    await p.exposeFunction('__del', path => { del(path); return true; });
    await p.exposeFunction('__dump', () => dump());
    await p.addInitScript(FAKE, { uid, email, nombre });
    await p.goto('http://localhost:8099/index.html');
    await p.waitForTimeout(800);
    await p.evaluate(() => localStorage.removeItem('finanzas_pro_v3'));
    await p.reload();
    await p.waitForTimeout(900);
    return p;
  }

  const jose = await abrir('u-jose', 'jose@gmail.com', 'Jose Castro');
  const anto = await abrir('u-anto', 'antonella@gmail.com', 'Antonella Rivas');

  // Jose crea el hogar e invita; Antonella se une con el código.
  await jose.click('#btnSync'); await jose.waitForTimeout(400);
  await jose.click('#hogarNuevo'); await jose.waitForTimeout(900);
  await jose.fill('#hogarCorreo', 'antonella@gmail.com');
  await jose.click('#hogarInvitar'); await jose.waitForTimeout(900);
  const codigo = await jose.evaluate(() => (JSON.parse(localStorage.getItem('finanzas_hogar') || '{}')).id);
  await jose.evaluate(() => document.getElementById('dlgSync').close());

  await anto.click('#btnSync'); await anto.waitForTimeout(400);
  await anto.fill('#hogarCodigo', codigo);
  await anto.click('#hogarUnir'); await anto.waitForTimeout(1500);
  await anto.evaluate(() => document.getElementById('dlgSync').close());

  const cuenta = p => p.evaluate(() => __FIN.state.transactions.length);
  const lista = p => p.evaluate(() => __FIN.state.transactions.map(t => t.merchant + ' $' + t.amount + ' (' + (t.porNombre || '?') + ')'));

  async function capturar(p, fecha, sub, monto, comercio) {
    await p.evaluate(() => { document.querySelector('[data-tab="tHoy"]').click(); });
    await p.waitForTimeout(250);
    await p.fill('#fDate', fecha);
    await p.selectOption('#fSub', sub);
    await p.fill('#fAmount', String(monto));
    await p.fill('#fMerchant', comercio);
    await p.evaluate(() => document.querySelector('#txForm button[type=submit]').click());
  }

  console.log('código del hogar:', codigo ? 'creado' : 'NO');
  console.log('al unirse → Jose:', await cuenta(jose), '· Antonella:', await cuenta(anto));

  // --- Jose captura. NADIE toca "Subir ahora".
  await capturar(jose, '2026-12-20', '3.1', 48.10, "SAM'S CLUB");
  console.log('Jose capturó. Esperando sin tocar nada…');
  await anto.waitForFunction(() => __FIN.state.transactions.length === 1, null, { timeout: 20000 })
    .then(() => console.log('  → le llegó sola a Antonella en el navegador de ella'))
    .catch(() => console.log('  → NO le llegó'));

  // --- Antonella captura. Tampoco toca nada.
  await capturar(anto, '2026-12-20', '3.2', 44.66, 'WALMART');
  console.log('Antonella capturó. Esperando sin tocar nada…');
  await jose.waitForFunction(() => __FIN.state.transactions.length === 2, null, { timeout: 20000 })
    .then(() => console.log('  → le llegó solo a Jose en el navegador de él'))
    .catch(() => console.log('  → NO le llegó'));

  // --- Los dos a la vez
  await Promise.all([
    capturar(jose, '2026-12-20', '4.1', 12.5, 'TACO BELL'),
    capturar(anto, '2026-12-20', '4.1', 9.75, 'SUBWAY')
  ]);
  await jose.waitForFunction(() => __FIN.state.transactions.length === 4, null, { timeout: 20000 }).catch(()=>{});
  await anto.waitForFunction(() => __FIN.state.transactions.length === 4, null, { timeout: 20000 }).catch(()=>{});
  console.log('tras capturar los dos a la vez → Jose:', await cuenta(jose), '· Antonella:', await cuenta(anto));

  console.log('lo que ve Jose:');    (await lista(jose)).forEach(x => console.log('   ' + x));
  console.log('lo que ve Antonella:'); (await lista(anto)).forEach(x => console.log('   ' + x));

  // --- ¿y se ve en la pantalla, no solo en el estado?
  const enPantalla = await anto.evaluate(() => document.getElementById('txScroll').innerText.includes('TACO BELL'));
  console.log('el TACO BELL de Jose se ve en la lista de Antonella sin recargar:', enPantalla);

  // --- ¿cuánto tarda de verdad?
  const t0 = Date.now();
  await capturar(jose, '2026-12-20', '4.1', 31.4, 'CHIPOTLE');
  await anto.waitForFunction(() => __FIN.state.transactions.some(t => t.merchant === 'CHIPOTLE'),
    null, { timeout: 20000 });
  console.log('tardanza real de la captura de Jose a la pantalla de Antonella:', (Date.now() - t0) / 1000, 's');

  // --- corregir: ella arregla el monto de él
  await anto.evaluate(() => {
    const t = __FIN.state.transactions.filter(x => x.merchant === 'CHIPOTLE')[0];
    document.querySelector('[data-edit="' + t.id + '"]').click();
  });
  await anto.waitForTimeout(400);
  await anto.fill('#fAmount', '21.40');
  await anto.evaluate(() => document.querySelector('#txForm button[type=submit]').click());
  await jose.waitForFunction(() => (__FIN.state.transactions.filter(t => t.merchant === 'CHIPOTLE')[0] || {}).amount === 21.4,
    null, { timeout: 20000 }).then(() => console.log('la corrección de Antonella le llegó sola a Jose'))
    .catch(() => console.log('la corrección NO llegó'));

  // --- borrar: él borra, a ella le desaparece
  await jose.evaluate(() => {
    const t = __FIN.state.transactions.filter(x => x.merchant === 'SUBWAY')[0];
    document.querySelector('[data-del="' + t.id + '"]').click();
  });
  await anto.waitForFunction(() => !__FIN.state.transactions.some(t => t.merchant === 'SUBWAY'),
    null, { timeout: 20000 }).then(() => console.log('lo que borró Jose desapareció solo del lado de Antonella'))
    .catch(() => console.log('el borrado NO llegó'));

  console.log('errores de consola:', errs.length ? errs : 'ninguno');
  await b.close();
})();
