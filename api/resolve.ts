import type { IncomingMessage, ServerResponse } from 'node:http';
import net from 'node:net';

type PlatformType = 'youtube' | 'instagram' | 'pinterest' | 'x' | 'snapchat';

interface ReqLike extends IncomingMessage {
  body?: unknown;
}

interface ResLike extends ServerResponse {
  status?: (code: number) => ResLike;
  json?: (data: unknown) => void;
}

interface ResolvedStreamResult {
  platform: PlatformType;
  streamUrl: string;
  container: 'MP4' | 'WEBM' | 'M4A' | 'MP3';
  filename?: string;
  title?: string;
  thumbnailUrl?: string;
  mirror: string;
}

const REQUEST_TIMEOUT_MS = 5000;

const COBALT_NODES = [
  'https://api.cobalt.tools/',
  'https://cobalt-api.kwiatekmiki.com/',
  'https://co.wuk.sh/api/json',
];

const INVIDIOUS_NODES = [
  'https://inv.nadeko.net',
  'https://invidious.nerdvpn.de',
  'https://invidious.jing.rocks',
];

const PIPED_NODES = [
  'https://pipedapi.kavin.rocks',
  'https://pipedapi.adminforge.de',
  'https://api.piped.private.coffee',
];

function sendJson(res: ResLike, statusCode: number, data: unknown): void {
  const statusFn = res.status;
  const jsonFn = res.json;
  if (typeof statusFn === 'function' && typeof jsonFn === 'function') {
    statusFn.call(res, statusCode);
    jsonFn.call(res, data);
    return;
  }
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(data));
}

async function readJsonBody(req: ReqLike): Promise<Record<string, unknown>> {
  if (req.body && typeof req.body === 'object') {
    return req.body as Record<string, unknown>;
  }
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body) as Record<string, unknown>;
    } catch {
      return {};
    }
  }

  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? (JSON.parse(raw) as Record<string, unknown>) : {});
      } catch {
        resolve({});
      }
    });
    req.on('error', () => resolve({}));
  });
}

function isPrivateOrDisallowedHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (
    lower === 'localhost' ||
    lower === '127.0.0.1' ||
    lower === '::1' ||
    lower === '0.0.0.0' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal')
  ) {
    return true;
  }
  if (net.isIP(lower)) {
    if (
      lower.startsWith('10.') ||
      lower.startsWith('192.168.') ||
      lower.startsWith('127.') ||
      lower.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(lower) ||
      lower.startsWith('fc') ||
      lower.startsWith('fd') ||
      lower.startsWith('fe80')
    ) {
      return true;
    }
  }
  return false;
}

