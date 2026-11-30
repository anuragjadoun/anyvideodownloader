import React, { useEffect, useState } from 'react';

interface SplashScreenProps {
  onComplete: () => void;
}

export const SplashScreen: React.FC<SplashScreenProps> = ({ onComplete }) => {
  const [fadingOut, setFadingOut] = useState(false);

  useEffect(() => {
    const fadeTimer = window.setTimeout(() => {
      setFadingOut(true);
    }, 3400);

    const doneTimer = window.setTimeout(() => {
      onComplete();
    }, 4000);

    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(doneTimer);
    };
  }, [onComplete]);

  const handleSkip = () => {
    setFadingOut(true);
    window.setTimeout(onComplete, 200);
  };

  return (
    <div
      onClick={handleSkip}
      role="presentation"
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center bg-white dark:bg-[#121212] transition-opacity duration-[600ms] ease-out select-none cursor-pointer ${
        fadingOut ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      <div className="flex flex-col items-center">
        {/* Signature RedSeal Rounded-Square Icon */}
        <div className="w-20 h-20 rounded-2xl bg-red-600 shadow-lg shadow-red-600/20 flex items-center justify-center animate-splash-icon will-change-transform">
          <svg
            viewBox="0 0 24 24"
            className="w-10 h-10 text-white"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M12 4v11" />
            <path d="m7.5 11.5 4.5 4.5 4.5-4.5" />
            <path d="M6 19h12" />
          </svg>
        </div>

        {/* Brand Wordmark + Expanding Accent Underline */}
        <h1 className="mt-5 font-display text-3xl font-bold tracking-tight text-zinc-900 dark:text-white animate-splash-title will-change-transform">
          RedSeal
        </h1>
        <div className="mt-2.5 w-10 h-1 rounded-full bg-red-600 animate-splash-line will-change-transform" />
      </div>
    </div>
  );
};
