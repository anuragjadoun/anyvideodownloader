import React from 'react';
import { ArrowDownToLine, History } from 'lucide-react';

interface BottomNavProps {
  activeTab: 'download' | 'history';
  onTabChange: (tab: 'download' | 'history') => void;
  historyCount: number;
}

export const BottomNav: React.FC<BottomNavProps> = ({
  activeTab,
  onTabChange,
  historyCount,
}) => {
  return (
    <nav
      aria-label="Mobile navigation"
      className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white dark:bg-[#121212] border-t border-zinc-200 dark:border-zinc-800 pb-safe"
    >
      <div className="grid grid-cols-2 h-[60px] max-w-md mx-auto px-4">
        <button
          type="button"
          onClick={() => onTabChange('download')}
          className="flex flex-col items-center justify-center gap-0.5 min-h-[44px] active:scale-95 transition-transform duration-150 ease-out cursor-pointer"
        >
          <span
            className={`px-5 py-1 rounded-full ${
              activeTab === 'download'
                ? 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300'
                : 'text-zinc-500 dark:text-zinc-400'
            }`}
          >
            <ArrowDownToLine className="w-5 h-5" />
          </span>
          <span
            className={`text-[11px] font-semibold tracking-tight whitespace-nowrap shrink-0 ${
              activeTab === 'download'
                ? 'text-red-700 dark:text-red-300'
                : 'text-zinc-600 dark:text-zinc-400'
            }`}
          >
            Download
          </span>
        </button>

        <button
          type="button"
          onClick={() => onTabChange('history')}
          className="flex flex-col items-center justify-center gap-0.5 min-h-[44px] active:scale-95 transition-transform duration-150 ease-out cursor-pointer"
        >
          <span
            className={`px-5 py-1 rounded-full ${
              activeTab === 'history'
                ? 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300'
                : 'text-zinc-500 dark:text-zinc-400'
            }`}
          >
            <History className="w-5 h-5" />
          </span>
          <span
            className={`text-[11px] font-semibold tracking-tight whitespace-nowrap shrink-0 ${
              activeTab === 'history'
                ? 'text-red-700 dark:text-red-300'
                : 'text-zinc-600 dark:text-zinc-400'
            }`}
          >
            History & Status{historyCount > 0 ? ` (${historyCount})` : ''}
          </span>
        </button>
      </div>
    </nav>
  );
};
