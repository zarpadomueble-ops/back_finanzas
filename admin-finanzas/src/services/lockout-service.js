const env = require('../config/env');

const attemptsByKey = new Map();

function buildLockoutKey(username, ipAddress) {
  return `${String(username || '').trim().toLowerCase()}|${String(ipAddress || '').trim()}`;
}

function getLockoutState(key) {
  const state = attemptsByKey.get(key);
  if (!state) {
    return {
      isLocked: false,
      retryAfterMs: 0,
      failures: 0
    };
  }

  const now = Date.now();
  const isLocked = state.lockedUntil > now;
  const retryAfterMs = isLocked ? state.lockedUntil - now : 0;

  if (!isLocked && state.failures < env.limits.lockoutThreshold) {
    return {
      isLocked: false,
      retryAfterMs: 0,
      failures: state.failures
    };
  }

  return {
    isLocked,
    retryAfterMs,
    failures: state.failures
  };
}

function registerFailure(key) {
  const now = Date.now();
  const existing = attemptsByKey.get(key) || {
    failures: 0,
    firstFailureAt: now,
    lockedUntil: 0
  };

  if (now - existing.firstFailureAt > env.limits.lockoutWindowMs) {
    existing.failures = 0;
    existing.firstFailureAt = now;
    existing.lockedUntil = 0;
  }

  existing.failures += 1;

  if (existing.failures >= env.limits.lockoutThreshold) {
    existing.lockedUntil = now + env.limits.lockoutWindowMs;
  }

  attemptsByKey.set(key, existing);

  return {
    failures: existing.failures,
    lockedUntil: existing.lockedUntil
  };
}

function clearFailures(key) {
  attemptsByKey.delete(key);
}

function pruneStale() {
  const now = Date.now();
  for (const [key, state] of attemptsByKey.entries()) {
    if (state.lockedUntil > 0 && state.lockedUntil < now && now - state.firstFailureAt > env.limits.lockoutWindowMs * 2) {
      attemptsByKey.delete(key);
    }
  }
}

setInterval(pruneStale, 60 * 1000).unref();

module.exports = {
  buildLockoutKey,
  getLockoutState,
  registerFailure,
  clearFailures
};
