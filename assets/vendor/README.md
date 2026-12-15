# Librerías de terceros

Se guardan aquí, no se cargan desde un CDN: así la app funciona sin internet y
ningún archivo tuyo pasa por un servidor ajeno para leerse.

| Archivo | Librería | Versión | Licencia |
|---|---|---|---|
| `pdf.min.mjs`, `pdf.worker.min.mjs` | [pdf.js](https://mozilla.github.io/pdf.js/) (Mozilla) | 4.10.38 | Apache-2.0 (`pdfjs-LICENSE`) |
| `firebase-app-compat.js`, `firebase-auth-compat.js`, `firebase-firestore-compat.js` | [Firebase JS SDK](https://github.com/firebase/firebase-js-sdk) (Google) | 12.19.0 | Apache-2.0 |

`pdf.js` se carga solo cuando subes un PDF. Firebase se carga solo si activas la
copia en la nube; si no la activas, esos 708 KB nunca se descargan.
