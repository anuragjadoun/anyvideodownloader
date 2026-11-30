import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckSquare,
  Copy,
  Download,
  ExternalLink,
  Heart,
  History,
  Share2,
  Trash2,
} from 'lucide-react';
import { HistoryEntry, PlatformType } from '../types/media';
import { MediaThumbnail } from './MediaThumbnail';

interface HistorySectionProps {
  entries: HistoryEntry[];
  onRedownload: (url: string) => void;
  onToggleFavorite: (id: string) => void;
  onShareEntry: (entry: HistoryEntry) => void;
  onRemoveEntry: (id: string) => void;
  onBatchDelete: (ids: string[]) => void;
  onClearAll: () => void;
}

type HistoryFilter = 'all' | 'favorites' | PlatformType;

const PLATFORM_FILTERS: Array<{ id: HistoryFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'favorites', label: 'Favorites' },
  { id: 'youtube', label: 'YouTube' },
  { id: 'instagram', label: 'Instagram' },
  { id: 'pinterest', label: 'Pinterest' },
  { id: 'x', label: 'X' },
  { id: 'snapchat', label: 'Snapchat' },
];

function formatPlatformLabel(platform: PlatformType): string {
  switch (platform) {
    case 'youtube':
      return 'YouTube';
    case 'instagram':
      return 'Instagram';
    case 'pinterest':
      return 'Pinterest';
    case 'x':
      return 'X';
    case 'snapchat':
      return 'Snapchat';
    default:
      return 'Web';
  }
}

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
  onToggleFavorite,
  onShareEntry,
  onRemoveEntry,
  onBatchDelete,
  onClearAll,
}) => {
  const [filter, setFilter] = useState<HistoryFilter>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [isSelectMode, setIsSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const longPressTimerRef = useRef<number | null>(null);
  const longPressTriggeredRef = useRef(false);

  const filteredEntries = useMemo(() => {
    if (filter === 'all') return entries;
    if (filter === 'favorites') return entries.filter((item) => Boolean(item.isFavorite));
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

  const enterSelectMode = (initialId?: string) => {
    setIsSelectMode(true);
    setSelectedIds(initialId ? new Set([initialId]) : new Set());
  };

  const exitSelectMode = () => {
    setIsSelectMode(false);
    setSelectedIds(new Set());
  };

  const toggleItemSelection = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const allFilteredSelected =
    filteredEntries.length > 0 && filteredEntries.every((item) => selectedIds.has(item.id));

  const handleToggleSelectAll = () => {
    if (allFilteredSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredEntries.map((item) => item.id)));
    }
  };

  const handleDeleteSelected = () => {
    if (selectedIds.size === 0) return;
    onBatchDelete(Array.from(selectedIds));
    exitSelectMode();
  };

  const cancelLongPress = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const handlePointerDown = (id: string) => {
    if (isSelectMode) return;
    longPressTriggeredRef.current = false;
    cancelLongPress();
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTriggeredRef.current = true;
      enterSelectMode(id);
    }, 480);
  };

  return (
    <section
      aria-labelledby="download-history-heading"
      className="rounded-3xl bg-white dark:bg-[#1E1E1E] border border-zinc-200 dark:border-zinc-800 p-4 sm:p-6 overflow-hidden"
    >
      <div className="space-y-3">
        <div className="w-full">
          <h2
            id="download-history-heading"
            className="font-display text-lg font-bold text-zinc-900 dark:text-zinc-50"
          >
            Download History
          </h2>
          <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
            Saved locally · Available offline
          </p>
        </div>

        {entries.length > 0 && !isSelectMode && (
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => enterSelectMode()}
              className="min-h-[38px] px-3 rounded-2xl border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 active:scale-95 text-xs font-semibold text-zinc-700 dark:text-zinc-200 flex items-center gap-1.5 transition-transform duration-150 ease-out cursor-pointer whitespace-nowrap"
            >
              <CheckSquare className="w-3.5 h-3.5" />
              <span>Select</span>
            </button>
            <button
              type="button"
              onClick={onClearAll}
              className="min-h-[38px] px-3 rounded-2xl border border-zinc-200 dark:border-zinc-700 hover:bg-red-50 hover:text-red-600 hover:border-red-200 dark:hover:bg-red-950/40 dark:hover:text-red-400 dark:hover:border-red-900 active:scale-95 text-xs font-semibold text-zinc-600 dark:text-zinc-300 flex items-center gap-1.5 transition-transform duration-150 ease-out cursor-pointer whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear History</span>
            </button>
          </div>
        )}
      </div>

      {/* Multi-Select Sticky Action Bar */}
      {isSelectMode && (
        <div className="sticky top-14 z-20 mt-3 rounded-2xl bg-zinc-50 dark:bg-[#121212] border border-zinc-200 dark:border-zinc-700 p-2.5 flex flex-wrap items-center justify-between gap-2">
          <span className="pl-1.5 text-xs font-semibold font-mono tabular-nums text-zinc-800 dark:text-zinc-100">
            {selectedIds.size} selected
          </span>

          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={handleToggleSelectAll}
              className="min-h-[36px] px-3 rounded-xl bg-white dark:bg-[#1E1E1E] border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-700 dark:text-zinc-200 active:scale-95 transition-transform duration-150 ease-out cursor-pointer whitespace-nowrap"
            >
              {allFilteredSelected ? 'Deselect All' : 'Select All'}
            </button>
            <button
              type="button"
              disabled={selectedIds.size === 0}
              onClick={handleDeleteSelected}
              className="min-h-[36px] px-3 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-45 text-white text-xs font-semibold active:scale-95 transition-transform duration-150 ease-out cursor-pointer whitespace-nowrap"
            >
              Delete Selected
            </button>
            <button
              type="button"
              onClick={exitSelectMode}
              className="min-h-[36px] px-3 rounded-xl text-xs font-semibold text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 active:scale-95 transition-transform duration-150 ease-out cursor-pointer whitespace-nowrap"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Horizontally scrollable filter pills */}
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
            {filter === 'favorites' ? (
              <Heart className="w-5 h-5" />
            ) : (
              <History className="w-5 h-5" />
            )}
          </div>
          <p className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
            {entries.length === 0
              ? 'No history yet'
              : filter === 'favorites'
                ? 'No favorite items yet'
                : 'No matching items'}
          </p>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
            {entries.length === 0
              ? 'Resolved downloads and saved links appear here automatically.'
              : filter === 'favorites'
                ? 'Tap the heart icon on any saved item to star it here.'
                : 'Try another platform filter above.'}
          </p>
        </div>
      ) : (
        <div className="mt-4 divide-y divide-zinc-100 dark:divide-zinc-800">
          {filteredEntries.map((entry) => {
            const isSelected = selectedIds.has(entry.id);
            return (
              <div
                key={entry.id}
                onPointerDown={() => handlePointerDown(entry.id)}
                onPointerUp={cancelLongPress}
                onPointerCancel={cancelLongPress}
                onPointerMove={cancelLongPress}
                onClick={() => {
                  if (longPressTriggeredRef.current) {
                    longPressTriggeredRef.current = false;
                    return;
                  }
                  if (isSelectMode) {
                    toggleItemSelection(entry.id);
                  }
                }}
                className={`py-3.5 first:pt-1 last:pb-1 flex items-start gap-3 select-none ${
                  isSelectMode ? 'cursor-pointer' : ''
                }`}
              >
                {isSelectMode && (
                  <div className="pt-3 shrink-0">
                    <span
                      role="checkbox"
                      aria-checked={isSelected}
                      className={`w-5 h-5 rounded-md border flex items-center justify-center transition-colors ${
                        isSelected
                          ? 'bg-red-600 border-red-600 text-white'
                          : 'border-zinc-300 dark:border-zinc-600 bg-white dark:bg-[#121212]'
                      }`}
                    >
                      {isSelected && <Check className="w-3.5 h-3.5" />}
                    </span>
                  </div>
                )}

                <MediaThumbnail
                  src={entry.thumbnailUrl}
                  alt={entry.title}
                  platform={entry.platform}
                  className="w-16 h-12 sm:w-20 sm:h-14 rounded-xl shrink-0 mt-0.5"
                  iconSize="w-5 h-5"
                />

                {/* Right column: title + metadata on top, action row cleanly underneath */}
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                    {entry.title}
                  </p>
                  <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400 truncate whitespace-nowrap">
                    <span>{formatPlatformLabel(entry.platform)}</span>
                    <span className="mx-1" aria-hidden="true">·</span>
                    <span>{entry.qualityLabel}</span>
                    <span className="mx-1" aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{formatDateLabel(entry.dateISO)}</span>
                  </p>

                  {!isSelectMode && (
                    <div className="mt-2 flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onToggleFavorite(entry.id)}
                        aria-label={entry.isFavorite ? 'Remove from favorites' : 'Add to favorites'}
                        title={entry.isFavorite ? 'Unfavorite' : 'Favorite'}
                        className={`min-w-[36px] min-h-[36px] flex items-center justify-center rounded-xl active:scale-95 transition-transform duration-150 ease-out cursor-pointer ${
                          entry.isFavorite
                            ? 'text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/50'
                            : 'text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                        }`}
                      >
                        <Heart
                          className={`w-4 h-4 ${entry.isFavorite ? 'fill-current' : ''}`}
                        />
                      </button>

                      <button
                        type="button"
                        onClick={() => onShareEntry(entry)}
                        aria-label="Share item"
                        title="Share"
                        className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-xl text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 active:scale-95 transition-transform duration-150 ease-out cursor-pointer"
                      >
                        <Share2 className="w-4 h-4" />
                      </button>

                      {entry.directMp4Url || entry.directStreamUrl ? (
                        <button
                          type="button"
                          onClick={() =>
                            window.open(
                              (entry.directMp4Url || entry.directStreamUrl)!,
                              '_blank',
                              'noopener,noreferrer'
                            )
                          }
                          aria-label="Open with Photos or Player"
                          title="Open with Photos / Player"
                          className="min-h-[36px] px-2.5 flex items-center justify-center gap-1 rounded-xl text-xs font-semibold text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/50 hover:bg-red-100 dark:hover:bg-red-950/80 active:scale-95 transition-transform duration-150 ease-out cursor-pointer whitespace-nowrap"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">Photos / Player</span>
                        </button>
                      ) : (
                        <a
                          href={`https://cobalt.tools/?u=${encodeURIComponent(entry.sourceUrl)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label="Open download bridge"
                          title="Open download bridge"
                          className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-xl text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 active:scale-95 transition-transform duration-150 ease-out"
                        >
                          <ExternalLink className="w-4 h-4" />
                        </a>
                      )}

                      <button
                        type="button"
                        onClick={() => onRedownload(entry.sourceUrl)}
                        aria-label="Download again"
                        title="Download again"
                        className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-xl text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 active:scale-95 transition-transform duration-150 ease-out cursor-pointer"
                      >
                        <Download className="w-4 h-4" />
                      </button>

                      <button
                        type="button"
                        onClick={() => handleCopyUrl(entry.id, entry.sourceUrl)}
                        aria-label="Copy link"
                        title="Copy link"
                        className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-xl text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 active:scale-95 transition-transform duration-150 ease-out cursor-pointer"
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
                        className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-xl text-zinc-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/50 dark:hover:text-red-400 active:scale-95 transition-transform duration-150 ease-out cursor-pointer ml-auto"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
