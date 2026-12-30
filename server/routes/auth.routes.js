import 'dotenv/config';
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import mongoose from 'mongoose';
import { getDb, saveDb, addLog, User, RevokedToken } from '../config/db.js';
import { authenticateToken } from '../middleware/auth.js';
import { authRateLimiter, apiMutationLimiter } from '../middleware/rateLimiter.js';
import { isValidEmail, sanitizeInput, hashToken } from '../utils/security.js';
import { sendPasswordResetEmail } from '../utils/mailer.js';
import { logEvent } from '../utils/logger.js';
import { resolveClientBaseOrigin } from '../utils/origins.js';

const router = Router();
const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) throw new Error('JWT_SECRET must be configured before starting the server.');

const getInitials = (name) => {
  if (!name) return 'RK';
  const parts = String(name).trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
};

const signUserToken = (user) => {
  const expiresIn = user.role === 'CUSTOMER' ? '7d' : '12h';
  const jti = crypto.randomUUID();
  return jwt.sign(
    {
      id: user.id,
      email: user.email,
      role: user.role,
      name: user.name,
      jti,
      tv: typeof user.tokenVersion === 'number' ? user.tokenVersion : 0
    },
    JWT_SECRET,
    { expiresIn }
  );
};

// POST /api/auth/register (Customer Registration)
router.post('/register', authRateLimiter, async (req, res) => {
  try {
    const { name, email, password, phone } = req.body;

    if (!name || typeof name !== 'string' || name.trim().length < 2) {
      return res.status(400).json({ success: false, error: 'Full name is required (minimum 2 characters).' });
    }

    if (!email || typeof email !== 'string' || !isValidEmail(email)) {
      return res.status(400).json({ success: false, error: 'A valid email address is required.' });
    }

    if (!password || typeof password !== 'string' || password.length < 8) {
      return res.status(400).json({ success: false, error: 'Password must be at least 8 characters long.' });
    }

    const cleanEmail = email.trim().toLowerCase();
    const cleanPhone = phone && typeof phone === 'string' ? phone.replace(/\D/g, '').slice(0, 13) : '';

    if (mongoose.connection.readyState !== 1) {
      return res.status(503).json({ success: false, error: 'Account service is temporarily unavailable. Please try again shortly.' });
    }

    const userExists = await User.findOne({ email: cleanEmail }).select('_id');
    if (userExists) {
      return res.status(400).json({ success: false, error: 'An account with this email address already exists.' });
    }

    const passwordHash = bcrypt.hashSync(password, 10);
    const avatarInitials = getInitials(name);
    const userId = `usr-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`;

    const newUserObj = {
      id: userId,
      name: sanitizeInput(name),
      email: cleanEmail,
      passwordHash,
      role: 'CUSTOMER',
      phone: cleanPhone,
      avatarInitials,
      addresses: [],
      isActive: true,
      tokenVersion: 0,
      createdAt: new Date().toISOString()
    };

    await User.create(newUserObj);
    const db = getDb();
    db.users = Array.isArray(db.users) ? db.users : [];
    db.users.push(newUserObj);
    saveDb(db);

    addLog('INFO', 'AUTH', `New customer account registered: ${cleanEmail}`);

    const token = signUserToken(newUserObj);

    res.status(201).json({
      success: true,
      message: 'Account registered successfully.',
      token,
      user: {
        id: newUserObj.id,
        name: newUserObj.name,
        email: newUserObj.email,
        role: newUserObj.role,
        phone: newUserObj.phone,
        avatarInitials: newUserObj.avatarInitials
      }
    });
  } catch (err) {
    if (err?.code === 11000) {
      return res.status(400).json({ success: false, error: 'An account with this email address already exists.' });
    }
    logEvent('ERROR', 'AUTH', 'Registration error', { error: err.message });
    res.status(500).json({ success: false, error: 'Registration failed. Please try again.' });
  }
});

