import { MongoMemoryReplSet } from 'mongodb-memory-server';

// Single-node replica set: Phase 4 needs real MongoDB transactions for the
// reservation/transition tests. The standalone path (local dev) is exercised
// separately by forcing BORROW_FORCE_NO_TXN=1 in specific tests.
export async function initTestApp() {
  // launchTimeout: cold starts occasionally exceed the 10s default under
  // load; replica-set initiation adds election time on top.
  // storageEngine: transactions require WiredTiger (ephemeralForTest has no
  // transaction support), so it must be explicit here.
  const replSet = await MongoMemoryReplSet.create({
    instanceOpts: [{ launchTimeout: 60000 }],
    replSet: { count: 1, storageEngine: 'wiredTiger' },
  });
  process.env.MONGODB_URI = replSet.getUri('borrowloop');

  // Imported only after MONGODB_URI is set: config/env reads it at import time.
  const { default: app } = await import('../app.js');
  const db = await import('../config/db.js');

  const connected = await db.connectMongo();
  if (!connected) throw new Error('Test MongoDB failed to connect');

  return {
    app,
    async cleanup() {
      await db.disconnectMongo();
      await replSet.stop();
    },
  };
}
