const { createHash, randomBytes } = require('node:crypto');
const users = require('../data/users');
const sessions = require('../data/sessions');

const SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const SESSION_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

function hashToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

async function signIn(email, password) {
  if (
    typeof email !== 'string' ||
    typeof password !== 'string' ||
    !email.trim() ||
    !password ||
    email.length > 254 ||
    password.length > 1024
  ) {
    return null;
  }

  const user = await users.findAuthenticatedUser(email.trim(), password);
  if (!user) return null;

  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  await sessions.createSession(user.id, hashToken(token), expiresAt);

  return { token, user, maxAgeMs: SESSION_TTL_MS };
}

async function findSessionUser(token) {
  if (typeof token !== 'string' || !SESSION_TOKEN_PATTERN.test(token)) return null;
  return sessions.findActiveSession(hashToken(token));
}

module.exports = { findSessionUser, signIn };