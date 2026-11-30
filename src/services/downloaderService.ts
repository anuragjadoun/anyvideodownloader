import {
  HistoryEntry,
  MediaMetadata,
  PlatformType,
  QualitySelection,
} from '../types/media';
import {
  extractElevenCharYouTubeId,
  prefetchMediaResolution,
  resolveMediaHybrid,
} from '../utils/mediaResolver';

export { prefetchMediaResolution };

const THEME_STORAGE_KEY = 'redseal_theme_v1';
const HISTORY_STORAGE_KEY = 'redseal_history_v1';

export class OfflineFetchError extends Error {
  constructor(message = 'You are offline — connect to fetch online links') {
    super(message);
    this.name = 'OfflineFetchError';
  }
}

export function loadTheme(): 'light' | 'dark' {
  try {
    return localStorage.getItem(THEME_STORAGE_KEY) === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export function saveTheme(theme: 'light' | 'dark'): void {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Ignore storage quota errors
  }
}

export function loadHistory(): HistoryEntry[] {
  try {
    const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? (parsed as HistoryEntry[]).map((item) => ({
          ...item,
          isFavorite: Boolean(item.isFavorite),
        }))
      : [];
  } catch {
    return [];
  }
}

export function saveHistory(entries: HistoryEntry[]): void {
  try {
    localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(entries.slice(0, 100)));
  } catch {
    // Ignore storage quota errors
  }
}

export function addHistoryEntry(entry: HistoryEntry): HistoryEntry[] {
  const existing = loadHistory();
  const next = [
    { ...entry, isFavorite: Boolean(entry.isFavorite) },
    ...existing.filter((item) => item.id !== entry.id),
  ];
  saveHistory(next);
  return next;
}

export function toggleFavoriteEntry(id: string): HistoryEntry[] {
  const next = loadHistory().map((item) =>
    item.id === id ? { ...item, isFavorite: !item.isFavorite } : item
  );
  saveHistory(next);
  return next;
}

export function removeHistoryEntry(id: string): HistoryEntry[] {
  const next = loadHistory().filter((item) => item.id !== id);
  saveHistory(next);
  return next;
}

export function removeHistoryEntries(ids: string[]): HistoryEntry[] {
  const idSet = new Set(ids);
  const next = loadHistory().filter((item) => !idSet.has(item.id));
  saveHistory(next);
  return next;
}

export function clearHistoryEntries(): HistoryEntry[] {
  saveHistory([]);
  return [];
}

export async function smartShareMedia(params: {
  id: string;
  title: string;
  url: string;
}): Promise<'shared' | 'copied' | 'failed'> {
  const { title, url } = params;

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({
        title,
        url,
      });
      return 'shared';
    } catch (err) {
      if ((err as Error).name === 'AbortError') {
        return 'shared';
      }
    }
  }

  try {
    await navigator.clipboard.writeText(url);
    return 'copied';
  } catch {
    return 'failed';
  }
}