function detectSupportedPlatform(rawUrl: string): {
  platform: PlatformType;
  normalizedUrl: string;
  mediaId?: string;
} | null {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return null;
  }
  if (isPrivateOrDisallowedHost(parsed.hostname)) {
    return null;
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');

  if (
    host === 'youtube.com' ||
    host === 'youtu.be' ||
    host === 'music.youtube.com' ||
    host === 'youtube-nocookie.com'
  ) {
    let videoId: string | undefined;
    if (host === 'youtu.be') {
      videoId = parsed.pathname.split('/').filter(Boolean)[0];
    } else {
      videoId = parsed.searchParams.get('v') || undefined;
      if (!videoId) {
        const parts = parsed.pathname.split('/').filter(Boolean);
        if ((parts[0] === 'shorts' || parts[0] === 'embed' || parts[0] === 'live') && parts[1]) {
          videoId = parts[1];
        }
      }
    }
    return {
      platform: 'youtube',
      normalizedUrl: parsed.toString(),
      mediaId: videoId,
    };
  }

  if (host === 'instagram.com' || host === 'instagr.am') {
    const parts = parsed.pathname.split('/').filter(Boolean);
    const mediaId = parts[1] || parts[0];
    return {
      platform: 'instagram',
      normalizedUrl: parsed.toString(),
      mediaId,
    };
  }

  if (
    host === 'pin.it' ||
    host === 'pinterest.com' ||
    /^[a-z]{2}\.pinterest\.com$/.test(host) ||
    host.endsWith('.pinterest.com')
  ) {
    const parts = parsed.pathname.split('/').filter(Boolean);
    const pinIdx = parts.indexOf('pin');
    const mediaId = pinIdx >= 0 ? parts[pinIdx + 1] : parts[0];
    return {
      platform: 'pinterest',
      normalizedUrl: parsed.toString(),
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
    const match = parsed.pathname.match(/\/status\/(\d+)/i);
    if (match?.[1]) {
      return {
        platform: 'x',
        normalizedUrl: parsed.toString(),
        mediaId: match[1],
      };
    }
  }

  if (
    host === 'snapchat.com' ||
    host === 't.snapchat.com' ||
    host === 'story.snapchat.com' ||
    host.endsWith('.snapchat.com')
  ) {
    const parts = parsed.pathname.split('/').filter(Boolean);
    const mediaId = parts[parts.length - 1];
    return {
      platform: 'snapchat',
      normalizedUrl: parsed.toString(),
      mediaId,
    };
  }

  return null;
}

function isDirectHttpsMedia(url: unknown): url is string {
  return (
    typeof url === 'string' &&
    url.startsWith('https://') &&
    !/\.m3u8(\?|$)/i.test(url)
  );
}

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

async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = REQUEST_TIMEOUT_MS
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function parseTargetHeight(rawQuality: string): number {
  const q = rawQuality.toLowerCase();
  if (q === 'max' || q === 'best' || q === 'best available') return 1080;
  const match = q.match(/(\d{3,4})/);
  return match ? Number(match[1]) : 720;
}

function normalizeCobaltQuality(rawQuality: string): string {
  const q = rawQuality.toLowerCase();
  if (q === 'best' || q === 'best available' || q === 'max') return 'max';
  const match = q.match(/(\d{3,4})/);
  return match ? match[1] : '720';
}

async function querySingleCobaltNode(params: {
  endpoint: string;
  targetUrl: string;
  platform: PlatformType;
  selectedQuality: string;
  isAudio: boolean;
  container: 'MP4' | 'WEBM' | 'M4A' | 'MP3';
}): Promise<ResolvedStreamResult> {
  const { endpoint, targetUrl, platform, selectedQuality, isAudio, container } = params;
  const res = await fetchWithTimeout(endpoint, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'User-Agent': 'RedSeal/1.0',
    },
    body: JSON.stringify({
      url: targetUrl,
      videoQuality: normalizeCobaltQuality(selectedQuality),
      downloadMode: isAudio ? 'audio' : 'auto',
      audioFormat: isAudio ? (container === 'MP3' ? 'mp3' : 'm4a') : undefined,
    }),
  });

  if (!res.ok) {
    throw new Error(`Cobalt HTTP ${res.status}`);
  }

  const data = (await res.json()) as {
    status?: string;
    url?: string;
    filename?: string;
    picker?: Array<{ url?: string; type?: string }>;
  };

  const directUrl =
    (isDirectHttpsMedia(data.url) ? data.url : null) ||
    data.picker?.find((p) => isDirectHttpsMedia(p.url))?.url ||
    null;

  if (!directUrl) {
    throw new Error('Cobalt missing URL');
  }

  return {
    platform,
    streamUrl: directUrl,
    container,
    filename: data.filename,
    mirror: new URL(endpoint).hostname,
  };
}

// Method A: YouTube Watch Page VISITOR_DATA + Parallel Innertube IOS & ANDROID_VR
async function fetchYouTubeVisitorData(videoId: string): Promise<string | undefined> {
  try {
    const res = await fetchWithTimeout(
      `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}&hl=en`,
      {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          Accept: 'text/html,application/xhtml+xml,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9',
        },
      }
    );
    if (!res.ok) return undefined;
    const html = await res.text();
    const match = html.match(/"VISITOR_DATA"\s*:\s*"([^"]+)"/);
    return match?.[1];
  } catch {
    return undefined;
  }
}

interface InnertubeFormat {
  itag?: number;
  url?: string;
  mimeType?: string;
  height?: number;
  fps?: number;
  bitrate?: number;
}

interface InnertubePlayerResponse {
  videoDetails?: {
    title?: string;
  };
  streamingData?: {
    formats?: InnertubeFormat[];
    adaptiveFormats?: InnertubeFormat[];
  };
}

