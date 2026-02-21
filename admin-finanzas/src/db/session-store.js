const session = require('express-session');
const MySQLStore = require('express-mysql-session')(session);
const env = require('../config/env');

function createSessionStore() {
  const ssl = env.db.ssl ? { rejectUnauthorized: false } : undefined;

  return new MySQLStore({
    host: env.db.host,
    port: env.db.port,
    user: env.db.user,
    password: env.db.password,
    database: env.db.name,
    clearExpired: true,
    checkExpirationInterval: 15 * 60 * 1000,
    expiration: env.session.maxAgeMs,
    createDatabaseTable: true,
    schema: {
      tableName: 'admin_fin_sessions',
      columnNames: {
        session_id: 'session_id',
        expires: 'expires',
        data: 'data'
      }
    },
    ssl
  });
}

module.exports = { createSessionStore };
