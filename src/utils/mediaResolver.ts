import { MediaMetadata, PlatformType, QualitySelection } from '../types/media';

export interface ResolvedMediaResult {
  platform: PlatformType;
  streamUrl: string;
  streamProxyAvailable: boolean;
  container: 'MP4' | 'WEBM' | 'M4A' | 'MP3';
  title?: string;
  thumbnailUrl?: string;
  mirror: string;
}

const PIPED_CLIENT_NODES = [
  'https://pipedapi.kavin.rocks',
  'https://pipedapi.adminforge.de',
  'https://api.piped.private.coffee',
];

const INVIDIOUS_CLIENT_NODES = [
  'https://inv.nadeko.net',
  'https://invidious.nerdvpn.de',
  'https://invidious.jing.rocks',
];

const PRE_RESOLVE_TTL_MS = 180_000;
const preResolveCache = new Map<
  string,
  { expiresAt: number; promise: Promise<ResolvedMediaResult> }
>();

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\\u002F/gi, '/')
    .replace(/\\u0026/gi, '&')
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

function isDirectHttpsMediaUrl(url: unknown): url is string {
  return (
    typeof url === 'string' &&
    url.startsWith('https://') &&
    !url.startsWith('blob:') &&
    !/\.m3u8(\?|$)/i.test(url)
  );
}

export function extractElevenCharYouTubeId(url: string): string | undefined {
  try {
    const parsed = new URL(url.trim());
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');
    let candidate: string | null = null;

    if (host === 'youtu.be') {
      candidate = parsed.pathname.split('/').filter(Boolean)[0] || null;
    } else if (
      host === 'youtube.com' ||
      host === 'music.youtube.com' ||
      host === 'youtube-nocookie.com' ||
      host.endsWith('.youtube.com')
    ) {
      candidate = parsed.searchParams.get('v');
      if (!candidate) {
        const parts = parsed.pathname.split('/').filter(Boolean);
        if (
          (parts[0] === 'shorts' || parts[0] === 'embed' || parts[0] === 'live') &&
          parts[1]
        ) {
          candidate = parts[1];
        }
      }
    }

    if (candidate && /^[A-Za-z0-9_-]{11}$/.test(candidate)) {
      return candidate;
    }
    return candidate || undefined;
  } catch {
    return undefined;
  }
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = 5000
): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
    });
  } finally {
    window.clearTimeout(timer);
  }
}

async function fetchHtmlViaCorsProxy(targetUrl: string): Promise<string | null> {
  // 1. AllOrigins JSON wrapper (preserves status and avoids many CORS blocks)
  try {
    const res = await fetchWithTimeout(
      `https://api.allorigins.win/get?url=${encodeURIComponent(targetUrl)}`,
      { headers: { Accept: 'application/json' } },
      8500
    );
    if (res.ok) {
      const data = (await res.json()) as { contents?: string };
      if (typeof data.contents === 'string' && data.contents.length > 100) {
        return data.contents;
      }
    }
  } catch {
    // Fall through to secondary CORS proxy
  }

  // 2. CorsProxy.io fallback
  try {
    const res = await fetchWithTimeout(
      `https://corsproxy.io/?${encodeURIComponent(targetUrl)}`,
      {},
      8500
    );
    if (res.ok) {
      const html = await res.text();
      if (html && html.length > 100) {
        return html;
      }
    }
  } catch {
    // Fall through
  }

  return null;
}

interface PipedStreamItem {
  url?: string;
  format?: string;
  quality?: string;
  mimeType?: string;
  videoOnly?: boolean;
  bitrate?: number;
  fps?: number;
}

interface InvidiousFormatItem {
  url?: string;
  type?: string;
  qualityLabel?: string;
  resolution?: string;
  container?: string;
  bitrate?: string | number;
  fps?: number;
}

function parseTargetHeight(videoQuality: string): number {
  const q = videoQuality.toLowerCase();
  if (q === 'best' || q === 'best available' || q === 'max') return 1080;
  const match = q.match(/(\d{3,4})/);
  return match ? Number(match[1]) : 720;
}

function parseQualityHeight(label?: string): number {
  if (!label) return 0;
  const match = label.match(/(\d{3,4})/);
  return match ? Number(match[1]) : 0;
}

