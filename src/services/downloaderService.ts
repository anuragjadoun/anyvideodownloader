import {
  HistoryEntry,
  MediaMetadata,
  PinterestStreamVariant,
  PlatformType,
} from '../types/media';

const THEME_STORAGE_KEY = 'redseal_theme_v1';
const HISTORY_STORAGE_KEY = 'redseal_history_v1';

// In-memory store for downloaded video Blobs during the active session (used for native file sharing)
const sessionVideoBlobs = new Map<string, { blob: Blob; filename: string }>();

export function storeDownloadedBlob(id: string, blob: Blob, filename: string): void {
  sessionVideoBlobs.set(id, { blob, filename });
}

export function getDownloadedBlob(id: string): { blob: Blob; filename: string } | undefined {
  return sessionVideoBlobs.get(id);
}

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
  const next = [{ ...entry, isFavorite: Boolean(entry.isFavorite) }, ...existing.filter((item) => item.id !== entry.id)];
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
  sessionVideoBlobs.delete(id);
  const next = loadHistory().filter((item) => item.id !== id);
  saveHistory(next);
  return next;
}

export function removeHistoryEntries(ids: string[]): HistoryEntry[] {
  const idSet = new Set(ids);
  for (const id of ids) {
    sessionVideoBlobs.delete(id);
  }
  const next = loadHistory().filter((item) => !idSet.has(item.id));
  saveHistory(next);
  return next;
}

export function clearHistoryEntries(): HistoryEntry[] {
  sessionVideoBlobs.clear();
  saveHistory([]);
  return [];
}

export async function smartShareMedia(params: {
  id: string;
  title: string;
  url: string;
}): Promise<'shared' | 'copied' | 'failed'> {
  const { id, title, url } = params;
  const cached = getDownloadedBlob(id);

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      if (cached && typeof File !== 'undefined' && typeof navigator.canShare === 'function') {
        const videoFile = new File([cached.blob], cached.filename, { type: 'video/mp4' });
        if (navigator.canShare({ files: [videoFile] })) {
          await navigator.share({
            title,
            files: [videoFile],
          });
          return 'shared';
        }
      }

      await navigator.share({
        title,
        url,
      });
      return 'shared';
    } catch (err) {
      if ((err as Error).name === 'AbortError') {
        return 'shared';
      }
      // Fall through to clipboard copy when share sheet is blocked (e.g. desktop/iframe)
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
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    if (host === 'youtu.be') {
      const id = parsed.pathname.split('/').filter(Boolean)[0];
      return id || undefined;
    }
    if (host.endsWith('youtube.com') || host.endsWith('youtube-nocookie.com')) {
      const v = parsed.searchParams.get('v');
      if (v) return v;
      const parts = parsed.pathname.split('/').filter(Boolean);
      if ((parts[0] === 'shorts' || parts[0] === 'embed' || parts[0] === 'live') && parts[1]) {
        return parts[1];
      }
    }
  } catch {
    return undefined;
  }
  return undefined;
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
  } catch {
    // ignore invalid URL
  }

  return { platform: 'unknown', label: 'Web Link', mediaKindLabel: 'Web Link' };
}

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\\u002F/gi, '/')
    .replace(/\\\//g, '/')
    .trim();
}

function extractMetaTag(html: string, key: string): string | null {
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const patternA = new RegExp(
    `<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']+)["']`,
    'i'
  );
  const patternB = new RegExp(
    `<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${escaped}["']`,
    'i'
  );
  const match = html.match(patternA) || html.match(patternB);
  return match?.[1] ? decodeHtmlEntities(match[1]) : null;
}

function inferPinterestResolution(streamUrl: string): {
  rank: number;
  label: string;
  resolutionLabel: string;
} {
  const lower = streamUrl.toLowerCase();
  if (lower.includes('1080p') || lower.includes('v_1080')) {
    return { rank: 1080, label: '1080p Full HD', resolutionLabel: '1080p · MP4' };
  }
  if (lower.includes('720p') || lower.includes('v_720')) {
    return { rank: 720, label: '720p HD', resolutionLabel: '720p · MP4' };
  }
  if (lower.includes('480p') || lower.includes('v_480')) {
    return { rank: 480, label: '480p SD', resolutionLabel: '480p · MP4' };
  }
  if (lower.includes('360p') || lower.includes('v_360')) {
    return { rank: 360, label: '360p Compact', resolutionLabel: '360p · MP4' };
  }
  return { rank: 900, label: 'Original MP4', resolutionLabel: 'HD · MP4' };
}

