const express = require('express');
const path = require('node:path');
const { randomBytes, timingSafeEqual } = require('node:crypto');
const authService = require('../services/authService');
const googleOAuthClient = require('../services/googleOAuthClient');
const { SESSION_COOKIE } = require('../middleware/authentication');
const { requireSameOrigin } = require('../middleware/csrfProtection');

const LOGIN_PAGE = path.join(__dirname, '../../public/login.html');
const GOOGLE_STATE_COOKIE = 'club_google_state';
const GOOGLE_LINK_COOKIE = 'club_google_link';
const OAUTH_STATE_PATTERN = /^[A-Za-z0-9_-]{43}$/;

function isAllowedOrigin(req) {
  const origin = req.get('origin');
  const allowedOrigins = new Set([`${req.protocol}://${req.host}`]);
  const publicBaseUrl = process.env.PUBLIC_BASE_URL || (
    process.env.CODESPACE_NAME
      ? `http://localhost:${Number(process.env.PORT) || 3000}`
      : null
  );
  if (publicBaseUrl) {
    try {
      allowedOrigins.add(new URL(publicBaseUrl).origin);
    } catch {
      return null;
    }
  }
  return Boolean(origin) && allowedOrigins.has(origin);
}

function cookieOptions(req, path) {
  return {
    httpOnly: true,
    secure: req.secure || process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path,
  };
}

function setSessionCookie(req, res, session) {
  res.cookie(SESSION_COOKIE, session.token, {
    ...cookieOptions(req, '/'),
    maxAge: session.maxAgeMs,
  });
}

function validOAuthState(queryState, cookieState) {
  if (
    typeof queryState !== 'string' ||
    typeof cookieState !== 'string' ||
    !OAUTH_STATE_PATTERN.test(queryState) ||
    !OAUTH_STATE_PATTERN.test(cookieState)
  ) {
    return false;
  }
  return timingSafeEqual(Buffer.from(queryState), Buffer.from(cookieState));
}

function readCookie(req, name) {
  const cookieHeader = req.get('cookie');
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(';')) {
    const separator = part.indexOf('=');
    if (separator >= 0 && part.slice(0, separator).trim() === name) {
      return part.slice(separator + 1).trim();
    }
  }
  return null;
}

function createAuthRouter(service = authService, google = googleOAuthClient) {
  const router = express.Router();

  router.get('/login', (req, res) => {
    res.sendFile(LOGIN_PAGE);
  });

  router.post('/login', async (req, res, next) => {
    try {
      const originAllowed = isAllowedOrigin(req);
      if (originAllowed === null) return res.sendStatus(500);
      if (!originAllowed) return res.sendStatus(403);

      const session = await service.signIn(req.body.email, req.body.password);
      if (!session) return res.redirect(303, '/login?error=1');

      setSessionCookie(req, res, session);
      return res.redirect(303, '/events');
    } catch (error) {
      next(error);
    }
  });

  router.post(
    '/logout',
    requireSameOrigin,
    async (req, res, next) => {
      try {
        await service.signOut(readCookie(req, SESSION_COOKIE));
        res.clearCookie(SESSION_COOKIE, cookieOptions(req, '/'));
        return res.redirect(303, '/login?signed_out=1');
      } catch (error) {
        return next(error);
      }
    },
  );

  router.get('/auth/google', (req, res, next) => {
    if (!google.isConfigured()) return res.sendStatus(503);
    const state = randomBytes(32).toString('base64url');
    res.cookie(GOOGLE_STATE_COOKIE, state, {
      ...cookieOptions(req, '/auth/google'),
      maxAge: 10 * 60 * 1000,
    });
    try {
      return res.redirect(302, google.getAuthorizationUrl(state));
    } catch (error) {
      return next(error);
    }
  });

  router.get('/auth/google/callback', async (req, res, next) => {
    res.clearCookie(GOOGLE_STATE_COOKIE, cookieOptions(req, '/auth/google'));
    if (req.query.error) return res.redirect(303, '/login?google_error=cancelled');
    if (!validOAuthState(req.query.state, readCookie(req, GOOGLE_STATE_COOKIE))) {
      return res.redirect(303, '/login?google_error=invalid');
    }
    if (typeof req.query.code !== 'string' || req.query.code.length > 2048) {
      return res.redirect(303, '/login?google_error=invalid');
    }

    try {
      const result = await service.signInWithGoogle(await google.getIdentity(req.query.code));
      if (result.type === 'signed_in') {
        setSessionCookie(req, res, result.session);
        return res.redirect(303, '/events');
      }
      if (result.type !== 'confirm_link') {
        return res.redirect(303, '/login?google_error=not_linkable');
      }

      res.cookie(GOOGLE_LINK_COOKIE, result.token, {
        ...cookieOptions(req, '/auth/google/link'),
        maxAge: result.maxAgeMs,
      });
      return res.redirect(303, '/login?google_link=1');
    } catch (error) {
      return next(error);
    }
  });

  router.post('/auth/google/link', async (req, res, next) => {
    const originAllowed = isAllowedOrigin(req);
    if (originAllowed === null) return res.sendStatus(500);
    if (!originAllowed) return res.sendStatus(403);
    try {
      const result = await service.confirmGoogleLink(
        readCookie(req, GOOGLE_LINK_COOKIE),
        req.body.password,
      );
      if (!result) return res.redirect(303, '/login?google_link=1&google_error=confirmation');
      if (result.type === 'already_linked') {
        res.clearCookie(GOOGLE_LINK_COOKIE, cookieOptions(req, '/auth/google/link'));
        return res.redirect(303, '/login?google_error=already_linked');
      }

      res.clearCookie(GOOGLE_LINK_COOKIE, cookieOptions(req, '/auth/google/link'));
      setSessionCookie(req, res, result.session);
      return res.redirect(303, '/events');
    } catch (error) {
      return next(error);
    }
  });

  return router;
}

module.exports = createAuthRouter();
module.exports.createAuthRouter = createAuthRouter;