async function queryInnertubeClient(params: {
  videoId: string;
  visitorData?: string;
  selectedQuality: string;
  isAudio: boolean;
  container: 'MP4' | 'WEBM' | 'M4A' | 'MP3';
  preferredFps: '30fps' | '60fps';
  profile: 'IOS' | 'ANDROID_VR';
}): Promise<ResolvedStreamResult> {
  const { videoId, visitorData, selectedQuality, isAudio, container, preferredFps, profile } = params;

  const clientConfig =
    profile === 'IOS'
      ? {
          client: {
            clientName: 'IOS',
            clientVersion: '19.29.1',
            deviceMake: 'Apple',
            deviceModel: 'iPhone16,2',
            osName: 'iPhone',
            osVersion: '17.5.1',
            hl: 'en',
            gl: 'US',
          },
          userAgent: 'com.google.ios.youtube/19.29.1 (iPhone16,2; U; CPU iOS 17_5_1 like Mac OS X)',
        }
      : {
          client: {
            clientName: 'ANDROID_VR',
            clientVersion: '1.56.21',
            deviceMake: 'Oculus',
            deviceModel: 'Quest 3',
            osName: 'Android',
            osVersion: '12L',
            androidSdkVersion: 32,
            hl: 'en',
            gl: 'US',
          },
          userAgent:
            'com.google.android.apps.youtube.vr.oculus/1.56.21 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip',
        };

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    'User-Agent': clientConfig.userAgent,
  };
  if (visitorData) {
    headers['X-Goog-Visitor-Id'] = visitorData;
  }

  const res = await fetchWithTimeout(
    'https://www.youtube.com/youtubei/v1/player?prettyPrint=false',
    {
      method: 'POST',
      headers,
      body: JSON.stringify({
        videoId,
        context: {
          client: clientConfig.client,
        },
        contentCheckOk: true,
        racyCheckOk: true,
      }),
    }
  );

  if (!res.ok) {
    throw new Error(`Innertube ${profile} HTTP ${res.status}`);
  }

  const data = (await res.json()) as InnertubePlayerResponse;
  const muxed = (data.streamingData?.formats || []).filter((f) => isDirectHttpsMedia(f.url));
  const adaptive = (data.streamingData?.adaptiveFormats || []).filter((f) =>
    isDirectHttpsMedia(f.url)
  );

  if (isAudio) {
    const audioList = adaptive
      .filter((f) => f.mimeType?.startsWith('audio/'))
      .sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0));

    const chosen =
      audioList.find((f) =>
        container === 'M4A' ? f.mimeType?.includes('mp4') : f.mimeType?.includes('webm')
      ) || audioList[0];

    if (!chosen?.url) {
      throw new Error(`Innertube ${profile} no audio`);
    }

    return {
      platform: 'youtube',
      streamUrl: chosen.url,
      container,
      title: data.videoDetails?.title,
      thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      mirror: `innertube-${profile.toLowerCase()}`,
    };
  }

  // Strongly prioritize muxed MP4 (video+audio) so 480p/1080p always matches a playable MP4 stream
  const targetHeight = parseTargetHeight(selectedQuality);
  const wantFps = preferredFps === '60fps' ? 60 : 30;

  const pool =
    muxed.length > 0
      ? muxed.map((f) => ({ ...f, isMuxed: true }))
      : adaptive
          .filter((f) => f.mimeType?.startsWith('video/'))
          .map((f) => ({ ...f, isMuxed: false }));

  if (pool.length === 0) {
    throw new Error(`Innertube ${profile} no video formats`);
  }

  const scored = pool.map((f) => {
    const h = f.height || 0;
    let score = 10000 - Math.abs(h - targetHeight);
    if (h === targetHeight) score += 5000;
    if (f.isMuxed) score += 4500;
    if (container === 'MP4' && f.mimeType?.includes('mp4')) score += 1200;
    if (container === 'WEBM' && f.mimeType?.includes('webm')) score += 1200;
    if ((f.fps || 30) >= 50 && wantFps === 60) score += 300;
    return { item: f, score };
  });

  scored.sort((a, b) => b.score - a.score);
  const best = scored[0]?.item;
  if (!best?.url) {
    throw new Error(`Innertube ${profile} no matching stream`);
  }

  return {
    platform: 'youtube',
    streamUrl: best.url,
    container,
    title: data.videoDetails?.title,
    thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    mirror: `innertube-${profile.toLowerCase()}`,
  };
}

async function resolveYouTubeViaVisitorDataAndInnertube(params: {
  videoId: string;
  selectedQuality: string;
  isAudio: boolean;
  container: 'MP4' | 'WEBM' | 'M4A' | 'MP3';
  preferredFps: '30fps' | '60fps';
}): Promise<ResolvedStreamResult> {
  const visitorData = await fetchYouTubeVisitorData(params.videoId);
  return Promise.any([
    queryInnertubeClient({ ...params, visitorData, profile: 'IOS' }),
    queryInnertubeClient({ ...params, visitorData, profile: 'ANDROID_VR' }),
  ]);
}