export function extractFirstValidUrl(input: string): string | null {
  if (!input) return null;
  const match = input.match(/https?:\/\/[^\s<>"')\]}]+/i);
  if (!match) return null;
  try {
    const parsed = new URL(match[0]);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function extractShareParams(search: string): { url: string | null; title: string | null } {
  if (!search) return { url: null, title: null };
  const params = new URLSearchParams(search);
  const rawUrl = params.get('url') || '';
  const rawText = params.get('text') || '';
  const rawTitle = params.get('title') || null;

  const url = extractFirstValidUrl(rawUrl) || extractFirstValidUrl(rawText) || null;
  return { url, title: rawTitle };
}

export interface PlatformDetection {
  platform: PlatformType;
  label: string;
  mediaKindLabel: string;
  mediaId?: string;
}

export function extractYouTubeVideoId(url: string): string | undefined {
  return extractElevenCharYouTubeId(url);
}

export function detectPlatform(rawInput: string): PlatformDetection {
  const url = extractFirstValidUrl(rawInput.trim());
  if (!url) {
    return { platform: 'unknown', label: 'Web Link', mediaKindLabel: 'Media' };
  }

  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');
    const path = parsed.pathname.toLowerCase();

    if (
      host === 'youtube.com' ||
      host === 'youtu.be' ||
      host === 'music.youtube.com' ||
      host.endsWith('.youtube.com')
    ) {
      const isShorts = path.includes('/shorts/');
      return {
        platform: 'youtube',
        label: 'YouTube',
        mediaKindLabel: isShorts ? 'YouTube Shorts' : 'YouTube Video',
        mediaId: extractYouTubeVideoId(url),
      };
    }

    if (host === 'instagram.com' || host === 'instagr.am' || host.endsWith('.instagram.com')) {
      const isReel = path.includes('/reel/') || path.includes('/reels/');
      const parts = parsed.pathname.split('/').filter(Boolean);
      const mediaId = parts[1] || parts[0];
      return {
        platform: 'instagram',
        label: 'Instagram',
        mediaKindLabel: isReel ? 'Instagram Reel' : 'Instagram Post',
        mediaId,
      };
    }

    if (host === 'pinterest.com' || host === 'pin.it' || host.includes('pinterest.')) {
      const parts = parsed.pathname.split('/').filter(Boolean);
      const pinIdx = parts.indexOf('pin');
      const mediaId = pinIdx >= 0 ? parts[pinIdx + 1] : parts[0];
      return {
        platform: 'pinterest',
        label: 'Pinterest',
        mediaKindLabel: 'Pinterest Video',
        mediaId,
      };
    }

    if (
      host === 'x.com' ||
      host === 'twitter.com' ||
      host === 'mobile.twitter.com' ||
      host === 'fxtwitter.com' ||
      host === 'vxtwitter.com'
    ) {
      const statusMatch = parsed.pathname.match(/\/status\/(\d+)/i);
      return {
        platform: 'x',
        label: 'X',
        mediaKindLabel: 'X Video',
        mediaId: statusMatch?.[1],
      };
    }

    if (
      host === 'snapchat.com' ||
      host === 't.snapchat.com' ||
      host === 'story.snapchat.com' ||
      host.endsWith('.snapchat.com')
    ) {
      const isSpotlight = path.includes('/spotlight/');
      const parts = parsed.pathname.split('/').filter(Boolean);
      const mediaId = parts[parts.length - 1];
      return {
        platform: 'snapchat',
        label: 'Snapchat',
        mediaKindLabel: isSpotlight ? 'Snapchat Spotlight' : 'Snapchat Video',
        mediaId,
      };
    }
  } catch {
    // ignore invalid URL
  }

  return { platform: 'unknown', label: 'Web Link', mediaKindLabel: 'Web Link' };
}

/**
 * Fetches instant, bot-check-free metadata so the Quality Selection Bottom Sheet
 * opens immediately (like Seal) without ever blocking the home screen.
 */
export async function fetchInstantMetadata(rawInput: string): Promise<MediaMetadata> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new OfflineFetchError('You are offline — connect to fetch online links');
  }

  const normalizedUrl = extractFirstValidUrl(rawInput.trim());
  if (!normalizedUrl) {
    throw new Error('Please enter a valid http:// or https:// media URL.');
  }

  const detected = detectPlatform(normalizedUrl);
  if (detected.platform === 'unknown') {
    throw new Error('Please enter a valid YouTube, Instagram, Pinterest, X, or Snapchat link.');
  }

  if (detected.platform === 'youtube') {
    const videoId = detected.mediaId;
    const canonicalWatch = videoId
      ? `https://www.youtube.com/watch?v=${videoId}`
      : normalizedUrl;

    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 4500);
    try {
      const oembedRes = await fetch(
        `https://www.youtube.com/oembed?url=${encodeURIComponent(canonicalWatch)}&format=json`,
        { signal: controller.signal }
      );
      window.clearTimeout(timer);
      if (oembedRes.ok) {
        const data = (await oembedRes.json()) as {
          title?: string;
          author_name?: string;
          thumbnail_url?: string;
        };
        return {
          url: normalizedUrl,
          platform: 'youtube',
          mediaKindLabel: detected.mediaKindLabel,
          title: data.title || detected.mediaKindLabel,
          author: data.author_name || 'YouTube',
          thumbnailUrl:
            data.thumbnail_url ||
            (videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : ''),
          mediaId: videoId,
        };
      }
    } catch {
      window.clearTimeout(timer);
    }

    return {
      url: normalizedUrl,
      platform: 'youtube',
      mediaKindLabel: detected.mediaKindLabel,
      title: videoId ? `${detected.mediaKindLabel} (${videoId})` : detected.mediaKindLabel,
      author: 'YouTube',
      thumbnailUrl: videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : '',
      mediaId: videoId,
    };
  }

  if (detected.platform === 'instagram') {
    return {
      url: normalizedUrl,
      platform: 'instagram',
      mediaKindLabel: detected.mediaKindLabel,
      title: detected.mediaId ? `${detected.mediaKindLabel} (${detected.mediaId})` : detected.mediaKindLabel,
      author: 'Instagram',
      thumbnailUrl: '',
      mediaId: detected.mediaId,
    };
  }

  if (detected.platform === 'x') {
    return {
      url: normalizedUrl,
      platform: 'x',
      mediaKindLabel: detected.mediaKindLabel,
      title: detected.mediaId ? `X Post #${detected.mediaId}` : 'X Video',
      author: 'X (Twitter)',
      thumbnailUrl: '',
      mediaId: detected.mediaId,
    };
  }

  if (detected.platform === 'snapchat') {
    return {
      url: normalizedUrl,
      platform: 'snapchat',
      mediaKindLabel: detected.mediaKindLabel,
      title: detected.mediaKindLabel,
      author: 'Snapchat',
      thumbnailUrl: '',
      mediaId: detected.mediaId,
    };
  }

  return {
    url: normalizedUrl,
    platform: 'pinterest',
    mediaKindLabel: detected.mediaKindLabel,
    title: detected.mediaId ? `Pinterest Video #${detected.mediaId}` : 'Pinterest Video',
    author: 'Pinterest',
    thumbnailUrl: '',
    mediaId: detected.mediaId,
  };
}

