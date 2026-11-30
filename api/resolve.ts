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

const COBALT_NODES = [
  'https://api.cobalt.tools/',
  'https://cobalt-api.kwiatekmiki.com/',
  'https://co.wuk.sh/api/json',
];

const PIPED_NODES = [
  'https://pipedapi.kavin.rocks',
  'https://pipedapi.tokhmi.xyz',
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

function normalizeCobaltQuality(rawQuality: string): string {
  const q = rawQuality.toLowerCase();
  if (q === 'best' || q === 'best available') return 'max';
  const match = q.match(/(\d{3,4})/);
  return match ? match[1] : '720';
}

async function tryCobaltNodes(params: {
  targetUrl: string;
  platform: PlatformType;
  selectedQuality: string;
  isAudio: boolean;
  container: 'MP4' | 'WEBM' | 'M4A' | 'MP3';
  mirrorOffset: number;
}): Promise<ResolvedStreamResult | null> {
  const { targetUrl, platform, selectedQuality, isAudio, container, mirrorOffset } = params;
  const videoQuality = normalizeCobaltQuality(selectedQuality);

  const orderedNodes = COBALT_NODES.map(
    (_, idx) => COBALT_NODES[(idx + mirrorOffset) % COBALT_NODES.length]
  );

  for (const endpoint of orderedNodes) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7500);
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          'User-Agent': 'RedSeal/1.0',
        },
        body: JSON.stringify({
          url: targetUrl,
          videoQuality,
          downloadMode: isAudio ? 'audio' : 'auto',
          audioFormat: isAudio ? (container === 'MP3' ? 'mp3' : 'm4a') : undefined,
        }),
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (!res.ok) continue;

      const data = (await res.json()) as {
        status?: string;
        url?: string;
        filename?: string;
        picker?: Array<{ url?: string; type?: string }>;
      };

      const directUrl =
        (typeof data.url === 'string' && data.url.startsWith('https://') ? data.url : null) ||
        data.picker?.find((p) => typeof p.url === 'string' && p.url.startsWith('https://'))?.url ||
        null;

      if (directUrl) {
        return {
          platform,
          streamUrl: directUrl,
          container,
          filename: data.filename,
          mirror: new URL(endpoint).hostname,
        };
      }
    } catch {
      clearTimeout(timer);
    }
  }

  return null;
}

interface PipedStream {
  url?: string;
  format?: string;
  quality?: string;
  mimeType?: string;
  videoOnly?: boolean;
  bitrate?: number;
  fps?: number;
}

async function tryPipedYouTube(params: {
  videoId: string;
  selectedQuality: string;
  isAudio: boolean;
  container: 'MP4' | 'WEBM' | 'M4A' | 'MP3';
  preferredFps: '30fps' | '60fps';
  mirrorOffset: number;
}): Promise<ResolvedStreamResult | null> {
  const { videoId, selectedQuality, isAudio, container, preferredFps, mirrorOffset } = params;
  const orderedNodes = PIPED_NODES.map(
    (_, idx) => PIPED_NODES[(idx + mirrorOffset) % PIPED_NODES.length]
  );

  const targetHeight = (() => {
    const m = selectedQuality.match(/(\d{3,4})/);
    return m ? Number(m[1]) : 1080;
  })();

  for (const base of orderedNodes) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7500);
    try {
      const res = await fetch(`${base}/streams/${encodeURIComponent(videoId)}`, {
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (!res.ok) continue;

      const data = (await res.json()) as {
        title?: string;
        thumbnailUrl?: string;
        videoStreams?: PipedStream[];
        audioStreams?: PipedStream[];
      };

      if (isAudio) {
        const audioStreams = (data.audioStreams || [])
          .filter((s) => typeof s.url === 'string' && s.url.startsWith('https://'))
          .sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0));

        const preferred =
          audioStreams.find((s) =>
            container === 'M4A'
              ? s.mimeType?.includes('mp4') || s.format === 'M4A'
              : s.mimeType?.includes('webm')
          ) || audioStreams[0];

        if (preferred?.url) {
          return {
            platform: 'youtube',
            streamUrl: preferred.url,
            container,
            title: data.title,
            thumbnailUrl: data.thumbnailUrl,
            mirror: new URL(base).hostname,
          };
        }
        continue;
      }

      const videoStreams = (data.videoStreams || []).filter(
        (s) => typeof s.url === 'string' && s.url.startsWith('https://')
      );
      if (videoStreams.length === 0) continue;

      const parseQ = (q?: string): number => {
        const m = q?.match(/(\d{3,4})/);
        return m ? Number(m[1]) : 0;
      };

      const wantFps = preferredFps === '60fps' ? 60 : 30;
      const scored = videoStreams.map((s) => {
        const h = parseQ(s.quality);
        let score = 10000 - Math.abs(h - targetHeight);
        if (h === targetHeight) score += 5000;
        if (!s.videoOnly) score += 2500;
        if (container === 'MP4' && (s.mimeType?.includes('mp4') || s.format === 'MPEG_4')) {
          score += 900;
        }
        if (container === 'WEBM' && (s.mimeType?.includes('webm') || s.format === 'WEBM')) {
          score += 900;
        }
        if ((s.fps || 30) >= 50 && wantFps === 60) score += 300;
        return { stream: s, score };
      });

      scored.sort((a, b) => b.score - a.score);
      const best = scored[0]?.stream;
      if (best?.url) {
        return {
          platform: 'youtube',
          streamUrl: best.url,
          container,
          title: data.title,
          thumbnailUrl: data.thumbnailUrl,
          mirror: new URL(base).hostname,
        };
      }
    } catch {
      clearTimeout(timer);
    }
  }

  return null;
}

