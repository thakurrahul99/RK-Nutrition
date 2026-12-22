const DEFAULT_BACKEND_ORIGIN = 'https://rk-nutrition.onrender.com';
const UPSTREAM_TIMEOUT_MS = 48000;

const HOP_BY_HOP_HEADERS = new Set([
  'host',
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailers',
  'transfer-encoding',
  'upgrade',
  'content-length',
  'cdn-loop'
]);

/**
 * Cloudflare Pages Function fallback proxy for /api/* requests.
 * Allows the frontend to communicate seamlessly with the Render Express backend
 * even if VITE_API_URL is omitted in Cloudflare Pages build settings.
 */
export async function onRequest(context) {
  const { request, env } = context;
  const incomingUrl = new URL(request.url);
  const rawBackend = (env?.BACKEND_URL || env?.VITE_API_URL || DEFAULT_BACKEND_ORIGIN).trim();
  const backendOrigin = rawBackend.replace(/\/api\/?$/i, '').replace(/\/+$/, '');
  const targetUrl = `${backendOrigin}${incomingUrl.pathname}${incomingUrl.search}`;

  const upstreamHeaders = new Headers();
  for (const [key, value] of request.headers.entries()) {
    const lowerKey = key.toLowerCase();
    // Strip hop-by-hop and Cloudflare edge loop headers before calling Render (also behind Cloudflare)
    if (HOP_BY_HOP_HEADERS.has(lowerKey) || lowerKey.startsWith('cf-')) {
      continue;
    }
    upstreamHeaders.set(key, value);
  }
  upstreamHeaders.set('X-Forwarded-Host', incomingUrl.host);
  upstreamHeaders.set('X-Forwarded-Proto', incomingUrl.protocol.replace(':', ''));

  const method = request.method.toUpperCase();
  const hasBody = method !== 'GET' && method !== 'HEAD';

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);

  try {
    const fetchOptions = {
      method,
      headers: upstreamHeaders,
      redirect: 'manual',
      signal: controller.signal
    };
    if (hasBody) {
      fetchOptions.body = request.body;
      fetchOptions.duplex = 'half';
    }
    const upstreamResponse = await fetch(targetUrl, fetchOptions);

    const responseHeaders = new Headers(upstreamResponse.headers);
    if (!responseHeaders.has('Cache-Control')) {
      responseHeaders.set('Cache-Control', 'no-store');
    }

    return new Response(upstreamResponse.body, {
      status: upstreamResponse.status,
      statusText: upstreamResponse.statusText,
      headers: responseHeaders
    });
  } catch (err) {
    const isTimeout = err?.name === 'AbortError';
    return new Response(
      JSON.stringify({
        success: false,
        code: isTimeout ? 'GATEWAY_TIMEOUT' : 'BAD_GATEWAY',
        error: isTimeout
          ? 'Backend API request timed out while waking up or processing. Please retry.'
          : 'Unable to reach backend API service from Cloudflare edge.'
      }),
      {
        status: isTimeout ? 504 : 502,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store'
        }
      }
    );
  } finally {
    clearTimeout(timer);
  }
}