function parsePinterestHtml(html: string, sourceUrl: string, mediaId?: string): MediaMetadata {
  const normalizedHtml = html.replace(/\\\//g, '/').replace(/\\u002F/gi, '/');

  const ogVideo =
    extractMetaTag(normalizedHtml, 'og:video:secure_url') ||
    extractMetaTag(normalizedHtml, 'og:video:url') ||
    extractMetaTag(normalizedHtml, 'og:video');

  const mp4Matches =
    normalizedHtml.match(/https:\/\/v1?\.pinimg\.com\/videos\/[^"'\s<>\\]+\.mp4/gi) || [];

  const candidateUrls = new Set<string>();
  if (ogVideo && /\.mp4(\?|$)/i.test(ogVideo)) {
    candidateUrls.add(ogVideo);
  }
  for (const url of mp4Matches) {
    candidateUrls.add(decodeHtmlEntities(url));
  }

  const variantsWithRank = Array.from(candidateUrls).map((streamUrl, idx) => {
    const info = inferPinterestResolution(streamUrl);
    return {
      rank: info.rank,
      variant: {
        id: `pin-mp4-${info.rank}-${idx}`,
        label: info.label,
        resolutionLabel: info.resolutionLabel,
        container: 'MP4' as const,
        url: streamUrl,
      },
    };
  });

  variantsWithRank.sort((a, b) => b.rank - a.rank);
  const seenLabels = new Set<string>();
  const streams: PinterestStreamVariant[] = [];
  for (const item of variantsWithRank) {
    if (!seenLabels.has(item.variant.label)) {
      seenLabels.add(item.variant.label);
      streams.push(item.variant);
    }
  }

  const ogTitle =
    extractMetaTag(normalizedHtml, 'og:title') ||
    extractMetaTag(normalizedHtml, 'twitter:title');
  const titleMatch = normalizedHtml.match(/<title[^>]*>([^<]+)<\/title>/i);
  const rawTitle = ogTitle || (titleMatch?.[1] ? decodeHtmlEntities(titleMatch[1]) : '');
  const cleanTitle =
    rawTitle && !/^pinterest$/i.test(rawTitle)
      ? rawTitle.replace(/\s*\|\s*Pinterest\s*$/i, '').trim()
      : mediaId
        ? `Pinterest Video #${mediaId}`
        : 'Pinterest Video';

  const ogImage =
    extractMetaTag(normalizedHtml, 'og:image') ||
    extractMetaTag(normalizedHtml, 'twitter:image') ||
    '';

  return {
    url: sourceUrl,
    platform: 'pinterest',
    mediaKindLabel: 'Pinterest Video',
    title: cleanTitle,
    author: 'Pinterest',
    thumbnailUrl: ogImage,
    mediaId,
    streams,
    extractionNote:
      streams.length === 0
        ? 'No direct MP4 stream was found on this pin (it may be an image pin or private board).'
        : undefined,
  };
}

async function fetchHtmlWithCorsChain(targetUrl: string): Promise<string> {
  const controllerA = new AbortController();
  const timerA = window.setTimeout(() => controllerA.abort(), 9000);
  try {
    const res = await fetch(
      `https://api.allorigins.win/get?url=${encodeURIComponent(targetUrl)}`,
      { signal: controllerA.signal }
    );
    window.clearTimeout(timerA);
    if (res.ok) {
      const data = (await res.json()) as { contents?: string };
      if (data.contents && data.contents.length > 100) {
        return data.contents;
      }
    }
  } catch {
    window.clearTimeout(timerA);
  }

  const controllerB = new AbortController();
  const timerB = window.setTimeout(() => controllerB.abort(), 9000);
  try {
    const res = await fetch(`https://corsproxy.io/?${encodeURIComponent(targetUrl)}`, {
      signal: controllerB.signal,
    });
    window.clearTimeout(timerB);
    if (res.ok) {
      const text = await res.text();
      if (text && text.length > 100) {
        return text;
      }
    }
  } catch {
    window.clearTimeout(timerB);
  }

  throw new Error('Could not reach Pinterest through the CORS proxy. Try again in a moment.');
}

export async function fetchMediaMetadata(rawInput: string): Promise<MediaMetadata> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new OfflineFetchError('You are offline — connect to fetch online links');
  }

  const normalizedUrl = extractFirstValidUrl(rawInput.trim());
  if (!normalizedUrl) {
    throw new Error('Please enter a valid http:// or https:// media URL.');
  }

  const detected = detectPlatform(normalizedUrl);

  if (detected.platform === 'pinterest') {
    const html = await fetchHtmlWithCorsChain(normalizedUrl);
    return parsePinterestHtml(html, normalizedUrl, detected.mediaId);
  }

  if (detected.platform === 'youtube') {
    const videoId = detected.mediaId;
    const canonicalWatchUrl = videoId
      ? `https://www.youtube.com/watch?v=${videoId}`
      : normalizedUrl;

    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 7000);

    try {
      const oembedRes = await fetch(
        `https://www.youtube.com/oembed?url=${encodeURIComponent(canonicalWatchUrl)}&format=json`,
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
          title: data.title || 'YouTube Video',
          author: data.author_name || 'YouTube Creator',
          thumbnailUrl:
            data.thumbnail_url ||
            (videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : ''),
          mediaId: videoId,
          streams: [],
          extractionNote:
            'YouTube streams are protected against direct browser merging without a backend server. Open in your browser or save this link to History.',
        };
      }
    } catch {
      window.clearTimeout(timer);
    }

    return {
      url: normalizedUrl,
      platform: 'youtube',
      mediaKindLabel: detected.mediaKindLabel,
      title: videoId ? `YouTube Video (${videoId})` : 'YouTube Video',
      author: 'YouTube',
      thumbnailUrl: videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : '',
      mediaId: videoId,
      streams: [],
      extractionNote:
        'YouTube streams are protected against direct browser merging without a backend server. Open in your browser or save this link to History.',
    };
  }

  if (detected.platform === 'instagram') {
    return {
      url: normalizedUrl,
      platform: 'instagram',
      mediaKindLabel: detected.mediaKindLabel,
      title: detected.mediaId
        ? `${detected.mediaKindLabel} (${detected.mediaId})`
        : detected.mediaKindLabel,
      author: 'Instagram',
      thumbnailUrl: '',
      mediaId: detected.mediaId,
      streams: [],
      extractionNote:
        'Instagram media requires authenticated playback in the browser without a backend server. Open in your browser or save this link to History.',
    };
  }

  const parsed = new URL(normalizedUrl);
  return {
    url: normalizedUrl,
    platform: 'unknown',
    mediaKindLabel: 'Web Link',
    title: parsed.pathname.split('/').filter(Boolean).pop() || parsed.hostname,
    author: parsed.hostname.replace(/^www\./, ''),
    thumbnailUrl: '',
    streams: [],
    extractionNote:
      'Direct MP4 extraction is supported for Pinterest video links. Open this link in your browser or save it to History.',
  };
}

