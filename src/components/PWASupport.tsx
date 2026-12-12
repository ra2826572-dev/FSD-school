'use client';

import { useEffect, useState } from 'react';
import { WifiOff } from 'lucide-react';

const CHUNK_RELOAD_GUARD_KEY = 'fsd_chunk_reload_guard_ts';

export function PWASupport() {
  const [isOnline, setIsOnline] = useState(true);

  useEffect(() => {
    setIsOnline(typeof navigator !== 'undefined' ? navigator.onLine : true);

    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    const recoverFromStaleChunk = () => {
      try {
        const lastAttempt = Number(window.sessionStorage.getItem(CHUNK_RELOAD_GUARD_KEY) || '0');
        const now = Date.now();
        if (now - lastAttempt < 15000) return;
        window.sessionStorage.setItem(CHUNK_RELOAD_GUARD_KEY, String(now));
      } catch {
        // Ignore sessionStorage errors
      }

      if (typeof globalThis.caches !== 'undefined') {
        void globalThis.caches
          .keys()
          .then((keys) => Promise.all(keys.map((key) => globalThis.caches.delete(key))))
          .finally(() => {
            window.location.reload();
          });
      } else {
        window.location.reload();
      }
    };

    const handleWindowError = (event: ErrorEvent) => {
      const msg = String(event.message || '');
      const filename = String(event.filename || '');
      const isUnexpectedHtmlAsJs =
        msg.includes("Unexpected token '<'") &&
        (filename.includes('/_next/') || filename === '' || filename.includes('.js'));
      const isChunkError =
        msg.includes('ChunkLoadError') || msg.includes('Loading chunk');

      if (isUnexpectedHtmlAsJs || isChunkError) {
        recoverFromStaleChunk();
      }
    };

    window.addEventListener('error', handleWindowError);

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker
        .register('/sw.js', { scope: '/', updateViaCache: 'none' })
        .then((registration) => {
          void registration.update().catch(() => undefined);
        })
        .catch(() => {
          // Non-fatal if preview environment restricts SW registration
        });
    }

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('error', handleWindowError);
    };
  }, []);

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg bg-[#D97706] px-3 py-1.5 text-xs font-semibold text-white shadow-lg print:hidden"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>Offline Mode — Cached data is active</span>
    </div>
  );
}