// Method B: Parallel Invidious & Piped Instances
async function queryInvidiousNode(params: {
  baseUrl: string;
  videoId: string;
  selectedQuality: string;
  isAudio: boolean;
  container: 'MP4' | 'WEBM' | 'M4A' | 'MP3';
  preferredFps: '30fps' | '60fps';
}): Promise<ResolvedStreamResult> {
  const { baseUrl, videoId, selectedQuality, isAudio, container, preferredFps } = params;
  const res = await fetchWithTimeout(
    `${baseUrl}/api/v1/videos/${encodeURIComponent(videoId)}`,
    { headers: { Accept: 'application/json', 'User-Agent': 'RedSeal/1.0' } }
  );
  if (!res.ok) {
    throw new Error(`Invidious HTTP ${res.status}`);
  }

  const data = (await res.json()) as {
    title?: string;
    videoThumbnails?: Array<{ url?: string; width?: number }>;
    formatStreams?: Array<{
      url?: string;
      type?: string;
      qualityLabel?: string;
      resolution?: string;
      container?: string;
      fps?: number;
    }>;
    adaptiveFormats?: Array<{
      url?: string;
      type?: string;
      qualityLabel?: string;
      resolution?: string;
      container?: string;
      bitrate?: string | number;
      fps?: number;
    }>;
  };

  const bestThumb =
    data.videoThumbnails
      ?.slice()
      .sort((a, b) => (b.width || 0) - (a.width || 0))
      .find((t) => typeof t.url === 'string' && t.url.startsWith('https://'))?.url ||
    `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

  if (isAudio) {
    const audioList = (data.adaptiveFormats || [])
      .filter((f) => isDirectHttpsMedia(f.url) && f.type?.startsWith('audio/'))
      .sort((a, b) => Number(b.bitrate || 0) - Number(a.bitrate || 0));

    const chosen =
      audioList.find((f) =>
        container === 'M4A' ? f.type?.includes('mp4') : f.type?.includes('webm')
      ) || audioList[0];

    if (!chosen?.url) {
      throw new Error('Invidious no audio');
    }

    return {
      platform: 'youtube',
      streamUrl: chosen.url,
      container,
      title: data.title,
      thumbnailUrl: bestThumb,
      mirror: new URL(baseUrl).hostname,
    };
  }

  const muxed = (data.formatStreams || []).filter((f) => isDirectHttpsMedia(f.url));
  const adaptiveVideo = (data.adaptiveFormats || []).filter(
    (f) => isDirectHttpsMedia(f.url) && f.type?.startsWith('video/')
  );

  const pool =
    muxed.length > 0
      ? muxed.map((item) => ({ item, isMuxed: true }))
      : adaptiveVideo.map((item) => ({ item, isMuxed: false }));

  if (pool.length === 0) {
    throw new Error('Invidious no video formats');
  }

  const targetHeight = parseTargetHeight(selectedQuality);
  const wantFps = preferredFps === '60fps' ? 60 : 30;
  const scored = pool.map(({ item, isMuxed }) => {
    const qStr = item.resolution || item.qualityLabel || '';
    const qMatch = qStr.match(/(\d{3,4})/);
    const h = qMatch ? Number(qMatch[1]) : 0;
    let score = 10000 - Math.abs(h - targetHeight);
    if (h === targetHeight) score += 5000;
    if (isMuxed) score += 4500;
    if (container === 'MP4' && (item.container?.toLowerCase() === 'mp4' || item.type?.includes('mp4'))) {
      score += 1200;
    }
    if (container === 'WEBM' && (item.container?.toLowerCase() === 'webm' || item.type?.includes('webm'))) {
      score += 1200;
    }
    if ((item.fps || 30) >= 50 && wantFps === 60) score += 300;
    return { item, score };
  });

  scored.sort((a, b) => b.score - a.score);
  const best = scored[0]?.item;
  if (!best?.url) {
    throw new Error('Invidious no match');
  }

  return {
    platform: 'youtube',
    streamUrl: best.url,
    container,
    title: data.title,
    thumbnailUrl: bestThumb,
    mirror: new URL(baseUrl).hostname,
  };
}

async function queryPipedNode(params: {
  baseUrl: string;
  videoId: string;
  selectedQuality: string;
  isAudio: boolean;
  container: 'MP4' | 'WEBM' | 'M4A' | 'MP3';
  preferredFps: '30fps' | '60fps';
}): Promise<ResolvedStreamResult> {
  const { baseUrl, videoId, selectedQuality, isAudio, container, preferredFps } = params;
  const res = await fetchWithTimeout(
    `${baseUrl}/streams/${encodeURIComponent(videoId)}`,
    { headers: { Accept: 'application/json' } }
  );
  if (!res.ok) {
    throw new Error(`Piped HTTP ${res.status}`);
  }

  const data = (await res.json()) as {
    title?: string;
    thumbnailUrl?: string;
    videoStreams?: Array<{
      url?: string;
      format?: string;
      quality?: string;
      mimeType?: string;
      videoOnly?: boolean;
      bitrate?: number;
      fps?: number;
    }>;
    audioStreams?: Array<{
      url?: string;
      format?: string;
      mimeType?: string;
      bitrate?: number;
    }>;
  };

  if (isAudio) {
    const audioStreams = (data.audioStreams || [])
      .filter((s) => isDirectHttpsMedia(s.url))
      .sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0));

    const preferred =
      audioStreams.find((s) =>
        container === 'M4A'
          ? s.mimeType?.includes('mp4') || s.format === 'M4A'
          : s.mimeType?.includes('webm')
      ) || audioStreams[0];

    if (!preferred?.url) {
      throw new Error('Piped no audio');
    }

    return {
      platform: 'youtube',
      streamUrl: preferred.url,
      container,
      title: data.title,
      thumbnailUrl: data.thumbnailUrl,
      mirror: new URL(baseUrl).hostname,
    };
  }

  const videoStreams = (data.videoStreams || []).filter((s) => isDirectHttpsMedia(s.url));
  const muxed = videoStreams.filter((s) => !s.videoOnly);
  const pool = muxed.length > 0 ? muxed : videoStreams;
  if (pool.length === 0) {
    throw new Error('Piped no video');
  }

  const targetHeight = parseTargetHeight(selectedQuality);
  const wantFps = preferredFps === '60fps' ? 60 : 30;
  const scored = pool.map((s) => {
    const m = s.quality?.match(/(\d{3,4})/);
    const h = m ? Number(m[1]) : 0;
    let score = 10000 - Math.abs(h - targetHeight);
    if (h === targetHeight) score += 5000;
    if (!s.videoOnly) score += 4500;
    if (container === 'MP4' && (s.mimeType?.includes('mp4') || s.format === 'MPEG_4')) {
      score += 1200;
    }
    if (container === 'WEBM' && (s.mimeType?.includes('webm') || s.format === 'WEBM')) {
      score += 1200;
    }
    if ((s.fps || 30) >= 50 && wantFps === 60) score += 300;
    return { stream: s, score };
  });

  scored.sort((a, b) => b.score - a.score);
  const best = scored[0]?.stream;
  if (!best?.url) {
    throw new Error('Piped no match');
  }

  return {
    platform: 'youtube',
    streamUrl: best.url,
    container,
    title: data.title,
    thumbnailUrl: data.thumbnailUrl,
    mirror: new URL(baseUrl).hostname,
  };
}

// Safe redirect-following HTML fetch for Pinterest, Instagram & Snapchat
async function fetchPublicHtmlFollowingSafeRedirects(
  initialUrl: string,
  userAgent = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
): Promise<string | null> {
  let currentUrl = new URL(initialUrl);

  for (let hop = 0; hop < 5; hop++) {
    try {
      const res = await fetchWithTimeout(currentUrl.toString(), {
        headers: {
          'User-Agent': userAgent,
          Accept: 'text/html,application/xhtml+xml,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9',
        },
        redirect: 'manual',
      });

      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get('location');
        if (!loc) return null;
        const next = new URL(loc, currentUrl);
        if (
          (next.protocol !== 'https:' && next.protocol !== 'http:') ||
          isPrivateOrDisallowedHost(next.hostname)
        ) {
          return null;
        }
        currentUrl = next;
        continue;
      }

      if (!res.ok) return null;
      return await res.text();
    } catch {
      return null;
    }
  }

  return null;
}

function scorePinterestMp4(url: string): number {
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

async function resolvePinterestHtml(
  url: string,
  container: 'MP4' | 'WEBM' | 'M4A' | 'MP3'
): Promise<ResolvedStreamResult> {
  const rawHtml = await fetchPublicHtmlFollowingSafeRedirects(url);
  if (!rawHtml) throw new Error('Pinterest HTML unreachable');

  const html = decodeHtmlEntities(rawHtml);
  const ogVideo =
    extractMetaTag(html, 'og:video:secure_url') ||
    extractMetaTag(html, 'og:video:url') ||
    extractMetaTag(html, 'og:video');

  const mp4Matches =
    html.match(/https:\/\/v\d*\.pinimg\.com\/videos\/[^"'\s<>\\]+\.mp4(?:\?[^"'\s<>\\]*)?/gi) ||
    [];

  const candidates = new Set<string>();
  if (isDirectHttpsMedia(ogVideo) && /\.mp4(\?|$)/i.test(ogVideo)) {
    candidates.add(ogVideo);
  }
  for (const m of mp4Matches) {
    const clean = decodeHtmlEntities(m);
    if (isDirectHttpsMedia(clean)) candidates.add(clean);
  }

  const ranked = Array.from(candidates).sort(
    (a, b) => scorePinterestMp4(b) - scorePinterestMp4(a)
  );
  const best = ranked[0];
  if (!best) throw new Error('Pinterest no MP4 stream');

  return {
    platform: 'pinterest',
    streamUrl: best,
    container,
    title: extractMetaTag(html, 'og:title') || undefined,
    thumbnailUrl: extractMetaTag(html, 'og:image') || undefined,
    mirror: 'pinterest-html',
  };
}

interface XVideoVariant {
  url: string;
  bitrate: number;
  resolution: number;
}

function parseXVariantResolution(url: string): number {
  const match = url.match(/\/(\d{2,4})x(\d{2,4})\//);
  if (!match) return 0;
  return Math.max(Number(match[1]) || 0, Number(match[2]) || 0);
}

function pickBestXVariant(variants: XVideoVariant[], selectedQuality: string): XVideoVariant | null {
  if (variants.length === 0) return null;
  const sorted = [...variants].sort((a, b) => {
    if (b.resolution !== a.resolution) return b.resolution - a.resolution;
    return b.bitrate - a.bitrate;
  });

  const qLower = selectedQuality.toLowerCase();
  if (qLower === 'best' || qLower === 'best available' || qLower === 'max') {
    return sorted[0];
  }

  const targetHeight = parseTargetHeight(selectedQuality);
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

async function resolveXViaFxTwitter(params: {
  tweetId: string;
  selectedQuality: string;
  container: 'MP4' | 'WEBM' | 'M4A' | 'MP3';
}): Promise<ResolvedStreamResult> {
  const { tweetId, selectedQuality, container } = params;
  const res = await fetchWithTimeout(
    `https://api.fxtwitter.com/status/${encodeURIComponent(tweetId)}`,
    { headers: { Accept: 'application/json', 'User-Agent': 'RedSeal/1.0' } }
  );
  if (!res.ok) throw new Error(`FxTwitter HTTP ${res.status}`);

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

  const variants: XVideoVariant[] = [];
  let thumb: string | undefined;

  for (const v of data.tweet?.media?.videos || []) {
    if (!thumb && typeof v.thumbnail_url === 'string') thumb = v.thumbnail_url;
    for (const fmt of v.formats || []) {
      if (
        isDirectHttpsMedia(fmt.url) &&
        (!fmt.container || fmt.container.toLowerCase() === 'mp4' || fmt.url.includes('.mp4'))
      ) {
        variants.push({
          url: fmt.url,
          bitrate: fmt.bitrate || 0,
          resolution: parseXVariantResolution(fmt.url) || v.height || 0,
        });
      }
    }
    if (isDirectHttpsMedia(v.url)) {
      variants.push({
        url: v.url,
        bitrate: 0,
        resolution: parseXVariantResolution(v.url) || v.height || 0,
      });
    }
  }

  const chosen = pickBestXVariant(variants, selectedQuality);
  if (!chosen) throw new Error('FxTwitter no MP4 variant');

  const cleanText = data.tweet?.text?.replace(/https?:\/\/t\.co\/\S+/gi, '').trim();
  return {
    platform: 'x',
    streamUrl: chosen.url,
    container,
    title: cleanText || `X Video (${tweetId})`,
    thumbnailUrl: thumb,
    mirror: 'fxtwitter',
  };
}