function triggerAnchorDownload(href: string, filename?: string): void {
  const anchor = document.createElement('a');
  anchor.href = href;
  if (filename) {
    anchor.download = filename;
  } else {
    anchor.target = '_blank';
  }
  anchor.rel = 'noopener noreferrer';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
}

function sanitizeFilename(name: string): string {
  return (
    name
      .replace(/[<>:"/\\|?*\x00-\x1f]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 64) || 'pinterest-video'
  );
}

export async function downloadPinterestStream(params: {
  downloadId: string;
  streamUrl: string;
  title: string;
  signal: AbortSignal;
  onProgress: (update: {
    progress: number | null;
    downloadedMB: number;
    totalMB: number | null;
    statusText: string;
  }) => void;
}): Promise<void> {
  const { downloadId, streamUrl, title, signal, onProgress } = params;
  const filename = `${sanitizeFilename(title)}.mp4`;

  onProgress({
    progress: 0,
    downloadedMB: 0,
    totalMB: null,
    statusText: 'Connecting to Pinterest stream...',
  });

  const fetchCandidates = [
    streamUrl,
    `https://corsproxy.io/?${encodeURIComponent(streamUrl)}`,
  ];

  for (const target of fetchCandidates) {
    try {
      const response = await fetch(target, { signal });
      if (!response.ok || !response.body) continue;

      const totalBytes = Number(response.headers.get('content-length') || '0');
      const totalMB = totalBytes > 0 ? Number((totalBytes / (1024 * 1024)).toFixed(1)) : null;

      const reader = response.body.getReader();
      const chunks: BlobPart[] = [];
      let receivedBytes = 0;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          chunks.push(value);
          receivedBytes += value.byteLength;
          const downloadedMB = Number((receivedBytes / (1024 * 1024)).toFixed(1));
          const progress =
            totalBytes > 0 ? Math.min(99, Math.round((receivedBytes / totalBytes) * 100)) : null;

          onProgress({
            progress,
            downloadedMB,
            totalMB,
            statusText: 'Downloading MP4...',
          });
        }
      }

      const blob = new Blob(chunks, { type: 'video/mp4' });
      storeDownloadedBlob(downloadId, blob, filename);

      const blobUrl = URL.createObjectURL(blob);
      triggerAnchorDownload(blobUrl, filename);
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 20000);

      const finalMB = Number((blob.size / (1024 * 1024)).toFixed(1));
      onProgress({
        progress: 100,
        downloadedMB: finalMB,
        totalMB: finalMB,
        statusText: 'Saved MP4 to device',
      });
      return;
    } catch (err) {
      if ((err as Error).name === 'AbortError') {
        throw err;
      }
    }
  }

  triggerAnchorDownload(streamUrl, filename);
  onProgress({
    progress: 100,
    downloadedMB: 0,
    totalMB: null,
    statusText: 'Opened direct MP4 stream',
  });
}
