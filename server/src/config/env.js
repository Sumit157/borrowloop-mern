import dotenv from 'dotenv';

dotenv.config();

// Development defaults keep `npm run dev` working with no .env file.
// JWT secrets are deliberately not required yet: auth arrives in Phase 2.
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
  get isProduction() {
    return this.nodeEnv === 'production';
  },
};

if (Number.isNaN(env.port)) {
  throw new Error(`Invalid PORT: "${process.env.PORT}" must be a number`);
}
