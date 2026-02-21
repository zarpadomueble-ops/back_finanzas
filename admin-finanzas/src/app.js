const express = require('express');
const helmet = require('helmet');
const session = require('express-session');
const cookieParser = require('cookie-parser');
const env = require('./config/env');
const { createCorsMiddleware } = require('./middleware/cors');
const { errorHandler } = require('./middleware/error-handler');
const { createSessionStore } = require('./db/session-store');
const { authRouter } = require('./routes/auth-routes');
const { finanzasRouter } = require('./routes/finanzas-routes');
const { csrfProtection } = require('./middleware/csrf');

function createApp() {
  const app = express();
  const corsMiddleware = createCorsMiddleware();
  const sessionStore = createSessionStore();

  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use(helmet({
    crossOriginResourcePolicy: false,
    contentSecurityPolicy: false
  }));

  app.use(corsMiddleware);
  app.options('*', corsMiddleware);

  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: false }));
  app.use(cookieParser());

  app.use(
    session({
      name: env.session.name,
      secret: env.session.secret,
      store: sessionStore,
      resave: false,
      saveUninitialized: false,
      rolling: true,
      cookie: {
        httpOnly: true,
        secure: env.isProduction,
        sameSite: 'lax',
        maxAge: env.session.maxAgeMs
      }
    })
  );

  app.get('/health', (_req, res) => {
    res.json({ ok: true, service: 'admin-finanzas' });
  });

  app.get('/api/admin/csrf', csrfProtection, (req, res) => {
    res.json({
      ok: true,
      csrfToken: req.csrfToken()
    });
  });

  app.use('/api/admin/auth', authRouter);
  app.use('/api/admin/finanzas', finanzasRouter);

  app.use((_req, res) => {
    res.status(404).json({ ok: false, error: 'Ruta no encontrada.' });
  });

  app.use(errorHandler);

  return app;
}

module.exports = { createApp };
