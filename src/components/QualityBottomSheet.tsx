import React, { useEffect, useState } from 'react';
import { Check, Download, Film, Music, SlidersHorizontal, X } from 'lucide-react';
import { selectBestStreamFormat } from '../services/downloaderService';
import { DownloadRequest, MediaMetadata } from '../types/media';
import { MediaThumbnail } from './MediaThumbnail';

interface QualityBottomSheetProps {
  isOpen: boolean;
  metadata: MediaMetadata | null;
  onClose: () => void;
  onStartDownload: (metadata: MediaMetadata, request: DownloadRequest) => void;
}

type SheetTab = 'video' | 'audio' | 'custom';

interface VideoPresetOption {
  id: string;
  label: string;
  targetResolution: string;
  sublabel: string;
}

const VIDEO_PRESETS: VideoPresetOption[] = [
  { id: '360p', label: '360p (MP4)', targetResolution: '360p', sublabel: 'Compact · MP4' },
  { id: '480p', label: '480p (MP4)', targetResolution: '480p', sublabel: 'Standard · MP4' },
  { id: '720p', label: '720p HD (MP4)', targetResolution: '720p', sublabel: 'High Definition · MP4' },
  { id: '1080p', label: '1080p Full HD (MP4)', targetResolution: '1080p', sublabel: 'Full HD · MP4' },
  { id: 'best', label: 'Best Available', targetResolution: 'best', sublabel: 'Highest resolved stream' },
];

const AUDIO_PRESETS: Array<{
  id: string;
  label: string;
  container: 'M4A' | 'MP3';
  sublabel: string;
}> = [
  { id: 'm4a', label: 'M4A (High Quality Audio)', container: 'M4A', sublabel: 'AAC / Original audio track' },
  { id: 'mp3', label: 'MP3 (Audio)', container: 'MP3', sublabel: 'Standard portable audio' },
];

const CUSTOM_CONTAINERS: Array<'MP4' | 'WEBM' | 'M4A' | 'MP3'> = ['MP4', 'WEBM', 'M4A', 'MP3'];
const CUSTOM_RESOLUTIONS = ['144p', '240p', '360p', '480p', '720p', '1080p', '1440p', '2160p 4K'];
const CUSTOM_FPS: Array<'30fps' | '60fps'> = ['30fps', '60fps'];

