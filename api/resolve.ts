import type { IncomingMessage, ServerResponse } from 'node:http';
import net from 'node:net';

type PlatformType = 'youtube' | 'instagram' | 'pinterest';

interface ResolvedFormatOption {
  id: string;
  label: string;
  resolution: string;
  container: 'MP4' | 'WEBM' | 'M4A' | 'MP3';
  kind: 'video' | 'audio';
  fps?: '30fps' | '60fps';
  hasAudio?: boolean;
  bitrateLabel?: string;
  url: string;
}

interface ResolveResponseBody {
  platform: PlatformType;
  mediaKindLabel: string;
  title: string;
  author: string;
  durationSeconds: number;
  durationLabel: string;
  thumbnailUrl: string;
  sourceUrl: string;
  formats: ResolvedFormatOption[];
}

interface ReqLike extends IncomingMessage {
  body?: unknown;
}

interface ResLike extends ServerResponse {
  status?: (code: number) => ResLike;
  json?: (data: unknown) => void;
}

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
  mediaKindLabel: string;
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
  const path = parsed.pathname.toLowerCase();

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
    const isShorts = path.includes('/shorts/');
    return {
      platform: 'youtube',
      normalizedUrl: parsed.toString(),
      mediaKindLabel: isShorts ? 'YouTube Shorts' : 'YouTube Video',
      mediaId: videoId,
    };
  }

  if (host === 'instagram.com' || host === 'instagr.am') {
    const parts = parsed.pathname.split('/').filter(Boolean);
    const isReel = path.includes('/reel/') || path.includes('/reels/');
    const mediaId = parts[1] || parts[0];
    return {
      platform: 'instagram',
      normalizedUrl: parsed.toString(),
      mediaKindLabel: isReel ? 'Instagram Reel' : 'Instagram Post',
      mediaId,
    };
  }

  if (host === 'pin.it' || host === 'pinterest.com' || /^[a-z]{2}\.pinterest\.com$/.test(host) || host.endsWith('.pinterest.com')) {
    const parts = parsed.pathname.split('/').filter(Boolean);
    const pinIdx = parts.indexOf('pin');
    const mediaId = pinIdx >= 0 ? parts[pinIdx + 1] : parts[0];
    return {
      platform: 'pinterest',
      normalizedUrl: parsed.toString(),
      mediaKindLabel: 'Pinterest Video',
      mediaId,
    };
  }

  return null;
}

function formatDuration(seconds: number): string {
  if (!seconds || seconds <= 0) return '0:00';
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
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

interface InnertubeFormat {
  itag?: number;
  url?: string;
  mimeType?: string;
  width?: number;
  height?: number;
  fps?: number;
  bitrate?: number;
  qualityLabel?: string;
  audioQuality?: string;
}

interface InnertubePlayerResponse {
  playabilityStatus?: {
    status?: string;
    reason?: string;
  };
  videoDetails?: {
    title?: string;
    author?: string;
    lengthSeconds?: string;
    thumbnail?: {
      thumbnails?: Array<{ url?: string; width?: number }>;
    };
  };
  streamingData?: {
    formats?: InnertubeFormat[];
    adaptiveFormats?: InnertubeFormat[];
  };
}

async function resolveWithExternalService(
  endpoint: string,
  url: string,
  platform: PlatformType,
  mediaKindLabel: string
): Promise<ResolveResponseBody | null> {
  let parsedEndpoint: URL;
  try {
    parsedEndpoint = new URL(endpoint);
  } catch {
    return null;
  }
  if (parsedEndpoint.protocol !== 'https:' && parsedEndpoint.protocol !== 'http:') {
    return null;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(parsedEndpoint.toString(), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ url }),
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return null;

    const data = (await res.json()) as {
      title?: string;
      author?: string;
      thumbnailUrl?: string;
      thumbnail?: string;
      durationSeconds?: number;
      url?: string;
      downloadUrl?: string;
      formats?: ResolvedFormatOption[];
    };

    if (Array.isArray(data.formats) && data.formats.length > 0) {
      const durationSeconds = Number(data.durationSeconds || 0);
      return {
        platform,
        mediaKindLabel,
        title: data.title || 'Media Video',
        author: data.author || platform,
        durationSeconds,
        durationLabel: formatDuration(durationSeconds),
        thumbnailUrl: data.thumbnailUrl || data.thumbnail || '',
        sourceUrl: url,
        formats: data.formats,
      };
    }

    const directUrl = data.url || data.downloadUrl;
    if (directUrl) {
      const durationSeconds = Number(data.durationSeconds || 0);
      return {
        platform,
        mediaKindLabel,
        title: data.title || 'Media Video',
        author: data.author || platform,
        durationSeconds,
        durationLabel: formatDuration(durationSeconds),
        thumbnailUrl: data.thumbnailUrl || data.thumbnail || '',
        sourceUrl: url,
        formats: [
          {
            id: 'best-mp4',
            label: 'Best Available (MP4)',
            resolution: 'Best Available',
            container: 'MP4',
            kind: 'video',
            fps: '30fps',
            hasAudio: true,
            url: directUrl,
          },
          {
            id: 'audio-m4a',
            label: 'M4A (High Quality Audio)',
            resolution: 'Audio',
            container: 'M4A',
            kind: 'audio',
            url: directUrl,
          },
        ],
      };
    }
    return null;
  } catch {
    clearTimeout(timer);
    return null;
  }
}

