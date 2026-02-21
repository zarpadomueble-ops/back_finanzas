const rateLimit = require('express-rate-limit');
const env = require('../config/env');

const loginRateLimiter = rateLimit({
  windowMs: env.limits.loginRateLimitWindowMs,
  max: env.limits.loginRateLimitMax,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    ok: false,
    error: 'Demasiados intentos de login. Intentá nuevamente en unos minutos.'
  }
});

module.exports = {
  loginRateLimiter
};