export const QualityBottomSheet: React.FC<QualityBottomSheetProps> = ({
  isOpen,
  metadata,
  onClose,
  onStartDownload,
}) => {
  const [activeTab, setActiveTab] = useState<SheetTab>('video');
  const [selectedVideoId, setSelectedVideoId] = useState<string>('720p');
  const [selectedAudioId, setSelectedAudioId] = useState<string>('m4a');

  const [customContainer, setCustomContainer] = useState<'MP4' | 'WEBM' | 'M4A' | 'MP3'>('MP4');
  const [customResolution, setCustomResolution] = useState<string>('1080p');
  const [customFps, setCustomFps] = useState<'30fps' | '60fps'>('30fps');

  useEffect(() => {
    if (isOpen && metadata) {
      setActiveTab('video');
      setSelectedVideoId('720p');
      setSelectedAudioId('m4a');
      setCustomContainer('MP4');
      setCustomResolution('1080p');
      setCustomFps('30fps');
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

  const handleConfirm = () => {
    if (activeTab === 'video') {
      const preset = VIDEO_PRESETS.find((v) => v.id === selectedVideoId) || VIDEO_PRESETS[2];
      const chosenStream = selectBestStreamFormat(metadata.formats, {
        kind: 'video',
        targetResolution: preset.targetResolution,
        preferredContainer: 'MP4',
      });
      if (!chosenStream) return;

      const resolvedLabel =
        preset.id === 'best'
          ? `${chosenStream.resolution} · ${chosenStream.container}`
          : preset.label;

      onStartDownload(metadata, {
        qualityLabel: resolvedLabel,
        container: chosenStream.container,
        streamUrl: chosenStream.url,
        resolvedVia: metadata.resolvedVia,
      });
      return;
    }

    if (activeTab === 'audio') {
      const preset = AUDIO_PRESETS.find((a) => a.id === selectedAudioId) || AUDIO_PRESETS[0];
      const chosenStream = selectBestStreamFormat(metadata.formats, {
        kind: 'audio',
        preferredContainer: preset.container,
      });
      if (!chosenStream) return;

      onStartDownload(metadata, {
        qualityLabel: preset.label,
        container: preset.container,
        streamUrl: chosenStream.url,
        resolvedVia: metadata.resolvedVia,
      });
      return;
    }

    const isAudioContainer = customContainer === 'M4A' || customContainer === 'MP3';
    const chosenStream = selectBestStreamFormat(metadata.formats, {
      kind: isAudioContainer ? 'audio' : 'video',
      targetResolution: customResolution,
      preferredContainer: customContainer,
      preferredFps: customFps,
    });
    if (!chosenStream) return;

    const qualityLabel = isAudioContainer
      ? `${customContainer} Audio`
      : `${customResolution} · ${customContainer} · ${customFps}`;

    onStartDownload(metadata, {
      qualityLabel,
      container: customContainer,
      streamUrl: chosenStream.url,
      resolvedVia: metadata.resolvedVia,
    });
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
      <div onClick={onClose} className="fixed inset-0 bg-black/55" />

      <div
        className={`relative z-10 w-full md:max-w-lg bg-white dark:bg-[#121212] rounded-t-3xl md:rounded-3xl border-t md:border border-zinc-200 dark:border-zinc-800 shadow-2xl flex flex-col max-h-[88vh] overflow-hidden transition-transform duration-150 ease-out ${
          isOpen ? 'translate-y-0' : 'translate-y-full md:translate-y-6'
        }`}
      >
        {/* Mobile Drag Handle */}
        <div className="pt-3 pb-1 flex justify-center md:hidden">
          <div className="w-10 h-1.5 rounded-full bg-zinc-300 dark:bg-zinc-700" />
        </div>

        {/* Header + Real Metadata */}
        <div className="px-5 pt-3 md:pt-5 pb-4 border-b border-zinc-200 dark:border-zinc-800">
          <div className="flex items-center justify-between gap-3 mb-3">
            <h2
              id="quality-sheet-title"
              className="font-display text-lg font-bold text-zinc-900 dark:text-zinc-50"
            >
              Select Quality
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close quality sheet"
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
                {metadata.durationLabel && (
                  <>
                    <span className="mx-1.5" aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{metadata.durationLabel}</span>
                  </>
                )}
                <span className="mx-1.5" aria-hidden="true">·</span>
                <span>{metadata.mediaKindLabel}</span>
              </p>
            </div>
          </div>

          {/* 3-Tab Switcher */}
          <div className="mt-4 grid grid-cols-3 gap-1 p-1 rounded-2xl bg-zinc-100 dark:bg-[#1E1E1E]">
            <button
              type="button"
              onClick={() => setActiveTab('video')}
              className={`min-h-[42px] px-2 rounded-xl text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 active:scale-95 transition-transform duration-150 ease-out cursor-pointer whitespace-nowrap ${
                activeTab === 'video'
                  ? 'bg-white dark:bg-[#121212] text-red-600 dark:text-red-400'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
              }`}
            >
              <Film className="w-4 h-4 shrink-0" />
              <span>Video</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('audio')}
              className={`min-h-[42px] px-2 rounded-xl text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 active:scale-95 transition-transform duration-150 ease-out cursor-pointer whitespace-nowrap ${
                activeTab === 'audio'
                  ? 'bg-white dark:bg-[#121212] text-red-600 dark:text-red-400'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
              }`}
            >
              <Music className="w-4 h-4 shrink-0" />
              <span>Audio</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('custom')}
              className={`min-h-[42px] px-2 rounded-xl text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 active:scale-95 transition-transform duration-150 ease-out cursor-pointer whitespace-nowrap ${
                activeTab === 'custom'
                  ? 'bg-white dark:bg-[#121212] text-red-600 dark:text-red-400'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
              }`}
            >
              <SlidersHorizontal className="w-4 h-4 shrink-0" />
              <span>Custom</span>
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-2.5">
          {activeTab === 'video' && (
            <div className="space-y-2">
              {VIDEO_PRESETS.map((preset) => {
                const isSelected = selectedVideoId === preset.id;
                const matched = selectBestStreamFormat(metadata.formats, {
                  kind: 'video',
                  targetResolution: preset.targetResolution,
                  preferredContainer: 'MP4',
                });
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setSelectedVideoId(preset.id)}
                    className={`min-h-[56px] w-full text-left p-3.5 rounded-2xl border flex items-center justify-between gap-3 active:scale-[0.99] transition-transform duration-150 ease-out cursor-pointer ${
                      isSelected
                        ? 'bg-red-50 border-red-500 text-red-950 dark:bg-red-950/40 dark:border-red-500 dark:text-red-50'
                        : 'bg-zinc-50 dark:bg-[#1E1E1E] border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold">{preset.label}</p>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                        {preset.sublabel}
                        {matched?.bitrateLabel ? ` · ${matched.bitrateLabel}` : ''}
                      </p>
                    </div>

                    <span
                      className={`w-5 h-5 rounded-full flex items-center justify-center border shrink-0 ${
                        isSelected
                          ? 'bg-red-600 border-red-600 text-white'
                          : 'border-zinc-300 dark:border-zinc-600'
                      }`}
                    >
                      {isSelected && <Check className="w-3.5 h-3.5" />}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {activeTab === 'audio' && (
            <div className="space-y-2">
              {AUDIO_PRESETS.map((preset) => {
                const isSelected = selectedAudioId === preset.id;
                const matched = selectBestStreamFormat(metadata.formats, {
                  kind: 'audio',
                  preferredContainer: preset.container,
                });
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setSelectedAudioId(preset.id)}
                    className={`min-h-[58px] w-full text-left p-3.5 rounded-2xl border flex items-center justify-between gap-3 active:scale-[0.99] transition-transform duration-150 ease-out cursor-pointer ${
                      isSelected
                        ? 'bg-red-50 border-red-500 text-red-950 dark:bg-red-950/40 dark:border-red-500 dark:text-red-50'
                        : 'bg-zinc-50 dark:bg-[#1E1E1E] border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold">{preset.label}</p>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400">
                        {preset.sublabel}
                        {matched?.bitrateLabel ? ` · ${matched.bitrateLabel}` : ''}
                      </p>
                    </div>

                    <span
                      className={`w-5 h-5 rounded-full flex items-center justify-center border shrink-0 ${
                        isSelected
                          ? 'bg-red-600 border-red-600 text-white'
                          : 'border-zinc-300 dark:border-zinc-600'
                      }`}
                    >
                      {isSelected && <Check className="w-3.5 h-3.5" />}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {activeTab === 'custom' && (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-zinc-600 dark:text-zinc-400 mb-2">
                  Container
                </label>
                <div className="grid grid-cols-4 gap-2">
                  {CUSTOM_CONTAINERS.map((fmt) => (
                    <button
                      key={fmt}
                      type="button"
                      onClick={() => setCustomContainer(fmt)}
                      className={`min-h-[42px] rounded-xl border text-xs font-semibold active:scale-95 transition-transform duration-150 ease-out cursor-pointer ${
                        customContainer === fmt
                          ? 'bg-red-600 border-red-600 text-white'
                          : 'bg-zinc-50 dark:bg-[#1E1E1E] border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300'
                      }`}
                    >
                      {fmt}
                    </button>
                  ))}
                </div>
              </div>

              {customContainer !== 'M4A' && customContainer !== 'MP3' && (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-zinc-600 dark:text-zinc-400 mb-2">
                      Resolution
                    </label>
                    <div className="grid grid-cols-4 gap-2">
                      {CUSTOM_RESOLUTIONS.map((res) => (
                        <button
                          key={res}
                          type="button"
                          onClick={() => setCustomResolution(res)}
                          className={`min-h-[42px] px-1.5 rounded-xl border text-xs font-semibold active:scale-95 transition-transform duration-150 ease-out cursor-pointer truncate ${
                            customResolution === res
                              ? 'bg-red-50 border-red-500 text-red-700 dark:bg-red-950/50 dark:border-red-500 dark:text-red-300'
                              : 'bg-zinc-50 dark:bg-[#1E1E1E] border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300'
                          }`}
                        >
                          {res}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-zinc-600 dark:text-zinc-400 mb-2">
                      FPS Preference
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      {CUSTOM_FPS.map((fpsOpt) => (
                        <button
                          key={fpsOpt}
                          type="button"
                          onClick={() => setCustomFps(fpsOpt)}
                          className={`min-h-[42px] rounded-xl border text-xs font-semibold active:scale-95 transition-transform duration-150 ease-out cursor-pointer ${
                            customFps === fpsOpt
                              ? 'bg-red-50 border-red-500 text-red-700 dark:bg-red-950/50 dark:border-red-500 dark:text-red-300'
                              : 'bg-zinc-50 dark:bg-[#1E1E1E] border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300'
                          }`}
                        >
                          {fpsOpt}
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}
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

          <button
            type="button"
            onClick={handleConfirm}
            className="flex-1 min-h-[48px] px-5 rounded-2xl bg-red-600 hover:bg-red-700 active:scale-[0.98] text-white text-sm font-semibold flex items-center justify-center gap-2 transition-transform duration-150 ease-out cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Download</span>
          </button>
        </div>
      </div>
    </div>
  );
};