// POST /api/auth/login
router.post('/login', authRateLimiter, async (req, res) => {
  try {
    const { email, password, requestedPortal } = req.body;

    if (!email || typeof email !== 'string' || !password || typeof password !== 'string') {
      return res.status(400).json({
        success: false,
        error: 'Email and password are required.'
      });
    }

    const normalizedEmail = email.trim().toLowerCase();

    if (mongoose.connection.readyState !== 1) {
      return res.status(503).json({ success: false, error: 'Login service is temporarily unavailable. Please try again shortly.' });
    }

    const user = await User.findOne({ email: normalizedEmail });

    if (!user) {
      addLog('WARN', 'AUTH', `Failed login attempt for non-existent account: ${normalizedEmail}`);
      return res.status(401).json({
        success: false,
        error: 'Invalid credentials. Please verify your email and password.'
      });
    }

    if (user.isActive === false) {
      addLog('WARN', 'SECURITY', `Deactivated account login blocked: ${normalizedEmail}`);
      return res.status(403).json({
        success: false,
        error: 'This account has been deactivated. Please contact support.'
      });
    }

    const isPasswordValid = bcrypt.compareSync(password, user.passwordHash);
    if (!isPasswordValid) {
      addLog('WARN', 'AUTH', `Failed password attempt for user: ${normalizedEmail}`);
      return res.status(401).json({
        success: false,
        error: 'Invalid credentials. Please verify your email and password.'
      });
    }

    // Normalize portal identifiers (supports both legacy 'SUPER'/'CLIENT' and explicit 'SUPER_ADMIN'/'CLIENT_ADMIN')
    const portalMap = {
      SUPER: 'SUPER_ADMIN',
      SUPER_ADMIN: 'SUPER_ADMIN',
      CLIENT: 'CLIENT_ADMIN',
      CLIENT_ADMIN: 'CLIENT_ADMIN'
    };
    const normalizedPortal = requestedPortal ? portalMap[String(requestedPortal).toUpperCase()] || String(requestedPortal).toUpperCase() : null;

    if (normalizedPortal === 'SUPER_ADMIN' && user.role !== 'SUPER_ADMIN') {
      addLog('WARN', 'SECURITY', `${user.name} (${user.role}) attempted unauthorized access to Super Admin portal.`);
      return res.status(403).json({
        success: false,
        error: 'Unauthorized: This account does not possess Super Admin privileges.'
      });
    }

    if (normalizedPortal === 'CLIENT_ADMIN' && user.role !== 'CLIENT_ADMIN' && user.role !== 'SUPER_ADMIN') {
      addLog('WARN', 'SECURITY', `${user.name} attempted unauthorized access to Client Admin portal.`);
      return res.status(403).json({
        success: false,
        error: 'Unauthorized: This account does not possess Store Management privileges.'
      });
    }

    await User.updateOne({ id: user.id }, { $set: { lastLogin: new Date() } }).catch(() => {});

    const token = signUserToken(user);

    addLog('INFO', 'AUTH', `Successful login: ${user.name} (${user.role})`);

    res.json({
      success: true,
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        phone: user.phone || '',
        avatarInitials: user.avatarInitials || getInitials(user.name)
      }
    });
  } catch (err) {
    logEvent('ERROR', 'AUTH', 'Login error', { error: err.message });
    res.status(500).json({ success: false, error: 'Login service encountered an error.' });
  }
});

// POST /api/auth/forgot-password
router.post('/forgot-password', authRateLimiter, async (req, res) => {
  try {
    const { email } = req.body;
    if (!email || typeof email !== 'string' || !isValidEmail(email)) {
      return res.status(400).json({ success: false, error: 'A valid email address is required.' });
    }

    const cleanEmail = email.trim().toLowerCase();
    const rawToken = crypto.randomBytes(32).toString('hex');
    const hashedToken = hashToken(rawToken);
    const expires = new Date(Date.now() + 3600000); // 1 hour

    const user = await User.findOne({ email: cleanEmail, isActive: { $ne: false } });
    if (user) {
      user.resetPasswordToken = hashedToken;
      user.resetPasswordExpires = expires;
      await user.save();

      const origin = resolveClientBaseOrigin(req);
      const resetUrl = `${origin.replace(/\/+$/, '')}/reset-password?token=${rawToken}`;
      await sendPasswordResetEmail({ to: cleanEmail, name: user.name || 'Customer', resetUrl });
      addLog('INFO', 'AUTH', `Password reset token generated for ${cleanEmail}`);
    }

    res.json({
      success: true,
      message: 'If that email exists in our records, a password reset link has been dispatched.'
    });
  } catch (err) {
    logEvent('ERROR', 'AUTH', 'Forgot password error', { error: err.message });
    res.status(500).json({ success: false, error: 'Failed to process password reset request.' });
  }
});

