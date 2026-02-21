const csrf = require('csurf');
const env = require('../config/env');

const csrfProtection = csrf({
  cookie: {
    key: env.csrf.cookieName,
    httpOnly: true,
    secure: env.isProduction,
    sameSite: 'lax',
    path: '/'
  }
});

module.exports = { csrfProtection };
