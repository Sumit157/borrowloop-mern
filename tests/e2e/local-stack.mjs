import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MongoMemoryReplSet } from 'mongodb-memory-server';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const temporaryRoot = await mkdtemp(path.join(os.tmpdir(), 'borrowloop-e2e-'));
const stackFile = path.join(root, 'test-results', 'e2e-stack.json');
const apiPort = Number(process.env.BORROWLOOP_E2E_API_PORT);
const clientPort = Number(process.env.BORROWLOOP_E2E_CLIENT_PORT);
let replSet;
let vite;
let server;
let disconnectMongo;
let stopping = false;

async function stop() {
  if (stopping) return;
  stopping = true;
  vite?.kill();
  if (server) await new Promise((resolve) => server.close(resolve));
  await disconnectMongo?.();
  await replSet?.stop();
  await rm(temporaryRoot, { recursive: true, force: true });
  await rm(stackFile, { force: true });
}

try {
  replSet = await MongoMemoryReplSet.create({
    instanceOpts: [{ launchTimeout: 60000 }],
    replSet: { count: 1, storageEngine: 'wiredTiger' },
  });
  Object.assign(process.env, {
    NODE_ENV: 'test',
    PORT: String(apiPort),
    MONGODB_URI: replSet.getUri('borrowloop_e2e'),
    JWT_ACCESS_SECRET: 'e2e-access-secret-not-for-use-outside-tests',
    JWT_REFRESH_SECRET: 'e2e-refresh-secret-not-for-use-outside-tests',
    CLIENT_URL: `http://127.0.0.1:${clientPort}`,
    BORROWLOOP_UPLOAD_DIR: path.join(temporaryRoot, 'uploads'),
    VITE_API_URL: `http://127.0.0.1:${apiPort}/api/v1`,
  });

  const { default: app } = await import('../../server/src/app.js');
  const db = await import('../../server/src/config/db.js');
  const { connectMongo } = db;
  disconnectMongo = db.disconnectMongo;
  if (!(await connectMongo())) throw new Error('Isolated E2E MongoDB failed to connect');
  server = app.listen(apiPort, '127.0.0.1');
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });
  console.log(`[e2e] API listening at http://127.0.0.1:${server.address().port}`);
  await mkdir(path.dirname(stackFile), { recursive: true });
  await writeFile(stackFile, JSON.stringify({ apiURL: `http://127.0.0.1:${apiPort}` }));

  vite = spawn(
    process.execPath,
    [
      path.join(root, 'node_modules/vite/bin/vite.js'),
      '--host',
      '127.0.0.1',
      '--port',
      String(clientPort),
      '--strictPort',
      '--bypass-lock',
    ],
    {
      cwd: path.join(root, 'client'),
      env: process.env,
      stdio: 'inherit',
    },
  );
  vite.on('exit', (code) => {
    if (!stopping && code !== 0) process.exitCode = code ?? 1;
  });

  process.on('SIGINT', () => void stop());
  process.on('SIGTERM', () => void stop());
  await new Promise(() => {});
} catch (error) {
  await stop();
  console.error(error);
  process.exitCode = 1;
}
