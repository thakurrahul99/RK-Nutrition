// Bounded sliding-window in-memory rate limiters relying on Express trust-proxy req.ip
const loginAttempts = new Map();
const mutationAttempts = new Map();

const WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const MAX_ATTEMPTS = 15;

const MUTATION_WINDOW_MS = 10 * 60 * 1000; // 10 minutes
const MUTATION_MAX_ATTEMPTS = 40;
const MAX_TRACKED_KEYS = 10000;

function pruneExpired(map, windowMs) {
  const now = Date.now();
  for (const [k, rec] of map.entries()) {
    if (now - rec.firstAttemptTime > windowMs) {
      map.delete(k);
    }
  }
  // Hard cap to prevent unbounded memory growth under randomized IP floods
  if (map.size > MAX_TRACKED_KEYS) {
    const excess = map.size - MAX_TRACKED_KEYS;
    let removed = 0;
    for (const k of map.keys()) {
      map.delete(k);
      removed++;
      if (removed >= excess) break;
    }
  }
}

const cleanupInterval = setInterval(() => {
  pruneExpired(loginAttempts, WINDOW_MS);
  pruneExpired(mutationAttempts, MUTATION_WINDOW_MS);
}, 5 * 60 * 1000);
if (typeof cleanupInterval.unref === 'function') {
  cleanupInterval.unref();
}

export function resetRateLimiters() {
  loginAttempts.clear();
  mutationAttempts.clear();
}

function getClientIp(req) {
  // Use Express req.ip (respecting app.set('trust proxy', 1)), never spoofable raw headers directly
  return req.ip || req.socket?.remoteAddress || 'unknown-ip';
}

export const authRateLimiter = (req, res, next) => {
  if (process.env.NODE_ENV === 'test' && process.env.ENABLE_RATE_LIMIT_IN_TEST !== 'true') {
    return next();
  }

  const ip = getClientIp(req);
  const now = Date.now();
  const record = loginAttempts.get(ip);

  if (!record || now - record.firstAttemptTime > WINDOW_MS) {
    if (loginAttempts.size >= MAX_TRACKED_KEYS) pruneExpired(loginAttempts, WINDOW_MS);
    loginAttempts.set(ip, { count: 1, firstAttemptTime: now });
    return next();
  }

  if (record.count >= MAX_ATTEMPTS) {
    const remainingSecs = Math.ceil((WINDOW_MS - (now - record.firstAttemptTime)) / 1000);
    res.setHeader('Retry-After', String(remainingSecs));
    return res.status(429).json({
      success: false,
      error: `Too many authentication attempts. Security rate limit active. Please retry in ${remainingSecs} seconds.`
    });
  }

  record.count += 1;
  loginAttempts.set(ip, record);
  next();
};

export const apiMutationLimiter = (req, res, next) => {
  if (process.env.NODE_ENV === 'test' && process.env.ENABLE_RATE_LIMIT_IN_TEST !== 'true') {
    return next();
  }

  const ip = getClientIp(req);
  const key = `${ip}:${req.baseUrl}${req.path}`;
  const now = Date.now();
  const record = mutationAttempts.get(key);

  if (!record || now - record.firstAttemptTime > MUTATION_WINDOW_MS) {
    if (mutationAttempts.size >= MAX_TRACKED_KEYS) pruneExpired(mutationAttempts, MUTATION_WINDOW_MS);
    mutationAttempts.set(key, { count: 1, firstAttemptTime: now });
    return next();
  }

  if (record.count >= MUTATION_MAX_ATTEMPTS) {
    const remainingSecs = Math.ceil((MUTATION_WINDOW_MS - (now - record.firstAttemptTime)) / 1000);
    res.setHeader('Retry-After', String(remainingSecs));
    return res.status(429).json({
      success: false,
      error: `Too many requests. Please wait ${remainingSecs} seconds before trying again.`
    });
  }

  record.count += 1;
  mutationAttempts.set(key, record);
  next();
};
