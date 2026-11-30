import { useCallback, useEffect, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { BottomNav } from './components/BottomNav';
import { DownloadScreen } from './components/DownloadScreen';
import { HistorySection } from './components/HistorySection';
import { QualityBottomSheet } from './components/QualityBottomSheet';
import { SplashScreen } from './components/SplashScreen';
import { TopBar } from './components/TopBar';
import { WhatsAppStatusCard } from './components/WhatsAppStatusCard';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import {
  OfflineFetchError,
  addHistoryEntry,
  clearHistoryEntries,
  downloadPinterestStream,
  extractFirstValidUrl,
  extractShareParams,
  fetchMediaMetadata,
  loadHistory,
  loadTheme,
  removeHistoryEntries,
  removeHistoryEntry,
  saveTheme,
  smartShareMedia,
  toggleFavoriteEntry,
} from './services/downloaderService';
import {
  ActiveDownload,
  HistoryEntry,
  MediaMetadata,
  PinterestStreamVariant,
} from './types/media';

export default function App() {
  const isOnline = useOnlineStatus();

  const [showSplash, setShowSplash] = useState(true);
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

  const [activeDownloads, setActiveDownloads] = useState<ActiveDownload[]>([]);
  const abortControllersRef = useRef<Map<string, AbortController>>(new Map());
  const shareHandledRef = useRef(false);
  const toastTimerRef = useRef<number | null>(null);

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

      if (!targetInput) {
        setErrorMessage('Paste or type a Pinterest, YouTube, or Instagram URL first.');
        return;
      }

      if (!navigator.onLine) {
        setOfflineWarning('You are offline — connect to fetch online links');
        return;
      }

      setOfflineWarning(null);
      setIsFetchingMetadata(true);

      try {
        const meta = await fetchMediaMetadata(targetInput);
        setSheetMetadata(meta);
        setIsSheetOpen(true);
      } catch (err) {
        if (err instanceof OfflineFetchError) {
          setOfflineWarning(err.message);
        } else {
          setErrorMessage(
            err instanceof Error ? err.message : 'Unable to read this media link.'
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

  const handleDownloadPinterest = async (
    metadata: MediaMetadata,
    variant: PinterestStreamVariant
  ) => {
    setIsSheetOpen(false);

    const downloadId = `pin-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const controller = new AbortController();
    abortControllersRef.current.set(downloadId, controller);

    setActiveDownloads((prev) => [
      {
        id: downloadId,
        title: metadata.title,
        thumbnailUrl: metadata.thumbnailUrl,
        platform: metadata.platform,
        qualityLabel: variant.resolutionLabel,
        sourceUrl: metadata.url,
        directStreamUrl: variant.url,
        progress: 0,
        downloadedMB: 0,
        totalMB: null,
        status: 'downloading',
        statusText: 'Starting download...',
      },
      ...prev,
    ]);

    try {
      await downloadPinterestStream({
        downloadId,
        streamUrl: variant.url,
        title: metadata.title,
        signal: controller.signal,
        onProgress: (update) => {
          setActiveDownloads((prev) =>
            prev.map((item) =>
              item.id === downloadId
                ? {
                    ...item,
                    progress: update.progress,
                    downloadedMB: update.downloadedMB,
                    totalMB: update.totalMB,
                    statusText: update.statusText,
                    status: update.progress === 100 ? 'completed' : 'downloading',
                  }
                : item
            )
          );
        },
      });

      const entry: HistoryEntry = {
        id: downloadId,
        title: metadata.title,
        author: metadata.author,
        thumbnailUrl: metadata.thumbnailUrl,
        platform: metadata.platform,
        qualityLabel: variant.resolutionLabel,
        dateISO: new Date().toISOString(),
        sourceUrl: metadata.url,
        directStreamUrl: variant.url,
        isFavorite: false,
      };
      setHistory(addHistoryEntry(entry));
    } catch (err) {
      if ((err as Error).name === 'AbortError') {
        setActiveDownloads((prev) => prev.filter((item) => item.id !== downloadId));
      } else {
        setActiveDownloads((prev) =>
          prev.map((item) =>
            item.id === downloadId
              ? {
                  ...item,
                  status: 'error',
                  statusText: 'Download failed',
                  errorMessage:
                    err instanceof Error ? err.message : 'Unable to download MP4 stream.',
                }
              : item
          )
        );
      }
    } finally {
      abortControllersRef.current.delete(downloadId);
    }
  };

  const handleSaveLinkToHistory = (metadata: MediaMetadata, qualityLabel: string) => {
    const entry: HistoryEntry = {
      id: `link-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: metadata.title,
      author: metadata.author,
      thumbnailUrl: metadata.thumbnailUrl,
      platform: metadata.platform,
      qualityLabel,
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
    const controller = abortControllersRef.current.get(id);
    if (controller) {
      controller.abort();
    }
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
      {showSplash && <SplashScreen onComplete={() => setShowSplash(false)} />}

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
                  url: item.directStreamUrl || item.sourceUrl,
                })
              }
            />
          ) : (
            <>
              <HistorySection
                entries={history}
                onRedownload={handleRedownloadFromHistory}
                onToggleFavorite={(id) => setHistory(toggleFavoriteEntry(id))}
                onShareEntry={(entry) =>
                  void handleSmartShare({
                    id: entry.id,
                    title: entry.title,
                    url: entry.directStreamUrl || entry.sourceUrl,
                  })
                }
                onRemoveEntry={(id) => setHistory(removeHistoryEntry(id))}
                onBatchDelete={(ids) => setHistory(removeHistoryEntries(ids))}
                onClearAll={() => setHistory(clearHistoryEntries())}
              />
              <WhatsAppStatusCard />
            </>
          )}
        </div>

        <footer className="pt-8 pb-2 text-center">
          <p className="text-[10px] text-zinc-400 dark:text-zinc-500 tracking-wide">
            designed and developed by Anurag jadoun
          </p>
        </footer>
      </main>

      {/* Subtle Share Fallback Toast */}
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
        onClose={() => setIsSheetOpen(false)}
        onDownloadPinterest={(meta, variant) => void handleDownloadPinterest(meta, variant)}
        onSaveLinkToHistory={handleSaveLinkToHistory}
      />
    </div>
  );
}
