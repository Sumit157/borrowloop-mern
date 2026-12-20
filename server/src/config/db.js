import mongoose from 'mongoose';
import { env } from './env.js';

// Connection never blocks server startup: the health endpoint reports the
// real state either way, so a stopped local MongoDB is visible, not fatal.
export async function connectMongo() {
  try {
    await mongoose.connect(env.mongodbUri, { serverSelectionTimeoutMS: 5000 });
    console.log(`[db] connected to ${mongoose.connection.host}/${mongoose.connection.name}`);
    return true;
  } catch (error) {
    console.error(`[db] connection failed: ${error.message}`);
    console.error('[db] is MongoDB running? Check MONGODB_URI in server/.env');
    return false;
  }
}

export function getDbStatus() {
  return mongoose.connection.readyState === 1 ? 'connected' : 'disconnected';
}

export async function disconnectMongo() {
  await mongoose.disconnect();
}
