const bcrypt = require('bcrypt');
const env = require('../config/env');

async function verifyAdminCredentials(username, password) {
  const normalizedInputUser = String(username || '').trim();

  if (normalizedInputUser !== env.adminUser) {
    return false;
  }

  return bcrypt.compare(String(password || ''), env.adminPasswordHash);
}

function buildSessionUser() {
  return {
    isAuthenticated: true,
    username: env.adminUser,
    tenantId: env.defaultTenantId
  };
}

module.exports = {
  verifyAdminCredentials,
  buildSessionUser
};
