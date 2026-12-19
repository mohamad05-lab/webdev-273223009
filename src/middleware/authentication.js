const authService = require('../services/authService');

const SESSION_COOKIE = 'club_session';

function readSessionToken(cookieHeader) {
  if (!cookieHeader) return null;

  for (const part of cookieHeader.split(';')) {
    const separator = part.indexOf('=');
    if (separator < 0 || part.slice(0, separator).trim() !== SESSION_COOKIE) continue;

    const value = part.slice(separator + 1).trim();
    return /^[A-Za-z0-9_-]{43}$/.test(value) ? value : null;
  }

  return null;
}

async function loadSessionUser(req, res, next) {
  try {
    const token = readSessionToken(req.get('cookie'));
    req.user = token ? await authService.findSessionUser(token) : null;
    next();
  } catch (error) {
    next(error);
  }
}

function requirePageAuthentication(req, res, next) {
  if (!req.user) return res.redirect(302, '/login');
  next();
}

function requireApiAuthentication(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'authentication_required' });
  next();
}

function requireOrganizer(req, res, next) {
  if (req.user.role !== 'organizer') {
    return res.status(403).json({ error: 'organizer_required' });
  }
  next();
}

module.exports = {
  loadSessionUser,
  requireApiAuthentication,
  requireOrganizer,
  requirePageAuthentication,
  SESSION_COOKIE,
};