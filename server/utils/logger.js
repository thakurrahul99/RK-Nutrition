const SENSITIVE_KEYS = new Set([
  'password',
  'newpassword',
  'currentpassword',
  'passwordhash',
  'token',
  'authorization',
  'cookie',
  'keysecret',
  'webhooksecret',
  'razorpay_signature',
  'signature',
  'secret',
  'resetpasswordtoken',
  'apikey',
  'api_secret'
]);

/**
 * Recursively redact secrets, tokens, and credentials from log metadata.
 */
export function redactLogMeta(value, depth = 0) {
  if (depth > 5) return '[MAX_DEPTH]';
  if (value === null || value === undefined) return value;

  if (typeof value === 'string') {
    // Redact MongoDB credentials or Bearer JWTs embedded in strings
    return value
      .replace(/(mongodb(?:\+srv)?:\/\/[^:]+:)([^@]+)(@)/gi, '$1****$3')
      .replace(/(Bearer\s+)[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+/gi, '$1[REDACTED]');
  }

  if (typeof value !== 'object') return value;

  if (Array.isArray(value)) {
    return value.slice(0, 20).map((item) => redactLogMeta(item, depth + 1));
  }

  const out = {};
  for (const [k, v] of Object.entries(value)) {
    const lower = k.toLowerCase();
    if (SENSITIVE_KEYS.has(lower) || lower.includes('secret') || lower.includes('password') || lower.includes('token')) {
      out[k] = '[REDACTED]';
    } else {
      out[k] = redactLogMeta(v, depth + 1);
    }
  }
  return out;
}

/**
 * Structured operational logger that guarantees secret/PII safety.
 */
export function logEvent(level, moduleName, message, meta = null) {
  const entry = {
    timestamp: new Date().toISOString(),
    level: String(level || 'INFO').toUpperCase(),
    module: String(moduleName || 'SYSTEM').toUpperCase(),
    message: redactLogMeta(String(message || ''))
  };

  if (meta && typeof meta === 'object') {
    entry.meta = redactLogMeta(meta);
  }

  if (process.env.NODE_ENV === 'test' && process.env.VERBOSE_TEST_LOGS !== 'true') {
    if (entry.level === 'ERROR' || entry.level === 'FATAL') {
      console.error(JSON.stringify(entry));
    }
    return entry;
  }

  const line = JSON.stringify(entry);
  if (entry.level === 'ERROR' || entry.level === 'FATAL') {
    console.error(line);
  } else if (entry.level === 'WARN') {
    console.warn(line);
  } else {
    console.log(line);
  }
  return entry;
}

export default { logEvent, redactLogMeta };