// POST /api/auth/reset-password
router.post('/reset-password', authRateLimiter, async (req, res) => {
  try {
    const { token, newPassword } = req.body;

    if (!token || typeof token !== 'string') {
      return res.status(400).json({ success: false, error: 'Reset token is required.' });
    }

    if (!newPassword || typeof newPassword !== 'string' || newPassword.length < 8) {
      return res.status(400).json({ success: false, error: 'New password must be at least 8 characters long.' });
    }

    const hashedToken = hashToken(token.trim());
    const newHash = bcrypt.hashSync(newPassword, 10);

    const user = await User.findOneAndUpdate(
      {
        resetPasswordToken: hashedToken,
        resetPasswordExpires: { $gt: new Date() },
        isActive: { $ne: false }
      },
      {
        $set: {
          passwordHash: newHash,
          resetPasswordToken: null,
          resetPasswordExpires: null
        },
        $inc: { tokenVersion: 1 }
      },
      { returnDocument: 'after' }
    ).lean();

    if (!user) {
      return res.status(400).json({
        success: false,
        error: 'Password reset link is invalid or has expired. Please request a new one.'
      });
    }

    addLog('INFO', 'AUTH', `Password successfully reset via token for user ${user.id}.`);
    res.json({ success: true, message: 'Password has been successfully reset. You may now sign in.' });
  } catch (err) {
    logEvent('ERROR', 'AUTH', 'Reset password error', { error: err.message });
    res.status(500).json({ success: false, error: 'Failed to reset password.' });
  }
});

// GET /api/auth/me
router.get('/me', authenticateToken, async (req, res) => {
  try {
    const mongoUser = await User.findOne({ id: req.user.id }).lean();
    if (!mongoUser) {
      return res.status(404).json({ success: false, error: 'User not found.' });
    }

    res.json({
      success: true,
      user: {
        id: mongoUser.id,
        name: mongoUser.name,
        email: mongoUser.email,
        role: mongoUser.role,
        phone: mongoUser.phone || '',
        avatarInitials: mongoUser.avatarInitials || 'RK',
        addresses: mongoUser.addresses || []
      }
    });
  } catch (err) {
    logEvent('ERROR', 'AUTH', 'Profile fetch error', { error: err.message });
    res.status(500).json({ success: false, error: 'Failed to load profile.' });
  }
});

// PUT /api/auth/profile (Requires currentPassword & rotates tokenVersion on actual email change)
router.put('/profile', authenticateToken, async (req, res) => {
  try {
    const { name, email, phone, currentPassword } = req.body || {};
    const mongoUser = await User.findOne({ id: req.user.id });
    if (!mongoUser) {
      return res.status(404).json({ success: false, error: 'User not found.' });
    }

    if (name !== undefined) {
      if (typeof name !== 'string' || name.trim().length < 2) {
        return res.status(400).json({ success: false, error: 'Name must be at least 2 characters.' });
      }
      mongoUser.name = sanitizeInput(name.trim());
    }
    if (phone !== undefined) {
      mongoUser.phone = String(phone).trim().slice(0, 20);
    }

    let emailChanged = false;
    if (email !== undefined) {
      if (typeof email !== 'string' || !isValidEmail(email)) {
        return res.status(400).json({ success: false, error: 'Invalid email format.' });
      }
      const cleanEmail = email.trim().toLowerCase();
      if (cleanEmail !== mongoUser.email) {
        if (!currentPassword || typeof currentPassword !== 'string' || !bcrypt.compareSync(currentPassword, mongoUser.passwordHash)) {
          return res.status(400).json({
            success: false,
            error: 'Current password confirmation is required to change your account email.'
          });
        }
        const inUse = await User.findOne({ email: cleanEmail, id: { $ne: req.user.id } }).select('_id').lean();
        if (inUse) {
          return res.status(400).json({ success: false, error: 'Email is already in use by another account.' });
        }
        mongoUser.email = cleanEmail;
        mongoUser.tokenVersion = (mongoUser.tokenVersion || 0) + 1;
        emailChanged = true;
      }
    }

    mongoUser.avatarInitials = getInitials(mongoUser.name);
    await mongoUser.save();

    const db = getDb();
    const idx = (db.users || []).findIndex((u) => u.id === req.user.id);
    if (idx !== -1) {
      db.users[idx] = {
        ...db.users[idx],
        name: mongoUser.name,
        email: mongoUser.email,
        phone: mongoUser.phone,
        avatarInitials: mongoUser.avatarInitials,
        tokenVersion: mongoUser.tokenVersion || 0
      };
      saveDb(db);
    }

    const refreshedToken = emailChanged ? signUserToken(mongoUser) : undefined;
    addLog('INFO', 'AUTH', `User profile updated: ${mongoUser.email}${emailChanged ? ' (email changed & sessions rotated)' : ''}`);

    res.json({
      success: true,
      ...(refreshedToken ? { token: refreshedToken } : {}),
      user: {
        id: mongoUser.id,
        name: mongoUser.name,
        email: mongoUser.email,
        phone: mongoUser.phone || '',
        role: mongoUser.role,
        avatarInitials: mongoUser.avatarInitials
      }
    });
  } catch (err) {
    logEvent('ERROR', 'AUTH', 'Profile update error', { error: err.message });
    res.status(500).json({ success: false, error: 'Failed to update profile.' });
  }
});

