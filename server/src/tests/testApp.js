import { MongoMemoryServer } from 'mongodb-memory-server';

// Plain standalone mongod: Phase 2 needs no transactions.
// Phase 4 switches this to MongoMemoryReplSet for reservation concurrency tests.
export async function initTestApp() {
  // launchTimeout: cold starts occasionally exceed the 10s default under load.
  const mongod = await MongoMemoryServer.create({ instance: { launchTimeout: 60000 } });
  process.env.MONGODB_URI = mongod.getUri('borrowloop');

  // Imported only after MONGODB_URI is set: config/env reads it at import time.
  const { default: app } = await import('../app.js');
  const db = await import('../config/db.js');

  const connected = await db.connectMongo();
  if (!connected) throw new Error('Test MongoDB failed to connect');

  return {
    app,
    async cleanup() {
      await db.disconnectMongo();
      await mongod.stop();
    },
  };
}