async function resolveXViaSyndication(params: {
  tweetId: string;
  selectedQuality: string;
  container: 'MP4' | 'WEBM' | 'M4A' | 'MP3';
}): Promise<ResolvedStreamResult> {
  const { tweetId, selectedQuality, container } = params;
  const res = await fetchWithTimeout(
    `https://cdn.syndication.twimg.com/tweet-result?id=${encodeURIComponent(tweetId)}&token=x`,
    {
      headers: {
        Accept: 'application/json',
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      },
    }
  );
  if (!res.ok) throw new Error(`Syndication HTTP ${res.status}`);

  const data = (await res.json()) as {
    text?: string;
    mediaDetails?: Array<{
      media_url_https?: string;
      video_info?: {
        variants?: Array<{ url?: string; content_type?: string; bitrate?: number }>;
      };
    }>;
    video?: {
      poster?: string;
      variants?: Array<{ src?: string; type?: string }>;
    };
  };

  const variants: XVideoVariant[] = [];
  let thumb: string | undefined;

  for (const detail of data.mediaDetails || []) {
    if (!thumb && typeof detail.media_url_https === 'string') thumb = detail.media_url_https;
    for (const v of detail.video_info?.variants || []) {
      if (
        isDirectHttpsMedia(v.url) &&
        (!v.content_type || v.content_type.includes('mp4'))
      ) {
        variants.push({
          url: v.url,
          bitrate: v.bitrate || 0,
          resolution: parseXVariantResolution(v.url),
        });
      }
    }
  }

  if (variants.length === 0 && data.video?.variants) {
    if (!thumb && typeof data.video.poster === 'string') thumb = data.video.poster;
    for (const v of data.video.variants) {
      if (isDirectHttpsMedia(v.src) && (!v.type || v.type.includes('mp4'))) {
        variants.push({
          url: v.src,
          bitrate: 0,
          resolution: parseXVariantResolution(v.src),
        });
      }
    }
  }

  const chosen = pickBestXVariant(variants, selectedQuality);
  if (!chosen) throw new Error('Syndication no MP4 variant');

  const cleanText = data.text?.replace(/https?:\/\/t\.co\/\S+/gi, '').trim();
  return {
    platform: 'x',
    streamUrl: chosen.url,
    container,
    title: cleanText || `X Video (${tweetId})`,
    thumbnailUrl: thumb,
    mirror: 'twimg-syndication',
  };
}

