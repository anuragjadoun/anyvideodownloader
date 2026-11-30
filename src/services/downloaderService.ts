import {
  DownloadRequest,
  HistoryEntry,
  MediaMetadata,
  PlatformType,
  ResolvedFormatOption,
} from '../types/media';

const THEME_STORAGE_KEY = 'redseal_theme_v1';
const HISTORY_STORAGE_KEY = 'redseal_history_v1';

// In-memory store for downloaded media Blobs during the active session (used for native file sharing)
const sessionMediaBlobs = new Map<string, { blob: Blob; filename: string; mimeType: string }>();

export function storeDownloadedBlob(
  id: string,
  blob: Blob,
  filename: string,
  mimeType: string
): void {
  sessionMediaBlobs.set(id, { blob, filename, mimeType });
}

export function getDownloadedBlob(
  id: string
): { blob: Blob; filename: string; mimeType: string } | undefined {
  return sessionMediaBlobs.get(id);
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
  sessionMediaBlobs.delete(id);
  const next = loadHistory().filter((item) => item.id !== id);
  saveHistory(next);
  return next;
}

export function removeHistoryEntries(ids: string[]): HistoryEntry[] {
  const idSet = new Set(ids);
  for (const id of ids) {
    sessionMediaBlobs.delete(id);
  }
  const next = loadHistory().filter((item) => !idSet.has(item.id));
  saveHistory(next);
  return next;
}