async function resolveYouTube(
  url: string,
  mediaKindLabel: string,
  videoId?: string
): Promise<{ ok: true; data: ResolveResponseBody } | { ok: false; status: number; message: string }> {
  if (!videoId) {
    return { ok: false, status: 400, message: 'Could not find a valid YouTube video ID in this URL.' };
  }

  // Fetch oEmbed metadata in parallel for reliable title/author/thumbnail
  const oembedPromise = fetch(
    `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}&format=json`
  )
    .then((r) => (r.ok ? (r.json() as Promise<{ title?: string; author_name?: string; thumbnail_url?: string }>) : null))
    .catch(() => null);

  const clientProfiles = [
    {
      clientName: 'ANDROID',
      clientVersion: '19.44.38',
      androidSdkVersion: 34,
      userAgent: 'com.google.android.youtube/19.44.38 (Linux; U; Android 14) gzip',
    },
    {
      clientName: 'IOS',
      clientVersion: '19.45.4',
      deviceModel: 'iPhone16,2',
      userAgent: 'com.google.ios.youtube/19.45.4 (iPhone16,2; U; CPU iOS 18_0 like Mac OS X)',
    },
  ];

  let playerData: InnertubePlayerResponse | null = null;
  let lastRestrictionMessage: string | null = null;

  for (const profile of clientProfiles) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    try {
      const res = await fetch('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': profile.userAgent,
          Accept: 'application/json',
        },
        body: JSON.stringify({
          videoId,
          context: {
            client: {
              hl: 'en',
              gl: 'US',
              ...profile,
            },
          },
          contentCheckOk: true,
          racyCheckOk: true,
        }),
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (!res.ok) continue;

      const json = (await res.json()) as InnertubePlayerResponse;
      const playStatus = json.playabilityStatus?.status;
      const reason = json.playabilityStatus?.reason || '';

      if (playStatus === 'LOGIN_REQUIRED' || /age|sign in/i.test(reason)) {
        lastRestrictionMessage = reason || 'This YouTube video is age-restricted or requires sign-in.';
        continue;
      }
      if (playStatus === 'UNPLAYABLE' || /country|region|available/i.test(reason)) {
        lastRestrictionMessage = reason || 'This YouTube video is region-blocked or unavailable.';
        continue;
      }

      const rawFormats = [
        ...(json.streamingData?.formats || []),
        ...(json.streamingData?.adaptiveFormats || []),
      ].filter((f) => typeof f.url === 'string' && f.url.startsWith('https://'));

      if (rawFormats.length > 0) {
        playerData = json;
        break;
      }

      if (reason) {
        lastRestrictionMessage = reason;
      }
    } catch {
      clearTimeout(timer);
    }
  }

  // HTML ytInitialPlayerResponse fallback if Innertube returned no direct URLs
  if (!playerData) {
    try {
      const htmlRes = await fetch(`https://www.youtube.com/watch?v=${videoId}&hl=en`, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
          'Accept-Language': 'en-US,en;q=0.9',
        },
      });
      if (htmlRes.ok) {
        const html = await htmlRes.text();
        const match = html.match(/var\s+ytInitialPlayerResponse\s*=\s*(\{.+?\});\s*(?:var|<\/script>)/s);
        if (match?.[1]) {
          const parsed = JSON.parse(match[1]) as InnertubePlayerResponse;
          const playStatus = parsed.playabilityStatus?.status;
          const reason = parsed.playabilityStatus?.reason || '';
          if (playStatus === 'LOGIN_REQUIRED' || /age|sign in/i.test(reason)) {
            lastRestrictionMessage = reason || 'This YouTube video is age-restricted or requires sign-in.';
          } else if (playStatus === 'UNPLAYABLE' || /country|region/i.test(reason)) {
            lastRestrictionMessage = reason || 'This YouTube video is region-blocked or unavailable.';
          } else {
            const rawFormats = [
              ...(parsed.streamingData?.formats || []),
              ...(parsed.streamingData?.adaptiveFormats || []),
            ].filter((f) => typeof f.url === 'string' && f.url.startsWith('https://'));
            if (rawFormats.length > 0) {
              playerData = parsed;
            }
          }
        }
      }
    } catch {
      // ignore fallback parse errors
    }
  }

  const oembed = await oembedPromise;

  if (!playerData) {
    return {
      ok: false,
      status: 422,
      message:
        lastRestrictionMessage ||
        'YouTube did not expose direct playable streams for this video (it may be age-restricted, region-blocked, or live).',
    };
  }

  const muxed = (playerData.streamingData?.formats || []).filter(
    (f) => typeof f.url === 'string' && f.url.startsWith('https://')
  );
  const adaptive = (playerData.streamingData?.adaptiveFormats || []).filter(
    (f) => typeof f.url === 'string' && f.url.startsWith('https://')
  );

  const formats: ResolvedFormatOption[] = [];

  // Map video streams (prefer muxed MP4 for 360p/720p, and adaptive MP4/WEBM for higher/other resolutions)
  const videoCandidates = [
    ...muxed.map((f) => ({ ...f, isMuxed: true })),
    ...adaptive
      .filter((f) => f.mimeType?.startsWith('video/'))
      .map((f) => ({ ...f, isMuxed: false })),
  ];

  // Sort muxed first, then MP4 over WEBM, then higher resolution
  videoCandidates.sort((a, b) => {
    if (a.isMuxed !== b.isMuxed) return a.isMuxed ? -1 : 1;
    const aMp4 = a.mimeType?.includes('video/mp4') ? 1 : 0;
    const bMp4 = b.mimeType?.includes('video/mp4') ? 1 : 0;
    if (aMp4 !== bMp4) return bMp4 - aMp4;
    return (b.height || 0) - (a.height || 0);
  });

  const seenVideoKeys = new Set<string>();
  for (const item of videoCandidates) {
    if (!item.url) continue;
    const height = item.height || 0;
    const resStr = height > 0 ? `${height}p` : item.qualityLabel?.replace(/p.*/, 'p') || 'SD';
    const container: 'MP4' | 'WEBM' = item.mimeType?.includes('webm') ? 'WEBM' : 'MP4';
    const fps: '30fps' | '60fps' = (item.fps || 30) >= 50 ? '60fps' : '30fps';
    const key = `${resStr}-${container}-${fps}`;
    if (seenVideoKeys.has(key)) continue;
    seenVideoKeys.add(key);

    formats.push({
      id: `yt-${item.itag || key}`,
      label: `${resStr} (${container})`,
      resolution: resStr,
      container,
      kind: 'video',
      fps,
      hasAudio: item.isMuxed,
      bitrateLabel: item.bitrate ? `${Math.round(item.bitrate / 1000)} kbps` : undefined,
      url: item.url,
    });
  }

  // Map audio streams (M4A and WEBM/MP3)
  const audioCandidates = adaptive
    .filter((f) => f.mimeType?.startsWith('audio/'))
    .sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0));

  const m4aAudio = audioCandidates.find((f) => f.mimeType?.includes('audio/mp4')) || audioCandidates[0];
  if (m4aAudio?.url) {
    formats.push({
      id: `yt-audio-m4a-${m4aAudio.itag || '140'}`,
      label: 'M4A (High Quality Audio)',
      resolution: 'Audio',
      container: 'M4A',
      kind: 'audio',
      bitrateLabel: m4aAudio.bitrate ? `${Math.round(m4aAudio.bitrate / 1000)} kbps` : '128 kbps',
      url: m4aAudio.url,
    });
  }

  const altAudio = audioCandidates.find((f) => f.mimeType?.includes('audio/webm')) || m4aAudio;
  if (altAudio?.url) {
    formats.push({
      id: `yt-audio-mp3-${altAudio.itag || '251'}`,
      label: 'MP3 (Audio)',
      resolution: 'Audio',
      container: 'MP3',
      kind: 'audio',
      bitrateLabel: altAudio.bitrate ? `${Math.round(altAudio.bitrate / 1000)} kbps` : '160 kbps',
      url: altAudio.url,
    });
  }

  const durationSeconds = Number(playerData.videoDetails?.lengthSeconds || 0);
  const thumbs = playerData.videoDetails?.thumbnail?.thumbnails || [];
  const bestThumb =
    thumbs.sort((a, b) => (b.width || 0) - (a.width || 0))[0]?.url ||
    oembed?.thumbnail_url ||
    `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

  return {
    ok: true,
    data: {
      platform: 'youtube',
      mediaKindLabel,
      title: playerData.videoDetails?.title || oembed?.title || 'YouTube Video',
      author: playerData.videoDetails?.author || oembed?.author_name || 'YouTube Creator',
      durationSeconds,
      durationLabel: formatDuration(durationSeconds),
      thumbnailUrl: bestThumb,
      sourceUrl: url,
      formats,
    },
  };
}

async function resolveInstagram(
  url: string,
  mediaKindLabel: string,
  mediaId?: string
): Promise<{ ok: true; data: ResolveResponseBody } | { ok: false; status: number; message: string }> {
  const candidates = mediaId
    ? [
        `https://www.instagram.com/reel/${mediaId}/embed/captioned/`,
        `https://www.instagram.com/p/${mediaId}/embed/captioned/`,
        url,
      ]
    : [url];

  const headers = {
    'User-Agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
    Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'en-US,en;q=0.9',
  };

  let bestTitle = '';
  let bestAuthor = 'Instagram';
  let bestThumb = '';
  const foundVideos = new Set<string>();
  let sawLoginWall = false;

  for (const target of candidates) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    try {
      const res = await fetch(target, { headers, redirect: 'follow', signal: controller.signal });
      clearTimeout(timer);
      if (!res.ok) continue;

      const html = await res.text();
      const normalized = decodeHtmlEntities(html);

      if (/login_required|"require_login":true/i.test(normalized)) {
        sawLoginWall = true;
      }

      const ogVideo =
        extractMetaTag(normalized, 'og:video:secure_url') ||
        extractMetaTag(normalized, 'og:video:url') ||
        extractMetaTag(normalized, 'og:video');
      if (ogVideo && ogVideo.startsWith('https://')) {
        foundVideos.add(ogVideo);
      }

      const jsonVideoMatches =
        normalized.match(/"video_url"\s*:\s*"(https:\/\/[^"]+\.mp4[^"]*)"/gi) || [];
      for (const m of jsonVideoMatches) {
        const inner = m.match(/"(https:\/\/[^"]+)"/);
        if (inner?.[1]) {
          foundVideos.add(decodeHtmlEntities(inner[1]));
        }
      }

      const cdnMp4Matches =
        normalized.match(/https:\/\/[^"'\s<>\\]+(?:cdninstagram\.com|fbcdn\.net)[^"'\s<>\\]+\.mp4[^"'\s<>\\]*/gi) ||
        [];
      for (const m of cdnMp4Matches) {
        foundVideos.add(decodeHtmlEntities(m));
      }

      if (!bestThumb) {
        bestThumb =
          extractMetaTag(normalized, 'og:image') ||
          extractMetaTag(normalized, 'twitter:image') ||
          '';
      }
      if (!bestTitle) {
        const ogTitle = extractMetaTag(normalized, 'og:title');
        if (ogTitle && !/^instagram$/i.test(ogTitle)) {
          bestTitle = ogTitle;
        }
      }

      const authorMatch = normalized.match(/"username"\s*:\s*"([^"]+)"/i);
      if (authorMatch?.[1]) {
        bestAuthor = `@${authorMatch[1]}`;
      }

      if (foundVideos.size > 0) break;
    } catch {
      clearTimeout(timer);
    }
  }

  if (foundVideos.size === 0) {
    return {
      ok: false,
      status: 422,
      message: sawLoginWall
        ? 'Instagram requested authentication for this post or it belongs to a private account.'
        : 'Could not extract a direct video stream from this Instagram URL. Make sure the Reel or video post is public and try again.',
    };
  }

  const videoUrls = Array.from(foundVideos);
  const primaryUrl = videoUrls[0];

  const formats: ResolvedFormatOption[] = [
    {
      id: 'ig-best-mp4',
      label: 'Best Available (MP4)',
      resolution: '1080p',
      container: 'MP4',
      kind: 'video',
      fps: '30fps',
      hasAudio: true,
      url: primaryUrl,
    },
    {
      id: 'ig-720-mp4',
      label: '720p HD (MP4)',
      resolution: '720p',
      container: 'MP4',
      kind: 'video',
      fps: '30fps',
      hasAudio: true,
      url: videoUrls[1] || primaryUrl,
    },
    {
      id: 'ig-audio-m4a',
      label: 'M4A (High Quality Audio)',
      resolution: 'Audio',
      container: 'M4A',
      kind: 'audio',
      url: primaryUrl,
    },
  ];

  return {
    ok: true,
    data: {
      platform: 'instagram',
      mediaKindLabel,
      title: bestTitle || (mediaId ? `${mediaKindLabel} (${mediaId})` : mediaKindLabel),
      author: bestAuthor,
      durationSeconds: 0,
      durationLabel: 'Reel',
      thumbnailUrl: bestThumb,
      sourceUrl: url,
      formats,
    },
  };
}