async function resolveInstagramHtml(
  url: string,
  mediaId: string | undefined,
  container: 'MP4' | 'WEBM' | 'M4A' | 'MP3'
): Promise<ResolvedStreamResult> {
  const mobileUa =
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
  const candidates = mediaId
    ? [
        `https://www.instagram.com/reel/${mediaId}/embed/captioned/`,
        `https://www.instagram.com/p/${mediaId}/embed/captioned/`,
        url,
      ]
    : [url];

  for (const target of candidates) {
    const rawHtml = await fetchPublicHtmlFollowingSafeRedirects(target, mobileUa);
    if (!rawHtml) continue;

    const html = decodeHtmlEntities(rawHtml);
    const ogVideo =
      extractMetaTag(html, 'og:video:secure_url') ||
      extractMetaTag(html, 'og:video:url') ||
      extractMetaTag(html, 'og:video');
    if (isDirectHttpsMedia(ogVideo)) {
      return {
        platform: 'instagram',
        streamUrl: ogVideo,
        container,
        title: extractMetaTag(html, 'og:title') || undefined,
        thumbnailUrl: extractMetaTag(html, 'og:image') || undefined,
        mirror: 'instagram-html',
      };
    }

    const jsonMatch = html.match(/"video_url"\s*:\s*"(https:\/\/[^"]+\.mp4[^"]*)"/i);
    if (jsonMatch?.[1]) {
      const cleaned = decodeHtmlEntities(jsonMatch[1]);
      if (isDirectHttpsMedia(cleaned)) {
        return {
          platform: 'instagram',
          streamUrl: cleaned,
          container,
          title: extractMetaTag(html, 'og:title') || undefined,
          thumbnailUrl: extractMetaTag(html, 'og:image') || undefined,
          mirror: 'instagram-html',
        };
      }
    }
  }

  throw new Error('Instagram no MP4 stream');
}

