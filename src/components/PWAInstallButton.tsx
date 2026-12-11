'use client';

import { useState } from 'react';
import {
  Download,
  ExternalLink,
  Laptop,
  Share,
  Smartphone,
  X,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'header' | 'solid' | 'ghost';
  label?: string;
}

export function PWAInstallButton({
  variant = 'header',
  label = 'Install App',
}: PWAInstallButtonProps) {
  const {
    isInstallable,
    isInstalled,
    isIOS,
    isAndroid,
    isWindows,
    isInIframe,
    currentUrl,
    install,
  } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (accepted) return;
    }
    setShowGuide(true);
  };

  const buttonClasses =
    variant === 'solid'
      ? 'inline-flex items-center gap-1.5 rounded-lg bg-[#083463] hover:bg-[#0D4480] px-3 py-1.5 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0'
      : variant === 'ghost'
      ? 'inline-flex items-center gap-1.5 rounded-lg border border-white/25 bg-white/10 hover:bg-white/20 px-3 py-1.5 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0'
      : 'inline-flex items-center gap-1.5 rounded-lg border border-[#BFD9FA] bg-[#EAF3FF] hover:bg-[#D7E9FF] px-2.5 py-1.5 text-xs font-semibold text-[#083463] transition-colors whitespace-nowrap shrink-0';

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        title="Install app on Windows or Mobile"
        aria-label="Install app on Windows or Mobile"
        className={buttonClasses}
      >
        <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>{label}</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-guide-title"
        >
          <div className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-2xl p-6 space-y-4 text-left">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="h-10 w-10 rounded-xl bg-[#EAF3FF] text-[#083463] flex items-center justify-center shrink-0">
                  <Download className="w-5 h-5" aria-hidden="true" />
                </div>
                <div>
                  <h3
                    id="pwa-install-guide-title"
                    className="text-base font-bold text-slate-900"
                  >
                    Install App (Windows &amp; Mobile)
                  </h3>
                  <p className="text-xs text-slate-500">
                    Use as a standalone desktop or mobile app
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close install guide"
                className="h-8 w-8 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isInIframe && currentUrl && (
              <div className="rounded-xl border border-[#BFD9FA] bg-[#EAF3FF] p-3.5 space-y-2.5">
                <p className="text-xs text-[#083463] leading-relaxed">
                  You are viewing the preview inside an embedded frame. Open the app in a full
                  browser tab to trigger one-click Windows or Mobile installation.
                </p>
                <a
                  href={currentUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#083463] hover:bg-[#0D4480] px-3.5 py-2 text-xs font-semibold text-white transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  Open in Browser Tab to Install
                </a>
              </div>
            )}

            <div className="space-y-3 text-xs text-slate-700">
              {(!isIOS && !isAndroid) || isWindows ? (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-1.5">
                  <p className="font-semibold text-slate-900 flex items-center gap-1.5">
                    <Laptop className="w-4 h-4 text-[#083463]" aria-hidden="true" />
                    Windows (Chrome / Microsoft Edge)
                  </p>
                  <ol className="list-decimal list-inside space-y-1 text-slate-600">
                    <li>
                      Click the <strong>Install</strong> icon in the browser address bar, or open
                      the menu (<strong>⋮</strong> / <strong>⋯</strong>).
                    </li>
                    <li>
                      Select <strong>Install app</strong> or{' '}
                      <strong>Apps → Install this site as an app</strong>.
                    </li>
                  </ol>
                </div>
              ) : null}

              {isIOS ? (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-1.5">
                  <p className="font-semibold text-slate-900 flex items-center gap-1.5">
                    <Share className="w-4 h-4 text-[#083463]" aria-hidden="true" />
                    iPhone / iPad (Safari)
                  </p>
                  <ol className="list-decimal list-inside space-y-1 text-slate-600">
                    <li>
                      Tap the <strong>Share</strong> button in Safari&apos;s toolbar.
                    </li>
                    <li>
                      Scroll down and tap <strong>Add to Home Screen</strong>, then tap{' '}
                      <strong>Add</strong>.
                    </li>
                  </ol>
                </div>
              ) : (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-1.5">
                  <p className="font-semibold text-slate-900 flex items-center gap-1.5">
                    <Smartphone className="w-4 h-4 text-[#083463]" aria-hidden="true" />
                    Mobile (Android Chrome / Edge &amp; iPhone Safari)
                  </p>
                  <ol className="list-decimal list-inside space-y-1 text-slate-600">
                    <li>
                      <strong>Android:</strong> Tap browser menu (<strong>⋮</strong>) →{' '}
                      <strong>Install app</strong> or <strong>Add to Home screen</strong>.
                    </li>
                    <li>
                      <strong>iPhone / iPad:</strong> Open in Safari → tap{' '}
                      <strong>Share</strong> → <strong>Add to Home Screen</strong>.
                    </li>
                  </ol>
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-1">
              {isInstallable && (
                <button
                  type="button"
                  onClick={() => void install()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#083463] hover:bg-[#0D4480] px-4 py-2 text-xs font-semibold text-white"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  Install Now
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="rounded-lg bg-slate-100 hover:bg-slate-200 px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
