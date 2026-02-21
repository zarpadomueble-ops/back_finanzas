const express = require('express');
const env = require('../config/env');
const { loginRateLimiter } = require('../middleware/rate-limit');
const { csrfProtection } = require('../middleware/csrf');
const { validateBody } = require('../middleware/validation');
const { loginSchema } = require('../config/schemas');
const { verifyAdminCredentials, buildSessionUser } = require('../services/auth-service');
const {
  buildLockoutKey,
  getLockoutState,
  registerFailure,
  clearFailures
} = require('../services/lockout-service');
const { requireAdminSession } = require('../middleware/auth');
const { asyncHandler } = require('../utils/async-handler');
const { HttpError } = require('../utils/http-error');

const router = express.Router();

router.get('/csrf', csrfProtection, (req, res) => {
  res.json({
    ok: true,
    csrfToken: req.csrfToken()
  });
});

router.post(
  '/login',
  loginRateLimiter,
  csrfProtection,
  validateBody(loginSchema),
  asyncHandler(async (req, res) => {
    const { username, password } = req.body;
    const lockoutKey = buildLockoutKey(username, req.ip);
    const lockoutState = getLockoutState(lockoutKey);

    if (lockoutState.isLocked) {
      throw new HttpError(
        429,
        `Cuenta temporalmente bloqueada. Reintentá en ${Math.ceil(lockoutState.retryAfterMs / 1000)} segundos.`
      );
    }

    const isValid = await verifyAdminCredentials(username, password);

    if (!isValid) {
      const failureState = registerFailure(lockoutKey);
      console.warn('[admin-finanzas] Login fallido', {
        ip: req.ip,
        username: String(username || '').trim(),
        failures: failureState.failures,
        lockedUntil: failureState.lockedUntil || null,
        at: new Date().toISOString()
      });

      if (failureState.lockedUntil && failureState.lockedUntil > Date.now()) {
        throw new HttpError(429, 'Demasiados intentos fallidos. Bloqueado temporalmente.');
      }

      throw new HttpError(401, 'Credenciales inválidas.');
    }

    clearFailures(lockoutKey);

    await new Promise((resolve, reject) => {
      req.session.regenerate((error) => {
        if (error) return reject(error);
        req.session.adminFin = buildSessionUser();
        req.session.save((saveError) => {
          if (saveError) return reject(saveError);
          return resolve();
        });
      });
    });

    res.json({
      ok: true,
      user: {
        username: req.session.adminFin.username,
        tenantId: req.session.adminFin.tenantId
      }
    });
  })
);

router.post(
  '/logout',
  requireAdminSession,
  csrfProtection,
  asyncHandler(async (req, res) => {
    await new Promise((resolve, reject) => {
      req.session.destroy((error) => {
        if (error) return reject(error);
        return resolve();
      });
    });

    res.clearCookie(env.session.name, {
      httpOnly: true,
      secure: env.isProduction,
      sameSite: 'lax'
    });

    res.clearCookie(env.csrf.cookieName, {
      httpOnly: true,
      secure: env.isProduction,
      sameSite: 'lax'
    });

    res.json({ ok: true });
  })
);

router.get('/me', requireAdminSession, asyncHandler(async (req, res) => {
  const adminFin = req.session.adminFin;
  res.json({
    ok: true,
    user: {
      username: adminFin.username,
      tenantId: adminFin.tenantId
    }
  });
}));

module.exports = { authRouter: router };
