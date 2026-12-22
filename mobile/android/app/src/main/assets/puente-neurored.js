// Puente de la app de Android de NeuroRed (se inyecta solo en https://neurored.bot.cd).
// Una WebView no descarga enlaces blob: ni abre el diálogo de impresión: aquí se reenvían
// a la app, que guarda el archivo en su almacenamiento privado y lo abre, o imprime la página.
(function () {
  if (window.__neuroRedAndroid || typeof NeuroRedAndroid === 'undefined') return;
  window.__neuroRedAndroid = true;

  var blobs = new Map();
  var crear = URL.createObjectURL.bind(URL);
  var revocar = URL.revokeObjectURL.bind(URL);
  URL.createObjectURL = function (obj) {
    var url = crear(obj);
    if (obj instanceof Blob) blobs.set(url, obj);
    return url;
  };
  // La página revoca el enlace apenas lo usa; el Blob se conserva un minuto para leerlo.
  URL.revokeObjectURL = function (url) {
    setTimeout(function () { blobs.delete(url); }, 60000);
    revocar(url);
  };

  function enviar(a) {
    var blob = blobs.get(a.href);
    if (!a.hasAttribute('download') || !blob) return false;
    var lector = new FileReader();
    lector.onload = function () {
      NeuroRedAndroid.postMessage(JSON.stringify({
        tipo: 'guardar',
        nombre: a.download || 'archivo',
        mime: blob.type || 'application/octet-stream',
        datos: String(lector.result).split(',')[1] || ''
      }));
    };
    lector.readAsDataURL(blob);
    return true;
  }

  var clicOriginal = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (!enviar(this)) return clicOriginal.call(this);
  };
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a[download]') : null;
    if (a && enviar(a)) e.preventDefault();
  }, true);

  window.print = function () {
    NeuroRedAndroid.postMessage(JSON.stringify({ tipo: 'imprimir', titulo: document.title || 'NeuroRed' }));
  };
})();
