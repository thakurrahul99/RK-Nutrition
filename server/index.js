import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import crypto from 'crypto';
import dotenv from 'dotenv';
import mongoose from 'mongoose';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.join(__dirname, '.env') });
dotenv.config();

import authRoutes from './routes/auth.routes.js';
import productRoutes from './routes/products.routes.js';
import categoryRoutes from './routes/categories.routes.js';
import paymentRoutes from './routes/payments.routes.js';
import discountRoutes from './routes/discounts.routes.js';
import orderRoutes from './routes/orders.routes.js';
import cartRoutes from './routes/cart.routes.js';
import wishlistRoutes from './routes/wishlist.routes.js';
import storeRoutes from './routes/store.routes.js';
import contentRoutes from './routes/content.routes.js';
import uploadRoutes from './routes/upload.routes.js';
import {
  getDb,
  connectDbWithRetry,
  setDbShuttingDown,
  stopDbRetryTimer
} from './config/db.js';
import {
  noSqlSanitizer,
  requestTimeoutMiddleware,
  requireDbConnection
} from './middleware/requestSafety.js';
import { logEvent } from './utils/logger.js';

const app = express();
const PORT = process.env.PORT || 5000;
const HOST = process.env.HOST || (process.env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1');

// Trust Render/Vercel reverse proxy so req.ip & rate limiters reflect true client IP
app.set('trust proxy', 1);

// Production environment variable safety validation
if (!process.env.JWT_SECRET) {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('[RK Nutrition Security] FATAL: JWT_SECRET environment variable must be configured in production.');
  } else {
    process.env.JWT_SECRET = 'dev_jwt_secret_change_in_production_2026';
  }
}
if (!process.env.SUPER_ADMIN_PASSWORD) {
  process.env.SUPER_ADMIN_PASSWORD = process.env.NODE_ENV === 'production'
    ? crypto.randomBytes(16).toString('hex')
    : 'DevSuperAdmin@2026!';
}
if (!process.env.CLIENT_ADMIN_PASSWORD) {
  process.env.CLIENT_ADMIN_PASSWORD = process.env.NODE_ENV === 'production'
    ? crypto.randomBytes(16).toString('hex')
    : 'StoreOwner@2026!';
}

// Helmet Security Headers
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  contentSecurityPolicy: false // Allows inline Three.js/scripts
}));

// CORS Configuration
const defaultOrigins = [
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:5174',
  'http://127.0.0.1:5174',
  'http://localhost:5175',
  'http://127.0.0.1:5175',
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'https://www.rknutrition.com'
];

