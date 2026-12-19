/* ============================================================================
   sync.js — Copia en la nube (Firebase, plan gratuito Spark).

   Regla de oro: la nube es un RESPALDO, no la fuente de la verdad. La app
   sigue funcionando igual sin internet y sin cuenta; si la nube falla, no se
   pierde ni se pisa nada local. Nunca se sobrescribe lo más nuevo con lo más
   viejo sin preguntar.
   ============================================================================ */
(function (root) {
  'use strict';

  var CFG_KEY  = 'finanzas_firebase_cfg';
  var META_KEY = 'finanzas_sync_meta';
  var VENDOR   = ['firebase-app-compat.js', 'firebase-auth-compat.js', 'firebase-firestore-compat.js'];

  /* ---------------- decisión de mezcla (pura, se prueba en Node) ----------- */
  /* Devuelve qué hacer comparando la marca de tiempo y el contenido de cada lado. */
  function decide(local, remote) {
    if (!remote) return { action: 'push', why: 'La nube está vacía: se sube tu copia.' };
    if (!local || !local.count) {
      return { action: 'pull', why: 'Este dispositivo no tiene movimientos: se baja la copia de la nube (' + remote.count + ').' };
    }
    if (local.hash && local.hash === remote.hash) return { action: 'none', why: 'Ya están iguales.' };

    var lt = Date.parse(local.at || 0) || 0, rt = Date.parse(remote.at || 0) || 0;
    if (lt > rt) return { action: 'push', why: 'Tu copia es más reciente (' + fecha(local.at) + ' contra ' + fecha(remote.at) + ').' };
    if (rt > lt) {
      /* Bajar borra lo que este dispositivo tenga de más: se pregunta siempre. */
      return {
        action: local.count > remote.count ? 'ask' : 'pull',
        why: local.count > remote.count
          ? 'La nube es más reciente (' + fecha(remote.at) + ') pero tiene MENOS movimientos (' + remote.count +
            ' contra ' + local.count + '). Decide tú: bajar reemplaza lo de aquí.'
          : 'La nube es más reciente (' + fecha(remote.at) + '): se baja.'
      };
    }
    return { action: 'ask', why: 'Las dos copias cambiaron al mismo tiempo. Decide cuál conservar.' };
  }
  function fecha(iso) {
    var d = new Date(iso);
    return isNaN(d) ? '¿?' : d.toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' });
  }

  /* Huella del contenido: si no cambió nada, no se sube nada. */
  function hashState(state) {
    var s = JSON.stringify({
      t: (state.transactions || []).map(function (x) { return [x.date, x.subId, x.amount, x.merchant, x.account]; }),
      o: state.planOverrides, f: state.fundOverrides, d: state.debtOverrides,
      s: state.debtSnapshots, r: state.merchantRules
    });
    var h = 5381;
    for (var i = 0; i < s.length; i++) { h = ((h << 5) + h + s.charCodeAt(i)) | 0; }
    return (h >>> 0).toString(36) + '.' + s.length.toString(36);
  }
  function metaOf(state, at) {
    return { at: at || new Date().toISOString(), count: (state.transactions || []).length, hash: hashState(state) };
  }

  /* ---------------- configuración guardada ---------------- */
  /* La config web de Firebase NO es un secreto: identifica el proyecto, no da
     acceso. Quien protege los datos son las reglas de seguridad del proyecto. */
  function getConfig() {
    try { var r = JSON.parse(localStorage.getItem(CFG_KEY) || 'null'); return r && r.apiKey ? r : null; }
    catch (e) { return null; }
  }
  function setConfig(cfg) {
    if (!cfg) { localStorage.removeItem(CFG_KEY); return null; }
    var need = ['apiKey', 'authDomain', 'projectId', 'appId'];
    for (var i = 0; i < need.length; i++) {
      if (!cfg[need[i]]) throw new Error('Falta "' + need[i] + '" en la configuración que pegaste.');
    }
    var clean = {};
    need.concat(['storageBucket', 'messagingSenderId']).forEach(function (k) { if (cfg[k]) clean[k] = String(cfg[k]); });
    localStorage.setItem(CFG_KEY, JSON.stringify(clean));
    return clean;
  }
  /* ------------------------------------------------------------------
     Lector de la configuración pegada.

     La consola de Firebase NO entrega un objeto limpio: entrega un bloque de
     código con imports, comentarios y llamadas. El lector anterior agarraba
     desde la PRIMERA llave del texto —la de `import { initializeApp }`— hasta
     la última, y eso nunca es JSON. Resultado: pegabas justo lo que te dio
     Firebase y la app decía que no se entendía.

     Ahora se busca el objeto que CONTIENE apiKey, contando llaves, y si aun
     así no se puede, se arman los datos campo por campo. Acepta el bloque
     completo, solo el objeto, el JSON pelado o una lista de variables.
     ------------------------------------------------------------------ */
  var FIELD = {
    apikey: 'apiKey', authdomain: 'authDomain', projectid: 'projectId', appid: 'appId',
    storagebucket: 'storageBucket', messagingsenderid: 'messagingSenderId',
    measurementid: 'measurementId', databaseurl: 'databaseURL'
  };
  var FIELD_KEYS = Object.keys(FIELD).sort(function (a, b) { return b.length - a.length; });

  /* "NEXT_PUBLIC_FIREBASE_API_KEY" y "apiKey" son el mismo campo. */
  function fieldOf(raw) {
    var k = String(raw).toLowerCase().replace(/[^a-z]/g, '');
    for (var i = 0; i < FIELD_KEYS.length; i++) {
      if (k === FIELD_KEYS[i] || k.slice(-FIELD_KEYS[i].length) === FIELD_KEYS[i]) return FIELD[FIELD_KEYS[i]];
    }
    return null;
  }

  function stripComments(t) {
    return String(t)
      .replace(/\/\*[\s\S]*?\*\//g, ' ')
      .replace(/(^|[^:"'\w\/])\/\/[^\n]*/g, '$1 ');   /* no toca el // de https:// */
  }

  /* El objeto que rodea a apiKey, contando llaves para no pasarse. */
  function objectAround(t) {
    var at = t.search(/["']?apiKey["']?\s*[:=]/i);
    if (at < 0) return null;
    var start = t.lastIndexOf('{', at);
    if (start < 0) return null;
    var depth = 0;
    for (var i = start; i < t.length; i++) {
      if (t[i] === '{') depth++;
      else if (t[i] === '}') { depth--; if (!depth) return t.slice(start, i + 1); }
    }
    return null;
  }

  function parseLoose(block) {
    try {
      return JSON.parse(block
        .replace(/([{,]\s*)([A-Za-z_$][\w$]*)\s*:/g, '$1"$2":')   /* claves sin comillas */
        .replace(/'/g, '"')
        .replace(/,(\s*[}\]])/g, '$1'));                           /* coma final */
    } catch (e) { return null; }
  }

  /* Último recurso: campo por campo, venga como venga escrito. */
  function fromPairs(t) {
    var out = {}, n = 0, m;
    var re = /["'`]?([A-Za-z_$][\w$.]*)["'`]?\s*[:=]\s*["'`]([^"'`\n]*)["'`]/g;
    while ((m = re.exec(t))) {
      var f = fieldOf(m[1]);
      if (f && !out[f]) { out[f] = m[2].trim(); n++; }
    }
    /* Variables de entorno sin comillas: API_KEY=AIza... */
    var re2 = /^\s*([A-Za-z_][\w]*)\s*=\s*([^\s"'`#]+)\s*$/gm;
    while ((m = re2.exec(t))) {
      var f2 = fieldOf(m[1]);
      if (f2 && !out[f2]) { out[f2] = m[2].trim(); n++; }
    }
    return n ? out : null;
  }

  function parseConfig(text) {
    var raw = String(text || '');
    if (!raw.trim()) throw new Error('Pega aquí el bloque firebaseConfig que te da la consola de Firebase.');
    /* Protección: la llave de cuenta de servicio da acceso TOTAL al proyecto y
       no va en una app web. Mejor frenar que guardarla en el navegador. */
    if (/private_key|service_account/i.test(raw)) {
      throw new Error('Eso es una llave de cuenta de servicio: no la pegues aquí ni la compartas con nadie. ' +
                      'Bórrala y copia el bloque firebaseConfig de la app web (⚙ Configuración del proyecto → Tus apps).');
    }
    var t = stripComments(raw);
    var block = objectAround(t);
    var o = (block && parseLoose(block)) || fromPairs(t) || (block ? null : parseLoose(t));
    if (!o || !Object.keys(o).length) {
      throw new Error('No encontré los datos del proyecto. Copia TODO el bloque que empieza con ' +
                      '"const firebaseConfig = {" y termina en "};" (puedes pegar también lo que viene antes y después).');
    }
    /* Deja solo lo de Firebase, con el nombre correcto de cada campo. */
    var clean = {};
    Object.keys(o).forEach(function (k) {
      var f = fieldOf(k);
      if (f && o[k] != null && String(o[k]).trim()) clean[f] = String(o[k]).trim();
    });
    if (!clean.apiKey) {
      throw new Error('En lo que pegaste no viene "apiKey". Copia el bloque completo desde la consola de Firebase.');
    }
    return clean;
  }

  /* ---------------- carga perezosa del SDK ---------------- */
  var sdkP = null;
  function loadSDK() {
    if (sdkP) return sdkP;
    if (root.firebase) { sdkP = Promise.resolve(root.firebase); return sdkP; }
    sdkP = VENDOR.reduce(function (chain, f) {
      return chain.then(function () {
        return new Promise(function (ok, bad) {
          var s = document.createElement('script');
          s.src = new URL('assets/vendor/' + f, document.baseURI).href;
          s.onload = ok;
          s.onerror = function () { bad(new Error('No se pudo cargar ' + f + '. ¿Estás sin internet la primera vez?')); };
          document.head.appendChild(s);
        });
      });
    }, Promise.resolve()).then(function () {
      if (!root.firebase) throw new Error('El SDK de Firebase no quedó disponible.');
      return root.firebase;
    });
    return sdkP;
  }

  /* ---------------- sesión ---------------- */
  var app = null, auth = null, db = null, user = null, listeners = [];
  function on(fn) { listeners.push(fn); }
  function emit(ev) { listeners.forEach(function (f) { try { f(ev); } catch (e) {} }); }

  function init() {
    var cfg = getConfig();
    if (!cfg) return Promise.reject(new Error('Todavía no has pegado la configuración de tu proyecto de Firebase.'));
    return loadSDK().then(function (fb) {
      if (!app) {
        app  = fb.apps && fb.apps.length ? fb.app() : fb.initializeApp(cfg);
        auth = fb.auth();
        db   = fb.firestore();
        try { auth.useDeviceLanguage(); } catch (e) {}
        /* Caché local de Firestore: la app sigue leyendo y escribiendo sin red. */
        db.enablePersistence({ synchronizeTabs: true }).catch(function () {});
        auth.onAuthStateChanged(function (u) { user = u; emit({ type: 'auth', user: u }); });
        /* Si entraste por redirección (el teléfono bloquea las ventanitas), el
           regreso trae la sesión aquí: sin esto el viaje se pierde y parece que
           "entrar con Google" no hizo nada. */
        auth.getRedirectResult().then(function (r) {
          if (r && r.user) { user = r.user; emit({ type: 'auth', user: r.user }); }
        }).catch(function (e) { emit({ type: 'error', error: e }); });
      }
      return fb;
    });
  }

  /* Instalada en el teléfono (pantalla de inicio) no hay ventana emergente que
     valga: ahí se entra por redirección desde el principio. */
  function standalone() {
    try {
      return !!(root.navigator && root.navigator.standalone) ||
             !!(root.matchMedia && root.matchMedia('(display-mode: standalone)').matches);
    } catch (e) { return false; }
  }

  function signIn() {
    return init().then(function (fb) {
      var p = new fb.auth.GoogleAuthProvider();
      p.setCustomParameters({ prompt: 'select_account' });
      if (standalone()) return auth.signInWithRedirect(p);
      return auth.signInWithPopup(p).then(function (r) { user = r.user; return r.user; })
        .catch(function (e) {
          var c = String((e && e.code) || '');
          /* Ventana bloqueada o cerrada: se intenta por redirección. Lo que NO
             se reintenta es un dominio no autorizado: eso se arregla en Firebase. */
          if (/popup|cancelled/i.test(c) && !/unauthorized-domain/.test(c)) return auth.signInWithRedirect(p);
          throw e;
        });
    });
  }

  /* Prueba de verdad: escribe un documento mínimo y lo vuelve a leer. Es la
     única forma de saber si las reglas quedaron publicadas, antes de confiarle
     tus datos. */
  function testConnection() {
    return Promise.resolve().then(function () {
      if (!user) throw new Error('Primero entra con tu cuenta de Google.');
      var ref = db.collection('usuarios').doc(user.uid).collection('finanzas').doc('prueba');
      var marca = new Date().toISOString();
      return ref.set({ prueba: marca })
        .then(function () { return ref.get(); })
        .then(function (snap) {
          var ok = snap.exists && (snap.data() || {}).prueba === marca;
          return ref.delete().catch(function () {}).then(function () {
            if (!ok) throw new Error('Escribí la prueba pero no la pude leer de vuelta.');
            return { ok: true, uid: user.uid };
          });
        })
        .catch(function (e) {
          if (/permission-denied/i.test(e.code || e.message || '')) {
            throw new Error('Firestore rechazó la escritura: las reglas no están publicadas o son las de "modo producción" en blanco. ' +
                            'Copia las reglas del paso 4 y publícalas.');
          }
          throw e;
        });
    });
  }
  function signOut() { return auth ? auth.signOut() : Promise.resolve(); }
  function currentUser() { return user; }

  function docRef() {
    if (!user) throw new Error('Entra con tu cuenta antes de sincronizar.');
    return db.collection('usuarios').doc(user.uid).collection('finanzas').doc('estado');
  }

  function fetchRemote() {
    return Promise.resolve().then(function () {
      return docRef().get().then(function (s) {
        if (!s.exists) return null;
        var d = s.data() || {};
        return { state: d.estado ? JSON.parse(d.estado) : null, at: d.at || null, count: d.count || 0, hash: d.hash || '' };
      });
    });
  }

  function push(state) {
    return Promise.resolve().then(function () {
      var m = metaOf(state);
      return docRef().set({
        estado: JSON.stringify(state), at: m.at, count: m.count, hash: m.hash,
        app: 'finanzas-pro', schemaVersion: state.schemaVersion || 0
      }).then(function () {
        localStorage.setItem(META_KEY, JSON.stringify(m));
        return m;
      });
    });
  }

  function lastPushed() {
    try { return JSON.parse(localStorage.getItem(META_KEY) || 'null'); } catch (e) { return null; }
  }

  /* Empuje con freno: capturar 5 movimientos seguidos no son 5 escrituras. */
  var timer = null, pending = null;
  function pushSoon(state, ms) {
    pending = state;
    if (!user || !db) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(function () {
      timer = null;
      var last = lastPushed();
      if (last && last.hash === hashState(pending)) return;        /* nada cambió */
      push(pending).then(function (m) { emit({ type: 'pushed', meta: m }); })
                   .catch(function (e) { emit({ type: 'error', error: e }); });
    }, ms || 2500);
  }

  var API = {
    decide: decide, hashState: hashState, metaOf: metaOf, parseConfig: parseConfig,
    getConfig: getConfig, setConfig: setConfig,
    init: init, signIn: signIn, signOut: signOut, currentUser: currentUser, testConnection: testConnection,
    fetchRemote: fetchRemote, push: push, pushSoon: pushSoon, lastPushed: lastPushed, on: on,
    KEYS: { cfg: CFG_KEY, meta: META_KEY }
  };
  root.FinSync = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof globalThis !== 'undefined' ? globalThis : this);