async function queryPipedStream(
  baseUrl: string,
  videoId: string,
  selection: QualitySelection
): Promise<ResolvedMediaResult> {
  const res = await fetchWithTimeout(
    `${baseUrl}/streams/${encodeURIComponent(videoId)}`,
    { headers: { Accept: 'application/json' } },
    7500
  );
  if (!res.ok) {
    throw new Error(`Piped HTTP ${res.status}`);
  }

  const data = (await res.json()) as {
    error?: string;
    title?: string;
    thumbnailUrl?: string;
    videoStreams?: PipedStreamItem[];
    audioStreams?: PipedStreamItem[];
  };

  if (data.error) {
    throw new Error(data.error);
  }

  const isAudio = selection.downloadMode === 'audio';
  if (isAudio) {
    const audioStreams = (data.audioStreams || [])
      .filter((s) => isDirectHttpsMediaUrl(s.url))
      .sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0));

    const preferred =
      audioStreams.find((s) =>
        selection.container === 'M4A'
          ? s.mimeType?.includes('mp4') || s.format === 'M4A'
          : s.mimeType?.includes('webm')
      ) || audioStreams[0];

    if (!preferred?.url) {
      throw new Error('No audio stream found');
    }

    return {
      platform: 'youtube',
      streamUrl: preferred.url,
      streamProxyAvailable: false,
      container: selection.container === 'MP3' ? 'M4A' : selection.container,
      title: data.title,
      thumbnailUrl: data.thumbnailUrl,
      mirror: new URL(baseUrl).hostname,
    };
  }

  const videoStreams = (data.videoStreams || []).filter((s) => isDirectHttpsMediaUrl(s.url));
  if (videoStreams.length === 0) {
    throw new Error('No video streams found');
  }

  const targetHeight = parseTargetHeight(selection.videoQuality);
  const wantFps = selection.fps === '60fps' ? 60 : 30;

  const scored = videoStreams.map((s) => {
    const h = parseQualityHeight(s.quality);
    let score = 10000 - Math.abs(h - targetHeight);
    if (h === targetHeight) score += 5000;
    // Strongly prefer muxed streams (contains audio + video in one .mp4 file)
    if (!s.videoOnly) score += 4500;
    if (
      selection.container === 'MP4' &&
      (s.mimeType?.includes('mp4') || s.format === 'MPEG_4')
    ) {
      score += 1200;
    }
    if (
      selection.container === 'WEBM' &&
      (s.mimeType?.includes('webm') || s.format === 'WEBM')
    ) {
      score += 1200;
    }
    if ((s.fps || 30) >= 50 && wantFps === 60) score += 300;
    return { stream: s, score };
  });

  scored.sort((a, b) => b.score - a.score);
  const best = scored[0]?.stream;
  if (!best?.url) {
    throw new Error('No matching Piped stream');
  }

  return {
    platform: 'youtube',
    streamUrl: best.url,
    streamProxyAvailable: false,
    container: selection.container,
    title: data.title,
    thumbnailUrl: data.thumbnailUrl,
    mirror: new URL(baseUrl).hostname,
  };
}

