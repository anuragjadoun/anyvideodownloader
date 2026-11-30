import { useCallback, useEffect, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { BottomNav } from './components/BottomNav';
import { DownloadScreen } from './components/DownloadScreen';
import { HistorySection } from './components/HistorySection';
import { QualityBottomSheet } from './components/QualityBottomSheet';
import { SplashScreen } from './components/SplashScreen';
import { TopBar } from './components/TopBar';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import {
  OfflineFetchError,
  addHistoryEntry,
  buildCleanMediaFilename,
  buildStreamProxyUrl,
  clearHistoryEntries,
  extractFirstValidUrl,
  extractShareParams,
  fetchInstantMetadata,
  loadHistory,
  loadTheme,
  openInExternalPlayer,
  removeHistoryEntries,
  removeHistoryEntry,
  resolveStreamForQuality,
  saveTheme,
  smartShareMedia,
  toggleFavoriteEntry,
  triggerDirectMediaDownload,
} from './services/downloaderService';
import {
  ActiveDownload,
  HistoryEntry,
  MediaMetadata,
  QualitySelection,
} from './types/media';

let hasPlayedStartupSplash = false;

export default function App() {
  const isOnline = useOnlineStatus();

  const [showSplash, setShowSplash] = useState(() => !hasPlayedStartupSplash);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => loadTheme());
  const [history, setHistory] = useState<HistoryEntry[]>(() => loadHistory());
  const [activeTab, setActiveTab] = useState<'download' | 'history'>('download');

  const [urlInput, setUrlInput] = useState('');
  const [isFetchingMetadata, setIsFetchingMetadata] = useState(false);
  const [offlineWarning, setOfflineWarning] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [clipboardHint, setClipboardHint] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const [sheetMetadata, setSheetMetadata] = useState<MediaMetadata | null>(null);
  const [isSheetOpen, setIsSheetOpen] = useState(false);
  const [isResolvingStream, setIsResolvingStream] = useState(false);
  const [sheetError, setSheetError] = useState<string | null>(null);
  const [mirrorAttempt, setMirrorAttempt] = useState(0);

  const [activeDownloads, setActiveDownloads] = useState<ActiveDownload[]>([]);
  const shareHandledRef = useRef(false);
  const toastTimerRef = useRef<number | null>(null);

  const handleSplashStart = useCallback(() => {
    hasPlayedStartupSplash = true;
  }, []);

  const handleSplashComplete = useCallback(() => {
    hasPlayedStartupSplash = true;
    setShowSplash(false);
  }, []);

  const showToast = useCallback((message: string) => {
    setToastMessage(message);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
    }, 2200);
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) {
      themeMeta.setAttribute('content', theme === 'dark' ? '#121212' : '#DC2626');
    }
  }, [theme]);

  useEffect(() => {
    if (isOnline) {
      setOfflineWarning(null);
    }
  }, [isOnline]);

  const handleFetchAndOpenSheet = useCallback(
    async (overrideUrl?: string) => {
      const targetInput = (overrideUrl ?? urlInput).trim();
      setErrorMessage(null);
      setClipboardHint(null);
      setSheetError(null);
      setMirrorAttempt(0);

      if (!targetInput) {
        setErrorMessage('Paste or type a YouTube, Instagram, Pinterest, X, or Snapchat URL first.');
        return;
      }

      if (!navigator.onLine) {
        setOfflineWarning('You are offline — connect to fetch online links');
        return;
      }

      setOfflineWarning(null);
      setIsFetchingMetadata(true);

      try {
        const meta = await fetchInstantMetadata(targetInput);
        setSheetMetadata(meta);
        setIsSheetOpen(true);
      } catch (err) {
        if (err instanceof OfflineFetchError) {
          setOfflineWarning(err.message);
        } else {
          setErrorMessage(
            err instanceof Error
              ? err.message
              : 'Please enter a valid YouTube, Instagram, Pinterest, X, or Snapchat link.'
          );
        }
      } finally {
        setIsFetchingMetadata(false);
      }
    },
    [urlInput]
  );

  // Handle PWA share_target (?url=... or ?text=...) on initial load
  useEffect(() => {
    if (shareHandledRef.current) return;
    shareHandledRef.current = true;

    const { url } = extractShareParams(window.location.search);
    if (url) {
      setUrlInput(url);
      setActiveTab('download');
      window.history.replaceState({}, '', window.location.pathname);
      void handleFetchAndOpenSheet(url);
    }
  }, [handleFetchAndOpenSheet]);

  const handleToggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    saveTheme(next);
  };

  const handlePaste = async () => {
    setErrorMessage(null);
    setOfflineWarning(null);
    setClipboardHint(null);

    try {
      const text = await navigator.clipboard.readText();
      const extracted = extractFirstValidUrl(text);
      const valueToUse = extracted || text.trim();
      if (!valueToUse) {
        setClipboardHint('Clipboard is empty.');
        return;
      }
      setUrlInput(valueToUse);
    } catch {
      setClipboardHint('Clipboard access was blocked by the browser — paste directly into the field.');
    }
  };

  const handleClearInput = () => {
    setUrlInput('');
    setErrorMessage(null);
    setOfflineWarning(null);
    setClipboardHint(null);
  };

  const handleConfirmQuality = async (metadata: MediaMetadata, selection: QualitySelection) => {
    setSheetError(null);
    setIsResolvingStream(true);

    const resolved = await resolveStreamForQuality({
      metadata,
      selection,
      attempt: mirrorAttempt,
    });

    setMirrorAttempt((prev) => prev + 1);
    setIsResolvingStream(false);
    setIsSheetOpen(false);

    const finalTitle = resolved.title || metadata.title;
    const finalThumb = resolved.thumbnailUrl || metadata.thumbnailUrl;
    const cleanFilename = buildCleanMediaFilename(finalTitle, resolved.container);
    const downloadId = `dl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

    if (resolved.kind === 'direct') {
      const directMp4Url = resolved.streamUrl;
      const downloadHref = resolved.resolvedViaApi
        ? buildStreamProxyUrl(directMp4Url, cleanFilename)
        : directMp4Url;

      triggerDirectMediaDownload(downloadHref, cleanFilename);

      setActiveDownloads((prev) => [
        {
          id: downloadId,
          title: finalTitle,
          thumbnailUrl: finalThumb,
          platform: metadata.platform,
          qualityLabel: selection.qualityLabel,
          sourceUrl: metadata.url,
          directStreamUrl: directMp4Url,
          directMp4Url,
          downloadHref,
          filename: cleanFilename,
          progress: 100,
          downloadedMB: 0,
          totalMB: null,
          status: 'completed',
          statusText: `Ready (${resolved.container})`,
        },
        ...prev,
      ]);

      const entry: HistoryEntry = {
        id: downloadId,
        title: finalTitle,
        author: metadata.author,
        thumbnailUrl: finalThumb,
        platform: metadata.platform,
        qualityLabel: selection.qualityLabel,
        dateISO: new Date().toISOString(),
        sourceUrl: metadata.url,
        directStreamUrl: directMp4Url,
        directMp4Url,
        isFavorite: false,
      };
      setHistory(addHistoryEntry(entry));
      return;
    }

    // Seamless direct download bridge fallback (zero dead-end errors)
    openInExternalPlayer(resolved.streamUrl);

    setActiveDownloads((prev) => [
      {
        id: downloadId,
        title: finalTitle,
        thumbnailUrl: finalThumb,
        platform: metadata.platform,
        qualityLabel: selection.qualityLabel,
        sourceUrl: metadata.url,
        bridgeUrl: resolved.streamUrl,
        filename: cleanFilename,
        progress: 100,
        downloadedMB: 0,
        totalMB: null,
        status: 'completed',
        statusText: 'Opened download bridge',
      },
      ...prev,
    ]);

    const entry: HistoryEntry = {
      id: downloadId,
      title: finalTitle,
      author: metadata.author,
      thumbnailUrl: finalThumb,
      platform: metadata.platform,
      qualityLabel: selection.qualityLabel,
      dateISO: new Date().toISOString(),
      sourceUrl: metadata.url,
      isFavorite: false,
    };
    setHistory(addHistoryEntry(entry));
  };

  const handleSmartShare = async (params: { id: string; title: string; url: string }) => {
    const result = await smartShareMedia(params);
    if (result === 'copied') {
      showToast('Link copied to share');
    }
  };

  const handleCancelDownload = (id: string) => {
    setActiveDownloads((prev) => prev.filter((item) => item.id !== id));
  };

  const handleDismissDownload = (id: string) => {
    setActiveDownloads((prev) => prev.filter((item) => item.id !== id));
  };

  const handleRedownloadFromHistory = (sourceUrl: string) => {
    setUrlInput(sourceUrl);
    setActiveTab('download');
    void handleFetchAndOpenSheet(sourceUrl);
  };

  return (
    <div className="min-h-screen flex flex-col bg-zinc-50 dark:bg-[#121212] text-zinc-900 dark:text-zinc-100">
      {showSplash && (
        <SplashScreen
          onStart={handleSplashStart}
          onComplete={handleSplashComplete}
        />
      )}

      <TopBar
        theme={theme}
        onToggleTheme={handleToggleTheme}
        activeTab={activeTab}
        onTabChange={setActiveTab}
        historyCount={history.length}
      />

      <main className="flex-1 w-full max-w-2xl mx-auto px-4 pt-4 sm:pt-8 pb-24 md:pb-10 flex flex-col justify-between">
        <div className="space-y-5">
          {activeTab === 'download' ? (
            <DownloadScreen
              urlInput={urlInput}
              onUrlChange={(val) => {
                setUrlInput(val);
                if (errorMessage) setErrorMessage(null);
              }}
              onPaste={handlePaste}
              onClear={handleClearInput}
              onFetchAndOpenSheet={() => void handleFetchAndOpenSheet()}
              isFetchingMetadata={isFetchingMetadata}
              offlineWarning={offlineWarning}
              errorMessage={errorMessage}
              clipboardHint={clipboardHint}
              activeDownloads={activeDownloads}
              onCancelDownload={handleCancelDownload}
              onDismissDownload={handleDismissDownload}
              onShareDownload={(item) =>
                void handleSmartShare({
                  id: item.id,
                  title: item.title,
                  url: item.directMp4Url || item.directStreamUrl || item.sourceUrl,
                })
              }
            />
          ) : (
            <HistorySection
              entries={history}
              onRedownload={handleRedownloadFromHistory}
              onToggleFavorite={(id) => setHistory(toggleFavoriteEntry(id))}
              onShareEntry={(entry) =>
                void handleSmartShare({
                  id: entry.id,
                  title: entry.title,
                  url: entry.directMp4Url || entry.directStreamUrl || entry.sourceUrl,
                })
              }
              onRemoveEntry={(id) => setHistory(removeHistoryEntry(id))}
              onBatchDelete={(ids) => setHistory(removeHistoryEntries(ids))}
              onClearAll={() => setHistory(clearHistoryEntries())}
            />
          )}
        </div>

        <footer className="pt-8 pb-2 text-center">
          <p className="text-[10px] text-zinc-400 dark:text-zinc-500 tracking-wide">
            designed and developed by Anurag jadoun
          </p>
        </footer>
      </main>

      {toastMessage && (
        <div
          role="status"
          className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-40 px-4 py-2.5 rounded-2xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold shadow-lg flex items-center gap-2 whitespace-nowrap"
        >
          <Check className="w-3.5 h-3.5 text-emerald-400 dark:text-emerald-600" />
          <span>{toastMessage}</span>
        </div>
      )}

      <BottomNav
        activeTab={activeTab}
        onTabChange={setActiveTab}
        historyCount={history.length}
      />

      <QualityBottomSheet
        isOpen={isSheetOpen}
        metadata={sheetMetadata}
        isResolvingStream={isResolvingStream}
        sheetError={sheetError}
        onClose={() => setIsSheetOpen(false)}
        onConfirmQuality={(meta, selection) => void handleConfirmQuality(meta, selection)}
      />
    </div>
  );
}
