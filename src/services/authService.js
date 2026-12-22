const { createHash, randomBytes } = require('node:crypto');
const users = require('../data/users');
const sessions = require('../data/sessions');

const SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const SESSION_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const GOOGLE_LINK_TTL_MS = 10 * 60 * 1000;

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

  return createSession(user);
}

async function createSession(user) {
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  await sessions.createSession(user.id, hashToken(token), expiresAt);
  return { token, user, maxAgeMs: SESSION_TTL_MS };
}

async function signInWithGoogle(identity) {
  if (
    !identity ||
    typeof identity.sub !== 'string' ||
    identity.sub.length === 0 ||
    identity.sub.length > 255 ||
    typeof identity.email !== 'string' ||
    identity.email.length > 254 ||
    !identity.email.trim() ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(identity.email.trim()) ||
    identity.email_verified !== true
  ) {
    return { type: 'rejected' };
  }

  const subject = identity.sub;
  const email = identity.email.trim();
  const linkedUser = await users.findUserByGoogleSubject(subject);
  if (linkedUser) {
    return { type: 'signed_in', session: await createSession(linkedUser) };
  }

  const existingUser = await users.findUserByEmail(email);
  if (!existingUser) return { type: 'rejected' };

  const token = randomBytes(32).toString('base64url');
  await users.createGoogleLinkChallenge(
    existingUser.id,
    email,
    subject,
    hashToken(token),
    new Date(Date.now() + GOOGLE_LINK_TTL_MS),
  );
  return { type: 'confirm_link', token, maxAgeMs: GOOGLE_LINK_TTL_MS };
}

async function confirmGoogleLink(token, password) {
  if (
    typeof token !== 'string' ||
    !SESSION_TOKEN_PATTERN.test(token) ||
    typeof password !== 'string' ||
    !password ||
    password.length > 1024
  ) {
    return null;
  }

  const challenge = await users.findGoogleLinkChallenge(hashToken(token));
  if (!challenge) return null;
  const authenticatedUser = await users.findAuthenticatedUser(challenge.email, password);
  if (!authenticatedUser || authenticatedUser.id !== challenge.id) return null;

  const linked = await users.confirmGoogleLink(
    challenge.id,
    challenge.email,
    challenge.google_subject,
    hashToken(token),
  );
  if (!linked) return { type: 'already_linked' };
  return { type: 'signed_in', session: await createSession(authenticatedUser) };
}

async function findSessionUser(token) {
  if (typeof token !== 'string' || !SESSION_TOKEN_PATTERN.test(token)) return null;
  return sessions.findActiveSession(hashToken(token));
}

async function signOut(token) {
  if (typeof token !== 'string' || !SESSION_TOKEN_PATTERN.test(token)) return;
  await sessions.deleteSession(hashToken(token));
}

module.exports = {
  confirmGoogleLink,
  findSessionUser,
  signOut,
  signIn,
  signInWithGoogle,
};