const AUTHORIZATION_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
const USERINFO_ENDPOINT = 'https://openidconnect.googleapis.com/v1/userinfo';
const REQUEST_TIMEOUT_MS = 10_000;

function isConfigured() {
  return Boolean(
    process.env.GOOGLE_CLIENT_ID &&
    process.env.GOOGLE_CLIENT_SECRET &&
    process.env.GOOGLE_REDIRECT_URI,
  );
}

function requireConfiguration() {
  if (!isConfigured()) throw new Error('Google OAuth is not configured.');
  return {
    clientId: process.env.GOOGLE_CLIENT_ID,
    clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    redirectUri: process.env.GOOGLE_REDIRECT_URI,
  };
}

function getAuthorizationUrl(state) {
  const { clientId, redirectUri } = requireConfiguration();
  const url = new URL(AUTHORIZATION_ENDPOINT);
  url.searchParams.set('client_id', clientId);
  url.searchParams.set('redirect_uri', redirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', 'openid email');
  url.searchParams.set('state', state);
  return url.toString();
}

async function getIdentity(code) {
  const { clientId, clientSecret, redirectUri } = requireConfiguration();
  const tokenResponse = await fetch(TOKEN_ENDPOINT, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
    }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!tokenResponse.ok) throw new Error('Google OAuth token exchange failed.');

  const tokenPayload = await tokenResponse.json();
  if (typeof tokenPayload.access_token !== 'string') {
    throw new Error('Google OAuth returned an invalid token response.');
  }

  const identityResponse = await fetch(USERINFO_ENDPOINT, {
    headers: { authorization: `Bearer ${tokenPayload.access_token}` },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!identityResponse.ok) throw new Error('Google user information request failed.');
  return identityResponse.json();
}

module.exports = { getAuthorizationUrl, getIdentity, isConfigured };