const envOrigins = (process.env.CLIENT_ORIGIN || '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

const allowedOrigins = [...new Set([
  ...defaultOrigins,
  'https://rknutrition.com',
  'https://rk-nutrition.vercel.app',
  'https://rk-nutrition-rahulsinghdev.vercel.app',
  'https://rk-nutrition-git-main-rahulsinghdev.vercel.app',
  ...envOrigins
])];

const isAllowedVercelOrigin = (origin) => {
  try {
    const { protocol, hostname } = new URL(origin);
    return protocol === 'https:' && hostname === 'rk-nutrition.vercel.app';
  } catch {
    return false;
  }
};

const isDev = process.env.NODE_ENV !== 'production';

app.use(cors({
  origin: (origin, callback) => {
    if (
      !origin ||
      allowedOrigins.includes(origin) ||
      isAllowedVercelOrigin(origin) ||
      (isDev && (origin.startsWith('http://localhost:') || origin.startsWith('http://127.0.0.1:')))
    ) {
      return callback(null, true);
    }
    return callback(null, false);
  },
  credentials: true,
  exposedHeaders: ['Idempotency-Replayed', 'Retry-After']
}));

// Bounded body parsers. Preserve exact webhook bytes for Razorpay signature verification.
app.use(express.json({
  limit: '1mb',
  verify: (req, res, buffer) => {
    if (req.originalUrl.startsWith('/api/payments/webhook')) {
      req.rawBody = buffer.toString('utf8');
    }
  }
}));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// Guard API requests with timeout protection, NoSQL injection stripping, and DB readiness check
app.use('/api', requestTimeoutMiddleware());
app.use('/api', noSqlSanitizer);
app.use('/api', requireDbConnection);
app.use('/auth', requestTimeoutMiddleware(), noSqlSanitizer, requireDbConnection);

// Static uploads serving
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// Liveness & Readiness checks (never report unhealthy DB as healthy)
app.get('/api/health/live', (req, res) => {
  res.status(200).json({
    status: 'alive',
    uptime: Math.round(process.uptime()),
    timestamp: new Date().toISOString()
  });
});

const handleReadiness = async (req, res) => {
  const dbState = mongoose.connection.readyState;
  const dbStateMap = { 0: 'disconnected', 1: 'connected', 2: 'connecting', 3: 'disconnecting' };
  const isConnected = dbState === 1;
  let dbPingMs = null;
  let pingOk = false;

  if (isConnected && mongoose.connection.db) {
    try {
      const pingStart = Date.now();
      await Promise.race([
        mongoose.connection.db.admin().ping(),
        new Promise((_, reject) => setTimeout(() => reject(new Error('DB ping timeout')), 3000))
      ]);
      dbPingMs = Date.now() - pingStart;
      pingOk = true;
    } catch {
      pingOk = false;
    }
  }

  const isHealthy = isConnected && pingOk;
  const httpStatus = isHealthy ? 200 : 503;

  res.status(httpStatus).json({
    status: isHealthy ? 'online' : 'degraded',
    health: isHealthy ? 'healthy' : 'unhealthy',
    ready: isHealthy,
    server: 'online',
    platform: 'RK Nutrition Dual-Admin API Engine',
    version: '2.0.0',
    environment: process.env.NODE_ENV || 'development',
    database: {
      status: isHealthy ? 'connected' : (isConnected ? 'unresponsive' : dbStateMap[dbState] || 'disconnected'),
      connected: isHealthy,
      pingMs: dbPingMs
    },
    uptime: Math.round(process.uptime()),
    timestamp: new Date().toISOString()
  });
};

app.get('/api/health', handleReadiness);
app.get('/api/health/ready', handleReadiness);
app.get('/api/ready', handleReadiness);

// Mount API routes
app.use('/api/auth', authRoutes);
app.use('/api', authRoutes); // Seamless alias for /api/register, /api/login, /api/me
app.use('/auth', authRoutes); // Graceful alias for non-prefixed client requests
app.use('/api/products', productRoutes);
app.use('/api/categories', categoryRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/discounts', discountRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/cart', cartRoutes);
app.use('/api/wishlist', wishlistRoutes);
app.use('/api/store', storeRoutes);
app.use('/api/content', contentRoutes);
app.use('/api/super-admin', contentRoutes);
app.use('/api/upload', uploadRoutes);

// Global 404 handler for unmatched /api routes
app.use((req, res, next) => {
  if (req.path.startsWith('/api')) {
    return res.status(404).json({ success: false, error: `API endpoint ${req.originalUrl} not found.` });
  }
  next();
});

// Serve compiled client frontend if present (supports production, local builds & SPA fallback)
const clientDistPath = path.join(__dirname, '..', 'client', 'dist');
if (fs.existsSync(clientDistPath)) {
  app.use(express.static(clientDistPath));
  app.use((req, res, next) => {
    if (req.method === 'GET' && !req.path.startsWith('/api') && !req.path.startsWith('/uploads')) {
      return res.sendFile(path.join(clientDistPath, 'index.html'));
    }
    next();
  });
}

// Global Error Handler (sanitized, never exposes secrets or stack traces in production)
app.use((err, req, res, next) => {
  if (res.headersSent) {
    return next(err);
  }

  if (err?.type === 'entity.parse.failed' || (err instanceof SyntaxError && err.status === 400 && 'body' in err)) {
    return res.status(400).json({ success: false, error: 'Malformed JSON request body.' });
  }

  if (err?.type === 'entity.too.large') {
    return res.status(413).json({ success: false, error: 'Request payload too large.' });
  }

  if (err?.name === 'ValidationError' || err?.name === 'CastError') {
    return res.status(400).json({ success: false, error: 'Invalid request data format.' });
  }

  const statusCode = Number(err?.statusCode || err?.status) >= 400 && Number(err?.statusCode || err?.status) < 500
    ? Number(err.statusCode || err.status)
    : 500;

  logEvent('ERROR', 'SERVER', 'Unhandled HTTP error', {
    method: req.method,
    path: req.originalUrl,
    statusCode,
    error: err?.message || 'Unknown error'
  });

  res.status(statusCode).json({
    success: false,
    error: statusCode >= 500 ? 'Internal server error occurred.' : (err.message || 'Request failed.'),
    message: process.env.NODE_ENV === 'development' ? err.message : undefined
  });
});

const isMain = Boolean(process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url));

getDb();

let httpServer = null;
let isShuttingDownProcess = false;

export async function gracefulShutdown(signal, exitCode = 0) {
  if (isShuttingDownProcess) return;
  isShuttingDownProcess = true;
  setDbShuttingDown(true);
  stopDbRetryTimer();
  logEvent('WARN', 'SERVER', `Graceful shutdown initiated (${signal})`);

  const failsafe = setTimeout(() => {
    logEvent('ERROR', 'SERVER', 'Forced exit after shutdown timeout');
    process.exit(exitCode || 1);
  }, 10000);
  if (typeof failsafe.unref === 'function') failsafe.unref();

  try {
    if (httpServer && httpServer.listening) {
      await new Promise((resolve) => httpServer.close(resolve));
    }
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect().catch(() => {});
    }
    logEvent('INFO', 'SERVER', 'Shutdown complete');
    process.exit(exitCode);
  } catch (err) {
    logEvent('ERROR', 'SERVER', 'Error during graceful shutdown', { error: err.message });
    process.exit(1);
  }
}

if (isMain && process.env.NODE_ENV !== 'test') {
  httpServer = app.listen(PORT, HOST, () => {
    console.log(`[RK Nutrition Server] API listening on http://${HOST}:${PORT}`);
    console.log(`[RK Nutrition Server] Node Environment: ${process.env.NODE_ENV || 'development'}`);
  });

  // Render reverse proxy & timeout hardening
  httpServer.requestTimeout = 30000;
  httpServer.headersTimeout = 35000;
  httpServer.keepAliveTimeout = 65000;

  connectDbWithRetry().catch((err) => {
    console.warn('[RK Nutrition Server] Background DB connection attempt failed:', err.message);
  });

  process.on('SIGTERM', () => void gracefulShutdown('SIGTERM', 0));
  process.on('SIGINT', () => void gracefulShutdown('SIGINT', 0));
  process.on('unhandledRejection', (reason) => {
    logEvent('ERROR', 'PROCESS', 'Unhandled Promise Rejection detected', {
      error: reason instanceof Error ? reason.message : String(reason)
    });
  });
  process.on('uncaughtException', (err) => {
    logEvent('FATAL', 'PROCESS', 'Uncaught Exception detected; initiating controlled shutdown', {
      error: err?.message || String(err),
      stack: process.env.NODE_ENV === 'development' ? err?.stack : undefined
    });
    void gracefulShutdown('uncaughtException', 1);
  });
}

export default app;
