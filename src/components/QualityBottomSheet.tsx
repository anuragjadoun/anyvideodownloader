import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Film,
  Info,
  X,
} from 'lucide-react';
import { MediaMetadata, PinterestStreamVariant } from '../types/media';
import { MediaThumbnail } from './MediaThumbnail';

interface QualityBottomSheetProps {
  isOpen: boolean;
  metadata: MediaMetadata | null;
  onClose: () => void;
  onDownloadPinterest: (metadata: MediaMetadata, variant: PinterestStreamVariant) => void;
  onSaveLinkToHistory: (metadata: MediaMetadata, qualityLabel: string) => void;
}

export const QualityBottomSheet: React.FC<QualityBottomSheetProps> = ({
  isOpen,
  metadata,
  onClose,
  onDownloadPinterest,
  onSaveLinkToHistory,
}) => {
  const [selectedVariantId, setSelectedVariantId] = useState<string>('');
  const [copied, setCopied] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    if (isOpen && metadata) {
      setSelectedVariantId(metadata.streams[0]?.id || '');
      setCopied(false);
      setSavedNotice(false);
    }
  }, [isOpen, metadata]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!metadata) return null;

  const hasStreams = metadata.streams.length > 0;
  const selectedVariant =
    metadata.streams.find((s) => s.id === selectedVariantId) ?? metadata.streams[0];

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(metadata.url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleSaveOnly = () => {
    onSaveLinkToHistory(metadata, `${metadata.mediaKindLabel} · Saved Link`);
    setSavedNotice(true);
    window.setTimeout(() => onClose(), 450);
  };

  return (
    <div
      className={`fixed inset-0 z-50 flex items-end md:items-center justify-center transition-opacity duration-150 ease-out ${
        isOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
      }`}
      role="dialog"
      aria-modal="true"
      aria-hidden={!isOpen}
      aria-labelledby="quality-sheet-title"
    >
      {/* Solid dimmed scrim — no backdrop-blur for 60fps Android WebView performance */}
      <div
        onClick={onClose}
        className="fixed inset-0 bg-black/55"
      />

      {/* Bottom Sheet / Desktop Modal */}
      <div
        className={`relative z-10 w-full md:max-w-lg bg-white dark:bg-[#121212] rounded-t-3xl md:rounded-3xl border-t md:border border-zinc-200 dark:border-zinc-800 shadow-2xl flex flex-col max-h-[88vh] overflow-hidden transition-transform duration-150 ease-out ${
          isOpen ? 'translate-y-0' : 'translate-y-full md:translate-y-6'
        }`}
      >
        {/* Drag Handle (Mobile) */}
        <div className="pt-3 pb-1 flex justify-center md:hidden">
          <div className="w-10 h-1.5 rounded-full bg-zinc-300 dark:bg-zinc-700" />
        </div>

        {/* Header + Real Metadata Card */}
        <div className="px-5 pt-3 md:pt-5 pb-4 border-b border-zinc-200 dark:border-zinc-800">
          <div className="flex items-center justify-between gap-3 mb-3">
            <h2
              id="quality-sheet-title"
              className="font-display text-lg font-bold text-zinc-900 dark:text-zinc-50"
            >
              {hasStreams ? 'Select MP4 Quality' : 'Media Details'}
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close sheet"
              className="-mr-1 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-zinc-500 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800 active:scale-95 transition-transform duration-150 ease-out cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="flex items-center gap-3.5 p-3 rounded-2xl bg-zinc-50 dark:bg-[#1E1E1E] border border-zinc-200 dark:border-zinc-800">
            <MediaThumbnail
              src={metadata.thumbnailUrl}
              alt={metadata.title}
              platform={metadata.platform}
              className="w-20 h-14 sm:w-24 sm:h-16 rounded-xl"
              iconSize="w-6 h-6"
            />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 line-clamp-2 leading-snug">
                {metadata.title}
              </p>
              <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400 truncate">
                <span>{metadata.author}</span>
                <span className="mx-1.5" aria-hidden="true">·</span>
                <span>{metadata.mediaKindLabel}</span>
              </p>
            </div>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3">
          {hasStreams ? (
            <>
              <div className="flex items-center gap-2 text-xs font-semibold text-zinc-600 dark:text-zinc-400">
                <Film className="w-4 h-4 text-red-600 dark:text-red-400" />
                <span>Direct MP4 Streams Found ({metadata.streams.length})</span>
              </div>

              <div className="space-y-2">
                {metadata.streams.map((variant) => {
                  const isSelected = selectedVariant?.id === variant.id;
                  return (
                    <button
                      key={variant.id}
                      type="button"
                      onClick={() => setSelectedVariantId(variant.id)}
                      className={`min-h-[56px] w-full text-left p-3.5 rounded-2xl border flex items-center justify-between gap-3 active:scale-[0.99] transition-transform duration-150 ease-out cursor-pointer ${
                        isSelected
                          ? 'bg-red-50 border-red-500 text-red-950 dark:bg-red-950/40 dark:border-red-500 dark:text-red-50'
                          : 'bg-zinc-50 dark:bg-[#1E1E1E] border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold">{variant.label}</p>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400">
                          Direct {variant.container} stream
                        </p>
                      </div>

                      <div className="flex items-center gap-2.5 shrink-0">
                        <span className="font-mono text-xs font-medium text-zinc-600 dark:text-zinc-300">
                          {variant.container}
                        </span>
                        <span
                          className={`w-5 h-5 rounded-full flex items-center justify-center border ${
                            isSelected
                              ? 'bg-red-600 border-red-600 text-white'
                              : 'border-zinc-300 dark:border-zinc-600'
                          }`}
                        >
                          {isSelected && <Check className="w-3.5 h-3.5" />}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </>
          ) : (
            <div className="space-y-3">
              <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-[#1E1E1E] border border-zinc-200 dark:border-zinc-800 flex items-start gap-3">
                <Info className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
                <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-300 leading-relaxed">
                  {metadata.extractionNote ||
                    'Direct stream downloading is not available in-browser for this link. You can open it directly in your browser or save it to History.'}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={handleCopy}
                  className="min-h-[44px] px-3 rounded-2xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1E1E1E] hover:bg-zinc-100 dark:hover:bg-zinc-800 active:scale-[0.98] text-xs font-semibold text-zinc-700 dark:text-zinc-200 flex items-center justify-center gap-1.5 transition-transform duration-150 ease-out cursor-pointer"
                >
                  {copied ? (
                    <>
                      <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4" />
                      <span>Copy Link</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleSaveOnly}
                  className="min-h-[44px] px-3 rounded-2xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#1E1E1E] hover:bg-zinc-100 dark:hover:bg-zinc-800 active:scale-[0.98] text-xs font-semibold text-zinc-700 dark:text-zinc-200 flex items-center justify-center gap-1.5 transition-transform duration-150 ease-out cursor-pointer"
                >
                  {savedNotice ? (
                    <>
                      <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                      <span>Saved</span>
                    </>
                  ) : (
                    <span>Save to History</span>
                  )}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Sticky Bottom CTA */}
        <div className="px-5 py-4 border-t border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#121212] flex items-center gap-3 pb-safe">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[48px] px-5 rounded-2xl border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 active:scale-[0.98] text-zinc-700 dark:text-zinc-200 text-sm font-semibold transition-transform duration-150 ease-out cursor-pointer"
          >
            Cancel
          </button>

          {hasStreams && selectedVariant ? (
            <button
              type="button"
              onClick={() => onDownloadPinterest(metadata, selectedVariant)}
              className="flex-1 min-h-[48px] px-5 rounded-2xl bg-red-600 hover:bg-red-700 active:scale-[0.98] text-white text-sm font-semibold flex items-center justify-center gap-2 transition-transform duration-150 ease-out cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>Download MP4</span>
            </button>
          ) : (
            <a
              href={metadata.url}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() =>
                onSaveLinkToHistory(metadata, `${metadata.mediaKindLabel} · Browser Link`)
              }
              className="flex-1 min-h-[48px] px-4 rounded-2xl bg-red-600 hover:bg-red-700 active:scale-[0.98] text-white text-sm font-semibold flex items-center justify-center gap-2 transition-transform duration-150 ease-out cursor-pointer whitespace-nowrap"
            >
              <ExternalLink className="w-4 h-4 shrink-0" />
              <span>Download via Browser / Save Link</span>
            </a>
          )}
        </div>
      </div>
    </div>
  );
};
