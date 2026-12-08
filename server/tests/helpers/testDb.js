import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';

let mongoServer = null;

/**
 * Connects tests to an isolated MongoDB database:
 * - In CI or when pointing at localhost MongoDB (127.0.0.1 / localhost), uses that local MongoDB.
 * - When MONGODB_URI points to remote Atlas (mongodb+srv://) or is unset, boots an isolated
 *   in-memory MongoDB via mongodb-memory-server so production data is NEVER modified.
 */
export async function connectIsolatedTestDb() {
  const uri = String(process.env.MONGODB_URI || '');
  const isLocalMongo =
    uri.startsWith('mongodb://127.0.0.1') ||
    uri.startsWith('mongodb://localhost');

  if (process.env.USE_EXISTING_MONGODB === 'true' || (process.env.CI === 'true' && uri) || isLocalMongo) {
    return;
  }

  mongoServer = await MongoMemoryServer.create({
    instance: { dbName: 'rk_nutrition' }
  });
  process.env.MONGODB_URI = mongoServer.getUri();
}

export async function disconnectIsolatedTestDb() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect().catch(() => {});
  }
  if (mongoServer) {
    await mongoServer.stop().catch(() => {});
    mongoServer = null;
  }
}
