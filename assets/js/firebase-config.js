/* Configuración de fábrica del proyecto de Firebase de esta app.
   -------------------------------------------------------------------------
   Esto NO es una contraseña. La "apiKey" de Firebase identifica el proyecto,
   no da acceso a nada: va dentro del JavaScript de todos los sitios que usan
   Firebase, a la vista de cualquiera. Google lo documenta así.

   Lo que de verdad protege los datos son otras dos cosas:
     1. Las reglas de Firestore: solo entra quien esté en la colección
        "permitidos" Y en los correos de su hogar. Un desconocido puede entrar
        con su Google y no leer ni escribir absolutamente nada.
     2. Los dominios autorizados y la restricción por sitio de la clave, que
        hacen que solo funcione desde la dirección de esta app.

   Quien quiera usar esta app con SU PROPIO proyecto no toca este archivo:
   pega su configuración en la pantalla de Nube y esa gana sobre esta.
   ------------------------------------------------------------------------- */
(function (root) {
  'use strict';
  var CFG = {
    apiKey: 'AIzaSyCylefwJgnA3AuLSbaXPM9ocrZY0_-0ypw',
    authDomain: 'presupuesto-jose.firebaseapp.com',
    projectId: 'presupuesto-jose',
    appId: '1:30701898636:web:9936c3ab923a92d49424a9',
    storageBucket: 'presupuesto-jose.firebasestorage.app',
    messagingSenderId: '30701898636'
  };
  root.FIREBASE_CONFIG = CFG;
  if (typeof module !== 'undefined' && module.exports) module.exports = CFG;
})(typeof globalThis !== 'undefined' ? globalThis : this);
