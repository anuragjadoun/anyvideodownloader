import React from 'react';
import {
  AlertCircle,
  ArrowDownToLine,
  CheckCircle2,
  ClipboardPaste,
  ExternalLink,
  Loader2,
  RotateCcw,
  Share2,
  WifiOff,
  X,
} from 'lucide-react';
import { detectPlatform, openInExternalPlayer } from '../services/downloaderService';
import { ActiveDownload } from '../types/media';
import { MediaThumbnail } from './MediaThumbnail';
import { PlatformIcon } from './PlatformIcon';
import { PWAInstallButton } from './PWAInstallButton';

interface DownloadScreenProps {
  urlInput: string;
  onUrlChange: (val: string) => void;
  onPaste: () => void;
  onClear: () => void;
  onFetchAndOpenSheet: () => void;
  isFetchingMetadata: boolean;
  offlineWarning: string | null;
  errorMessage: string | null;
  clipboardHint: string | null;
  activeDownloads: ActiveDownload[];
  onCancelDownload: (id: string) => void;
  onDismissDownload: (id: string) => void;
  onShareDownload: (item: ActiveDownload) => void;
}

export const DownloadScreen: React.FC<DownloadScreenProps> = ({
  urlInput,
  onUrlChange,
  onPaste,
  onClear,
  onFetchAndOpenSheet,
  isFetchingMetadata,
  offlineWarning,
  errorMessage,
  clipboardHint,
  activeDownloads,
  onCancelDownload,
  onDismissDownload,
  onShareDownload,
}) => {
  const detected = detectPlatform(urlInput);
  const hasUrl = urlInput.trim().length > 0;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onFetchAndOpenSheet();
  };

  return (
    <div className="space-y-5">
      <section className="rounded-3xl bg-white dark:bg-[#1E1E1E] border border-zinc-200 dark:border-zinc-800 p-5 sm:p-7">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50 text-balance">
            Save media cleanly
          </h1>
          <p className="mt-1.5 text-sm text-zinc-600 dark:text-zinc-400">
            Paste a link from YouTube, Instagram, Pinterest, X, or Snapchat to choose quality and download.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-3.5">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
            <div className="relative flex-1 flex items-center">
              <input
                type="url"
                inputMode="url"
                value={urlInput}
                onChange={(e) => onUrlChange(e.target.value)}
                placeholder="Paste YouTube, Instagram, Pinterest, X, or Snapchat URL"
                aria-label="Media URL"
                className="w-full min-h-[52px] pl-4 pr-11 rounded-2xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#121212] text-sm sm:text-base text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-red-600 focus:bg-white dark:focus:bg-[#121212]"
              />
              {hasUrl && (
                <button
                  type="button"
                  onClick={onClear}
                  aria-label="Clear URL"
                  className="absolute right-1.5 min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-zinc-400 hover:text-zinc-700 hover:bg-zinc-200/70 dark:hover:text-zinc-200 dark:hover:bg-zinc-800 active:scale-95 transition-transform duration-150 ease-out cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={onPaste}
                className="min-h-[52px] px-4 rounded-2xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#121212] hover:bg-red-50 hover:border-red-200 hover:text-red-700 dark:hover:bg-zinc-800 dark:hover:text-red-300 active:scale-[0.98] text-zinc-700 dark:text-zinc-200 text-sm font-semibold flex items-center justify-center gap-2 transition-transform duration-150 ease-out cursor-pointer whitespace-nowrap flex-1 sm:flex-initial"
              >
                <ClipboardPaste className="w-4 h-4" />
                <span>Paste</span>
              </button>

              <button
                type="submit"
                disabled={isFetchingMetadata}
                className="min-h-[52px] px-6 rounded-2xl bg-red-600 hover:bg-red-700 disabled:opacity-60 active:scale-[0.98] text-white text-sm font-semibold flex items-center justify-center gap-2 transition-transform duration-150 ease-out cursor-pointer whitespace-nowrap flex-1 sm:flex-initial"
              >
                {isFetchingMetadata ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Resolving...</span>
                  </>
                ) : (
                  <>
                    <ArrowDownToLine className="w-4 h-4" />
                    <span>Download</span>
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="min-h-[22px] flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
            {hasUrl && detected.platform !== 'unknown' ? (
              <div className="inline-flex items-center gap-1.5 font-medium text-zinc-700 dark:text-zinc-300">
                <PlatformIcon
                  platform={detected.platform}
                  className="w-4 h-4 text-red-600 dark:text-red-400"
                />
                <span>Detected:</span>
                <span className="font-semibold text-red-600 dark:text-red-400">
                  {detected.mediaKindLabel}
                </span>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-zinc-500 dark:text-zinc-400">
                <span className="inline-flex items-center gap-1">
                  <PlatformIcon platform="youtube" className="w-3.5 h-3.5 text-red-600 dark:text-red-400" />
                  YouTube
                </span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1">
                  <PlatformIcon platform="instagram" className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                  Instagram
                </span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1">
                  <PlatformIcon platform="pinterest" className="w-3.5 h-3.5 text-red-600 dark:text-red-400" />
                  Pinterest
                </span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1">
                  <PlatformIcon platform="x" className="w-3.5 h-3.5 text-zinc-800 dark:text-zinc-200" />
                  X
                </span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1">
                  <PlatformIcon platform="snapchat" className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400" />
                  Snapchat
                </span>
              </div>
            )}
          </div>

          {offlineWarning && (
            <div
              role="status"
              className="flex items-center gap-2.5 p-3.5 rounded-2xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs sm:text-sm font-medium text-red-800 dark:text-red-200"
            >
              <WifiOff className="w-4 h-4 shrink-0 text-red-600 dark:text-red-400" />
              <span>{offlineWarning}</span>
            </div>
          )}

          {errorMessage && (
            <div
              role="alert"
              className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs sm:text-sm font-medium text-red-800 dark:text-red-200"
            >
              <div className="flex items-start gap-2.5 min-w-0">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600 dark:text-red-400" />
                <span>{errorMessage}</span>
              </div>
              {hasUrl && (
                <button
                  type="button"
                  onClick={onFetchAndOpenSheet}
                  className="min-h-[34px] px-3 rounded-xl bg-white dark:bg-[#121212] border border-red-200 dark:border-red-800 text-xs font-semibold text-red-700 dark:text-red-300 flex items-center gap-1.5 shrink-0 active:scale-95 transition-transform duration-150 ease-out cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Retry</span>
                </button>
              )}
            </div>
          )}

          {clipboardHint && (
            <p className="text-xs text-zinc-500 dark:text-zinc-400">{clipboardHint}</p>
          )}
        </form>

        <div className="mt-4 empty:hidden">
          <PWAInstallButton />
        </div>
      </section>

      {activeDownloads.length > 0 && (
        <section aria-label="Active downloads" className="space-y-3">
          {activeDownloads.map((item) => (
            <div
              key={item.id}
              className="rounded-3xl bg-white dark:bg-[#1E1E1E] border border-zinc-200 dark:border-zinc-800 p-4"
            >
              <div className="flex items-start gap-3">
                <MediaThumbnail
                  src={item.thumbnailUrl}
                  alt={item.title}
                  platform={item.platform}
                  className="w-16 h-12 rounded-xl shrink-0"
                  iconSize="w-5 h-5"
                />

                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                        {item.title}
                      </p>
                      <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400 truncate">
                        <span>{item.qualityLabel}</span>
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        <span>{item.statusText}</span>
                      </p>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {item.status === 'completed' && (
                        <button
                          type="button"
                          onClick={() => onShareDownload(item)}
                          aria-label="Share downloaded file"
                          title="Share"
                          className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-xl text-zinc-600 dark:text-zinc-300 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/50 dark:hover:text-red-400 active:scale-95 transition-transform duration-150 ease-out cursor-pointer"
                        >
                          <Share2 className="w-4 h-4" />
                        </button>
                      )}

                      {item.status === 'downloading' ? (
                        <button
                          type="button"
                          onClick={() => onCancelDownload(item.id)}
                          className="min-h-[36px] px-3 rounded-xl text-xs font-semibold text-zinc-600 dark:text-zinc-300 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/50 dark:hover:text-red-400 active:scale-95 transition-transform duration-150 ease-out cursor-pointer"
                        >
                          Cancel
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onDismissDownload(item.id)}
                          aria-label="Dismiss"
                          className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-xl text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="mt-2.5">
                    <div className="h-1.5 w-full rounded-full bg-red-100 dark:bg-red-950/60 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          item.status === 'error'
                            ? 'bg-zinc-400'
                            : item.status === 'completed'
                              ? 'bg-emerald-600 dark:bg-emerald-500'
                              : 'bg-red-600'
                        }`}
                        style={{
                          width:
                            item.progress !== null
                              ? `${item.progress}%`
                              : item.status === 'completed'
                                ? '100%'
                                : '45%',
                        }}
                      />
                    </div>

                    <div className="mt-1.5 flex items-center justify-between text-xs font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                      <span className="inline-flex items-center gap-1">
                        {item.status === 'completed' && (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        )}
                        {item.progress !== null ? `${item.progress}%` : 'Streaming'}
                      </span>
                      <span>
                        {item.totalMB !== null
                          ? `${item.downloadedMB} / ${item.totalMB} MB`
                          : item.downloadedMB > 0
                            ? `${item.downloadedMB} MB`
                            : ''}
                      </span>
                    </div>

                    {item.status === 'completed' && (item.directMp4Url || item.directStreamUrl) && (
                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            openInExternalPlayer((item.directMp4Url || item.directStreamUrl)!)
                          }
                          className="min-h-[40px] px-3.5 rounded-xl bg-red-600 hover:bg-red-700 active:scale-[0.98] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-transform duration-150 ease-out cursor-pointer"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>Open with Photos / Player</span>
                        </button>

                        <a
                          href={item.downloadHref || item.directMp4Url || item.directStreamUrl}
                          download={item.filename || 'redseal-media.mp4'}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[40px] px-3.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#121212] hover:bg-zinc-100 dark:hover:bg-zinc-800 active:scale-[0.98] text-zinc-700 dark:text-zinc-200 text-xs font-semibold inline-flex items-center gap-1.5 transition-transform duration-150 ease-out"
                        >
                          <ArrowDownToLine className="w-3.5 h-3.5" />
                          <span>Save File</span>
                        </a>
                      </div>
                    )}

                    {item.status === 'completed' &&
                      !item.directMp4Url &&
                      !item.directStreamUrl &&
                      item.bridgeUrl && (
                        <div className="mt-3 flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openInExternalPlayer(item.bridgeUrl!)}
                            className="min-h-[40px] px-3.5 rounded-xl bg-red-600 hover:bg-red-700 active:scale-[0.98] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-transform duration-150 ease-out cursor-pointer"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            <span>Open Download Bridge</span>
                          </button>
                        </div>
                      )}

                    {item.errorMessage && (
                      <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                        {item.errorMessage}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </section>
      )}
    </div>
  );
};
