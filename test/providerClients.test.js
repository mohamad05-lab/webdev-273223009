const assert = require('node:assert/strict');
const test = require('node:test');
const geminiClient = require('../src/services/geminiClient');
const googleOAuthClient = require('../src/services/googleOAuthClient');

function setEnvironment(context, values) {
  const originalValues = new Map(
    Object.keys(values).map((key) => [key, process.env[key]]),
  );
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  context.after(() => {
    for (const [key, value] of originalValues) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
}

function fakeResponse(payload, { ok = true } = {}) {
  return { ok, json: async () => payload };
}

test('Gemini client reports configuration and refuses calls without a key', async (context) => {
  setEnvironment(context, { GEMINI_API_KEY: undefined });
  assert.equal(geminiClient.isConfigured(), false);
  await assert.rejects(
    geminiClient.suggestDescription({ title: 'Board Night', keywords: 'games' }),
    /Gemini is not configured/,
  );

  process.env.GEMINI_API_KEY = 'test-only-gemini-key';
  assert.equal(geminiClient.isConfigured(), true);
});

test('Gemini client builds a request and joins text from a fake response', async (context) => {
  setEnvironment(context, { GEMINI_API_KEY: 'test-only-gemini-key' });
  let requestUrl;
  let requestOptions;
  context.mock.method(global, 'fetch', async (url, options) => {
    requestUrl = url;
    requestOptions = options;
    return fakeResponse({
      candidates: [{
        content: {
          parts: [{ text: 'A welcoming event.' }, { text: 17 }, null, { text: ' Bring friends.' }],
        },
      }],
    });
  });
  const controller = new AbortController();

  assert.equal(
    await geminiClient.suggestDescription(
      { title: 'Board Night', keywords: 'games' },
      { signal: controller.signal },
    ),
    'A welcoming event. Bring friends.',
  );
  const url = new URL(requestUrl);
  assert.equal(url.pathname.endsWith('/gemini-2.5-flash:generateContent'), true);
  assert.equal(url.searchParams.get('key'), 'test-only-gemini-key');
  assert.equal(requestOptions.method, 'POST');
  assert.match(requestOptions.body, /Board Night/);
  assert.equal(requestOptions.signal, controller.signal);
});

test('Gemini client surfaces HTTP errors and safely handles missing response parts', async (context) => {
  setEnvironment(context, { GEMINI_API_KEY: 'test-only-gemini-key' });
  let payload = {};
  let ok = false;
  context.mock.method(global, 'fetch', async () => fakeResponse(payload, { ok }));

  await assert.rejects(
    geminiClient.suggestDescription({ title: 'Board Night', keywords: 'games' }),
    /Gemini suggestion request failed/,
  );

  ok = true;
  assert.equal(
    await geminiClient.suggestDescription({ title: 'Board Night', keywords: 'games' }),
    null,
  );
  payload = { candidates: [{ content: { parts: [{ text: 'Only text.' }, { text: false }] } }] };
  assert.equal(
    await geminiClient.suggestDescription({ title: 'Board Night', keywords: 'games' }),
    'Only text.',
  );
});

test('Google OAuth client requires all configuration values', async (context) => {
  setEnvironment(context, {
    GOOGLE_CLIENT_ID: undefined,
    GOOGLE_CLIENT_SECRET: undefined,
    GOOGLE_REDIRECT_URI: undefined,
  });
  assert.equal(googleOAuthClient.isConfigured(), false);
  assert.throws(() => googleOAuthClient.getAuthorizationUrl('state'), /not configured/);

  process.env.GOOGLE_CLIENT_ID = 'test-client-id';
  process.env.GOOGLE_CLIENT_SECRET = 'test-client-secret';
  assert.equal(googleOAuthClient.isConfigured(), false);
  process.env.GOOGLE_REDIRECT_URI = 'http://localhost/callback';
  assert.equal(googleOAuthClient.isConfigured(), true);
});

test('Google OAuth authorization URL contains the expected flow parameters', (context) => {
  setEnvironment(context, {
    GOOGLE_CLIENT_ID: 'test-client-id',
    GOOGLE_CLIENT_SECRET: 'test-client-secret',
    GOOGLE_REDIRECT_URI: 'http://localhost/callback',
  });
  const url = new URL(googleOAuthClient.getAuthorizationUrl('test-state'));

  assert.equal(url.origin, 'https://accounts.google.com');
  assert.equal(url.pathname, '/o/oauth2/v2/auth');
  assert.equal(url.searchParams.get('client_id'), 'test-client-id');
  assert.equal(url.searchParams.get('redirect_uri'), 'http://localhost/callback');
  assert.equal(url.searchParams.get('response_type'), 'code');
  assert.equal(url.searchParams.get('scope'), 'openid email');
  assert.equal(url.searchParams.get('state'), 'test-state');
});

test('Google OAuth client exchanges a code and returns a fake identity', async (context) => {
  setEnvironment(context, {
    GOOGLE_CLIENT_ID: 'test-client-id',
    GOOGLE_CLIENT_SECRET: 'test-client-secret',
    GOOGLE_REDIRECT_URI: 'http://localhost/callback',
  });
  const calls = [];
  context.mock.method(global, 'fetch', async (url, options) => {
    calls.push({ url, options });
    if (calls.length === 1) return fakeResponse({ access_token: 'test-only-access-token' });
    return fakeResponse({ sub: 'google-subject', email: 'student@example.test' });
  });

  assert.deepEqual(await googleOAuthClient.getIdentity('test-code'), {
    sub: 'google-subject',
    email: 'student@example.test',
  });
  assert.equal(calls.length, 2);
  assert.equal(calls[0].url, 'https://oauth2.googleapis.com/token');
  assert.equal(calls[0].options.method, 'POST');
  assert.equal(calls[0].options.body.get('code'), 'test-code');
  assert.equal(calls[0].options.body.get('client_secret'), 'test-client-secret');
  assert.equal(calls[0].options.signal instanceof AbortSignal, true);
  assert.equal(calls[1].url, 'https://openidconnect.googleapis.com/v1/userinfo');
  assert.equal(calls[1].options.headers.authorization, 'Bearer test-only-access-token');
  assert.equal(calls[1].options.signal instanceof AbortSignal, true);
});

test('Google OAuth client rejects failed and malformed token responses', async (context) => {
  setEnvironment(context, {
    GOOGLE_CLIENT_ID: 'test-client-id',
    GOOGLE_CLIENT_SECRET: 'test-client-secret',
    GOOGLE_REDIRECT_URI: 'http://localhost/callback',
  });
  let response = fakeResponse({}, { ok: false });
  context.mock.method(global, 'fetch', async () => response);

  await assert.rejects(googleOAuthClient.getIdentity('test-code'), /token exchange failed/);
  response = fakeResponse({});
  await assert.rejects(googleOAuthClient.getIdentity('test-code'), /invalid token response/);
});

test('Google OAuth client rejects failed user information requests', async (context) => {
  setEnvironment(context, {
    GOOGLE_CLIENT_ID: 'test-client-id',
    GOOGLE_CLIENT_SECRET: 'test-client-secret',
    GOOGLE_REDIRECT_URI: 'http://localhost/callback',
  });
  let callCount = 0;
  context.mock.method(global, 'fetch', async () => {
    callCount += 1;
    return callCount === 1
      ? fakeResponse({ access_token: 'test-only-access-token' })
      : fakeResponse({}, { ok: false });
  });

  await assert.rejects(
    googleOAuthClient.getIdentity('test-code'),
    /user information request failed/,
  );
});
