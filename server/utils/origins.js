const DEFAULT_ORIGINS = [
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:5174',
  'http://127.0.0.1:5174',
  'http://localhost:5175',
  'http://127.0.0.1:5175',
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'https://www.rknutritions.com',
  'https://rknutritions.com',
  'https://www.rknutrition.com',
  'https://rknutrition.com',
  'https://rk-nutrition.vercel.app',
  'https://rk-nutrition-rahulsinghdev.vercel.app',
  'https://rk-nutrition-git-main-rahulsinghdev.vercel.app'
];

const SUBDOMAIN_LABEL_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;

const PAAS_SHARED_SUFFIXES = ['.vercel.app', '.pages.dev', '.workers.dev', '.onrender.com'];

const normalizeSingleOriginEntry = (rawEntry) => {
  const cleaned = String(rawEntry || '').trim();
  if (!cleaned) return [];

  const withScheme = /^https?:\/\//i.test(cleaned) ? cleaned : `https://${cleaned}`;
  try {
    const parsed = new URL(withScheme);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return [];
    const exact = parsed.origin.toLowerCase();
    const out = [exact];

    const host = parsed.hostname.toLowerCase();
    const isSharedPaaS = PAAS_SHARED_SUFFIXES.some((sfx) => host.endsWith(sfx));
    const portSuffix = parsed.port ? `:${parsed.port}` : '';

    if (parsed.protocol === 'https:' && !isSharedPaaS && host !== 'localhost' && host !== '127.0.0.1') {
      if (host.startsWith('www.')) {
        const apex = host.slice(4);
        if (apex) out.push(`https://${apex}${portSuffix}`);
      } else if (host.split('.').length === 2) {
        out.push(`https://www.${host}${portSuffix}`);
      }
    }

    return out;
  } catch {
    return [];
  }
};

export function getConfiguredOrigins() {
  const rawCombined = [
    process.env.CLIENT_ORIGIN || '',
    process.env.CUSTOM_DOMAIN || '',
    process.env.FRONTEND_URL || ''
  ].join(',');

  const results = [];
  for (const token of rawCombined.split(/[\s,;]+/)) {
    for (const normalized of normalizeSingleOriginEntry(token)) {
      results.push(normalized);
    }
  }
  return [...new Set(results)];
}

export function getAllowedOrigins() {
  return [...new Set([...DEFAULT_ORIGINS, ...getConfiguredOrigins()])];
}

export function isAllowedVercelOrigin(origin) {
  try {
    const { protocol, hostname } = new URL(origin);
    return protocol === 'https:' && hostname.toLowerCase() === 'rk-nutrition.vercel.app';
  } catch {
    return false;
  }
}

export function isAllowedCloudflareOrigin(origin) {
  try {
    const { protocol, hostname } = new URL(origin);
    if (protocol !== 'https:') return false;

    const host = hostname.toLowerCase();
    const configuredProjects = String(process.env.CLOUDFLARE_PAGES_PROJECT || 'rk-nutrition')
      .split(',')
      .map((name) => name.trim().toLowerCase())
      .filter((name) => SUBDOMAIN_LABEL_RE.test(name));

    return configuredProjects.some((project) => {
      if (host === `${project}.pages.dev`) return true;
      const suffix = `.${project}.pages.dev`;
      if (!host.endsWith(suffix)) return false;
      const previewLabel = host.slice(0, -suffix.length);
      return SUBDOMAIN_LABEL_RE.test(previewLabel);
    });
  } catch {
    return false;
  }
}

export function isAllowedCorsOrigin(origin) {
  if (!origin) return true;

  const normalized = String(origin).trim().replace(/\/+$/, '');
  const isDev = process.env.NODE_ENV !== 'production';

  if (getAllowedOrigins().includes(normalized)) return true;
  if (isAllowedVercelOrigin(normalized)) return true;
  if (isAllowedCloudflareOrigin(normalized)) return true;
  if (isDev && (normalized.startsWith('http://localhost:') || normalized.startsWith('http://127.0.0.1:'))) {
    return true;
  }

  return false;
}

export function resolveClientBaseOrigin(req) {
  const reqOrigin = String(req?.headers?.origin || '').trim().replace(/\/+$/, '');
  if (reqOrigin && isAllowedCorsOrigin(reqOrigin)) {
    return reqOrigin;
  }

  const configuredOrigins = getConfiguredOrigins();
  return configuredOrigins[0] || 'https://www.rknutritions.com';
}
