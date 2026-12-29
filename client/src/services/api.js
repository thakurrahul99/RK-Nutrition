// Centralized API Service Client for RK Nutrition Dual-Admin System

const getNormalizedApiBase = () => {
  let envBase = (typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_URL)
    ? String(import.meta.env.VITE_API_URL).trim()
    : '';

  if (!envBase) {
    return '/api';
  }

  envBase = envBase.replace(/\/+$/, '');
  if (!envBase.endsWith('/api')) {
    envBase = `${envBase}/api`;
  }
  return envBase;
};

const API_BASE = getNormalizedApiBase();
const DEFAULT_TIMEOUT_MS = 25000;
const AUTH_PUBLIC_ENDPOINTS = new Set([
  '/auth/login',
  '/login',
  '/auth/register',
  '/register',
  '/auth/forgot-password',
  '/forgot-password',
  '/auth/reset-password',
  '/reset-password'
]);

const canUseSameOriginProxyFallback = () => {
  if (typeof window === 'undefined') return false;
  const host = String(window.location?.hostname || '').toLowerCase();
  return (
    API_BASE !== '/api' &&
    host !== 'localhost' &&
    host !== '127.0.0.1' &&
    !host.endsWith('.vercel.app')
  );
};

const isHibernatingOrUpstream429 = (res, rawText = '') => {
  if (res.status !== 429) return false;
  const routing = String(res.headers.get('x-render-routing') || '').toLowerCase();
  if (routing.includes('hibernate') || routing.includes('rate-limited')) return true;
  const lower = String(rawText || '').trim().toLowerCase();
  return lower === 'too many requests' || lower.startsWith('too many requests');
};

export const getAuthToken = () => {
  try {
    return sessionStorage.getItem('rk_auth_token') || localStorage.getItem('rk_auth_token') || '';
  } catch {
    return '';
  }
};

export const setAuthToken = (token, useSessionOnly = false) => {
  try {
    if (!token) {
      sessionStorage.removeItem('rk_auth_token');
      localStorage.removeItem('rk_auth_token');
      return;
    }
    if (useSessionOnly) {
      sessionStorage.setItem('rk_auth_token', token);
      localStorage.removeItem('rk_auth_token');
    } else {
      localStorage.setItem('rk_auth_token', token);
      sessionStorage.removeItem('rk_auth_token');
    }
  } catch {
    // Ignore storage errors
  }
};

/**
 * Generates a cryptographically random idempotency key for safe retries on orders, payments, and refunds.
 */
export const createIdempotencyKey = (prefix = 'rk') => {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return `${prefix}_${crypto.randomUUID()}`;
    }
  } catch {
    // fallback below
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
};

const sleepWithAbort = (ms, signal) =>
  new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new DOMException('Aborted', 'AbortError'));
    const timer = setTimeout(resolve, ms);
    if (signal) {
      signal.addEventListener(
        'abort',
        () => {
          clearTimeout(timer);
          reject(new DOMException('Aborted', 'AbortError'));
        },
        { once: true }
      );
    }
  });

