const express = require('express');
const path = require('node:path');
const eventsService = require('../services/eventsService');
const {
  loadSessionUser,
  requireApiAuthentication,
  requirePageAuthentication,
} = require('../middleware/authentication');

const router = express.Router();
const EVENTS_PAGE = path.join(__dirname, '../../public/events.html');

router.get('/events', loadSessionUser, requirePageAuthentication, (req, res) => {
  res.sendFile(EVENTS_PAGE);
});

router.get(
  '/api/events',
  loadSessionUser,
  requireApiAuthentication,
  async (req, res, next) => {
    try {
    const events = await eventsService.listUpcomingEvents(req.user.id);
      res.set('Cache-Control', 'no-store');
      res.json({ events });
    } catch (error) {
      next(error);
    }
  },
);

module.exports = router;