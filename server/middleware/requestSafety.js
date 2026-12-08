import mongoose from 'mongoose';
import { logEvent } from '../utils/logger.js';

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * Recursively strips prototype-pollution and MongoDB operator ($-prefixed) keys
 * from incoming JSON payloads and query/route parameters.
 */
export function sanitizeNoSqlObject(input, depth = 0) {
  if (depth > 15 || input === null || input === undefined) return input;
  if (typeof input !== 'object') return input;

  if (Array.isArray(input)) {
    return input.map((item) => sanitizeNoSqlObject(item, depth + 1));
  }

  const sanitized = {};
  for (const [key, val] of Object.entries(input)) {
    if (key.startsWith('$') || FORBIDDEN_KEYS.has(key)) {
      continue;
    }
    sanitized[key] = sanitizeNoSqlObject(val, depth + 1);
  }
  return sanitized;
}

/**
 * Express middleware blocking NoSQL operator injection and prototype pollution payloads.
 * Webhook requests preserve req.rawBody separately for cryptographic signature verification.
 */
export function noSqlSanitizer(req, res, next) {
  if (req.body && typeof req.body === 'object') {
    req.body = sanitizeNoSqlObject(req.body);
  }
  if (req.params && typeof req.params === 'object') {
    for (const [k, v] of Object.entries(req.params)) {
      if (typeof v === 'string' && (v.includes('$') || FORBIDDEN_KEYS.has(k))) {
        req.params[k] = v.replace(/\$/g, '');
      }
    }
  }
  next();
}

/**
 * Attaches an AbortController & bounded execution timeout to each request.
 * Safely prevents hanging HTTP requests and handles premature client disconnects.
 */
export function requestTimeoutMiddleware(defaultTimeoutMs = Number(process.env.REQUEST_TIMEOUT_MS) || 25000) {
  return (req, res, next) => {
    const controller = new AbortController();
    req.abortController = controller;
    req.isClientAborted = false;

    const timeoutMs = req.originalUrl.startsWith('/api/upload')
      ? Math.max(defaultTimeoutMs, 45000)
      : defaultTimeoutMs;

    const timer = setTimeout(() => {
      if (res.headersSent || res.writableEnded) return;
      controller.abort(new Error('Request timeout'));
      logEvent('WARN', 'TIMEOUT', 'API request exceeded timeout threshold', {
        method: req.method,
        path: req.originalUrl,
        timeoutMs
      });
      res.status(504).json({
        success: false,
        code: 'REQUEST_TIMEOUT',
        error: 'The request took too long to complete. Please check your order or operation status before retrying.'
      });
    }, timeoutMs);

    const onClose = () => {
      clearTimeout(timer);
      if (!res.writableEnded && req.aborted) {
        req.isClientAborted = true;
        controller.abort(new Error('Client disconnected'));
      }
    };

    req.on('aborted', () => {
      req.isClientAborted = true;
      clearTimeout(timer);
      controller.abort(new Error('Client aborted request'));
    });

    res.on('finish', () => clearTimeout(timer));
    res.on('close', onClose);

    next();
  };
}

/**
 * Ensures critical database-backed endpoints never pretend an unavailable database is healthy.
 */
export function requireDbConnection(req, res, next) {
  // Health/readiness endpoints always respond directly with actual DB status
  if (req.path === '/health' || req.path === '/health/live' || req.path === '/health/ready' || req.path === '/ready') {
    return next();
  }

  if (mongoose.connection.readyState === 1) {
    return next();
  }

  res.setHeader('Retry-After', '3');
  return res.status(503).json({
    success: false,
    code: 'DATABASE_UNAVAILABLE',
    error: 'Database service is temporarily unavailable. Please try again in a few moments.'
  });
}

export default {
  sanitizeNoSqlObject,
  noSqlSanitizer,
  requestTimeoutMiddleware,
  requireDbConnection
};