async function resolveSnapchatHtml(
  url: string,
  container: 'MP4' | 'WEBM' | 'M4A' | 'MP3'
): Promise<ResolvedStreamResult> {
  const mobileUa =
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
  const rawHtml = await fetchPublicHtmlFollowingSafeRedirects(url, mobileUa);
  if (!rawHtml) throw new Error('Snapchat HTML unreachable');

  const html = decodeHtmlEntities(rawHtml);
  const ogVideo =
    extractMetaTag(html, 'og:video:secure_url') ||
    extractMetaTag(html, 'og:video:url') ||
    extractMetaTag(html, 'og:video');

  let streamUrl: string | null = isDirectHttpsMedia(ogVideo) ? ogVideo : null;

  if (!streamUrl) {
    const nextDataMatch = rawHtml.match(
      /<script[^>]+id=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i
    );
    if (nextDataMatch?.[1]) {
      const decodedJson = decodeHtmlEntities(nextDataMatch[1]);
      const mp4Match =
        decodedJson.match(/https:\/\/[^"'\s<>\\]+\.mp4(?:\?[^"'\s<>\\]*)?/i) ||
        decodedJson.match(/https:\/\/[^"'\s<>\\]+\.sc-cdn\.net\/[^"'\s<>\\]+/i);
      if (mp4Match?.[0] && isDirectHttpsMedia(mp4Match[0])) {
        streamUrl = mp4Match[0];
      }
    }
  }

  if (!streamUrl) {
    const fallbackMatch =
      html.match(/https:\/\/[^"'\s<>\\]+\.sc-cdn\.net\/[^"'\s<>\\]+\.mp4[^"'\s<>\\]*/i) ||
      html.match(/https:\/\/[^"'\s<>\\]+\.mp4(?:\?[^"'\s<>\\]*)?/i);
    if (fallbackMatch?.[0] && isDirectHttpsMedia(fallbackMatch[0])) {
      streamUrl = fallbackMatch[0];
    }
  }

  if (!streamUrl) throw new Error('Snapchat no MP4 stream');

  return {
    platform: 'snapchat',
    streamUrl,
    container,
    title: extractMetaTag(html, 'og:title') || undefined,
    thumbnailUrl: extractMetaTag(html, 'og:image') || undefined,
    mirror: 'snapchat-html',
  };
}

export default async function handler(req: ReqLike, res: ResLike): Promise<void> {
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed. Use POST.' });
    return;
  }

  const body = await readJsonBody(req);
  const rawUrl = typeof body.url === 'string' ? body.url.trim() : '';
  const selectedQuality =
    typeof body.quality === 'string'
      ? body.quality.trim()
      : typeof body.videoQuality === 'string'
        ? body.videoQuality.trim()
        : '720';
  const isAudio =
    typeof body.isAudio === 'boolean' ? body.isAudio : body.downloadMode === 'audio';
  const rawContainer = typeof body.container === 'string' ? body.container.toUpperCase() : 'MP4';
  const container: 'MP4' | 'WEBM' | 'M4A' | 'MP3' =
    rawContainer === 'WEBM' || rawContainer === 'M4A' || rawContainer === 'MP3'
      ? rawContainer
      : isAudio
        ? 'M4A'
        : 'MP4';
  const preferredFps: '30fps' | '60fps' = body.fps === '60fps' ? '60fps' : '30fps';

  if (!rawUrl) {
    sendJson(res, 400, { error: 'Please provide a media URL.' });
    return;
  }

  const detected = detectSupportedPlatform(rawUrl);
  if (!detected) {
    sendJson(res, 400, {
      error: 'Please enter a valid YouTube, Instagram, Pinterest, X, or Snapchat link.',
    });
    return;
  }

  const tasks: Array<Promise<ResolvedStreamResult>> = [
    ...COBALT_NODES.map((endpoint) =>
      querySingleCobaltNode({
        endpoint,
        targetUrl: detected.normalizedUrl,
        platform: detected.platform,
        selectedQuality,
        isAudio,
        container,
      })
    ),
  ];

  if (detected.platform === 'youtube' && detected.mediaId) {
    const videoId = detected.mediaId;
    tasks.push(
      resolveYouTubeViaVisitorDataAndInnertube({
        videoId,
        selectedQuality,
        isAudio,
        container,
        preferredFps,
      }),
      ...INVIDIOUS_NODES.map((baseUrl) =>
        queryInvidiousNode({
          baseUrl,
          videoId,
          selectedQuality,
          isAudio,
          container,
          preferredFps,
        })
      ),
      ...PIPED_NODES.map((baseUrl) =>
        queryPipedNode({
          baseUrl,
          videoId,
          selectedQuality,
          isAudio,
          container,
          preferredFps,
        })
      )
    );
  } else if (detected.platform === 'pinterest') {
    tasks.push(resolvePinterestHtml(detected.normalizedUrl, container));
  } else if (detected.platform === 'x' && detected.mediaId) {
    const tweetId = detected.mediaId;
    tasks.push(
      resolveXViaFxTwitter({ tweetId, selectedQuality, container }),
      resolveXViaSyndication({ tweetId, selectedQuality, container })
    );
  } else if (detected.platform === 'instagram') {
    tasks.push(resolveInstagramHtml(detected.normalizedUrl, detected.mediaId, container));
  } else if (detected.platform === 'snapchat') {
    tasks.push(resolveSnapchatHtml(detected.normalizedUrl, container));
  }

  try {
    const winner = await Promise.any(tasks);
    sendJson(res, 200, winner);
  } catch {
    sendJson(res, 422, {
      error: 'Unable to fetch video stream for this link. Please verify the post is public and try again.',
    });
  }
}