// POST /api/auth/logout (Single-device token revocation by default; optional allSessions=true global revocation)
router.post('/logout', authenticateToken, async (req, res) => {
  try {
    if (mongoose.connection.readyState !== 1) {
      return res.status(503).json({
        success: false,
        serverRevoked: false,
        error: 'Session revocation service is temporarily unavailable. Your browser session was cleared locally.'
      });
    }

    const allSessions = Boolean(req.body?.allSessions);
    if (allSessions) {
      await User.updateOne({ id: req.user.id }, { $inc: { tokenVersion: 1 } });
      addLog('INFO', 'AUTH', `All sessions signed out for user ${req.user.id}`);
      return res.json({
        success: true,
        serverRevoked: true,
        scope: 'all_sessions',
        message: 'Signed out from all devices successfully.'
      });
    }

    if (!req.tokenJti) {
      return res.status(401).json({
        success: false,
        serverRevoked: false,
        code: 'LEGACY_TOKEN_REAUTH_REQUIRED',
        error: 'Legacy session cannot be individually revoked. Please sign in again or sign out of all devices.'
      });
    }

    const expiresAt = req.tokenExp
      ? new Date(req.tokenExp * 1000)
      : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    await RevokedToken.updateOne(
      { jti: req.tokenJti },
      { $setOnInsert: { jti: req.tokenJti, userId: req.user.id, expiresAt } },
      { upsert: true }
    );

    addLog('INFO', 'AUTH', `Single session signed out cleanly (${req.user.role})`, req.user);
    return res.json({
      success: true,
      serverRevoked: true,
      scope: 'current_device',
      message: 'Signed out cleanly.'
    });
  } catch (err) {
    logEvent('ERROR', 'AUTH', 'Logout error', { error: err.message });
    res.status(500).json({
      success: false,
      serverRevoked: false,
      error: 'Failed to revoke session on server.'
    });
  }
});

// PUT /api/auth/password (Rotates tokenVersion and returns fresh session token)
router.put('/password', authenticateToken, async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;

    if (!currentPassword || typeof currentPassword !== 'string' || !newPassword || typeof newPassword !== 'string') {
      return res.status(400).json({ success: false, error: 'Current and new password are required.' });
    }

    if (newPassword.length < 8) {
      return res.status(400).json({ success: false, error: 'New password must be at least 8 characters long.' });
    }

    const user = await User.findOne({ id: req.user.id });
    if (!user) {
      return res.status(404).json({ success: false, error: 'User not found.' });
    }

    const isValid = bcrypt.compareSync(currentPassword, user.passwordHash);
    if (!isValid) {
      return res.status(400).json({ success: false, error: 'Incorrect current password.' });
    }

    user.passwordHash = bcrypt.hashSync(newPassword, 10);
    user.tokenVersion = (user.tokenVersion || 0) + 1;
    await user.save();

    const newToken = signUserToken(user);

    addLog('INFO', 'AUTH', `Password changed successfully for user: ${user.email}`);
    res.json({
      success: true,
      token: newToken,
      message: 'Password updated successfully.'
    });
  } catch (err) {
    logEvent('ERROR', 'AUTH', 'Password change error', { error: err.message });
    res.status(500).json({ success: false, error: 'Failed to change password.' });
  }
});

// GET /api/auth/addresses (Customer Address Book)
router.get('/addresses', authenticateToken, async (req, res) => {
  try {
    const user = await User.findOne({ id: req.user.id }).select('addresses').lean();
    res.json({
      success: true,
      addresses: user?.addresses || []
    });
  } catch (err) {
    logEvent('ERROR', 'AUTH', 'Address list fetch error', { error: err.message });
    res.status(500).json({ success: false, error: 'Failed to fetch addresses.' });
  }
});

