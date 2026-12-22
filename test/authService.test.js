const assert = require('node:assert/strict');
const { createHash, randomBytes } = require('node:crypto');
const test = require('node:test');
const users = require('../src/data/users');
const sessions = require('../src/data/sessions');
const authService = require('../src/services/authService');

test('sign-in rejects invalid inputs before querying users', async () => {
  const invalidInputs = [
    [null, 'password'],
    ['student@example.test', null],
    [' ', 'password'],
    ['student@example.test', ''],
    ['e'.repeat(255), 'password'],
    ['student@example.test', 'p'.repeat(1025)],
  ];

  for (const [email, password] of invalidInputs) {
    assert.equal(await authService.signIn(email, password), null);
  }
});

test('sign-in rejects valid-shaped credentials that do not authenticate', async (context) => {
  context.mock.method(users, 'findAuthenticatedUser', async () => null);

  assert.equal(await authService.signIn('student@example.test', 'wrong-password'), null);
});

test('Google sign-in rejects malformed identities before looking up an account', async () => {
  const invalidIdentities = [
    null,
    { sub: 1, email: 'student@example.test', email_verified: true },
    { sub: '', email: 'student@example.test', email_verified: true },
    { sub: 's'.repeat(256), email: 'student@example.test', email_verified: true },
    { sub: 'google-subject', email: 1, email_verified: true },
    { sub: 'google-subject', email: 'e'.repeat(255), email_verified: true },
    { sub: 'google-subject', email: ' ', email_verified: true },
    { sub: 'google-subject', email: 'not-an-email', email_verified: true },
    { sub: 'google-subject', email: 'student@example.test', email_verified: false },
  ];

  for (const identity of invalidIdentities) {
    assert.deepEqual(await authService.signInWithGoogle(identity), { type: 'rejected' });
  }
});

test('Google sign-in rejects an identity with no linked or local account', async (context) => {
  context.mock.method(users, 'findUserByGoogleSubject', async () => null);
  context.mock.method(users, 'findUserByEmail', async () => null);

  assert.deepEqual(await authService.signInWithGoogle({
    sub: 'google-subject',
    email: 'student@example.test',
    email_verified: true,
  }), { type: 'rejected' });
});

test('Google link confirmation rejects invalid tokens and passwords before database lookups', async () => {
  const validToken = 'a'.repeat(43);
  const invalidInputs = [
    [null, 'password'],
    ['not-a-token', 'password'],
    [validToken, null],
    [validToken, ''],
    [validToken, 'p'.repeat(1025)],
  ];

  for (const [token, password] of invalidInputs) {
    assert.equal(await authService.confirmGoogleLink(token, password), null);
  }
});

test('Google link confirmation rejects a missing challenge', async (context) => {
  context.mock.method(users, 'findGoogleLinkChallenge', async () => null);

  assert.equal(await authService.confirmGoogleLink('a'.repeat(43), 'password'), null);
});

test('Google link confirmation rejects an authenticated user who does not own the challenge', async (context) => {
  context.mock.method(users, 'findGoogleLinkChallenge', async () => ({
    id: 'challenge-owner',
    email: 'student@example.test',
    google_subject: 'google-subject',
  }));
  context.mock.method(users, 'findAuthenticatedUser', async () => ({ id: 'different-user' }));
  const confirmGoogleLink = context.mock.method(users, 'confirmGoogleLink', async () => {
    throw new Error('A mismatched owner must not be linked.');
  });

  assert.equal(await authService.confirmGoogleLink('a'.repeat(43), 'password'), null);
  assert.equal(confirmGoogleLink.mock.calls.length, 0);
});

test('session lookup rejects malformed tokens before querying sessions', async (context) => {
  const findActiveSession = context.mock.method(
    sessions,
    'findActiveSession',
    async () => {
      throw new Error('Malformed tokens must not reach the session store.');
    },
  );

  assert.equal(await authService.findSessionUser(undefined), null);
  assert.equal(await authService.findSessionUser('not-a-session-token'), null);
  assert.equal(findActiveSession.mock.calls.length, 0);
});

test('sign-out ignores malformed tokens without accessing the session store', async (context) => {
  const deleteSession = context.mock.method(sessions, 'deleteSession', async () => {});

  await authService.signOut(undefined);
  await authService.signOut('not-a-session-token');

  assert.equal(deleteSession.mock.calls.length, 0);
});

test('sign-out deletes a session by its token hash', async (context) => {
  const deleteSession = context.mock.method(sessions, 'deleteSession', async () => {});
  const token = randomBytes(32).toString('base64url');
  const tokenHash = createHash('sha256').update(token).digest('hex');

  await authService.signOut(token);

  assert.equal(deleteSession.mock.calls.length, 1);
  assert.equal(deleteSession.mock.calls[0].arguments[0], tokenHash);
});
