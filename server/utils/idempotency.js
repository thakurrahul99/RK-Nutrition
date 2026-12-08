import crypto from 'crypto';
import mongoose from 'mongoose';
import IdempotencyRecord from '../models/IdempotencyRecord.js';

const LOCK_DURATION_MS = 60 * 1000; // 60s active processing lease
const RECORD_TTL_MS = 24 * 60 * 60 * 1000; // 24h retention

/**
 * Deterministic canonical JSON stringification so key ordering never alters hashes.
 */
export function canonicalStringify(value) {
  if (value === null || value === undefined) return String(value);
  if (typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalStringify(item)).join(',')}]`;
  }
  const keys = Object.keys(value).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalStringify(value[k])}`).join(',')}}`;
}

export function computeRequestHash(payload) {
  return crypto.createHash('sha256').update(canonicalStringify(payload)).digest('hex');
}

export function extractIdempotencyKey(req) {
  const headerKey = req.headers?.['idempotency-key'] || req.headers?.['x-idempotency-key'];
  const bodyKey = req.body?.idempotencyKey;
  const raw = typeof headerKey === 'string' ? headerKey : typeof bodyKey === 'string' ? bodyKey : '';
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.length > 128 || !/^[a-zA-Z0-9_.:-]+$/.test(trimmed)) {
    return { invalid: true };
  }
  return trimmed;
}

/**
 * Executes an operation with MongoDB-enforced idempotency when an idempotency key is provided.
 * Supports:
 * - Concurrent request deduplication (409 Conflict with Retry-After while PROCESSING)
 * - Payload mismatch rejection (409 Conflict)
 * - Completed response replay (original status + body + Idempotency-Replayed: true)
 * - Safe recovery of expired/abandoned PROCESSING locks or previously FAILED attempts
 */
export async function executeIdempotent({
  req,
  res,
  scope,
  userId = 'anon',
  key,
  payloadForHash,
  recoverExisting = null,
  handler
}) {
  if (!key) {
    return handler({
      updateProgress: async () => {}
    });
  }

  if (key && typeof key === 'object' && key.invalid) {
    return res.status(400).json({
      success: false,
      error: 'Invalid Idempotency-Key format. Use up to 128 alphanumeric, dash, underscore, colon, or dot characters.'
    });
  }

  if (mongoose.connection.readyState !== 1) {
    return res.status(503).json({
      success: false,
      error: 'Database unavailable to guarantee idempotency. Please retry shortly.'
    });
  }

  const requestHash = computeRequestHash(payloadForHash ?? {});
  const now = new Date();
  const lockExpiresAt = new Date(now.getTime() + LOCK_DURATION_MS);
  const expiresAt = new Date(now.getTime() + RECORD_TTL_MS);

  let record = null;

  try {
    record = await IdempotencyRecord.create({
      scope,
      userId: String(userId || 'anon'),
      key,
      requestHash,
      status: 'PROCESSING',
      lockExpiresAt,
      expiresAt
    });
  } catch (err) {
    if (err?.code !== 11000) {
      throw err;
    }

    const existing = await IdempotencyRecord.findOne({
      scope,
      userId: String(userId || 'anon'),
      key
    });

    if (!existing) {
      // Edge case: TTL expired between insert race and lookup; retry once
      record = await IdempotencyRecord.create({
        scope,
        userId: String(userId || 'anon'),
        key,
        requestHash,
        status: 'PROCESSING',
        lockExpiresAt,
        expiresAt
      });
    } else {
      if (existing.requestHash !== requestHash) {
        return res.status(409).json({
          success: false,
          code: 'IDEMPOTENCY_PAYLOAD_MISMATCH',
          error: 'Idempotency key cannot be reused with a different request payload.'
        });
      }

      if (existing.status === 'COMPLETED') {
        res.setHeader('Idempotency-Replayed', 'true');
        return res.status(existing.httpStatus || 200).json(existing.responseBody);
      }

      const isLockExpired = existing.lockExpiresAt && existing.lockExpiresAt <= now;
      if (existing.status === 'PROCESSING' && !isLockExpired) {
        res.setHeader('Retry-After', '2');
        return res.status(409).json({
          success: false,
          code: 'IDEMPOTENCY_IN_PROGRESS',
          error: 'An identical request is currently being processed. Please wait before retrying.'
        });
      }

      // Check if an interrupted operation already persisted its target resource before failing/crashing
      if (typeof recoverExisting === 'function') {
        const recovered = await recoverExisting(existing).catch(() => null);
        if (recovered && recovered.httpStatus && recovered.responseBody) {
          await IdempotencyRecord.updateOne(
            { _id: existing._id },
            {
              $set: {
                status: 'COMPLETED',
                httpStatus: recovered.httpStatus,
                responseBody: recovered.responseBody,
                resourceId: recovered.resourceId || existing.resourceId || null,
                errorMessage: ''
              }
            }
          ).catch(() => {});
          res.setHeader('Idempotency-Replayed', 'true');
          return res.status(recovered.httpStatus).json(recovered.responseBody);
        }
      }

      // Reclaim expired or failed lock atomically
      const reclaimed = await IdempotencyRecord.findOneAndUpdate(
        {
          _id: existing._id,
          requestHash,
          $or: [
            { status: 'FAILED' },
            { status: 'PROCESSING', lockExpiresAt: { $lte: now } }
          ]
        },
        {
          $set: {
            status: 'PROCESSING',
            lockExpiresAt,
            expiresAt,
            errorMessage: ''
          }
        },
        { returnDocument: 'after' }
      );

      if (!reclaimed) {
        // Another concurrent retry reclaimed it just now; check if it finished or is processing
        const latest = await IdempotencyRecord.findById(existing._id).lean();
        if (latest?.status === 'COMPLETED') {
          res.setHeader('Idempotency-Replayed', 'true');
          return res.status(latest.httpStatus || 200).json(latest.responseBody);
        }
        res.setHeader('Retry-After', '2');
        return res.status(409).json({
          success: false,
          code: 'IDEMPOTENCY_IN_PROGRESS',
          error: 'An identical request is currently being processed. Please wait before retrying.'
        });
      }

      record = reclaimed;
    }
  }

  let capturedStatus = null;
  let capturedBody = null;
  let capturedResourceId = null;

  // Intercept res.status / res.json cleanly so the handler keeps standard Express signatures
  const origStatus = res.status.bind(res);
  const origJson = res.json.bind(res);

  res.status = (code) => {
    capturedStatus = code;
    return origStatus(code);
  };

  res.json = async (body) => {
    const finalStatus = capturedStatus || res.statusCode || 200;
    capturedBody = body;

    if (finalStatus >= 200 && finalStatus < 500) {
      await IdempotencyRecord.updateOne(
        { _id: record._id },
        {
          $set: {
            status: 'COMPLETED',
            httpStatus: finalStatus,
            responseBody: capturedBody,
            ...(capturedResourceId ? { resourceId: capturedResourceId } : {})
          }
        }
      ).catch(() => {});
    } else {
      await IdempotencyRecord.updateOne(
        { _id: record._id },
        {
          $set: {
            status: 'FAILED',
            errorMessage: body?.error || `HTTP ${finalStatus}`
          }
        }
      ).catch(() => {});
    }

    if (!res.headersSent) {
      return origJson(body);
    }
    return res;
  };

  try {
    return await handler({
      record,
      updateProgress: async (resourceId) => {
        capturedResourceId = resourceId;
        await IdempotencyRecord.updateOne(
          { _id: record._id },
          { $set: { resourceId } }
        ).catch(() => {});
      }
    });
  } catch (err) {
    await IdempotencyRecord.updateOne(
      { _id: record._id },
      {
        $set: {
          status: 'FAILED',
          errorMessage: err?.message || 'Internal error'
        }
      }
    ).catch(() => {});
    throw err;
  }
}

export default {
  canonicalStringify,
  computeRequestHash,
  extractIdempotencyKey,
  executeIdempotent
};
