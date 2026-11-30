import React, { useEffect, useRef, useState } from 'react';
import { Check, Download, FolderOpen, Image as ImageIcon, Play, Trash2, X } from 'lucide-react';
import { WhatsAppStatusItem } from '../types/media';

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const WhatsAppStatusCard: React.FC = () => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [items, setItems] = useState<WhatsAppStatusItem[]>([]);
  const [previewItem, setPreviewItem] = useState<WhatsAppStatusItem | null>(null);
  const itemsRef = useRef<WhatsAppStatusItem[]>([]);

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  useEffect(() => {
    return () => {
      itemsRef.current.forEach((item) => URL.revokeObjectURL(item.previewUrl));
    };
  }, []);

  const handleFilesSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    const nextItems: WhatsAppStatusItem[] = files
      .filter((file) => file.type.startsWith('image/') || file.type.startsWith('video/'))
      .map((file, idx) => ({
        id: `${file.name}-${file.lastModified}-${idx}`,
        name: file.name,
        kind: file.type.startsWith('video/') ? 'video' : 'image',
        previewUrl: URL.createObjectURL(file),
        size: file.size,
        lastModified: file.lastModified,
        file,
        saved: false,
      }));

    setItems((prev) => {
      const existingKeys = new Set(prev.map((p) => `${p.name}-${p.size}`));
      const unique = nextItems.filter((n) => !existingKeys.has(`${n.name}-${n.size}`));
      return [...unique, ...prev];
    });

    e.target.value = '';
  };

  const handleSaveItem = (item: WhatsAppStatusItem) => {
    const anchor = document.createElement('a');
    anchor.href = item.previewUrl;
    anchor.download = item.name || `whatsapp-status-${Date.now()}`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);

    setItems((prev) =>
      prev.map((entry) => (entry.id === item.id ? { ...entry, saved: true } : entry))
    );
  };

  const handleClear = () => {
    items.forEach((item) => URL.revokeObjectURL(item.previewUrl));
    setItems([]);
    setPreviewItem(null);
  };

  return (
    <section
      aria-labelledby="whatsapp-status-heading"
      className="rounded-3xl bg-white dark:bg-[#1E1E1E] border border-zinc-200 dark:border-zinc-800 p-4 sm:p-6"
    >
      <div className="flex flex-col gap-3">
        <div className="min-w-0">
          <h2
            id="whatsapp-status-heading"
            className="font-display text-lg font-bold text-zinc-900 dark:text-zinc-50"
          >
            WhatsApp Status
          </h2>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400 font-mono break-all">
            Android/media/com.whatsapp/WhatsApp/Media/.Statuses
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[44px] px-4 rounded-2xl bg-red-600 hover:bg-red-700 active:scale-[0.98] text-white text-xs sm:text-sm font-semibold flex items-center gap-2 transition-transform duration-150 ease-out cursor-pointer"
          >
            <FolderOpen className="w-4 h-4 shrink-0" />
            <span>Select WhatsApp Status Folder / Files</span>
          </button>
          {items.length > 0 && (
            <button
              type="button"
              onClick={handleClear}
              aria-label="Clear selected statuses"
              className="min-h-[44px] px-3.5 rounded-2xl border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 active:scale-[0.98] text-xs font-semibold text-zinc-600 dark:text-zinc-300 flex items-center gap-1.5 transition-transform duration-150 ease-out cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
              <span>Clear</span>
            </button>
          )}
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="image/*,video/*"
            onChange={handleFilesSelected}
            className="hidden"
          />
        </div>
      </div>

      {items.length === 0 ? (
        <div className="mt-4 rounded-2xl border border-dashed border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-[#121212] px-4 py-7 text-center">
          <div className="w-10 h-10 rounded-2xl bg-red-50 dark:bg-red-950/50 text-red-600 dark:text-red-400 flex items-center justify-center mx-auto mb-2.5">
            <ImageIcon className="w-5 h-5" />
          </div>
          <p className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
            No status files selected
          </p>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
            Pick photos or videos from your WhatsApp <span className="font-mono">.Statuses</span> folder to preview and save offline.
          </p>
        </div>
      ) : (
        <div className="mt-4 grid grid-cols-2 sm:grid-cols-3 gap-3">
          {items.map((item) => (
            <div
              key={item.id}
              className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#121212] overflow-hidden flex flex-col"
            >
              <button
                type="button"
                onClick={() => setPreviewItem(item)}
                className="relative aspect-[4/5] w-full bg-zinc-200 dark:bg-zinc-900 overflow-hidden cursor-pointer"
              >
                {item.kind === 'video' ? (
                  <>
                    <video
                      src={item.previewUrl}
                      muted
                      playsInline
                      preload="metadata"
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-0 bg-black/25 flex items-center justify-center">
                      <span className="w-10 h-10 rounded-full bg-black/70 text-white flex items-center justify-center">
                        <Play className="w-4 h-4 ml-0.5" fill="currentColor" />
                      </span>
                    </div>
                  </>
                ) : (
                  <img
                    src={item.previewUrl}
                    alt={item.name}
                    className="w-full h-full object-cover"
                  />
                )}
              </button>

              <div className="p-2.5 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-zinc-800 dark:text-zinc-200 truncate">
                    {item.kind === 'video' ? 'Video' : 'Photo'}
                  </p>
                  <p className="text-[11px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                    {formatBytes(item.size)}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => handleSaveItem(item)}
                  aria-label={`Save ${item.name}`}
                  className={`min-h-[36px] px-3 rounded-xl text-xs font-semibold flex items-center gap-1 active:scale-95 transition-transform duration-150 ease-out cursor-pointer shrink-0 ${
                    item.saved
                      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                      : 'bg-red-600 hover:bg-red-700 text-white'
                  }`}
                >
                  {item.saved ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>Saved</span>
                    </>
                  ) : (
                    <>
                      <Download className="w-3.5 h-3.5" />
                      <span>Save</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Preview Modal */}
      {previewItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Status preview"
        >
          <div className="relative w-full max-w-lg rounded-3xl bg-[#121212] border border-zinc-800 overflow-hidden shadow-2xl">
            <div className="flex items-center justify-between px-4 py-3 border-b border-zinc-800 text-zinc-100">
              <p className="text-xs font-medium truncate pr-4">{previewItem.name}</p>
              <button
                type="button"
                onClick={() => setPreviewItem(null)}
                aria-label="Close preview"
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full hover:bg-zinc-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="max-h-[65vh] flex items-center justify-center bg-black">
              {previewItem.kind === 'video' ? (
                <video
                  src={previewItem.previewUrl}
                  controls
                  autoPlay
                  playsInline
                  className="max-h-[65vh] w-full object-contain"
                />
              ) : (
                <img
                  src={previewItem.previewUrl}
                  alt={previewItem.name}
                  className="max-h-[65vh] w-full object-contain"
                />
              )}
            </div>

            <div className="p-4 flex items-center justify-between gap-3 bg-[#121212] border-t border-zinc-800">
              <span className="text-xs font-mono tabular-nums text-zinc-400">
                {formatBytes(previewItem.size)}
              </span>
              <button
                type="button"
                onClick={() => handleSaveItem(previewItem)}
                className="min-h-[44px] px-5 rounded-2xl bg-red-600 hover:bg-red-700 active:scale-[0.98] text-white text-sm font-semibold flex items-center gap-2 transition-transform duration-150 ease-out cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>{previewItem.saved ? 'Save Again' : 'Save to Device'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
