import React, { useMemo, useState } from 'react';
import { Check, Copy, Download, ExternalLink, History, Trash2 } from 'lucide-react';
import { HistoryEntry, PlatformType } from '../types/media';
import { MediaThumbnail } from './MediaThumbnail';

interface HistorySectionProps {
  entries: HistoryEntry[];
  onRedownload: (url: string) => void;
  onRemoveEntry: (id: string) => void;
  onClearAll: () => void;
}

const PLATFORM_FILTERS: Array<{ id: 'all' | PlatformType; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'youtube', label: 'YouTube' },
  { id: 'instagram', label: 'Instagram' },
  { id: 'pinterest', label: 'Pinterest' },
];

function formatDateLabel(dateISO: string): string {
  try {
    const date = new Date(dateISO);
    return date.toLocaleDateString(undefined, {
      day: 'numeric',
      month: 'short',
    });
  } catch {
    return dateISO;
  }
}

export const HistorySection: React.FC<HistorySectionProps> = ({
  entries,
  onRedownload,
  onRemoveEntry,
  onClearAll,
}) => {
  const [filter, setFilter] = useState<'all' | PlatformType>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const filteredEntries = useMemo(() => {
    if (filter === 'all') return entries;
    return entries.filter((item) => item.platform === filter);
  }, [entries, filter]);

  const handleCopyUrl = async (id: string, url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <section
      aria-labelledby="download-history-heading"
      className="rounded-3xl bg-white dark:bg-[#1E1E1E] border border-zinc-200 dark:border-zinc-800 p-4 sm:p-6 overflow-hidden"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h2
            id="download-history-heading"
            className="font-display text-lg font-bold text-zinc-900 dark:text-zinc-50 truncate"
          >
            Download History
          </h2>
          <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
            Saved locally · Available offline
          </p>
        </div>

        {entries.length > 0 && (
          <button
            type="button"
            onClick={onClearAll}
            className="min-h-[40px] px-3 rounded-2xl border border-zinc-200 dark:border-zinc-700 hover:bg-red-50 hover:text-red-600 hover:border-red-200 dark:hover:bg-red-950/40 dark:hover:text-red-400 dark:hover:border-red-900 active:scale-95 text-xs font-semibold text-zinc-600 dark:text-zinc-300 flex items-center gap-1.5 transition-transform duration-150 ease-out cursor-pointer shrink-0"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Clear</span>
          </button>
        )}
      </div>

      {/* Horizontally scrollable filter pills so "Pinterest" never clips on mobile */}
      {entries.length > 0 && (
        <div className="mt-4 -mx-1 flex items-center gap-2 overflow-x-auto no-scrollbar flex-nowrap px-1">
          {PLATFORM_FILTERS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`min-h-[38px] px-4 rounded-xl text-xs font-semibold active:scale-95 transition-transform duration-150 ease-out cursor-pointer whitespace-nowrap shrink-0 ${
                filter === tab.id
                  ? 'bg-red-600 text-white'
                  : 'bg-zinc-100 dark:bg-[#121212] text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-zinc-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      )}

      {filteredEntries.length === 0 ? (
        <div className="mt-4 rounded-2xl border border-dashed border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#121212] px-4 py-8 text-center">
          <div className="w-10 h-10 rounded-2xl bg-red-50 dark:bg-red-950/50 text-red-600 dark:text-red-400 flex items-center justify-center mx-auto mb-2.5">
            <History className="w-5 h-5" />
          </div>
          <p className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
            {entries.length === 0 ? 'No history yet' : 'No matching items'}
          </p>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
            {entries.length === 0
              ? 'Resolved downloads and saved links appear here automatically.'
              : 'Try another platform filter above.'}
          </p>
        </div>
      ) : (
        <div className="mt-4 divide-y divide-zinc-100 dark:divide-zinc-800">
          {filteredEntries.map((entry) => (
            <div
              key={entry.id}
              className="py-3 first:pt-1 last:pb-1 flex items-center gap-3"
            >
              <MediaThumbnail
                src={entry.thumbnailUrl}
                alt={entry.title}
                platform={entry.platform}
                className="w-16 h-12 sm:w-20 sm:h-14 rounded-xl shrink-0"
                iconSize="w-5 h-5"
              />

              {/* Single-line truncation so text never wraps vertically into narrow columns */}
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                  {entry.title}
                </p>
                <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400 truncate whitespace-nowrap">
                  <span className="capitalize">
                    {entry.platform === 'unknown' ? 'Web' : entry.platform}
                  </span>
                  <span className="mx-1" aria-hidden="true">·</span>
                  <span>{entry.qualityLabel}</span>
                  <span className="mx-1" aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{formatDateLabel(entry.dateISO)}</span>
                </p>
              </div>

              <div className="flex items-center gap-0.5 shrink-0">
                {entry.directStreamUrl ? (
                  <button
                    type="button"
                    onClick={() => onRedownload(entry.sourceUrl)}
                    aria-label="Download again"
                    title="Download"
                    className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 active:scale-95 transition-transform duration-150 ease-out cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                  </button>
                ) : (
                  <a
                    href={entry.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Open link in browser"
                    title="Open link"
                    className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 active:scale-95 transition-transform duration-150 ease-out"
                  >
                    <ExternalLink className="w-4 h-4" />
                  </a>
                )}

                <button
                  type="button"
                  onClick={() => handleCopyUrl(entry.id, entry.sourceUrl)}
                  aria-label="Copy link"
                  title="Copy link"
                  className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 active:scale-95 transition-transform duration-150 ease-out cursor-pointer"
                >
                  {copiedId === entry.id ? (
                    <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <Copy className="w-4 h-4" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => onRemoveEntry(entry.id)}
                  aria-label="Delete from history"
                  title="Delete"
                  className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl text-zinc-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/50 dark:hover:text-red-400 active:scale-95 transition-transform duration-150 ease-out cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
};
