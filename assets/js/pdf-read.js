/* Lee el texto de un PDF con pdf.js vendorizado (assets/vendor/).
   pdf.js 4.x solo se distribuye como módulo ES: se carga con import() dinámico,
   que en file:// está bloqueado por el navegador. Ahí devolvemos un error claro
   en vez de fallar en silencio. */
(function (root) {
  'use strict';
  var libP = null;

  function available() { return root.location && String(root.location.protocol).indexOf('http') === 0; }

  function lib() {
    if (libP) return libP;
    if (!available()) {
      libP = Promise.reject(new Error(
        'Para leer PDF la app tiene que estar abierta desde una dirección http(s), no como archivo local. ' +
        'Ábrela desde su enlace web (o instálala en el teléfono) y vuelve a subir el PDF. ' +
        'Mientras tanto, un CSV del banco sí funciona aquí.'));
      return libP;
    }
    var base = new URL('assets/vendor/', document.baseURI).href;
    libP = import(base + 'pdf.min.mjs').then(function (m) {
      var L = m.default || m;
      L.GlobalWorkerOptions.workerSrc = base + 'pdf.worker.min.mjs';
      return L;
    });
    return libP;
  }

  /* Reconstruye las líneas por su posición vertical: un estado de cuenta es una
     tabla, y sin las líneas no hay forma de saber qué monto va con qué comercio. */
  function pageLines(content) {
    var byY = {};
    content.items.forEach(function (it) {
      if (!it.str || !it.str.trim()) return;
      var y = Math.round(it.transform[5] / 2) * 2;      /* tolera medio punto de desalineación */
      (byY[y] = byY[y] || []).push({ x: it.transform[4], s: it.str });
    });
    return Object.keys(byY)
      .sort(function (a, b) { return Number(b) - Number(a); })   /* de arriba hacia abajo */
      .map(function (y) {
        return byY[y].sort(function (a, b) { return a.x - b.x; })
          .map(function (p) { return p.s; }).join(' ')
          .replace(/\s{2,}/g, '  ').trim();
      })
      .filter(function (l) { return l.length > 1; });
  }

  function readPDF(file, onProgress) {
    return lib().then(function (L) {
      return file.arrayBuffer().then(function (buf) {
        return L.getDocument({ data: new Uint8Array(buf), isEvalSupported: false, useSystemFonts: false }).promise;
      }).then(function (doc) {
        var out = [], n = doc.numPages, chain = Promise.resolve();
        for (var i = 1; i <= n; i++) {
          (function (p) {
            chain = chain.then(function () {
              if (onProgress) onProgress(p, n);
              return doc.getPage(p).then(function (pg) { return pg.getTextContent(); })
                .then(function (c) { out.push(pageLines(c).join('\n')); });
            });
          })(i);
        }
        return chain.then(function () { doc.destroy(); return out.join('\n'); });
      });
    });
  }

  root.FinPDF = { readPDF: readPDF, available: available };
})(typeof globalThis !== 'undefined' ? globalThis : this);
