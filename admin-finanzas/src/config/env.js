const dotenv = require('dotenv');

dotenv.config();

function parseBoolean(value, fallback = false) {
  if (typeof value === 'boolean') return value;
  if (typeof value !== 'string') return fallback;
  const normalized = value.trim().toLowerCase();
  if (['1', 'true', 'yes', 'y', 'on'].includes(normalized)) return true;
  if (['0', 'false', 'no', 'n', 'off'].includes(normalized)) return false;
  return fallback;
}

function parseInteger(value, fallback) {
  const parsed = Number.parseInt(String(value ?? '').trim(), 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function required(name) {
  const value = String(process.env[name] || '').trim();
  if (!value) {
    throw new Error(`Falta variable de entorno obligatoria: ${name}`);
  }
  return value;
}

function optional(name, fallback = '') {
  const value = String(process.env[name] || '').trim();
  return value || fallback;
}

const isProduction = String(process.env.NODE_ENV || '').trim() === 'production';
const sessionSecret = required('SESSION_SECRET');

if (sessionSecret.length < 32) {
  throw new Error('SESSION_SECRET debe tener al menos 32 caracteres.');
}

const allowedOrigins = optional('CORS_ALLOWED_ORIGINS', 'http://localhost:3000,http://localhost:5173,http://localhost:5500')
  .split(',')
  .map((entry) => entry.trim())
  .filter(Boolean);

module.exports = {
  isProduction,
  port: parseInteger(process.env.PORT, 3000),
  adminUser: required('ADMIN_FIN_USER'),
  adminPasswordHash: required('ADMIN_FIN_PASSWORD_HASH'),
  defaultTenantId: optional('ADMIN_FIN_TENANT_ID', 'main'),
  session: {
    secret: sessionSecret,
    name: optional('SESSION_NAME', 'admin_fin_sid'),
    maxAgeMs: parseInteger(process.env.SESSION_MAX_AGE_MS, 1000 * 60 * 60 * 12)
  },
  csrf: {
    cookieName: optional('CSRF_COOKIE_NAME', 'admin_fin_csrf')
  },
  cors: {
    allowedOrigins
  },
  db: {
    host: required('DB_HOST'),
    port: parseInteger(process.env.DB_PORT, 3306),
    user: required('DB_USER'),
    password: required('DB_PASSWORD'),
    name: required('DB_NAME'),
    ssl: parseBoolean(process.env.DB_SSL, true)
  },
  limits: {
    loginRateLimitWindowMs: parseInteger(process.env.LOGIN_RATE_LIMIT_WINDOW_MS, 15 * 60 * 1000),
    loginRateLimitMax: parseInteger(process.env.LOGIN_RATE_LIMIT_MAX, 20),
    lockoutThreshold: parseInteger(process.env.LOCKOUT_THRESHOLD, 5),
    lockoutWindowMs: parseInteger(process.env.LOCKOUT_WINDOW_MS, 10 * 60 * 1000)
  }
};
