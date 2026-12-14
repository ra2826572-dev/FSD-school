(function () {
  if (typeof window === 'undefined') return;

  var ACTIVE_CACHE = 'school-portal-pwa-v5';

  // In preview iframes, immediately unregister any legacy Service Worker before chunks load
  try {
    var inIframe = false;
    try {
      inIframe = window.self !== window.top;
    } catch (e) {
      inIframe = true;
    }
    if (inIframe && 'serviceWorker' in navigator && navigator.serviceWorker && typeof navigator.serviceWorker.getRegistrations === 'function') {
      navigator.serviceWorker.getRegistrations().then(function (regs) {
        for (var i = 0; i < regs.length; i++) {
          regs[i].unregister();
        }
      }).catch(function () {});
    }
  } catch (e) {}

  try {
    if ('caches' in window && window.caches && typeof window.caches.keys === 'function') {
      window.caches.keys().then(function (keys) {
        for (var i = 0; i < keys.length; i++) {
          if (keys[i] !== ACTIVE_CACHE) {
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

    var cleanup = [];
    try {
      if ('caches' in window && window.caches && typeof window.caches.keys === 'function') {
        cleanup.push(
          window.caches.keys().then(function (keys) {
            return Promise.all(keys.map(function (k) { return window.caches.delete(k); }));
          }).catch(function () {})
        );
      }
      if ('serviceWorker' in navigator && navigator.serviceWorker && typeof navigator.serviceWorker.getRegistrations === 'function') {
        cleanup.push(
          navigator.serviceWorker.getRegistrations().then(function (regs) {
            return Promise.all(regs.map(function (r) { return r.unregister(); }));
          }).catch(function () {})
        );
      }
    } catch (e) {}

    Promise.all(cleanup).finally(function () {
      window.location.reload();
    });
  }

  window.addEventListener('error', function (event) {
    var msg = event && event.message ? String(event.message) : '';
    var filename = event && event.filename ? String(event.filename) : '';
    var target = event && event.target;
    var badChar = String.fromCharCode(60);

    var isScriptTagError = Boolean(
      target &&
      target.tagName === 'SCRIPT' &&
      target.src &&
      target.src.indexOf('/_next/') !== -1
    );

    var isHtmlAsJs =
      msg.indexOf('Unexpected token') !== -1 &&
      msg.indexOf(badChar) !== -1 &&
      (filename.indexOf('/_next/') !== -1 || filename === '' || filename.indexOf('.js') !== -1);

    var isChunkErr =
      msg.indexOf('ChunkLoadError') !== -1 || msg.indexOf('Loading chunk') !== -1;

    if (isScriptTagError || isHtmlAsJs || isChunkErr) {
      reloadOnceOnStaleChunk();
    }
  }, true);
})();