async function queryInvidiousStream(
  baseUrl: string,
  videoId: string,
  selection: QualitySelection
): Promise<ResolvedMediaResult> {
  const res = await fetchWithTimeout(
    `${baseUrl}/api/v1/videos/${encodeURIComponent(videoId)}`,
    { headers: { Accept: 'application/json' } },
    7500
  );
  if (!res.ok) {
    throw new Error(`Invidious HTTP ${res.status}`);
  }

  const data = (await res.json()) as {
    error?: string;
    title?: string;
    videoThumbnails?: Array<{ url?: string; width?: number }>;
    formatStreams?: InvidiousFormatItem[];
    adaptiveFormats?: InvidiousFormatItem[];
  };

  if (data.error) {
    throw new Error(data.error);
  }

  const bestThumb =
    data.videoThumbnails
      ?.slice()
      .sort((a, b) => (b.width || 0) - (a.width || 0))
      .find((t) => typeof t.url === 'string' && t.url.startsWith('https://'))?.url ||
    `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

  const isAudio = selection.downloadMode === 'audio';
  if (isAudio) {
    const audioList = (data.adaptiveFormats || [])
      .filter((f) => isDirectHttpsMediaUrl(f.url) && f.type?.startsWith('audio/'))
      .sort((a, b) => Number(b.bitrate || 0) - Number(a.bitrate || 0));

    const chosen =
      audioList.find((f) =>
        selection.container === 'M4A' ? f.type?.includes('mp4') : f.type?.includes('webm')
      ) || audioList[0];

    if (!chosen?.url) {
      throw new Error('No Invidious audio stream');
    }

    return {
      platform: 'youtube',
      streamUrl: chosen.url,
      streamProxyAvailable: false,
      container: selection.container === 'MP3' ? 'M4A' : selection.container,
      title: data.title,
      thumbnailUrl: bestThumb,
      mirror: new URL(baseUrl).hostname,
    };
  }

  const muxed = (data.formatStreams || []).filter((f) => isDirectHttpsMediaUrl(f.url));
  const adaptiveVideo = (data.adaptiveFormats || []).filter(
    (f) => isDirectHttpsMediaUrl(f.url) && f.type?.startsWith('video/')
  );

  const candidates = [
    ...muxed.map((f) => ({ item: f, isMuxed: true })),
    ...adaptiveVideo.map((f) => ({ item: f, isMuxed: false })),
  ];

  if (candidates.length === 0) {
    throw new Error('No Invidious video streams');
  }

  const targetHeight = parseTargetHeight(selection.videoQuality);
  const wantFps = selection.fps === '60fps' ? 60 : 30;

  const scored = candidates.map(({ item, isMuxed }) => {
    const h = parseQualityHeight(item.resolution || item.qualityLabel);
    let score = 10000 - Math.abs(h - targetHeight);
    if (h === targetHeight) score += 5000;
    if (isMuxed) score += 4500;
    if (
      selection.container === 'MP4' &&
      (item.container?.toLowerCase() === 'mp4' || item.type?.includes('mp4'))
    ) {
      score += 1200;
    }
    if (
      selection.container === 'WEBM' &&
      (item.container?.toLowerCase() === 'webm' || item.type?.includes('webm'))
    ) {
      score += 1200;
    }
    if ((item.fps || 30) >= 50 && wantFps === 60) score += 300;
    return { item, score };
  });

  scored.sort((a, b) => b.score - a.score);
  const best = scored[0]?.item;
  if (!best?.url) {
    throw new Error('No matching Invidious stream');
  }

  return {
    platform: 'youtube',
    streamUrl: best.url,
    streamProxyAvailable: false,
    container: selection.container,
    title: data.title,
    thumbnailUrl: bestThumb,
    mirror: new URL(baseUrl).hostname,
  };
}

async function resolveYouTubeClientSide(
  videoId: string,
  selection: QualitySelection
): Promise<ResolvedMediaResult | null> {
  const queries: Array<Promise<ResolvedMediaResult>> = [
    ...PIPED_CLIENT_NODES.map((node) => queryPipedStream(node, videoId, selection)),
    ...INVIDIOUS_CLIENT_NODES.map((node) => queryInvidiousStream(node, videoId, selection)),
  ];

  try {
    return await Promise.any(queries);
  } catch {
    return null;
  }
}

function scorePinterestMp4Url(url: string): number {
  const lower = url.toLowerCase();
  if (lower.includes('1080p')) return 1080;
  if (lower.includes('720p')) return 720;
  if (lower.includes('540p')) return 540;
  if (lower.includes('480p')) return 480;
  if (lower.includes('360p')) return 360;
  if (lower.includes('240p')) return 240;
  if (lower.includes('/mc/')) return 600;
  return 400;
}

async function resolvePinterestClientSide(
  sourceUrl: string,
  container: 'MP4' | 'WEBM' | 'M4A' | 'MP3'
): Promise<ResolvedMediaResult | null> {
  const rawHtml = await fetchHtmlViaCorsProxy(sourceUrl);
  if (!rawHtml) return null;

  const html = decodeHtmlEntities(rawHtml);
  const ogVideo =
    extractMetaTag(html, 'og:video:secure_url') ||
    extractMetaTag(html, 'og:video:url') ||
    extractMetaTag(html, 'og:video');

  const mp4Matches =
    html.match(/https:\/\/v\d*\.pinimg\.com\/videos\/[^"'\s<>\\]+\.mp4(?:\?[^"'\s<>\\]*)?/gi) ||
    [];

  const candidateSet = new Set<string>();
  if (isDirectHttpsMediaUrl(ogVideo) && /\.mp4(\?|$)/i.test(ogVideo)) {
    candidateSet.add(ogVideo);
  }
  for (const m of mp4Matches) {
    const clean = decodeHtmlEntities(m);
    if (isDirectHttpsMediaUrl(clean)) {
      candidateSet.add(clean);
    }
  }

  const ranked = Array.from(candidateSet).sort(
    (a, b) => scorePinterestMp4Url(b) - scorePinterestMp4Url(a)
  );
  const streamUrl = ranked[0];
  if (!streamUrl) return null;

  const ogTitle =
    extractMetaTag(html, 'og:title') || extractMetaTag(html, 'twitter:title');
  const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
  const rawTitle = ogTitle || (titleMatch?.[1] ? decodeHtmlEntities(titleMatch[1]) : '');
  const cleanTitle =
    rawTitle && !/^pinterest$/i.test(rawTitle)
      ? rawTitle.replace(/\s*\|\s*Pinterest\s*$/i, '').trim()
      : undefined;

  const thumbnailUrl =
    extractMetaTag(html, 'og:image') || extractMetaTag(html, 'twitter:image') || undefined;

  return {
    platform: 'pinterest',
    streamUrl,
    streamProxyAvailable: false,
    container,
    title: cleanTitle,
    thumbnailUrl,
    mirror: 'pinterest-client',
  };
}

interface XVariant {
  url: string;
  bitrate: number;
  resolution: number;
}

function parseXVariantResolution(url: string): number {
  const match = url.match(/\/(\d{2,4})x(\d{2,4})\//);
  if (!match) return 0;
  return Math.max(Number(match[1]) || 0, Number(match[2]) || 0);
}

function pickBestXVariant(variants: XVariant[], videoQuality: string): XVariant | null {
  if (variants.length === 0) return null;
  const sorted = [...variants].sort((a, b) => {
    if (b.resolution !== a.resolution) return b.resolution - a.resolution;
    return b.bitrate - a.bitrate;
  });

  const qLower = videoQuality.toLowerCase();
  if (qLower === 'best' || qLower === 'best available' || qLower === 'max') {
    return sorted[0];
  }

  const targetHeight = parseTargetHeight(videoQuality);
  let best = sorted[0];
  let bestDiff = Infinity;
  for (const v of sorted) {
    const diff = Math.abs((v.resolution || 720) - targetHeight);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = v;
    }
  }
  return best;
}

async function resolveXClientSide(
  tweetId: string,
  selection: QualitySelection
): Promise<ResolvedMediaResult | null> {
  // 1. Direct browser fetch to FxTwitter (CORS-enabled JSON API)
  try {
    const res = await fetchWithTimeout(
      `https://api.fxtwitter.com/status/${encodeURIComponent(tweetId)}`,
      { headers: { Accept: 'application/json' } },
      8000
    );
    if (res.ok) {
      const data = (await res.json()) as {
        tweet?: {
          text?: string;
          media?: {
            videos?: Array<{
              url?: string;
              thumbnail_url?: string;
              height?: number;
              formats?: Array<{ url?: string; bitrate?: number; container?: string }>;
            }>;
          };
        };
      };

      const variants: XVariant[] = [];
      let thumbnailUrl: string | undefined;

      for (const v of data.tweet?.media?.videos || []) {
        if (!thumbnailUrl && typeof v.thumbnail_url === 'string') {
          thumbnailUrl = v.thumbnail_url;
        }
        for (const fmt of v.formats || []) {
          if (
            isDirectHttpsMediaUrl(fmt.url) &&
            (!fmt.container || fmt.container.toLowerCase() === 'mp4' || fmt.url.includes('.mp4'))
          ) {
            variants.push({
              url: fmt.url,
              bitrate: fmt.bitrate || 0,
              resolution: parseXVariantResolution(fmt.url) || v.height || 0,
            });
          }
        }
        if (isDirectHttpsMediaUrl(v.url)) {
          variants.push({
            url: v.url,
            bitrate: 0,
            resolution: parseXVariantResolution(v.url) || v.height || 0,
          });
        }
      }

      const chosen = pickBestXVariant(variants, selection.videoQuality);
      if (chosen) {
        const cleanText = data.tweet?.text?.replace(/https?:\/\/t\.co\/\S+/gi, '').trim();
        return {
          platform: 'x',
          streamUrl: chosen.url,
          streamProxyAvailable: false,
          container: selection.container,
          title: cleanText || `X Video (${tweetId})`,
          thumbnailUrl,
          mirror: 'fxtwitter-client',
        };
      }
    }
  } catch {
    // Fall through
  }

  return null;
}