export async function apiRequest(endpoint, options = {}) {
  const token = getAuthToken();
  const method = String(options.method || 'GET').toUpperCase();
  const timeoutMs = Number(options.timeoutMs) > 0 ? Number(options.timeoutMs) : DEFAULT_TIMEOUT_MS;
  const externalSignal = options.signal || null;

  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {})
  };

  if (options.idempotencyKey && !headers['Idempotency-Key']) {
    headers['Idempotency-Key'] = options.idempotencyKey;
  }

  if (token && !AUTH_PUBLIC_ENDPOINTS.has(endpoint.startsWith('/') ? endpoint : `/${endpoint}`)) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  if (options.body instanceof FormData) {
    delete headers['Content-Type'];
  }

  const cleanEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;

  // Only retry idempotent GET requests by default (or explicit mutations carrying an Idempotency-Key + retry: true)
  const isSafeToRetry =
    options.retry !== false &&
    (method === 'GET' || (Boolean(headers['Idempotency-Key']) && options.retry === true));
  const maxAttempts = isSafeToRetry ? Math.min(3, Math.max(1, Number(options.retries ?? (method === 'GET' ? 2 : 1)) + 1)) : 1;

  const baseCandidates = canUseSameOriginProxyFallback() ? [API_BASE, '/api'] : [API_BASE];
  let activeBaseIndex = 0;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    if (externalSignal?.aborted) {
      return { success: false, status: 499, aborted: true, error: 'Request cancelled.' };
    }

    const controller = new AbortController();
    let timedOut = false;

    const onExternalAbort = () => controller.abort(externalSignal?.reason);
    if (externalSignal) {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }

    const timeoutTimer = setTimeout(() => {
      timedOut = true;
      controller.abort(new Error('Request timeout'));
    }, timeoutMs);

    try {
      const fetchOpts = { ...options };
      delete fetchOpts.timeoutMs;
      delete fetchOpts.retry;
      delete fetchOpts.retries;
      delete fetchOpts.idempotencyKey;

      const currentBase = baseCandidates[activeBaseIndex] || API_BASE;
      const res = await fetch(`${currentBase}${cleanEndpoint}`, {
        ...fetchOpts,
        method,
        headers,
        signal: controller.signal
      });

      clearTimeout(timeoutTimer);
      if (externalSignal) externalSignal.removeEventListener('abort', onExternalAbort);

      const contentType = String(res.headers.get('content-type') || '').toLowerCase();
      const rawText = await res.text().catch(() => '');
      let data = {};
      let invalidJsonResponse = false;

      if (rawText) {
        try {
          data = JSON.parse(rawText);
        } catch {
          invalidJsonResponse = true;
        }
      }

      if (res.ok && (invalidJsonResponse || (contentType.includes('text/html') && !contentType.includes('json')))) {
        return {
          success: false,
          status: 502,
          code: 'INVALID_API_RESPONSE',
          error: 'API endpoint returned HTML instead of JSON. Please check your custom domain API routing or VITE_API_URL.'
        };
      }

      const hibernating429 = isHibernatingOrUpstream429(res, rawText);

      // Retry transient 502/503/504 (and upstream 429 wakeups) for safe operations
      if (!res.ok && ([502, 503, 504].includes(res.status) || hibernating429) && attempt < maxAttempts) {
        await sleepWithAbort(hibernating429 ? 1000 * attempt : 350 * attempt, externalSignal);
        continue;
      }

      if (!res.ok) {
        if (hibernating429 || data.code === 'UPSTREAM_HIBERNATING') {
          return {
            success: false,
            status: 429,
            code: 'UPSTREAM_HIBERNATING',
            error: data.error || 'Backend server on Render is currently waking up or rate-limited (429). Please wait 15–30 seconds and try again.'
          };
        }

        const defaultError = res.status === 404
          ? 'Service endpoint not found (404). Please verify your connection or try again.'
          : `Request failed with status ${res.status}`;
        const errMessage = data.error || defaultError;
        const lowerErr = String(errMessage).toLowerCase();
        const isInvalidSessionResponse =
          Boolean(headers['Authorization']) &&
          (res.status === 401 ||
            (res.status === 403 &&
              (lowerErr.includes('invalid or expired session token') ||
                lowerErr.includes('inactive, logged out'))));

        if (isInvalidSessionResponse && typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('rk:auth-invalid', {
            detail: { status: res.status, error: errMessage }
          }));
        }

        return {
          success: false,
          status: res.status,
          timedOut: res.status === 504,
          code: data.code || null,
          latestProduct: data.latestProduct || null,
          error: errMessage
        };
      }

      return {
        success: true,
        status: res.status,
        ...data
      };
    } catch (err) {
      clearTimeout(timeoutTimer);
      if (externalSignal) externalSignal.removeEventListener('abort', onExternalAbort);

      if (err?.name === 'AbortError' || timedOut) {
        if (timedOut) {
          if (attempt < maxAttempts) {
            await sleepWithAbort(400 * attempt, externalSignal).catch(() => {});
            continue;
          }
          return {
            success: false,
            status: 504,
            timedOut: true,
            code: 'CLIENT_TIMEOUT',
            error: 'Server took too long to respond. If you placed an order or payment, please verify its status before retrying.'
          };
        }
        return {
          success: false,
          status: 499,
          aborted: true,
          error: 'Request cancelled.'
        };
      }

      // If direct cross-origin API_BASE fails due to CORS or network ("Failed to fetch"), try same-origin /api proxy
      if (activeBaseIndex + 1 < baseCandidates.length) {
        activeBaseIndex += 1;
        attempt -= 1;
        continue;
      }

      if (attempt < maxAttempts) {
        await sleepWithAbort(350 * attempt, externalSignal).catch(() => {});
        continue;
      }

      const rawMsg = String(err?.message || '').trim();
      const friendlyNetworkError = !rawMsg || rawMsg.toLowerCase() === 'failed to fetch' || rawMsg.toLowerCase().includes('networkerror')
        ? 'Unable to connect to the backend server right now. The server may be waking up or blocked on this network — please retry in a few seconds.'
        : rawMsg;

      return {
        success: false,
        status: 500,
        error: friendlyNetworkError
      };
    }
  }
}

// Upload file helper with bounded timeout
export async function uploadFile(file) {
  const token = getAuthToken();
  const formData = new FormData();
  formData.append('file', file);

  const headers = {};
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 45000);

  try {
    const baseCandidates = canUseSameOriginProxyFallback() ? [API_BASE, '/api'] : [API_BASE];
    let res = null;
    let lastErr = null;

    for (const candidateBase of baseCandidates) {
      try {
        res = await fetch(`${candidateBase}/upload`, {
          method: 'POST',
          headers,
          body: formData,
          signal: controller.signal
        });
        break;
      } catch (err) {
        if (err?.name === 'AbortError') throw err;
        lastErr = err;
      }
    }

    if (!res) {
      throw lastErr || new Error('Upload network error');
    }

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { success: false, error: data.error || `Upload failed (status ${res.status}).` };
    }
    return { success: true, ...data };
  } catch (err) {
    if (err?.name === 'AbortError') {
      return { success: false, timedOut: true, error: 'Image upload timed out. Please try a smaller file or retry.' };
    }
    const rawMsg = String(err?.message || '').trim();
    const friendlyUploadErr = !rawMsg || rawMsg.toLowerCase() === 'failed to fetch'
      ? 'Unable to connect to upload server. Please retry in a few seconds.'
      : rawMsg;
    return { success: false, error: friendlyUploadErr };
  } finally {
    clearTimeout(timer);
  }
}
