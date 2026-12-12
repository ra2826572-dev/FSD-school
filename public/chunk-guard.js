(function () {
  if (typeof window === 'undefined') return;

  try {
    if ('caches' in window && window.caches && typeof window.caches.keys === 'function') {
      window.caches.keys().then(function (keys) {
        for (var i = 0; i < keys.length; i++) {
          if (keys[i] !== 'school-portal-pwa-v4') {
            window.caches.delete(keys[i]);
          }
        }
      }).catch(function () {});
    }
  } catch (e) {}

  var GUARD_KEY = 'fsd_chunk_reload_guard_ts';
  function reloadOnceOnStaleChunk() {
    try {
      var last = Number(window.sessionStorage.getItem(GUARD_KEY) || '0');
      var now = Date.now();
      if (now - last < 15000) return;
      window.sessionStorage.setItem(GUARD_KEY, String(now));
    } catch (e) {}

    try {
      if ('caches' in window && window.caches && typeof window.caches.keys === 'function') {
        window.caches.keys().then(function (keys) {
          return Promise.all(keys.map(function (k) { return window.caches.delete(k); }));
        }).finally(function () {
          window.location.reload();
        });
        return;
      }
    } catch (e) {}
    window.location.reload();
  }

  window.addEventListener('error', function (event) {
    var msg = event && event.message ? String(event.message) : '';
    var filename = event && event.filename ? String(event.filename) : '';
    var badChar = String.fromCharCode(60);
    var isHtmlAsJs =
      msg.indexOf('Unexpected token') !== -1 &&
      msg.indexOf(badChar) !== -1 &&
      (filename.indexOf('/_next/') !== -1 || filename === '' || filename.indexOf('.js') !== -1);
    var isChunkErr =
      msg.indexOf('ChunkLoadError') !== -1 || msg.indexOf('Loading chunk') !== -1;

    if (isHtmlAsJs || isChunkErr) {
      reloadOnceOnStaleChunk();
    }
  });
})();
