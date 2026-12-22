const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const express = require('express');
const test = require('node:test');

const testDatabaseUrl = process.env.TEST_DATABASE_URL;
if (testDatabaseUrl) {
  const databaseName = decodeURIComponent(new URL(testDatabaseUrl).pathname.slice(1));
  assert.match(databaseName, /(^|[_-])test([_-]|$)/i);
  process.env.DATABASE_URL = testDatabaseUrl;
}

const { pool } = testDatabaseUrl ? require('../src/data/db') : { pool: null };
const { createAuthRouter } = require('../src/routes/authRoutes');
const authService = require('../src/services/authService');
const databaseTest = testDatabaseUrl ? test : test.skip;
const identities = new Map();
const google = {
  isConfigured: () => true,
  getAuthorizationUrl: (state) => `https://accounts.google.test/auth?state=${state}`,
  getIdentity: async (code) => identities.get(code),
};
const app = express();
app.use(express.urlencoded({ extended: false }));
app.use(express.json());
app.use(createAuthRouter(authService, google));

let server;
let baseUrl;

if (testDatabaseUrl) {
  test.before(async () => {
    const migration = readFileSync(
      path.join(__dirname, '../db/migrations/003_google_account_linking.sql'),
      'utf8',
    );
    await pool.query(migration);
    server = await new Promise((resolve, reject) => {
      const instance = app.listen(0, '127.0.0.1');
      instance.once('listening', () => resolve(instance));
      instance.once('error', reject);
    });
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  test.after(async () => {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
    await pool.end();
  });
}

async function createUser(context, { email, password = 'existing-password', googleSubject = null }) {
  const id = randomUUID();
  context.after(async () => {
    await pool.query('DELETE FROM users WHERE id = $1', [id]);
  });
  await pool.query(
    `INSERT INTO users (id, email, password_hash, google_subject)
     VALUES ($1, $2, crypt($3, gen_salt('bf')), $4)`,
    [id, email, password, googleSubject],
  );
  return id;
}

function responseCookies(response) {
  return response.headers.getSetCookie().map((cookie) => cookie.split(';', 1)[0]);
}

function findCookie(response, name) {
  return responseCookies(response).find((cookie) => cookie.startsWith(`${name}=`)) ?? null;
}

async function beginGoogleSignIn(identity, context) {
  const start = await fetch(`${baseUrl}/auth/google`, { redirect: 'manual' });
  assert.equal(start.status, 302);
  assert.match(start.headers.get('location'), /^https:\/\/accounts\.google\.test\/auth\?/);

  const stateCookie = findCookie(start, 'club_google_state');
  assert.ok(stateCookie);
  const state = stateCookie.slice('club_google_state='.length);
  const code = randomUUID();
  identities.set(code, identity);
  context.after(() => identities.delete(code));

  const callback = await fetch(
    `${baseUrl}/auth/google/callback?${new URLSearchParams({ code, state })}`,
    {
      headers: { cookie: stateCookie },
      redirect: 'manual',
    },
  );
  return { callback, stateCookie };
}

async function confirmLink(cookie, password) {
  return fetch(`${baseUrl}/auth/google/link`, {
    method: 'POST',
    headers: {
      cookie,
      origin: baseUrl,
      'content-type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({ password }),
    redirect: 'manual',
  });
}

async function confirmLinkWithoutOrigin(cookie, password) {
  return fetch(`${baseUrl}/auth/google/link`, {
    method: 'POST',
    headers: {
      cookie,
      'content-type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({ password }),
    redirect: 'manual',
  });
}

async function passwordSignIn(email, password = 'existing-password') {
  return fetch(`${baseUrl}/login`, {
    method: 'POST',
    headers: {
      origin: baseUrl,
      'content-type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({ email, password }),
    redirect: 'manual',
  });
}

databaseTest('AC-7 a student confirms ownership to link Google without creating a duplicate account', async (context) => {
  const email = `ac7-${randomUUID()}@example.test`;
  const googleSubject = `google-${randomUUID()}`;
  const userId = await createUser(context, { email });
  const { callback } = await beginGoogleSignIn({
    sub: googleSubject,
    email,
    email_verified: true,
  }, context);

  assert.equal(callback.status, 303);
  assert.equal(callback.headers.get('location'), '/login?google_link=1');
  assert.equal(findCookie(callback, 'club_google_link') !== null, true);
  assert.equal(findCookie(callback, 'club_session'), null);

  const linkCookie = findCookie(callback, 'club_google_link');
  const wrongPassword = await confirmLink(linkCookie, 'incorrect-password');
  assert.equal(wrongPassword.status, 303);
  assert.equal(
    wrongPassword.headers.get('location'),
    '/login?google_link=1&google_error=confirmation',
  );
  const beforeConfirmation = await pool.query(
    'SELECT google_subject FROM users WHERE id = $1',
    [userId],
  );
  assert.equal(beforeConfirmation.rows[0].google_subject, null);

  const confirmed = await confirmLink(linkCookie, 'existing-password');
  assert.equal(confirmed.status, 303);
  assert.equal(confirmed.headers.get('location'), '/events');
  assert.ok(findCookie(confirmed, 'club_session'));

  const linkedUser = await pool.query(
    'SELECT email, google_subject FROM users WHERE id = $1',
    [userId],
  );
  const accountCount = await pool.query(
    'SELECT count(*)::integer AS count FROM users WHERE lower(email) = lower($1)',
    [email],
  );
  assert.equal(linkedUser.rows[0].email, email);
  assert.equal(linkedUser.rows[0].google_subject, googleSubject);
  assert.equal(accountCount.rows[0].count, 1);
});

databaseTest('AC-7 rejects unverified Google email and does not create an account', async (context) => {
  const email = `unverified-${randomUUID()}@example.test`;
  const userId = await createUser(context, { email });
  const { callback } = await beginGoogleSignIn({
    sub: `google-${randomUUID()}`,
    email,
    email_verified: false,
  }, context);

  assert.equal(callback.status, 303);
  assert.equal(callback.headers.get('location'), '/login?google_error=not_linkable');
  const userCount = await pool.query(
    'SELECT count(*)::integer AS count FROM users WHERE lower(email) = lower($1)',
    [email],
  );
  const user = await pool.query('SELECT google_subject FROM users WHERE id = $1', [userId]);
  assert.equal(userCount.rows[0].count, 1);
  assert.equal(user.rows[0].google_subject, null);
});

databaseTest('AC-7 refuses to replace an existing Google link or duplicate its account', async (context) => {
  const email = `already-linked-${randomUUID()}@example.test`;
  const userId = await createUser(context, { email, googleSubject: `existing-${randomUUID()}` });
  const { callback } = await beginGoogleSignIn({
    sub: `new-${randomUUID()}`,
    email,
    email_verified: true,
  }, context);
  const linkCookie = findCookie(callback, 'club_google_link');
  const confirmation = await confirmLink(linkCookie, 'existing-password');

  assert.equal(confirmation.status, 303);
  assert.equal(confirmation.headers.get('location'), '/login?google_error=already_linked');
  const result = await pool.query(
    `SELECT email, google_subject
     FROM users
     WHERE id = $1`,
    [userId],
  );
  const count = await pool.query(
    'SELECT count(*)::integer AS count FROM users WHERE lower(email) = lower($1)',
    [email],
  );
  assert.equal(result.rows[0].google_subject.startsWith('existing-'), true);
  assert.equal(count.rows[0].count, 1);
});

databaseTest('AC-7 an existing Google link signs in to the same account', async (context) => {
  const email = `returning-${randomUUID()}@example.test`;
  const googleSubject = `google-${randomUUID()}`;
  const userId = await createUser(context, { email, googleSubject });
  const { callback } = await beginGoogleSignIn({
    sub: googleSubject,
    email,
    email_verified: true,
  }, context);

  assert.equal(callback.status, 303);
  assert.equal(callback.headers.get('location'), '/events');
  assert.ok(findCookie(callback, 'club_session'));
  const accountCount = await pool.query(
    'SELECT count(*)::integer AS count FROM users WHERE lower(email) = lower($1)',
    [email],
  );
  const linkedUser = await pool.query('SELECT id FROM users WHERE google_subject = $1', [googleSubject]);
  assert.equal(accountCount.rows[0].count, 1);
  assert.equal(linkedUser.rows[0].id, userId);
});

databaseTest('local password sign-in remains available alongside Google', async (context) => {
  const email = `local-${randomUUID()}@example.test`;
  await createUser(context, { email });
  const response = await fetch(`${baseUrl}/login`, {
    method: 'POST',
    headers: {
      origin: baseUrl,
      'content-type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({ email, password: 'existing-password' }),
    redirect: 'manual',
  });

  assert.equal(response.status, 303);
  assert.equal(response.headers.get('location'), '/events');
  assert.ok(findCookie(response, 'club_session'));
});

databaseTest('CE-05 password sign-in without Origin is rejected before creating a session', async (context) => {
  const email = `ce05-login-${randomUUID()}@example.test`;
  const userId = await createUser(context, { email });
  const response = await fetch(`${baseUrl}/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ email, password: 'existing-password' }),
    redirect: 'manual',
  });

  assert.equal(response.status, 403);
  assert.equal(findCookie(response, 'club_session'), null);
  const sessions = await pool.query(
    'SELECT count(*)::integer AS count FROM sessions WHERE user_id = $1',
    [userId],
  );
  assert.equal(sessions.rows[0].count, 0);
});

databaseTest('CE-05 Google account linking without Origin is rejected without linking the account', async (context) => {
  const email = `ce05-link-${randomUUID()}@example.test`;
  const googleSubject = `google-${randomUUID()}`;
  const userId = await createUser(context, { email });
  const { callback } = await beginGoogleSignIn({
    sub: googleSubject,
    email,
    email_verified: true,
  }, context);
  const linkCookie = findCookie(callback, 'club_google_link');
  assert.ok(linkCookie);

  const response = await confirmLinkWithoutOrigin(linkCookie, 'existing-password');
  assert.equal(response.status, 403);
  assert.equal(findCookie(response, 'club_session'), null);
  const linkedUser = await pool.query(
    'SELECT google_subject FROM users WHERE id = $1',
    [userId],
  );
  assert.equal(linkedUser.rows[0].google_subject, null);
});

databaseTest('Google OAuth callback rejects a mismatched state', async () => {
  const start = await fetch(`${baseUrl}/auth/google`, { redirect: 'manual' });
  const stateCookie = findCookie(start, 'club_google_state');
  const response = await fetch(
    `${baseUrl}/auth/google/callback?${new URLSearchParams({
      code: 'unused',
      state: `invalid-${randomUUID()}`,
    })}`,
    { headers: { cookie: stateCookie }, redirect: 'manual' },
  );

  assert.equal(response.status, 303);
  assert.equal(response.headers.get('location'), '/login?google_error=invalid');
});

databaseTest('sign-out invalidates the session and clears its cookie', async (context) => {
  const email = `logout-${randomUUID()}@example.test`;
  await createUser(context, { email });
  const signedIn = await passwordSignIn(email);
  const sessionCookie = findCookie(signedIn, 'club_session');
  assert.ok(sessionCookie);
  const token = sessionCookie.slice('club_session='.length);
  assert.ok(await authService.findSessionUser(token));

  const response = await fetch(`${baseUrl}/logout`, {
    method: 'POST',
    headers: { cookie: sessionCookie, origin: baseUrl },
    redirect: 'manual',
  });
  const clearedCookie = response.headers.getSetCookie()
    .find((cookie) => cookie.startsWith('club_session='));

  assert.equal(response.status, 303);
  assert.equal(response.headers.get('location'), '/login?signed_out=1');
  assert.ok(clearedCookie);
  assert.match(clearedCookie, /^club_session=;/);
  assert.match(clearedCookie, /Path=\//i);
  assert.match(clearedCookie, /Expires=Thu, 01 Jan 1970/i);
  assert.match(clearedCookie, /HttpOnly/i);
  assert.match(clearedCookie, /SameSite=Lax/i);
  assert.equal(await authService.findSessionUser(token), null);
});

databaseTest('sign-out without a same-origin header leaves the session active', async (context) => {
  const email = `logout-origin-${randomUUID()}@example.test`;
  await createUser(context, { email });
  const signedIn = await passwordSignIn(email);
  const sessionCookie = findCookie(signedIn, 'club_session');
  assert.ok(sessionCookie);
  const token = sessionCookie.slice('club_session='.length);

  const response = await fetch(`${baseUrl}/logout`, {
    method: 'POST',
    headers: { cookie: sessionCookie },
    redirect: 'manual',
  });

  assert.equal(response.status, 403);
  assert.equal(response.headers.getSetCookie().some((cookie) => (
    cookie.startsWith('club_session=')
  )), false);
  assert.ok(await authService.findSessionUser(token));
});
