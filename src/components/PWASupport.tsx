'use client';

import { useEffect, useState } from 'react';
import { WifiOff } from 'lucide-react';

export function PWASupport() {
  const [isOnline, setIsOnline] = useState(true);

  useEffect(() => {
    setIsOnline(typeof navigator !== 'undefined' ? navigator.onLine : true);

    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    if (typeof globalThis.caches !== 'undefined') {
      void globalThis.caches
        .keys()
        .then((keys) =>
          Promise.all(
            keys
              .filter((key) => key !== 'school-portal-pwa-v4')
              .map((key) => globalThis.caches.delete(key))
          )
        )
        .catch(() => undefined);
    }

    let inIframe = false;
    try {
      inIframe = window.self !== window.top;
    } catch {
      inIframe = true;
    }

    if ('serviceWorker' in navigator) {
      if (inIframe) {
        // Keep preview iframes free of service-worker cache interception across restarts
        navigator.serviceWorker
          .getRegistrations()
          .then((regs) => Promise.all(regs.map((reg) => reg.unregister())))
          .catch(() => undefined);
      } else {
        navigator.serviceWorker
          .register('/sw.js', { scope: '/', updateViaCache: 'none' })
          .then((registration) => {
            void registration.update().catch(() => undefined);
          })
          .catch(() => {
            // Non-fatal if browser restricts SW registration
          });
      }
    }

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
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