async function resolveInstagramClientSide(
  sourceUrl: string,
  mediaId: string | undefined,
  container: 'MP4' | 'WEBM' | 'M4A' | 'MP3'
): Promise<ResolvedMediaResult | null> {
  const candidates = mediaId
    ? [
        `https://www.instagram.com/reel/${mediaId}/embed/captioned/`,
        `https://www.instagram.com/p/${mediaId}/embed/captioned/`,
        sourceUrl,
      ]
    : [sourceUrl];

  for (const target of candidates) {
    const rawHtml = await fetchHtmlViaCorsProxy(target);
    if (!rawHtml) continue;

    const html = decodeHtmlEntities(rawHtml);
    const ogVideo =
      extractMetaTag(html, 'og:video:secure_url') ||
      extractMetaTag(html, 'og:video:url') ||
      extractMetaTag(html, 'og:video');

    if (isDirectHttpsMediaUrl(ogVideo)) {
      return {
        platform: 'instagram',
        streamUrl: ogVideo,
        streamProxyAvailable: false,
        container,
        title: extractMetaTag(html, 'og:title') || undefined,
        thumbnailUrl: extractMetaTag(html, 'og:image') || undefined,
        mirror: 'instagram-client',
      };
    }

    const videoJsonMatch = html.match(/"video_url"\s*:\s*"(https:\/\/[^"]+\.mp4[^"]*)"/i);
    if (videoJsonMatch?.[1]) {
      const cleaned = decodeHtmlEntities(videoJsonMatch[1]);
      if (isDirectHttpsMediaUrl(cleaned)) {
        return {
          platform: 'instagram',
          streamUrl: cleaned,
          streamProxyAvailable: false,
          container,
          title: extractMetaTag(html, 'og:title') || undefined,
          thumbnailUrl: extractMetaTag(html, 'og:image') || undefined,
          mirror: 'instagram-client',
        };
      }
    }
  }

  return null;
}