function sanitizeFilename(name: string): string {
  return (
    name
      .replace(/[<>:"/\\|?*\x00-\x1f]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 72) || 'redseal-media'
  );
}

export function buildCleanMediaFilename(
  title: string,
  container: 'MP4' | 'WEBM' | 'M4A' | 'MP3'
): string {
  const ext = container.toLowerCase();
  return `${sanitizeFilename(title)}.${ext}`;
}

export function triggerDirectMediaDownload(
  directStreamUrl: string,
  cleanFilename: string
): void {
  const anchor = document.createElement('a');
  anchor.href = directStreamUrl;
  anchor.download = cleanFilename;
  anchor.target = '_blank';
  anchor.rel = 'noopener noreferrer';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
}

export function openInExternalPlayer(directStreamUrl: string): void {
  window.open(directStreamUrl, '_blank', 'noopener,noreferrer');
}

export function buildStreamProxyUrl(
  directStreamUrl: string,
  cleanFilename: string
): string {
  return `/api/stream?url=${encodeURIComponent(directStreamUrl)}&filename=${encodeURIComponent(cleanFilename)}`;
}

export async function resolveStreamForQuality(params: {
  metadata: MediaMetadata;
  selection: QualitySelection;
  attempt: number;
}): Promise<{
  streamUrl: string;
  streamProxyAvailable: boolean;
  container: 'MP4' | 'WEBM' | 'M4A' | 'MP3';
  title?: string;
  thumbnailUrl?: string;
}> {
  const resolved = await resolveMediaHybrid(params);
  return {
    streamUrl: resolved.streamUrl,
    streamProxyAvailable: resolved.streamProxyAvailable,
    container: resolved.container,
    title: resolved.title,
    thumbnailUrl: resolved.thumbnailUrl,
  };
}
