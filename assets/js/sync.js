/* ============================================================================
   sync.js — Copia en la nube (Firebase, plan gratuito Spark).

   Regla de oro: la nube es un RESPALDO, no la fuente de la verdad. La app
   sigue funcionando igual sin internet y sin cuenta; si la nube falla, no se
   pierde ni se pisa nada local. Nunca se sobrescribe lo más nuevo con lo más
   viejo sin preguntar.
   ============================================================================ */
(function (root) {
  'use strict';

  var CFG_KEY   = 'finanzas_firebase_cfg';
  var META_KEY  = 'finanzas_sync_meta';
  var HOGAR_KEY = 'finanzas_hogar';
  var SENT_KEY  = 'finanzas_sync_enviado';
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
  /* La que trae la app de fábrica: así no hay que pegar nada en cada aparato.
     La pegada a mano gana, para quien use su propio proyecto. */
  function configDeFabrica() {
    var c = root.FIREBASE_CONFIG;
    return (c && c.apiKey) ? c : null;
  }
  function configPropia() {
    try { var r = JSON.parse(localStorage.getItem(CFG_KEY) || 'null'); return r && r.apiKey ? r : null; }
    catch (e) { return null; }
  }
  function getConfig() { return configPropia() || configDeFabrica(); }

  function setConfig(cfg) {
    if (!cfg) { localStorage.removeItem(CFG_KEY); return configDeFabrica(); }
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

  /* ======================================================================
     HOGAR COMPARTIDO

     Dos personas, una sola base. El problema de subir "el estado completo"
     es que el último en subir borra lo del otro: si ella captura el súper en
     su teléfono y tú la gasolina en el tuyo, uno de los dos desaparece.

     Por eso cada movimiento es un documento propio, firmado con quién lo
     registró, y el plan (topes, fondos, saldos) va en un documento aparte.
     Dos personas capturando al mismo tiempo ya no se pisan: solo chocarían
     si editaran EL MISMO movimiento, y ahí gana el más reciente.
     ====================================================================== */

  /* Huella de un movimiento: si no cambió, no se vuelve a subir. */
  function hashTx(t) {
    return [t.date, t.subId, t.amount, t.merchant, t.account, t.note, t.type,
            t.gallons, t.needsReview ? 1 : 0].join('|');
  }
  function stampOf(t) {
    return Date.parse((t && (t.updatedAt || t.at || t.createdAt)) || 0) || 0;
  }

  /* Qué subir y qué borrar, comparando con lo último que se subió.
     prev = { id: huella }. Pura: se prueba en Node. */
  function diffTx(prev, txs) {
    prev = prev || {};
    var vivos = {}, upserts = [], deletes = [];
    (txs || []).forEach(function (t) {
      vivos[t.id] = true;
      if (prev[t.id] !== hashTx(t)) upserts.push(t);
    });
    Object.keys(prev).forEach(function (id) { if (!vivos[id]) deletes.push(id); });
    return { upserts: upserts, deletes: deletes };
  }
  function hashMap(txs) {
    var m = {};
    (txs || []).forEach(function (t) { m[t.id] = hashTx(t); });
    return m;
  }

  /* Une lo de aquí con lo que bajó del hogar. Gana el más reciente por
     movimiento, y un borrado solo borra si es posterior a la última edición:
     así una corrección hecha después de que el otro borró no se pierde. */
  function mergeTx(locales, remotos, borrados) {
    var out = {};
    (locales || []).forEach(function (t) { out[t.id] = t; });
    (remotos || []).forEach(function (r) {
      var l = out[r.id];
      if (!l || stampOf(r) >= stampOf(l)) out[r.id] = r;
    });
    (borrados || []).forEach(function (b) {
      var id = b && b.id ? b.id : b;
      var t = out[id];
      if (!t) return;
      if (!b || !b.at || Date.parse(b.at) >= stampOf(t)) delete out[id];
    });
    return Object.keys(out).map(function (k) { return out[k]; })
      .sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
  }

  /* El plan sí es un documento único: gana el más reciente, pero los saldos
     capturados y las reglas aprendidas se SUMAN en vez de pelearse, porque
     cada quien captura los suyos. */
  function mergeConfig(local, remote) {
    if (!remote) return local || null;
    if (!local) return remote;
    var nuevo = (Date.parse(remote.at || 0) || 0) > (Date.parse(local.at || 0) || 0) ? remote : local;
    var viejo = nuevo === remote ? local : remote;
    var out = {};
    Object.keys(viejo).forEach(function (k) { out[k] = viejo[k]; });
    Object.keys(nuevo).forEach(function (k) { out[k] = nuevo[k]; });
    out.merchantRules  = Object.assign({}, viejo.merchantRules || {}, nuevo.merchantRules || {});
    out.cashBalances   = unionPorFecha(local.cashBalances, remote.cashBalances);
    out.debtOverrides  = Object.assign({}, viejo.debtOverrides || {}, nuevo.debtOverrides || {});
    /* Las cuentas se unen por id: si él renombró una y ella ocultó otra, se
       quedan las dos cosas en vez de ganar la última pantalla que guardó. */
    out.accountOverrides = Object.assign({}, viejo.accountOverrides || {}, nuevo.accountOverrides || {});
    out.customAccounts = unionPorId(local.customAccounts, remote.customAccounts);
    out.merchantAliases = Object.assign({}, viejo.merchantAliases || {}, nuevo.merchantAliases || {});
    out.debtSnapshots  = unionSnaps(local.debtSnapshots, remote.debtSnapshots);
    return out;
  }
  function unionPorId(a, b) {
    var out = [], vistos = {};
    [a || [], b || []].forEach(function (lista) {
      lista.forEach(function (x) {
        if (!x || !x.id || vistos[x.id]) return;
        vistos[x.id] = 1; out.push(x);
      });
    });
    return out;
  }
  function unionPorFecha(a, b) {
    var out = {};
    [a || {}, b || {}].forEach(function (src) {
      Object.keys(src).forEach(function (k) {
        var v = src[k], prev = out[k];
        if (!prev || (Date.parse(v && v.at || 0) || 0) >= (Date.parse(prev.at || 0) || 0)) out[k] = v;
      });
    });
    return out;
  }
  function unionSnaps(a, b) {
    var out = {};
    (a || []).concat(b || []).forEach(function (s) {
      if (!s || !s.debtId || !s.month) return;
      var k = s.debtId + '|' + s.month, prev = out[k];
      if (!prev || (Date.parse(s.at || 0) || 0) >= (Date.parse(prev.at || 0) || 0)) out[k] = s;
    });
    return Object.keys(out).map(function (k) { return out[k]; })
      .sort(function (x, y) { return x.month < y.month ? -1 : 1; });
  }

  /* Lo que NO son movimientos: el plan compartido del hogar. */
  var CONFIG_KEYS = ['settings', 'planOverrides', 'fundOverrides', 'debtOverrides',
                     'debtSnapshots', 'cashBalances', 'merchantRules',
                     'accountOverrides', 'customAccounts', 'merchantAliases'];
  function configOf(state) {
    var o = {};
    CONFIG_KEYS.forEach(function (k) { if (state[k] !== undefined) o[k] = state[k]; });
    /* El mes que estás viendo es tuyo, no del hogar. */
    if (o.settings) {
      o.settings = Object.assign({}, o.settings);
      delete o.settings.activeMonth;
    }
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

  /* ---------------- hogar: alta, invitación y entrada ---------------- */
  function hogarLocal() {
    try { return JSON.parse(localStorage.getItem(HOGAR_KEY) || 'null'); } catch (e) { return null; }
  }
  function guardarHogarLocal(h) {
    if (!h) localStorage.removeItem(HOGAR_KEY);
    else localStorage.setItem(HOGAR_KEY, JSON.stringify(h));
    return h;
  }
  function hogarRef(id) { return db.collection('hogares').doc(id || (hogarLocal() || {}).id); }
  function correo() { return String((user && user.email) || '').toLowerCase(); }
  function nombreUsuario() { return (user && (user.displayName || user.email)) || 'alguien'; }

  function crearHogar(nombre) {
    return Promise.resolve().then(function () {
      if (!user) throw new Error('Entra con tu cuenta antes de crear el hogar.');
      var id = user.uid;                        /* el código del hogar es tu id: único y ya lo tienes */
      var yo = {};
      yo[user.uid] = { correo: correo(), nombre: nombreUsuario(), desde: new Date().toISOString() };
      var doc = {
        nombre: String(nombre || 'Nuestra casa').slice(0, 60),
        correos: [correo()],
        miembros: yo,
        creadoPor: user.uid,
        creadoEn: new Date().toISOString()
      };
      return hogarRef(id).set(doc, { merge: true })
        .then(function () { return db.collection('usuarios').doc(user.uid).collection('perfil').doc('hogar').set({ hogarId: id }); })
        .then(function () { return guardarHogarLocal({ id: id, nombre: doc.nombre, correos: doc.correos, miembros: doc.miembros }); })
        .catch(traducir);
    });
  }

  /* Invitar es agregar su correo a la lista: con eso las reglas la dejan
     entrar, y ella solo necesita el código del hogar. */
  function invitar(correoInvitado) {
    return Promise.resolve().then(function () {
      var c = String(correoInvitado || '').trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(c)) throw new Error('Ese correo no se ve bien. Escribe el correo de Google con el que ella va a entrar.');
      var h = hogarLocal();
      if (!h) throw new Error('Primero crea el hogar.');
      var fb = root.firebase;
      return hogarRef(h.id).update({ correos: fb.firestore.FieldValue.arrayUnion(c) })
        .then(function () { return leerHogar(h.id); })
        .catch(traducir);
    });
  }
  function quitarMiembro(correoFuera) {
    return Promise.resolve().then(function () {
      var h = hogarLocal();
      if (!h) throw new Error('No hay hogar.');
      var c = String(correoFuera || '').toLowerCase();
      if (c === correo()) throw new Error('No puedes quitarte a ti mismo: usa "Salir del hogar".');
      var fb = root.firebase;
      return hogarRef(h.id).update({ correos: fb.firestore.FieldValue.arrayRemove(c) })
        .then(function () { return leerHogar(h.id); }).catch(traducir);
    });
  }

  function leerHogar(id) {
    return hogarRef(id).get().then(function (snap) {
      if (!snap.exists) throw new Error('No encontré ese hogar. Revisa el código.');
      var d = snap.data() || {};
      return guardarHogarLocal({ id: id || (hogarLocal() || {}).id, nombre: d.nombre, correos: d.correos || [], miembros: d.miembros || {} });
    }).catch(traducir);
  }

  /* Entrar a un hogar existente: solo funciona si el otro ya agregó tu correo. */
  function unirseAHogar(id) {
    return Promise.resolve().then(function () {
      if (!user) throw new Error('Entra con tu cuenta de Google antes de unirte.');
      var code = String(id || '').trim();
      if (!code) throw new Error('Pega el código que te pasaron.');
      return hogarRef(code).get().then(function (snap) {
        if (!snap.exists) throw new Error('Ese código no existe. Pídele que lo copie otra vez desde su app.');
        var d = snap.data() || {};
        var mio = {};
        mio['miembros.' + user.uid] = { correo: correo(), nombre: nombreUsuario(), desde: new Date().toISOString() };
        return hogarRef(code).update(mio)
          .then(function () { return db.collection('usuarios').doc(user.uid).collection('perfil').doc('hogar').set({ hogarId: code }); })
          .then(function () { return leerHogar(code); });
      }).catch(function (e) {
        if (/permission|insufficient/i.test(e.code || e.message || '')) {
          throw new Error('Tu correo (' + correo() + ') todavía no está en ese hogar. Pídele que lo agregue en su app, en Nube → Hogar compartido.');
        }
        throw traducirErr(e);
      });
    });
  }

  /* Al entrar en un dispositivo nuevo, el hogar se recuerda en tu perfil. */
  function recuperarHogar() {
    if (!user) return Promise.resolve(null);
    var local = hogarLocal();
    if (local && local.id) return leerHogar(local.id).catch(function () { return local; });
    return db.collection('usuarios').doc(user.uid).collection('perfil').doc('hogar').get()
      .then(function (s) {
        var id = s.exists && (s.data() || {}).hogarId;
        return id ? leerHogar(id) : null;
      }).catch(function () { return null; });
  }
  function salirDelHogar() {
    guardarHogarLocal(null);
    localStorage.removeItem(SENT_KEY);
    pararEscucha();
    return Promise.resolve();
  }

  /* ---------------- sincronización movimiento por movimiento ------------- */
  function sentMap() {
    try { return JSON.parse(localStorage.getItem(SENT_KEY) || '{}') || {}; } catch (e) { return {}; }
  }
  function guardarSent(m) { localStorage.setItem(SENT_KEY, JSON.stringify(m)); }

  function docDeTx(t) {
    var d = {};
    Object.keys(t).forEach(function (k) { if (k.indexOf('__') !== 0 && t[k] !== undefined) d[k] = t[k]; });
    d.porUid    = t.porUid || (user && user.uid) || null;
    d.porNombre = t.porNombre || nombreUsuario();
    d.at        = t.updatedAt || t.createdAt || new Date().toISOString();
    return d;
  }

  /* Firestore acepta 500 operaciones por lote; la primera subida de años de
     movimientos pasa de eso, así que se parte. */
  function enLotes(ops) {
    var trozos = [], i;
    for (i = 0; i < ops.length; i += 400) trozos.push(ops.slice(i, i + 400));
    return trozos.reduce(function (chain, grupo) {
      return chain.then(function () {
        var b = db.batch();
        grupo.forEach(function (op) { op(b); });
        return b.commit();
      });
    }, Promise.resolve());
  }

  function pushHogar(state) {
    return Promise.resolve().then(function () {
      var h = hogarLocal();
      if (!h || !user) throw new Error('Sin hogar o sin sesión.');
      var ref = hogarRef(h.id);
      var prev = sentMap();
      var d = diffTx(prev, state.transactions || []);
      var ahora = new Date().toISOString();
      var ops = [];
      d.upserts.forEach(function (t) { ops.push(function (b) { b.set(ref.collection('movimientos').doc(t.id), docDeTx(t)); }); });
      d.deletes.forEach(function (id) {
        ops.push(function (b) { b.delete(ref.collection('movimientos').doc(id)); });
        ops.push(function (b) { b.set(ref.collection('borrados').doc(id), { at: ahora, porUid: user.uid, porNombre: nombreUsuario() }); });
      });
      var cfg = configOf(state);
      cfg.at = (state.settings && state.settings.updatedAt) || ahora;
      cfg.porUid = user.uid;
      var cfgHash = JSON.stringify(cfg).length + ':' + hashState({ transactions: [], planOverrides: cfg.planOverrides, fundOverrides: cfg.fundOverrides, debtOverrides: cfg.debtOverrides, debtSnapshots: cfg.debtSnapshots, merchantRules: cfg.merchantRules });
      if (cfgHash !== ultimaCfg) ops.push(function (b) { b.set(ref.collection('config').doc('estado'), cfg); });
      /* Nada que subir también es estar al día: si no se anota, el puntito del
         botón Nube se queda ámbar para siempre y parece que algo falta. */
      if (!ops.length) {
        guardarSent(hashMap(state.transactions || []));
        try { localStorage.setItem(META_KEY, JSON.stringify(metaOf(state))); } catch (e) {}
        return { subidos: 0, borrados: 0 };
      }
      return enLotes(ops).then(function () {
        guardarSent(hashMap(state.transactions || []));
        ultimaCfg = cfgHash;
        var m = metaOf(state);
        localStorage.setItem(META_KEY, JSON.stringify(m));
        return { subidos: d.upserts.length, borrados: d.deletes.length };
      }).catch(traducir);
    });
  }
  var ultimaCfg = '';

  /* Escucha en vivo: lo que ella captura aparece aquí sin recargar. */
  var unsubs = [];
  function pararEscucha() { unsubs.forEach(function (f) { try { f(); } catch (e) {} }); unsubs = []; }
  function escuchando() { return unsubs.length > 0; }

  function escuchar() {
    var h = hogarLocal();
    if (!h || !db || escuchando()) return;
    var ref = hogarRef(h.id);
    var caja = { movimientos: null, borrados: null, config: null };
    function avisa(que) {
      emit({ type: 'hogar', datos: caja, cambio: que });
    }
    unsubs.push(ref.collection('movimientos').onSnapshot(function (snap) {
      caja.movimientos = snap.docs.map(function (d) { return d.data(); });
      avisa('movimientos');
    }, function (e) { emit({ type: 'error', error: traducirErr(e) }); }));
    unsubs.push(ref.collection('borrados').onSnapshot(function (snap) {
      caja.borrados = snap.docs.map(function (d) { return Object.assign({ id: d.id }, d.data()); });
      avisa('borrados');
    }, function () {}));
    unsubs.push(ref.collection('config').doc('estado').onSnapshot(function (d) {
      caja.config = d.exists ? d.data() : null;
      avisa('config');
    }, function () {}));
    unsubs.push(ref.onSnapshot(function (d) {
      if (!d.exists) return;
      var x = d.data() || {};
      guardarHogarLocal({ id: h.id, nombre: x.nombre, correos: x.correos || [], miembros: x.miembros || {} });
      emit({ type: 'miembros', hogar: hogarLocal() });
    }, function () {}));
  }

  /* Marca lo que acaba de llegar como "ya está igual que allá", para no
     devolverlo de rebote. */
  function marcarSincronizado(txs) { guardarSent(hashMap(txs || [])); }

  function traducir(e) { throw traducirErr(e); }
  function traducirErr(e) {
    var t = ((e && e.code) || '') + ' ' + ((e && e.message) || '');
    if (/permission-denied|insufficient/i.test(t)) {
      return new Error('Firestore rechazó la operación. Publica las reglas nuevas del hogar (las de la pantalla Nube) y vuelve a intentar.');
    }
    return e instanceof Error ? e : new Error(String(e));
  }

  /* Empuje con freno: capturar 5 movimientos seguidos no son 5 escrituras. */
  var timer = null, pending = null;
  function pushSoon(state, ms) {
    pending = state;
    if (!user || !db) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(function () {
      timer = null;
      /* En hogar compartido se sube movimiento por movimiento; solo, el
         estado completo. Es la diferencia entre sumar y pisar. */
      if (hogarLocal()) {
        pushHogar(pending).then(function (r) { emit({ type: 'pushed', meta: r }); })
                          .catch(function (e) { emit({ type: 'error', error: e }); });
        return;
      }
      var last = lastPushed();
      if (last && last.hash === hashState(pending)) return;        /* nada cambió */
      push(pending).then(function (m) { emit({ type: 'pushed', meta: m }); })
                   .catch(function (e) { emit({ type: 'error', error: e }); });
      /* 1.2 s: suficiente para juntar varios cambios seguidos (corregir monto y
         nota del mismo movimiento es una sola subida) y poco para que el otro
         lo vea casi al instante. Antes eran 2.5 s y se notaba la espera. */
    }, ms || 1200);
  }

  var API = {
    configPropia: configPropia, configDeFabrica: configDeFabrica,
    decide: decide, hashState: hashState, metaOf: metaOf, parseConfig: parseConfig,
    hashTx: hashTx, hashMap: hashMap, diffTx: diffTx, mergeTx: mergeTx,
    mergeConfig: mergeConfig, configOf: configOf, CONFIG_KEYS: CONFIG_KEYS,
    getConfig: getConfig, setConfig: setConfig,
    init: init, signIn: signIn, signOut: signOut, currentUser: currentUser, testConnection: testConnection,
    fetchRemote: fetchRemote, push: push, pushSoon: pushSoon, lastPushed: lastPushed, on: on,
    crearHogar: crearHogar, invitar: invitar, quitarMiembro: quitarMiembro, unirseAHogar: unirseAHogar,
    recuperarHogar: recuperarHogar, salirDelHogar: salirDelHogar, hogarLocal: hogarLocal,
    pushHogar: pushHogar, escuchar: escuchar, pararEscucha: pararEscucha, escuchando: escuchando,
    marcarSincronizado: marcarSincronizado,
    KEYS: { cfg: CFG_KEY, meta: META_KEY, hogar: HOGAR_KEY, enviado: SENT_KEY }
  };
  root.FinSync = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof globalThis !== 'undefined' ? globalThis : this);
