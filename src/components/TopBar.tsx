import React from 'react';
import { Moon, Sun } from 'lucide-react';

interface TopBarProps {
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  activeTab: 'download' | 'history';
  onTabChange: (tab: 'download' | 'history') => void;
  historyCount: number;
}

export const TopBar: React.FC<TopBarProps> = ({
  theme,
  onToggleTheme,
  activeTab,
  onTabChange,
  historyCount,
}) => {
  return (
    <header className="sticky top-0 z-30 h-14 bg-white dark:bg-[#121212] border-b border-zinc-200 dark:border-zinc-800">
      <div className="max-w-2xl mx-auto h-full px-4 flex items-center justify-between gap-4">
        {/* Left: RedSeal Logo */}
        <div className="flex items-center gap-2.5 shrink-0">
          <div className="w-8 h-8 rounded-xl bg-red-600 flex items-center justify-center">
            <svg
              viewBox="0 0 24 24"
              className="w-4.5 h-4.5 text-white"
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
          <span className="font-display text-lg font-bold tracking-tight text-zinc-900 dark:text-zinc-50 whitespace-nowrap shrink-0">
            RedSeal
          </span>
        </div>

        {/* Center: Desktop Website Navigation */}
        <nav
          className="hidden md:flex items-center gap-6"
          aria-label="Main navigation"
        >
          <button
            type="button"
            onClick={() => onTabChange('download')}
            className={`min-h-[40px] px-1 text-sm font-semibold border-b-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === 'download'
                ? 'border-red-600 text-red-600 dark:border-red-400 dark:text-red-400'
                : 'border-transparent text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
            }`}
          >
            Download
          </button>
          <button
            type="button"
            onClick={() => onTabChange('history')}
            className={`min-h-[40px] px-1 text-sm font-semibold border-b-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
              activeTab === 'history'
                ? 'border-red-600 text-red-600 dark:border-red-400 dark:text-red-400'
                : 'border-transparent text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
            }`}
          >
            <span>History & Status</span>
            {historyCount > 0 && (
              <span className="font-mono tabular-nums text-xs opacity-75">
                ({historyCount})
              </span>
            )}
          </button>
        </nav>

        {/* Right: Light / Dark Toggle Only */}
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 active:scale-95 transition-transform duration-150 ease-out cursor-pointer shrink-0"
        >
          {theme === 'dark' ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
        </button>
      </div>
    </header>
  );
};
