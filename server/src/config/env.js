import dotenv from 'dotenv';

dotenv.config();

// Development defaults keep the server bootable without a .env file.
// JWT secrets are not among them: tokens must never fall back to a known value.
const defaults = {
  PORT: '5000',
  NODE_ENV: 'development',
  MONGODB_URI: 'mongodb://127.0.0.1:27017/borrowloop',
  CLIENT_URL: 'http://localhost:5173',
};

function read(key) {
  const value = process.env[key];
  return value === undefined || value === '' ? defaults[key] : value;
}

export const env = {
  port: Number(read('PORT')),
  nodeEnv: read('NODE_ENV'),
  mongodbUri: read('MONGODB_URI'),
  clientUrl: read('CLIENT_URL'),
  jwtAccessSecret: process.env.JWT_ACCESS_SECRET || '',
  jwtRefreshSecret: process.env.JWT_REFRESH_SECRET || '',
  get isProduction() {
    return this.nodeEnv === 'production';
  },
  get isTest() {
    return this.nodeEnv === 'test';
  },
};

if (Number.isNaN(env.port)) {
  throw new Error(`Invalid PORT: "${process.env.PORT}" must be a number`);
}

if (!Number.isInteger(env.port) || env.port < 1 || env.port > 65535) {
  throw new Error('PORT must be an integer between 1 and 65535');
}

if (!['development', 'test', 'production'].includes(env.nodeEnv)) {
  throw new Error('NODE_ENV must be development, test, or production');
}

try {
  const clientUrl = new URL(env.clientUrl);
  if (!['http:', 'https:'].includes(clientUrl.protocol)) throw new Error();
} catch {
  throw new Error('CLIENT_URL must be an absolute HTTP or HTTPS URL');
}

// Fail fast outside tests: an unset secret would silently sign guessable tokens.
if (!env.isTest && (!env.jwtAccessSecret || !env.jwtRefreshSecret)) {
  throw new Error(
    'JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be set. ' +
      'Copy server/.env.example to server/.env and generate values with: ' +
      'node -e "console.log(require(\'crypto\').randomBytes(48).toString(\'base64url\'))"'
  );
}
