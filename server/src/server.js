import app from './app.js';
import { env } from './config/env.js';
import { connectMongo } from './config/db.js';

await connectMongo();

app.listen(env.port, () => {
  console.log(`[server] listening on http://localhost:${env.port} (${env.nodeEnv})`);
});
