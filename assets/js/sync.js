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
  /* Acepta el objeto pegado tal cual sale de la consola de Firebase. */
  function parseConfig(text) {
    var t = String(text).trim();
    var m = /\{[\s\S]*\}/.exec(t);
    if (!m) throw new Error('No encontré el objeto de configuración. Pega el bloque que empieza con { y termina con }.');
    var json = m[0]
      .replace(/([{,]\s*)([A-Za-z_$][\w$]*)\s*:/g, '$1"$2":')   /* claves sin comillas */
      .replace(/'/g, '"')
      .replace(/,(\s*[}\]])/g, '$1');                            /* coma final */
    var o;
    try { o = JSON.parse(json); }
    catch (e) { throw new Error('La configuración no se entiende como JSON. Cópiala completa desde la consola de Firebase.'); }
    return o;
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
        /* Caché local de Firestore: la app sigue leyendo y escribiendo sin red. */
        db.enablePersistence({ synchronizeTabs: true }).catch(function () {});
        auth.onAuthStateChanged(function (u) { user = u; emit({ type: 'auth', user: u }); });
      }
      return fb;
    });
  }

  function signIn() {
    return init().then(function (fb) {
      var p = new fb.auth.GoogleAuthProvider();
      return auth.signInWithPopup(p).then(function (r) { user = r.user; return r.user; })
        .catch(function (e) {
          if (/popup/i.test(e.code || '')) return auth.signInWithRedirect(p);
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
    init: init, signIn: signIn, signOut: signOut, currentUser: currentUser,
    fetchRemote: fetchRemote, push: push, pushSoon: pushSoon, lastPushed: lastPushed, on: on,
    KEYS: { cfg: CFG_KEY, meta: META_KEY }
  };
  root.FinSync = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof globalThis !== 'undefined' ? globalThis : this);