async function resolvePinterest(
  url: string,
  mediaKindLabel: string,
  mediaId?: string
): Promise<{ ok: true; data: ResolveResponseBody } | { ok: false; status: number; message: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);

  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
      },
      redirect: 'follow',
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!res.ok) {
      return {
        ok: false,
        status: 422,
        message: `Pinterest returned HTTP ${res.status} for this link.`,
      };
    }

    const html = decodeHtmlEntities(await res.text());
    const ogVideo =
      extractMetaTag(html, 'og:video:secure_url') ||
      extractMetaTag(html, 'og:video:url') ||
      extractMetaTag(html, 'og:video');

    const mp4Matches = html.match(/https:\/\/v1?\.pinimg\.com\/videos\/[^"'\s<>\\]+\.mp4/gi) || [];
    const candidateUrls = new Set<string>();
    if (ogVideo && /\.mp4(\?|$)/i.test(ogVideo)) {
      candidateUrls.add(ogVideo);
    }
    for (const m of mp4Matches) {
      candidateUrls.add(decodeHtmlEntities(m));
    }

    if (candidateUrls.size === 0) {
      return {
        ok: false,
        status: 422,
        message: 'No downloadable MP4 video stream was found on this Pinterest pin.',
      };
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
    const seenRes = new Set<string>();
    for (const item of ranked) {
      if (seenRes.has(item.resolution)) continue;
      seenRes.add(item.resolution);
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
      extractMetaTag(html, 'og:title') || extractMetaTag(html, 'twitter:title');
    const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
    const rawTitle = ogTitle || (titleMatch?.[1] ? decodeHtmlEntities(titleMatch[1]) : '');
    const cleanTitle =
      rawTitle && !/^pinterest$/i.test(rawTitle)
        ? rawTitle.replace(/\s*\|\s*Pinterest\s*$/i, '').trim()
        : mediaId
          ? `Pinterest Video #${mediaId}`
          : 'Pinterest Video';

    const thumb =
      extractMetaTag(html, 'og:image') || extractMetaTag(html, 'twitter:image') || '';

    return {
      ok: true,
      data: {
        platform: 'pinterest',
        mediaKindLabel,
        title: cleanTitle,
        author: 'Pinterest',
        durationSeconds: 0,
        durationLabel: 'Video',
        thumbnailUrl: thumb,
        sourceUrl: url,
        formats,
      },
    };
  } catch {
    clearTimeout(timer);
    return {
      ok: false,
      status: 502,
      message: 'Timed out while fetching the Pinterest pin.',
    };
  }
}

export default async function handler(req: ReqLike, res: ResLike): Promise<void> {
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed. Use POST.' });
    return;
  }

  const body = await readJsonBody(req);
  const rawUrl = typeof body.url === 'string' ? body.url.trim() : '';

  if (!rawUrl) {
    sendJson(res, 400, { error: 'Please provide a media URL.' });
    return;
  }

  const detected = detectSupportedPlatform(rawUrl);
  if (!detected) {
    sendJson(res, 400, {
      error: 'Please enter a valid YouTube, Instagram, or Pinterest URL.',
    });
    return;
  }

  // Optional external yt-dlp / Cobalt service override
  const externalResolver = process.env.RESOLVER_API_URL?.trim();
  if (externalResolver) {
    const externalResult = await resolveWithExternalService(
      externalResolver,
      detected.normalizedUrl,
      detected.platform,
      detected.mediaKindLabel
    );
    if (externalResult) {
      sendJson(res, 200, externalResult);
      return;
    }
  }

  const result =
    detected.platform === 'youtube'
      ? await resolveYouTube(detected.normalizedUrl, detected.mediaKindLabel, detected.mediaId)
      : detected.platform === 'instagram'
        ? await resolveInstagram(detected.normalizedUrl, detected.mediaKindLabel, detected.mediaId)
        : await resolvePinterest(detected.normalizedUrl, detected.mediaKindLabel, detected.mediaId);

  if (!result.ok) {
    sendJson(res, result.status, { error: result.message });
    return;
  }

  sendJson(res, 200, result.data);
}
