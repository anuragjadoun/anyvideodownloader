import React, { useState } from 'react';
import { Download, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="w-full min-h-[44px] flex items-center justify-center gap-2 rounded-2xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 hover:bg-red-100 dark:hover:bg-red-950/70 active:scale-[0.98] text-red-700 dark:text-red-300 text-xs font-semibold px-4 py-2 transition-transform duration-150 ease-out cursor-pointer whitespace-nowrap"
      >
        <Download className="w-4 h-4" />
        <span>Install RedSeal App for Offline Use</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="w-full min-h-[44px] flex items-center justify-center gap-2 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#1E1E1E] hover:bg-zinc-100 dark:hover:bg-zinc-800 active:scale-[0.98] text-zinc-700 dark:text-zinc-200 text-xs font-semibold px-4 py-2 transition-transform duration-150 ease-out cursor-pointer whitespace-nowrap"
        >
          <Download className="w-4 h-4 text-red-600 dark:text-red-400" />
          <span>Install RedSeal on iOS</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
            <div className="w-full max-w-sm rounded-3xl bg-white dark:bg-[#1E1E1E] border border-zinc-200 dark:border-zinc-800 p-6 shadow-xl">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-base font-bold text-zinc-900 dark:text-zinc-50">
                  Install on iPhone / iPad
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Close instructions"
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-500 dark:text-zinc-400 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <p className="mt-3 text-sm text-zinc-600 dark:text-zinc-300 leading-relaxed">
                1. Tap the <strong>Share</strong> button in your Safari toolbar.
                <br />
                2. Scroll down and tap <strong>Add to Home Screen</strong>.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full min-h-[44px] rounded-2xl bg-red-600 hover:bg-red-700 active:scale-[0.98] text-white text-sm font-semibold py-2.5 transition-transform duration-150 ease-out cursor-pointer"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