async function tryInvidiousYouTube(params: {
  videoId: string;
  selectedQuality: string;
  isAudio: boolean;
  container: 'MP4' | 'WEBM' | 'M4A' | 'MP3';
  preferredFps: '30fps' | '60fps';
}): Promise<ResolvedStreamResult | null> {
  const { videoId, selectedQuality, isAudio, container, preferredFps } = params;
  const targetHeight = (() => {
    const m = selectedQuality.match(/(\d{3,4})/);
    return m ? Number(m[1]) : 720;
  })();

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7500);
  try {
    const res = await fetch(
      `https://inv.nadeko.net/api/v1/videos/${encodeURIComponent(videoId)}`,
      {
        headers: { Accept: 'application/json', 'User-Agent': 'RedSeal/1.0' },
        signal: controller.signal,
      }
    );
    clearTimeout(timer);
    if (!res.ok) return null;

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

    const bestThumb = data.videoThumbnails
      ?.slice()
      .sort((a, b) => (b.width || 0) - (a.width || 0))
      .find((t) => typeof t.url === 'string' && t.url.startsWith('https://'))?.url;

    if (isAudio) {
      const audioList = (data.adaptiveFormats || [])
        .filter((f) => typeof f.url === 'string' && f.url.startsWith('https://') && f.type?.startsWith('audio/'))
        .sort((a, b) => Number(b.bitrate || 0) - Number(a.bitrate || 0));

      const chosen =
        audioList.find((f) =>
          container === 'M4A' ? f.type?.includes('mp4') : f.type?.includes('webm')
        ) || audioList[0];

      if (chosen?.url) {
        return {
          platform: 'youtube',
          streamUrl: chosen.url,
          container,
          title: data.title,
          thumbnailUrl: bestThumb,
          mirror: 'inv.nadeko.net',
        };
      }
      return null;
    }

    const muxed = (data.formatStreams || []).filter(
      (f) => typeof f.url === 'string' && f.url.startsWith('https://')
    );
    const adaptiveVideo = (data.adaptiveFormats || []).filter(
      (f) => typeof f.url === 'string' && f.url.startsWith('https://') && f.type?.startsWith('video/')
    );

    const candidates = [
      ...muxed.map((f) => ({ item: f, isMuxed: true })),
      ...adaptiveVideo.map((f) => ({ item: f, isMuxed: false })),
    ];
    if (candidates.length === 0) return null;

    const wantFps = preferredFps === '60fps' ? 60 : 30;
    const scored = candidates.map(({ item, isMuxed }) => {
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
    if (best?.url) {
      return {
        platform: 'youtube',
        streamUrl: best.url,
        container,
        title: data.title,
        thumbnailUrl: bestThumb,
        mirror: 'inv.nadeko.net',
      };
    }
    return null;
  } catch {
    clearTimeout(timer);
    return null;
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

async function tryInnertubeFallback(params: {
  videoId: string;
  selectedQuality: string;
  isAudio: boolean;
  container: 'MP4' | 'WEBM' | 'M4A' | 'MP3';
  preferredFps: '30fps' | '60fps';
}): Promise<ResolvedStreamResult | null> {
  const { videoId, selectedQuality, isAudio, container, preferredFps } = params;

  const clientProfiles = [
    {
      client: {
        clientName: 'TVHTML5_SIMPLY_EMBEDDED_PLAYER',
        clientVersion: '2.0',
        hl: 'en',
        gl: 'US',
      },
      thirdParty: { embedUrl: 'https://www.youtube.com/' },
      userAgent: 'Mozilla/5.0 (SMART-TV; Linux; Tizen 7.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 TV Safari/537.36',
    },
    {
      client: {
        clientName: 'IOS',
        clientVersion: '19.45.4',
        deviceModel: 'iPhone16,2',
        hl: 'en',
        gl: 'US',
      },
      userAgent: 'com.google.ios.youtube/19.45.4 (iPhone16,2; U; CPU iOS 18_0 like Mac OS X)',
    },
  ];

  const targetHeight = (() => {
    const m = selectedQuality.match(/(\d{3,4})/);
    return m ? Number(m[1]) : 720;
  })();

  for (const profile of clientProfiles) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7500);
    try {
      const res = await fetch('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'User-Agent': profile.userAgent,
        },
        body: JSON.stringify({
          videoId,
          context: {
            client: profile.client,
            ...(profile.thirdParty ? { thirdParty: profile.thirdParty } : {}),
          },
          contentCheckOk: true,
          racyCheckOk: true,
        }),
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (!res.ok) continue;

      const data = (await res.json()) as InnertubePlayerResponse;
      const muxed = (data.streamingData?.formats || []).filter(
        (f) => typeof f.url === 'string' && f.url.startsWith('https://')
      );
      const adaptive = (data.streamingData?.adaptiveFormats || []).filter(
        (f) => typeof f.url === 'string' && f.url.startsWith('https://')
      );

      if (isAudio) {
        const audioList = adaptive
          .filter((f) => f.mimeType?.startsWith('audio/'))
          .sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0));
        const chosen =
          audioList.find((f) =>
            container === 'M4A' ? f.mimeType?.includes('mp4') : f.mimeType?.includes('webm')
          ) || audioList[0];
        if (chosen?.url) {
          return {
            platform: 'youtube',
            streamUrl: chosen.url,
            container,
            title: data.videoDetails?.title,
            mirror: 'youtube-embedded',
          };
        }
        continue;
      }

      const candidates = [
        ...muxed.map((f) => ({ ...f, isMuxed: true })),
        ...adaptive
          .filter((f) => f.mimeType?.startsWith('video/'))
          .map((f) => ({ ...f, isMuxed: false })),
      ];
      if (candidates.length === 0) continue;

      const wantFps = preferredFps === '60fps' ? 60 : 30;
      const scored = candidates.map((f) => {
        const h = f.height || 0;
        let score = 10000 - Math.abs(h - targetHeight);
        if (h === targetHeight) score += 5000;
        if (f.isMuxed) score += 2500;
        if (container === 'MP4' && f.mimeType?.includes('mp4')) score += 900;
        if (container === 'WEBM' && f.mimeType?.includes('webm')) score += 900;
        if ((f.fps || 30) >= 50 && wantFps === 60) score += 300;
        return { item: f, score };
      });
      scored.sort((a, b) => b.score - a.score);
      const best = scored[0]?.item;
      if (best?.url) {
        return {
          platform: 'youtube',
          streamUrl: best.url,
          container,
          title: data.videoDetails?.title,
          mirror: 'youtube-embedded',
        };
      }
    } catch {
      clearTimeout(timer);
    }
  }

  return null;
}