async function resolveSnapchatClientSide(
  sourceUrl: string,
  container: 'MP4' | 'WEBM' | 'M4A' | 'MP3'
): Promise<ResolvedMediaResult | null> {
  const rawHtml = await fetchHtmlViaCorsProxy(sourceUrl);
  if (!rawHtml) return null;

  const html = decodeHtmlEntities(rawHtml);
  const ogVideo =
    extractMetaTag(html, 'og:video:secure_url') ||
    extractMetaTag(html, 'og:video:url') ||
    extractMetaTag(html, 'og:video');

  let streamUrl: string | null = isDirectHttpsMediaUrl(ogVideo) ? ogVideo : null;

  if (!streamUrl) {
    const nextDataMatch = rawHtml.match(
      /<script[^>]+id=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i
    );
    if (nextDataMatch?.[1]) {
      const decodedJson = decodeHtmlEntities(nextDataMatch[1]);
      const mp4Match =
        decodedJson.match(/https:\/\/[^"'\s<>\\]+\.mp4(?:\?[^"'\s<>\\]*)?/i) ||
        decodedJson.match(/https:\/\/[^"'\s<>\\]+\.sc-cdn\.net\/[^"'\s<>\\]+/i);
      if (mp4Match?.[0] && isDirectHttpsMediaUrl(mp4Match[0])) {
        streamUrl = mp4Match[0];
      }
    }
  }

  if (!streamUrl) {
    const fallbackMatch =
      html.match(/https:\/\/[^"'\s<>\\]+\.sc-cdn\.net\/[^"'\s<>\\]+\.mp4[^"'\s<>\\]*/i) ||
      html.match(/https:\/\/[^"'\s<>\\]+\.mp4(?:\?[^"'\s<>\\]*)?/i);
    if (fallbackMatch?.[0] && isDirectHttpsMediaUrl(fallbackMatch[0])) {
      streamUrl = fallbackMatch[0];
    }
  }

  if (!streamUrl) return null;

  return {
    platform: 'snapchat',
    streamUrl,
    streamProxyAvailable: false,
    container,
    title: extractMetaTag(html, 'og:title') || undefined,
    thumbnailUrl: extractMetaTag(html, 'og:image') || undefined,
    mirror: 'snapchat-client',
  };
}

async function tryApiResolveBonus(params: {
  metadata: MediaMetadata;
  selection: QualitySelection;
  attempt: number;
}): Promise<{ result: ResolvedMediaResult | null; backendOnline: boolean }> {
  const { metadata, selection, attempt } = params;
  try {
    const res = await fetchWithTimeout(
      '/api/resolve',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          url: metadata.url,
          quality: selection.videoQuality,
          isAudio: selection.downloadMode === 'audio',
          videoQuality: selection.videoQuality,
          downloadMode: selection.downloadMode,
          container: selection.container,
          fps: selection.fps,
          attempt,
        }),
      },
      9000
    );

    const backendOnline = res.status !== 404;
    if (!res.ok) return { result: null, backendOnline };
    const data = (await res.json()) as {
      streamUrl?: string;
      container?: 'MP4' | 'WEBM' | 'M4A' | 'MP3';
      title?: string;
      thumbnailUrl?: string;
      mirror?: string;
    };

    if (isDirectHttpsMediaUrl(data.streamUrl)) {
      return {
        backendOnline: true,
        result: {
          platform: metadata.platform,
          streamUrl: data.streamUrl,
          streamProxyAvailable: true,
          container: data.container || selection.container,
          title: data.title,
          thumbnailUrl: data.thumbnailUrl,
          mirror: data.mirror || 'vercel-api',
        },
      };
    }
    return { result: null, backendOnline };
  } catch {
    return { result: null, backendOnline: false };
  }
}

async function runFreshResolution(params: {
  metadata: MediaMetadata;
  selection: QualitySelection;
  attempt: number;
}): Promise<ResolvedMediaResult> {
  const { metadata, selection, attempt } = params;

  // 1. First try /api/resolve (active on Vercel and Express server)
  const { result: apiResult, backendOnline } = await tryApiResolveBonus({
    metadata,
    selection,
    attempt,
  });
  if (apiResult) {
    return apiResult;
  }

  // 2. Direct client-side CORS-compatible resolution
  let clientResult: ResolvedMediaResult | null = null;

  if (metadata.platform === 'youtube') {
    const videoId = metadata.mediaId || extractElevenCharYouTubeId(metadata.url);
    if (videoId) {
      clientResult = await resolveYouTubeClientSide(videoId, selection);
    }
  } else if (metadata.platform === 'pinterest') {
    clientResult = await resolvePinterestClientSide(metadata.url, selection.container);
  } else if (metadata.platform === 'x') {
    const tweetId =
      metadata.mediaId || metadata.url.match(/\/status\/(\d+)/i)?.[1];
    if (tweetId) {
      clientResult = await resolveXClientSide(tweetId, selection);
    }
  } else if (metadata.platform === 'instagram') {
    clientResult = await resolveInstagramClientSide(
      metadata.url,
      metadata.mediaId,
      selection.container
    );
  } else if (metadata.platform === 'snapchat') {
    clientResult = await resolveSnapchatClientSide(metadata.url, selection.container);
  }

  if (clientResult) {
    return {
      ...clientResult,
      streamProxyAvailable: backendOnline,
    };
  }

  throw new Error('Unable to fetch video stream for this link. Please check that the post is public and try again.');
}

function getCacheKey(metadata: MediaMetadata, selection: QualitySelection): string {
  if (metadata.platform !== 'youtube' && selection.downloadMode === 'auto') {
    return `${metadata.url}::auto::default`;
  }
  return `${metadata.url}::${selection.downloadMode}::${selection.videoQuality}::${selection.container}`;
}

export function prefetchMediaResolution(metadata: MediaMetadata): void {
  const defaultSelection: QualitySelection = {
    qualityLabel: '720p HD (MP4)',
    videoQuality: '720',
    downloadMode: 'auto',
    container: 'MP4',
    fps: '30fps',
  };
  const key = getCacheKey(metadata, defaultSelection);
  const existing = preResolveCache.get(key);
  if (existing && existing.expiresAt > Date.now()) {
    return;
  }

  const promise = runFreshResolution({
    metadata,
    selection: defaultSelection,
    attempt: 0,
  }).catch((err) => {
    preResolveCache.delete(key);
    throw err;
  });

  preResolveCache.set(key, {
    expiresAt: Date.now() + PRE_RESOLVE_TTL_MS,
    promise,
  });
}

export async function resolveMediaHybrid(params: {
  metadata: MediaMetadata;
  selection: QualitySelection;
  attempt: number;
}): Promise<ResolvedMediaResult> {
  const { metadata, selection, attempt } = params;
  const key = getCacheKey(metadata, selection);

  if (attempt === 0) {
    const cached = preResolveCache.get(key);
    if (cached && cached.expiresAt > Date.now()) {
      try {
        return await cached.promise;
      } catch {
        preResolveCache.delete(key);
      }
    }
  }

  const promise = runFreshResolution(params).catch((err) => {
    preResolveCache.delete(key);
    throw err;
  });

  preResolveCache.set(key, {
    expiresAt: Date.now() + PRE_RESOLVE_TTL_MS,
    promise,
  });

  return promise;
}
