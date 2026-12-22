const express = require('express');
const path = require('node:path');
const eventsService = require('../services/eventsService');
const {
  loadSessionUser,
  requireApiAuthentication,
  requireOrganizer,
  requirePageAuthentication,
} = require('../middleware/authentication');
const { requireSameOrigin } = require('../middleware/csrfProtection');

const router = express.Router();
const EVENTS_PAGE = path.join(__dirname, '../../public/events.html');
const EVENT_ERROR_STATUS = {
  invalid_event_data: 400,
  invalid_suggestion_input: 400,
  event_not_found: 404,
  event_not_owned: 403,
  event_owner_required: 403,
  capacity_below_reservations: 409,
};

function handleEventError(error, res, next) {
  const status = Object.hasOwn(EVENT_ERROR_STATUS, error.code)
    ? EVENT_ERROR_STATUS[error.code]
    : undefined;
  if (!status) return next(error);
  return res.status(status).json({
    error: error.code,
    ...(error.code === 'invalid_suggestion_input' ? { message: error.message } : {}),
  });
}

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
      res.json({ events, canManageEvents: req.user.role === 'organizer' });
    } catch (error) {
      next(error);
    }
  },
);

router.post(
  '/api/events/description-suggestion',
  loadSessionUser,
  requireApiAuthentication,
  requireOrganizer,
  requireSameOrigin,
  async (req, res, next) => {
    try {
      const result = await eventsService.suggestDescription(req.body);
      return res.status(200).json(result);
    } catch (error) {
      return handleEventError(error, res, next);
    }
  },
);

router.post(
  '/api/events',
  loadSessionUser,
  requireApiAuthentication,
  requireOrganizer,
  requireSameOrigin,
  async (req, res, next) => {
    try {
      const event = await eventsService.createEvent(req.user.id, req.body);
      return res.status(201).json({ event });
    } catch (error) {
      return handleEventError(error, res, next);
    }
  },
);

router.put(
  '/api/events/:eventId',
  loadSessionUser,
  requireApiAuthentication,
  requireOrganizer,
  requireSameOrigin,
  async (req, res, next) => {
    try {
      const event = await eventsService.updateEvent(req.user.id, req.params.eventId, req.body);
      return res.status(200).json({ event });
    } catch (error) {
      return handleEventError(error, res, next);
    }
  },
);

module.exports = router;