async function tryInstagramHtmlFallback(
  url: string,
  mediaId: string | undefined,
  container: 'MP4' | 'WEBM' | 'M4A' | 'MP3'
): Promise<ResolvedStreamResult | null> {
  const candidates = mediaId
    ? [
        `https://www.instagram.com/reel/${mediaId}/embed/captioned/`,
        `https://www.instagram.com/p/${mediaId}/embed/captioned/`,
        url,
      ]
    : [url];

  for (const target of candidates) {
    const rawHtml = await fetchPublicHtmlFollowingSafeRedirects(
      target,
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1'
    );
    if (!rawHtml) continue;

    const html = decodeHtmlEntities(rawHtml);
    const ogVideo =
      extractMetaTag(html, 'og:video:secure_url') ||
      extractMetaTag(html, 'og:video:url') ||
      extractMetaTag(html, 'og:video');
    if (ogVideo && ogVideo.startsWith('https://') && !/\.m3u8(\?|$)/i.test(ogVideo)) {
      return {
        platform: 'instagram',
        streamUrl: ogVideo,
        container,
        title: extractMetaTag(html, 'og:title') || undefined,
        thumbnailUrl: extractMetaTag(html, 'og:image') || undefined,
        mirror: 'instagram-embed',
      };
    }

    const jsonMatch = html.match(/"video_url"\s*:\s*"(https:\/\/[^"]+\.mp4[^"]*)"/i);
    if (jsonMatch?.[1]) {
      return {
        platform: 'instagram',
        streamUrl: decodeHtmlEntities(jsonMatch[1]),
        container,
        title: extractMetaTag(html, 'og:title') || undefined,
        thumbnailUrl: extractMetaTag(html, 'og:image') || undefined,
        mirror: 'instagram-embed',
      };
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

async function tryPinterestHtmlFallback(
  url: string,
  container: 'MP4' | 'WEBM' | 'M4A' | 'MP3'
): Promise<ResolvedStreamResult | null> {
  const rawHtml = await fetchPublicHtmlFollowingSafeRedirects(url);
  if (!rawHtml) return null;

  const html = decodeHtmlEntities(rawHtml);
  const ogVideo =
    extractMetaTag(html, 'og:video:secure_url') ||
    extractMetaTag(html, 'og:video:url') ||
    extractMetaTag(html, 'og:video');
  const mp4Matches =
    html.match(/https:\/\/v\d*\.pinimg\.com\/videos\/[^"'\s<>\\]+\.mp4(?:\?[^"'\s<>\\]*)?/gi) || [];

  const candidates = new Set<string>();
  if (ogVideo && ogVideo.startsWith('https://') && /\.mp4(\?|$)/i.test(ogVideo)) {
    candidates.add(ogVideo);
  }
  for (const m of mp4Matches) candidates.add(decodeHtmlEntities(m));

  const ranked = Array.from(candidates).sort(
    (a, b) => scorePinterestMp4(b) - scorePinterestMp4(a)
  );
  const best = ranked[0];
  if (!best) return null;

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

function parseResolutionFromVariantUrl(url: string): number {
  const match = url.match(/\/(\d{2,4})x(\d{2,4})\//);
  if (!match) return 0;
  return Math.max(Number(match[1]) || 0, Number(match[2]) || 0);
}

function pickBestXVariant(
  variants: XVideoVariant[],
  selectedQuality: string
): XVideoVariant | null {
  if (variants.length === 0) return null;
  const sorted = [...variants].sort((a, b) => {
    if (b.resolution !== a.resolution) return b.resolution - a.resolution;
    return b.bitrate - a.bitrate;
  });

  const qLower = selectedQuality.toLowerCase();
  if (qLower === 'best' || qLower === 'best available') {
    return sorted[0];
  }

  const targetMatch = qLower.match(/(\d{3,4})/);
  const targetHeight = targetMatch ? Number(targetMatch[1]) : 720;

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

async function tryXTwitterFallback(params: {
  tweetId: string;
  selectedQuality: string;
  container: 'MP4' | 'WEBM' | 'M4A' | 'MP3';
}): Promise<ResolvedStreamResult | null> {
  const { tweetId, selectedQuality, container } = params;

  // 1. FxTwitter API
  {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7500);
    try {
      const res = await fetch(`https://api.fxtwitter.com/status/${encodeURIComponent(tweetId)}`, {
        headers: {
          Accept: 'application/json',
          'User-Agent': 'RedSeal/1.0',
        },
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (res.ok) {
        const data = (await res.json()) as {
          tweet?: {
            text?: string;
            media?: {
              videos?: Array<{
                url?: string;
                thumbnail_url?: string;
                width?: number;
                height?: number;
                formats?: Array<{ url?: string; bitrate?: number; container?: string }>;
              }>;
            };
          };
        };

        const videos = data.tweet?.media?.videos || [];
        const variants: XVideoVariant[] = [];
        let thumb: string | undefined;

        for (const v of videos) {
          if (!thumb && typeof v.thumbnail_url === 'string') {
            thumb = v.thumbnail_url;
          }
          if (Array.isArray(v.formats)) {
            for (const fmt of v.formats) {
              if (
                typeof fmt.url === 'string' &&
                fmt.url.startsWith('https://') &&
                (!fmt.container || fmt.container.toLowerCase() === 'mp4' || fmt.url.includes('.mp4'))
              ) {
                variants.push({
                  url: fmt.url,
                  bitrate: fmt.bitrate || 0,
                  resolution: parseResolutionFromVariantUrl(fmt.url) || v.height || 0,
                });
              }
            }
          }
          if (typeof v.url === 'string' && v.url.startsWith('https://')) {
            variants.push({
              url: v.url,
              bitrate: 0,
              resolution: parseResolutionFromVariantUrl(v.url) || v.height || 0,
            });
          }
        }

        const chosen = pickBestXVariant(variants, selectedQuality);
        if (chosen) {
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
      }
    } catch {
      clearTimeout(timer);
    }
  }

  // 2. Twitter Syndication fallback
  {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7500);
    try {
      const res = await fetch(
        `https://cdn.syndication.twimg.com/tweet-result?id=${encodeURIComponent(tweetId)}&token=x`,
        {
          headers: {
            Accept: 'application/json',
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
          },
          signal: controller.signal,
        }
      );
      clearTimeout(timer);
      if (!res.ok) return null;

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
        if (!thumb && typeof detail.media_url_https === 'string') {
          thumb = detail.media_url_https;
        }
        for (const v of detail.video_info?.variants || []) {
          if (
            typeof v.url === 'string' &&
            v.url.startsWith('https://') &&
            (!v.content_type || v.content_type.includes('mp4'))
          ) {
            variants.push({
              url: v.url,
              bitrate: v.bitrate || 0,
              resolution: parseResolutionFromVariantUrl(v.url),
            });
          }
        }
      }

      if (variants.length === 0 && data.video?.variants) {
        if (!thumb && typeof data.video.poster === 'string') {
          thumb = data.video.poster;
        }
        for (const v of data.video.variants) {
          if (
            typeof v.src === 'string' &&
            v.src.startsWith('https://') &&
            (!v.type || v.type.includes('mp4'))
          ) {
            variants.push({
              url: v.src,
              bitrate: 0,
              resolution: parseResolutionFromVariantUrl(v.src),
            });
          }
        }
      }

      const chosen = pickBestXVariant(variants, selectedQuality);
      if (!chosen) return null;

      const cleanText = data.text?.replace(/https?:\/\/t\.co\/\S+/gi, '').trim();
      return {
        platform: 'x',
        streamUrl: chosen.url,
        container,
        title: cleanText || `X Video (${tweetId})`,
        thumbnailUrl: thumb,
        mirror: 'twimg-syndication',
      };
    } catch {
      clearTimeout(timer);
      return null;
    }
  }
}

async function fetchPublicHtmlFollowingSafeRedirects(
  initialUrl: string,
  userAgent = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36'
): Promise<string | null> {
  let currentUrl = new URL(initialUrl);

  for (let hop = 0; hop < 5; hop++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const res = await fetch(currentUrl.toString(), {
        headers: {
          'User-Agent': userAgent,
          Accept: 'text/html,application/xhtml+xml,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9',
        },
        redirect: 'manual',
        signal: controller.signal,
      });
      clearTimeout(timer);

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
      clearTimeout(timer);
      return null;
    }
  }

  return null;
}

async function trySnapchatHtmlFallback(
  url: string,
  container: 'MP4' | 'WEBM' | 'M4A' | 'MP3'
): Promise<ResolvedStreamResult | null> {
  const rawHtml = await fetchPublicHtmlFollowingSafeRedirects(url);
  if (!rawHtml) return null;

  const html = decodeHtmlEntities(rawHtml);
  const ogVideo =
    extractMetaTag(html, 'og:video:secure_url') ||
    extractMetaTag(html, 'og:video:url') ||
    extractMetaTag(html, 'og:video');

  let streamUrl: string | null =
    ogVideo && ogVideo.startsWith('https://') ? ogVideo : null;

  if (!streamUrl) {
    const nextDataMatch = rawHtml.match(
      /<script[^>]+id=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i
    );
    if (nextDataMatch?.[1]) {
      const decodedJson = decodeHtmlEntities(nextDataMatch[1]);
      const mp4Match =
        decodedJson.match(/https:\/\/[^"'\s<>\\]+\.mp4(?:\?[^"'\s<>\\]*)?/i) ||
        decodedJson.match(/https:\/\/[^"'\s<>\\]+\.sc-cdn\.net\/[^"'\s<>\\]+/i);
      if (mp4Match?.[0]) {
        streamUrl = mp4Match[0];
      }
    }
  }

  if (!streamUrl) {
    const fallbackMatch =
      html.match(/https:\/\/[^"'\s<>\\]+\.sc-cdn\.net\/[^"'\s<>\\]+\.mp4[^"'\s<>\\]*/i) ||
      html.match(/https:\/\/[^"'\s<>\\]+\.mp4(?:\?[^"'\s<>\\]*)?/i);
    if (fallbackMatch?.[0]) {
      streamUrl = fallbackMatch[0];
    }
  }

  if (!streamUrl || !streamUrl.startsWith('https://')) return null;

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
  const mirrorOffset = typeof body.attempt === 'number' ? Math.max(0, body.attempt) : 0;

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

  // 1. Primary: Public Cobalt-Compatible API Nodes
  const cobaltResult = await tryCobaltNodes({
    targetUrl: detected.normalizedUrl,
    platform: detected.platform,
    selectedQuality,
    isAudio,
    container,
    mirrorOffset,
  });
  if (cobaltResult) {
    sendJson(res, 200, cobaltResult);
    return;
  }

  // 2. Secondary: Piped + Invidious + Innertube Fallbacks for YouTube
  if (detected.platform === 'youtube' && detected.mediaId) {
    const pipedResult = await tryPipedYouTube({
      videoId: detected.mediaId,
      selectedQuality,
      isAudio,
      container,
      preferredFps,
      mirrorOffset,
    });
    if (pipedResult) {
      sendJson(res, 200, pipedResult);
      return;
    }

    const invidiousResult = await tryInvidiousYouTube({
      videoId: detected.mediaId,
      selectedQuality,
      isAudio,
      container,
      preferredFps,
    });
    if (invidiousResult) {
      sendJson(res, 200, invidiousResult);
      return;
    }

    const innertubeResult = await tryInnertubeFallback({
      videoId: detected.mediaId,
      selectedQuality,
      isAudio,
      container,
      preferredFps,
    });
    if (innertubeResult) {
      sendJson(res, 200, innertubeResult);
      return;
    }
  }

  // Secondary HTML extractors for Instagram & Pinterest
  if (detected.platform === 'instagram') {
    const igResult = await tryInstagramHtmlFallback(
      detected.normalizedUrl,
      detected.mediaId,
      container
    );
    if (igResult) {
      sendJson(res, 200, igResult);
      return;
    }
  }

  if (detected.platform === 'pinterest') {
    const pinResult = await tryPinterestHtmlFallback(detected.normalizedUrl, container);
    if (pinResult) {
      sendJson(res, 200, pinResult);
      return;
    }
  }

  if (detected.platform === 'x' && detected.mediaId) {
    const xResult = await tryXTwitterFallback({
      tweetId: detected.mediaId,
      selectedQuality,
      container,
    });
    if (xResult) {
      sendJson(res, 200, xResult);
      return;
    }
  }

  if (detected.platform === 'snapchat') {
    const snapResult = await trySnapchatHtmlFallback(detected.normalizedUrl, container);
    if (snapResult) {
      sendJson(res, 200, snapResult);
      return;
    }
  }

  sendJson(res, 503, {
    error: 'Server busy — tap Download again to switch mirror',
  });
}