// POST /api/auth/addresses (Add Address)
router.post('/addresses', apiMutationLimiter, authenticateToken, async (req, res) => {
  try {
    const { fullName, phone, addressLine1, addressLine2, city, state, postalCode, country, isDefault } = req.body;

    if (!fullName || !phone || !addressLine1 || !city || !postalCode) {
      return res.status(400).json({ success: false, error: 'Full delivery address fields required.' });
    }

    const user = await User.findOne({ id: req.user.id });
    if (!user) return res.status(404).json({ success: false, error: 'User not found.' });

    user.addresses = user.addresses || [];

    if (isDefault) {
      user.addresses.forEach((addr) => { addr.isDefault = false; });
    }

    const newAddress = {
      id: `addr-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      fullName: sanitizeInput(String(fullName).trim()),
      phone: String(phone).trim(),
      addressLine1: sanitizeInput(String(addressLine1).trim()),
      addressLine2: sanitizeInput(String(addressLine2 || '').trim()),
      city: sanitizeInput(String(city).trim()),
      state: sanitizeInput(String(state || '').trim()) || 'India',
      postalCode: sanitizeInput(String(postalCode).trim()),
      country: sanitizeInput(String(country || 'India').trim()) || 'India',
      isDefault: Boolean(isDefault) || user.addresses.length === 0
    };

    user.addresses.push(newAddress);
    await user.save();

    res.status(201).json({
      success: true,
      address: user.addresses[user.addresses.length - 1],
      addresses: user.addresses
    });
  } catch (err) {
    logEvent('ERROR', 'AUTH', 'Add address error', { error: err.message });
    res.status(500).json({ success: false, error: 'Failed to add address.' });
  }
});

// PUT /api/auth/addresses/:id (Update Address)
router.put('/addresses/:id', apiMutationLimiter, authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;
    const user = await User.findOne({ id: req.user.id });
    if (!user) return res.status(404).json({ success: false, error: 'User not found.' });

    const addrIdx = (user.addresses || []).findIndex((a) => a.id === id || String(a._id) === id);
    if (addrIdx === -1) {
      return res.status(404).json({ success: false, error: 'Address not found.' });
    }

    const { fullName, phone, addressLine1, addressLine2, city, state, postalCode, country, isDefault } = req.body;
    if (isDefault) {
      user.addresses.forEach((a) => { a.isDefault = false; });
    }

    const target = user.addresses[addrIdx];
    if (fullName !== undefined) target.fullName = sanitizeInput(String(fullName).trim());
    if (phone !== undefined) target.phone = String(phone).trim();
    if (addressLine1 !== undefined) target.addressLine1 = sanitizeInput(String(addressLine1).trim());
    if (addressLine2 !== undefined) target.addressLine2 = sanitizeInput(String(addressLine2).trim());
    if (city !== undefined) target.city = sanitizeInput(String(city).trim());
    if (state !== undefined) target.state = sanitizeInput(String(state).trim());
    if (postalCode !== undefined) target.postalCode = sanitizeInput(String(postalCode).trim());
    if (country !== undefined) target.country = sanitizeInput(String(country).trim());
    if (isDefault !== undefined) target.isDefault = Boolean(isDefault);

    await user.save();

    res.json({
      success: true,
      address: user.addresses[addrIdx],
      addresses: user.addresses
    });
  } catch (err) {
    logEvent('ERROR', 'AUTH', 'Update address error', { error: err.message });
    res.status(500).json({ success: false, error: 'Failed to update address.' });
  }
});

// DELETE /api/auth/addresses/:id (Remove Address)
router.delete('/addresses/:id', apiMutationLimiter, authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;
    const user = await User.findOne({ id: req.user.id });
    if (!user) return res.status(404).json({ success: false, error: 'User not found.' });

    user.addresses = (user.addresses || []).filter((a) => a.id !== id && String(a._id) !== id);
    await user.save();

    res.json({
      success: true,
      message: 'Address removed successfully.',
      addresses: user.addresses
    });
  } catch (err) {
    logEvent('ERROR', 'AUTH', 'Delete address error', { error: err.message });
    res.status(500).json({ success: false, error: 'Failed to remove address.' });
  }
});

export default router;
