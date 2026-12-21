const express = require('express');
const reservationsService = require('../services/reservationsService');
const {
  loadSessionUser,
  requireApiAuthentication,
} = require('../middleware/authentication');
const { requireSameOrigin } = require('../middleware/csrfProtection');

const router = express.Router();
const RESERVATION_ERROR_STATUS = {
  duplicate_reservation: 409,
  event_full: 409,
  event_not_found: 404,
  reservation_not_found: 404,
  reservation_not_owned: 403,
  student_required: 403,
};

function handleReservationError(error, res, next) {
  const status = Object.hasOwn(RESERVATION_ERROR_STATUS, error.code)
    ? RESERVATION_ERROR_STATUS[error.code]
    : undefined;
  if (!status) return next(error);
  return res.status(status).json({ error: error.code });
}

router.post(
  '/api/events/:eventId/reservations',
  loadSessionUser,
  requireApiAuthentication,
  requireSameOrigin,
  async (req, res, next) => {
    try {
      const reservation = await reservationsService.reserveEvent(
        req.user.id,
        req.params.eventId,
        req.user.role,
      );
      return res.status(201).json({ reservation });
    } catch (error) {
      return handleReservationError(error, res, next);
    }
  },
);

router.delete(
  '/api/reservations/:reservationId',
  loadSessionUser,
  requireApiAuthentication,
  requireSameOrigin,
  async (req, res, next) => {
    try {
      await reservationsService.cancelReservation(req.user.id, req.params.reservationId);
      return res.sendStatus(204);
    } catch (error) {
      return handleReservationError(error, res, next);
    }
  },
);

module.exports = router;
