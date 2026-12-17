const express = require('express');
const path = require('node:path');
const authService = require('../services/authService');
const { SESSION_COOKIE } = require('../middleware/authentication');

const router = express.Router();
const LOGIN_PAGE = path.join(__dirname, '../../public/login.html');

router.get('/login', (req, res) => {
  res.sendFile(LOGIN_PAGE);
});

router.post('/login', async (req, res, next) => {
  try {
    const origin = req.get('origin');
    const expectedOrigin = `${req.protocol}://${req.get('host')}`;
    if (origin && origin !== expectedOrigin) return res.sendStatus(403);

    const session = await authService.signIn(req.body.email, req.body.password);
    if (!session) return res.redirect(303, '/login?error=1');

    res.cookie(SESSION_COOKIE, session.token, {
      httpOnly: true,
      secure: req.secure || process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: session.maxAgeMs,
    });
    return res.redirect(303, '/events');
  } catch (error) {
    next(error);
  }
});

module.exports = router;