export function clearHistoryEntries(): HistoryEntry[] {
  sessionMediaBlobs.clear();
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
        const mediaFile = new File([cached.blob], cached.filename, { type: cached.mimeType });
        if (navigator.canShare({ files: [mediaFile] })) {
          await navigator.share({
            title,
            files: [mediaFile],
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

async function resolvePinterestClientFallback(
  sourceUrl: string,
  mediaId?: string
): Promise<MediaMetadata> {
  let html = '';

  const controllerA = new AbortController();
  const timerA = window.setTimeout(() => controllerA.abort(), 9000);
  try {
    const res = await fetch(
      `https://api.allorigins.win/get?url=${encodeURIComponent(sourceUrl)}`,
      { signal: controllerA.signal }
    );
    window.clearTimeout(timerA);
    if (res.ok) {
      const data = (await res.json()) as { contents?: string };
      if (data.contents && data.contents.length > 100) {
        html = data.contents;
      }
    }
  } catch {
    window.clearTimeout(timerA);
  }

  if (!html) {
    const controllerB = new AbortController();
    const timerB = window.setTimeout(() => controllerB.abort(), 9000);
    try {
      const res = await fetch(`https://corsproxy.io/?${encodeURIComponent(sourceUrl)}`, {
        signal: controllerB.signal,
      });
      window.clearTimeout(timerB);
      if (res.ok) {
        html = await res.text();
      }
    } catch {
      window.clearTimeout(timerB);
    }
  }

  if (!html || html.length < 100) {
    throw new Error('Could not resolve this Pinterest video right now. Please try again.');
  }

  const normalized = html.replace(/\\\//g, '/').replace(/\\u002F/gi, '/');
  const ogVideo =
    extractMetaTag(normalized, 'og:video:secure_url') ||
    extractMetaTag(normalized, 'og:video:url') ||
    extractMetaTag(normalized, 'og:video');
  const mp4Matches =
    normalized.match(/https:\/\/v1?\.pinimg\.com\/videos\/[^"'\s<>\\]+\.mp4/gi) || [];

  const candidateUrls = new Set<string>();
  if (ogVideo && /\.mp4(\?|$)/i.test(ogVideo)) {
    candidateUrls.add(ogVideo);
  }
  for (const m of mp4Matches) {
    candidateUrls.add(decodeHtmlEntities(m));
  }

  if (candidateUrls.size === 0) {
    throw new Error('No downloadable MP4 video stream was found on this Pinterest pin.');
  }

  const ranked = Array.from(candidateUrls).map((streamUrl) => {
    const lower = streamUrl.toLowerCase();
    let resolution = '720p';
    let rank = 720;
    if (lower.includes('1080p') || lower.includes('v_1080')) {
      resolution = '1080p';
      rank = 1080;
    } else if (lower.includes('720p') || lower.includes('v_720')) {
      resolution = '720p';
      rank = 720;
    } else if (lower.includes('480p') || lower.includes('v_480')) {
      resolution = '480p';
      rank = 480;
    } else if (lower.includes('360p') || lower.includes('v_360')) {
      resolution = '360p';
      rank = 360;
    }
    return { rank, resolution, streamUrl };
  });

  ranked.sort((a, b) => b.rank - a.rank);

  const formats: ResolvedFormatOption[] = [];
  const seen = new Set<string>();
  for (const item of ranked) {
    if (seen.has(item.resolution)) continue;
    seen.add(item.resolution);
    formats.push({
      id: `pin-${item.resolution}`,
      label: `${item.resolution} (MP4)`,
      resolution: item.resolution,
      container: 'MP4',
      kind: 'video',
      fps: '30fps',
      hasAudio: true,
      url: item.streamUrl,
    });
  }

  formats.push({
    id: 'pin-audio-m4a',
    label: 'M4A (High Quality Audio)',
    resolution: 'Audio',
    container: 'M4A',
    kind: 'audio',
    url: ranked[0].streamUrl,
  });

  const ogTitle =
    extractMetaTag(normalized, 'og:title') || extractMetaTag(normalized, 'twitter:title');
  const titleMatch = normalized.match(/<title[^>]*>([^<]+)<\/title>/i);
  const rawTitle = ogTitle || (titleMatch?.[1] ? decodeHtmlEntities(titleMatch[1]) : '');
  const cleanTitle =
    rawTitle && !/^pinterest$/i.test(rawTitle)
      ? rawTitle.replace(/\s*\|\s*Pinterest\s*$/i, '').trim()
      : mediaId
        ? `Pinterest Video #${mediaId}`
        : 'Pinterest Video';

  const thumb =
    extractMetaTag(normalized, 'og:image') || extractMetaTag(normalized, 'twitter:image') || '';

  return {
    url: sourceUrl,
    platform: 'pinterest',
    mediaKindLabel: 'Pinterest Video',
    title: cleanTitle,
    author: 'Pinterest',
    durationSeconds: 0,
    durationLabel: 'Video',
    thumbnailUrl: thumb,
    mediaId,
    formats,
    resolvedVia: 'pinterest-client',
  };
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
  if (detected.platform === 'unknown') {
    throw new Error('Please enter a valid YouTube, Instagram, or Pinterest link.');
  }

  // Primary: call /api/resolve
  try {
    const res = await fetch('/api/resolve', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ url: normalizedUrl }),
    });

    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const payload = (await res.json()) as {
        error?: string;
        platform?: PlatformType;
        mediaKindLabel?: string;
        title?: string;
        author?: string;
        durationSeconds?: number;
        durationLabel?: string;
        thumbnailUrl?: string;
        sourceUrl?: string;
        formats?: ResolvedFormatOption[];
      };

      if (!res.ok) {
        // Surface specific platform error (age-restricted, region-blocked, private post, etc.)
        if (res.status >= 400 && res.status < 500 && payload.error) {
          throw new Error(payload.error);
        }
        throw new Error(payload.error || 'Resolver service could not process this link.');
      }

      if (Array.isArray(payload.formats) && payload.formats.length > 0) {
        return {
          url: payload.sourceUrl || normalizedUrl,
          platform: payload.platform || detected.platform,
          mediaKindLabel: payload.mediaKindLabel || detected.mediaKindLabel,
          title: payload.title || `${detected.label} Video`,
          author: payload.author || detected.label,
          durationSeconds: Number(payload.durationSeconds || 0),
          durationLabel: payload.durationLabel || 'Video',
          thumbnailUrl: payload.thumbnailUrl || '',
          mediaId: detected.mediaId,
          formats: payload.formats,
          resolvedVia: 'api',
        };
      }
    }
  } catch (err) {
    // Re-throw specific platform restriction/validation errors directly
    if (
      err instanceof Error &&
      /age-restricted|region-blocked|private|sign-in|authentication|valid|No downloadable/i.test(
        err.message
      )
    ) {
      throw err;
    }

    // Instant Pinterest client-side fallback when /api/resolve is unreachable
    if (detected.platform === 'pinterest') {
      return resolvePinterestClientFallback(normalizedUrl, detected.mediaId);
    }

    if (err instanceof Error && err.message) {
      throw err;
    }
  }

  if (detected.platform === 'pinterest') {
    return resolvePinterestClientFallback(normalizedUrl, detected.mediaId);
  }

  throw new Error(`Could not resolve downloadable streams for this ${detected.label} link.`);
}

export function selectBestStreamFormat(
  formats: ResolvedFormatOption[],
  options: {
    kind: 'video' | 'audio';
    targetResolution?: string; // e.g. '360p', '480p', '720p', '1080p', '1440p', '2160p', 'best'
    preferredContainer?: 'MP4' | 'WEBM' | 'M4A' | 'MP3';
    preferredFps?: '30fps' | '60fps';
  }
): ResolvedFormatOption | null {
  if (formats.length === 0) return null;

  if (options.kind === 'audio') {
    const audioList = formats.filter((f) => f.kind === 'audio');
    if (audioList.length > 0) {
      if (options.preferredContainer) {
        const matchContainer = audioList.find(
          (f) => f.container === options.preferredContainer
        );
        if (matchContainer) return matchContainer;
      }
      return audioList[0];
    }
    return formats[0];
  }

  const videoList = formats.filter((f) => f.kind === 'video');
  if (videoList.length === 0) return formats[0];

  const parseHeight = (res: string): number => {
    const m = res.match(/(\d{3,4})p/i);
    return m ? Number(m[1]) : 0;
  };

  if (!options.targetResolution || options.targetResolution === 'best') {
    const muxedBest = videoList
      .filter((f) => f.hasAudio !== false)
      .sort((a, b) => parseHeight(b.resolution) - parseHeight(a.resolution))[0];
    if (muxedBest) return muxedBest;
    return [...videoList].sort(
      (a, b) => parseHeight(b.resolution) - parseHeight(a.resolution)
    )[0];
  }

  const targetH = parseHeight(options.targetResolution);

  // Score candidates: exact resolution match, container match, fps match, muxed audio bonus
  const scored = videoList.map((f) => {
    const h = parseHeight(f.resolution);
    const resDiff = Math.abs(h - targetH);
    let score = 10000 - resDiff;
    if (h === targetH) score += 5000;
    if (options.preferredContainer && f.container === options.preferredContainer) score += 800;
    if (options.preferredFps && f.fps === options.preferredFps) score += 300;
    if (f.hasAudio) score += 400;
    return { format: f, score };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored[0]?.format || videoList[0];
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

function triggerAnchorDownload(href: string, filename: string): void {
  const anchor = document.createElement('a');
  anchor.href = href;
  anchor.download = filename;
  anchor.rel = 'noopener noreferrer';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
}

function getMimeTypeForContainer(container: 'MP4' | 'WEBM' | 'M4A' | 'MP3'): string {
  switch (container) {
    case 'WEBM':
      return 'video/webm';
    case 'M4A':
      return 'audio/mp4';
    case 'MP3':
      return 'audio/mpeg';
    default:
      return 'video/mp4';
  }
}

export async function downloadResolvedStream(params: {
  downloadId: string;
  title: string;
  request: DownloadRequest;
  signal: AbortSignal;
  onProgress: (update: {
    progress: number | null;
    downloadedMB: number;
    totalMB: number | null;
    statusText: string;
  }) => void;
}): Promise<void> {
  const { downloadId, title, request, signal, onProgress } = params;
  const ext = request.container.toLowerCase();
  const filename = `${sanitizeFilename(title)}.${ext}`;
  const mimeType = getMimeTypeForContainer(request.container);

  onProgress({
    progress: 0,
    downloadedMB: 0,
    totalMB: null,
    statusText: 'Connecting to media stream...',
  });

  const candidates =
    request.resolvedVia === 'api'
      ? [`/api/stream?url=${encodeURIComponent(request.streamUrl)}&filename=${encodeURIComponent(filename)}`]
      : [
          request.streamUrl,
          `https://corsproxy.io/?${encodeURIComponent(request.streamUrl)}`,
        ];

  for (const targetUrl of candidates) {
    try {
      const response = await fetch(targetUrl, { signal });
      if (!response.ok || !response.body) {
        if (response.status >= 400 && response.status < 500) {
          throw new Error(`Stream request failed (HTTP ${response.status}).`);
        }
        continue;
      }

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
            statusText: `Downloading ${request.container}...`,
          });
        }
      }

      const blob = new Blob(chunks, { type: mimeType });
      storeDownloadedBlob(downloadId, blob, filename, mimeType);

      const blobUrl = URL.createObjectURL(blob);
      triggerAnchorDownload(blobUrl, filename);
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 25000);

      const finalMB = Number((blob.size / (1024 * 1024)).toFixed(1));
      onProgress({
        progress: 100,
        downloadedMB: finalMB,
        totalMB: finalMB,
        statusText: `Saved ${request.container} to device`,
      });
      return;
    } catch (err) {
      if ((err as Error).name === 'AbortError') {
        throw err;
      }
      if (targetUrl === candidates[candidates.length - 1] && request.resolvedVia === 'api') {
        // Fallback: trigger direct attachment download via /api/stream if streaming blob failed
        triggerAnchorDownload(targetUrl, filename);
        onProgress({
          progress: 100,
          downloadedMB: 0,
          totalMB: null,
          statusText: 'Started browser download',
        });
        return;
      }
    }
  }

  triggerAnchorDownload(request.streamUrl, filename);
  onProgress({
    progress: 100,
    downloadedMB: 0,
    totalMB: null,
    statusText: 'Opened media download',
  });
}
