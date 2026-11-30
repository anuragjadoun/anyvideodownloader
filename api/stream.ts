import type { IncomingMessage, ServerResponse } from 'node:http';
import net from 'node:net';
import { Readable } from 'node:stream';
import type { ReadableStream as NodeWebReadableStream } from 'node:stream/web';

interface ReqLike extends IncomingMessage {
  query?: Record<string, unknown>;
}

interface ResLike extends ServerResponse {
  status?: (code: number) => ResLike;
  json?: (data: unknown) => void;
}

function sendError(res: ResLike, statusCode: number, message: string): void {
  const statusFn = res.status;
  const jsonFn = res.json;
  if (typeof statusFn === 'function' && typeof jsonFn === 'function') {
    statusFn.call(res, statusCode);
    jsonFn.call(res, { error: message });
    return;
  }
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify({ error: message }));
}

function isAllowedMediaHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();

  // Block raw IP addresses, localhost, and internal hosts
  if (
    net.isIP(lower) ||
    lower === 'localhost' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal')
  ) {
    return false;
  }

  const allowedSuffixes = [
    '.googlevideo.com',
    '.youtube.com',
    '.ytimg.com',
    '.cdninstagram.com',
    '.fbcdn.net',
    '.pinimg.com',
  ];

  const extraHost = (() => {
    const raw = process.env.RESOLVER_API_URL?.trim();
    if (!raw) return null;
    try {
      const parsed = new URL(raw);
      return parsed.protocol === 'https:' ? parsed.hostname.toLowerCase() : null;
    } catch {
      return null;
    }
  })();

  if (extraHost && lower === extraHost) {
    return true;
  }

  return allowedSuffixes.some((suffix) => lower === suffix.slice(1) || lower.endsWith(suffix));
}

function validateStreamUrl(rawUrl: string): URL | null {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:') {
    return null;
  }
  if (!isAllowedMediaHost(parsed.hostname)) {
    return null;
  }
  return parsed;
}

function sanitizeDownloadFilename(rawName: string): string {
  const cleaned = rawName
    .replace(/[\r\n\x00-\x1f"\\/:*?<>|]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 96);
  return cleaned || 'redseal-media.mp4';
}

function getRefererForHost(hostname: string): string {
  const lower = hostname.toLowerCase();
  if (lower.endsWith('pinimg.com')) return 'https://www.pinterest.com/';
  if (lower.endsWith('cdninstagram.com') || lower.endsWith('fbcdn.net')) {
    return 'https://www.instagram.com/';
  }
  return 'https://www.youtube.com/';
}

export default async function handler(req: ReqLike, res: ResLike): Promise<void> {
  if (req.method !== 'GET') {
    sendError(res, 405, 'Method not allowed. Use GET.');
    return;
  }

  const reqUrl = new URL(req.url || '/', 'http://localhost');
  const rawTarget =
    (typeof req.query?.url === 'string' ? req.query.url : reqUrl.searchParams.get('url')) || '';
  const rawFilename =
    (typeof req.query?.filename === 'string'
      ? req.query.filename
      : reqUrl.searchParams.get('filename')) || 'redseal-media.mp4';

  const validatedUrl = validateStreamUrl(rawTarget);
  if (!validatedUrl) {
    sendError(res, 400, 'Invalid or disallowed HTTPS media host.');
    return;
  }

  const filename = sanitizeDownloadFilename(rawFilename);
  let currentUrl = validatedUrl;

  try {
    // Follow up to 3 redirects manually while validating every hop against the HTTPS media allowlist
    let upstream: Response | null = null;
    for (let hop = 0; hop < 4; hop++) {
      const response = await fetch(currentUrl.toString(), {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
          Referer: getRefererForHost(currentUrl.hostname),
          Accept: '*/*',
        },
        redirect: 'manual',
      });

      if (response.status >= 300 && response.status < 400) {
        const loc = response.headers.get('location');
        if (!loc) {
          sendError(res, 502, 'Upstream redirect missing Location header.');
          return;
        }
        const nextUrl = validateStreamUrl(new URL(loc, currentUrl).toString());
        if (!nextUrl) {
          sendError(res, 403, 'Blocked redirect to disallowed host.');
          return;
        }
        currentUrl = nextUrl;
        continue;
      }

      upstream = response;
      break;
    }

    if (!upstream || !upstream.ok || !upstream.body) {
      sendError(res, upstream?.status || 502, 'Upstream media stream unavailable.');
      return;
    }

    const contentType = upstream.headers.get('content-type') || 'application/octet-stream';
    const contentLength = upstream.headers.get('content-length');

    res.statusCode = 200;
    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Cache-Control', 'no-store');
    if (contentLength) {
      res.setHeader('Content-Length', contentLength);
    }

    const nodeStream = Readable.fromWeb(upstream.body as unknown as NodeWebReadableStream);
    nodeStream.on('error', () => {
      if (!res.writableEnded) res.end();
    });
    res.on('close', () => {
      nodeStream.destroy();
    });
    nodeStream.pipe(res);
  } catch {
    if (!res.headersSent) {
      sendError(res, 502, 'Failed to stream media from upstream CDN.');
    } else if (!res.writableEnded) {
      res.end();
    }
  }
}
