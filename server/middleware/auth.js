import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { getDb, User, RevokedToken } from '../config/db.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.join(__dirname, '..', '.env') });
dotenv.config();

const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
  throw new Error('JWT_SECRET must be configured before authentication middleware loads.');
}

const TOKEN_OPTIONS = { algorithms: ['HS256'] };

const resolveActiveUser = async (decoded) => {
  if (!decoded?.id) return { ok: false, status: 403, code: 'INVALID_TOKEN' };

  // Legacy tokens issued before Stage 3 lack jti and cannot be individually revoked.
  // Reject them deterministically so users re-authenticate with a revocable session token.
  if (typeof decoded.jti !== 'string' || !decoded.jti.trim()) {
    return {
      ok: false,
      status: 401,
      code: 'LEGACY_TOKEN_REAUTH_REQUIRED',
      error: 'Your session format is outdated. Please sign in again.'
    };
  }

  // Fail closed if MongoDB is unavailable: revocation status cannot be established.
  if (mongoose.connection.readyState !== 1) {
    return {
      ok: false,
      status: 503,
      code: 'AUTH_SERVICE_UNAVAILABLE',
      error: 'Authentication verification is temporarily unavailable. Please try again shortly.'
    };
  }

  let user = null;
  try {
    const mongoUser = await User.findOne({ id: decoded.id }).lean();
    if (!mongoUser || mongoUser.isActive === false) {
      return { ok: false, status: 403, code: 'ACCOUNT_INACTIVE' };
    }
    user = mongoUser;
  } catch {
    return {
      ok: false,
      status: 503,
      code: 'AUTH_SERVICE_UNAVAILABLE',
      error: 'Authentication verification is temporarily unavailable. Please try again shortly.'
    };
  }

  // Verify tokenVersion to invalidate stolen/old tokens after password reset, email change, or all-device logout
  const tokenVer = typeof decoded.tv === 'number' ? decoded.tv : 0;
  const userVer = typeof user.tokenVersion === 'number' ? user.tokenVersion : 0;
  if (tokenVer !== userVer) {
    return { ok: false, status: 403, code: 'TOKEN_VERSION_MISMATCH' };
  }

  // Fail closed on per-token JTI revocation lookup failure (never accept a token whose revocation status is unknown)
  try {
    const isRevoked = await RevokedToken.exists({ jti: decoded.jti });
    if (isRevoked) {
      return { ok: false, status: 403, code: 'TOKEN_REVOKED' };
    }
  } catch {
    return {
      ok: false,
      status: 503,
      code: 'AUTH_SERVICE_UNAVAILABLE',
      error: 'Session revocation check is temporarily unavailable. Please try again shortly.'
    };
  }

  return { ok: true, user };
};

const attachUser = (req, user, decoded = null) => {
  req.user = {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    phone: user.phone || '',
    avatarInitials: user.avatarInitials || 'RK',
    addresses: user.addresses || [],
    tokenVersion: user.tokenVersion || 0
  };
  req.tokenJti = decoded?.jti || null;
  req.tokenExp = decoded?.exp || null;
};

export const authenticateToken = (req, res, next) => {
  const authHeader = req.headers.authorization || '';
  const [scheme, token] = authHeader.split(' ');

  if (scheme !== 'Bearer' || !token) {
    return res.status(401).json({
      success: false,
      error: 'Authentication token missing. Please sign in.'
    });
  }

  jwt.verify(token, JWT_SECRET, TOKEN_OPTIONS, async (err, decoded) => {
    if (err) {
      return res.status(403).json({
        success: false,
        error: 'Invalid or expired session token. Please sign in again.'
      });
    }

    const result = await resolveActiveUser(decoded);
    if (!result.ok) {
      return res.status(result.status || 403).json({
        success: false,
        code: result.code,
        error: result.error || 'User account is inactive, logged out, or no longer available.'
      });
    }

    attachUser(req, result.user, decoded);
    next();
  });
};

// Client Admin or Super Admin
export const requireClientAdmin = (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({ success: false, error: 'Authentication required.' });
  }

  if (req.user.role !== 'CLIENT_ADMIN' && req.user.role !== 'SUPER_ADMIN') {
    return res.status(403).json({
      success: false,
      error: 'Access denied: Store administration permission required.'
    });
  }

  next();
};

// Super Admin ONLY (Developer / System Level)
export const requireSuperAdmin = (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({ success: false, error: 'Authentication required.' });
  }

  if (req.user.role !== 'SUPER_ADMIN') {
    return res.status(403).json({
      success: false,
      error: 'Access denied: Developer / Super Admin authorization required.'
    });
  }

  next();
};

// Optional authentication: public routes remain public, valid verified tokens attach req.user.
export const optionalAuthenticateToken = (req, res, next) => {
  const authHeader = req.headers.authorization || '';
  const [scheme, token] = authHeader.split(' ');
  if (scheme !== 'Bearer' || !token) return next();

  jwt.verify(token, JWT_SECRET, TOKEN_OPTIONS, async (err, decoded) => {
    if (err) return next();
    const result = await resolveActiveUser(decoded);
    if (result.ok) attachUser(req, result.user, decoded);
    next();
  });
};
