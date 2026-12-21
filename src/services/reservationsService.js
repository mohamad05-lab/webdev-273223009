const reservationsData = require('../data/reservations');

const DUPLICATE_RESERVATION_INDEX = 'reservations_confirmed_event_user_idx';

class ReservationError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'ReservationError';
    this.code = code;
  }
}

async function listMyReservations(userId) {
  const reservations = await reservationsData.listForUser(userId);
  return reservations
    .filter((reservation) => reservation.status === 'confirmed')
    .map((reservation) => ({
      id: reservation.id,
      eventId: reservation.event_id,
      eventTitle: reservation.title,
      eventDate: reservation.starts_at.toISOString(),
    }));
}

async function reserveEvent(userId, eventId, userRole) {
  if (userRole !== 'student') {
    throw new ReservationError('student_required', 'Only students can reserve event places');
  }

  return reservationsData.withTransaction(async (transaction) => {
    const event = await transaction.lockEvent(eventId);
    if (!event) {
      throw new ReservationError('event_not_found', 'Event not found');
    }

    const existing = await transaction.findConfirmedReservation(eventId, userId);
    if (existing) {
      throw new ReservationError('duplicate_reservation', 'Reservation already exists');
    }

    const reservationCount = await transaction.countConfirmedReservations(eventId);
    if (reservationCount >= event.capacity) {
      throw new ReservationError('event_full', 'Event is full');
    }

    try {
      return await transaction.insertConfirmedReservation(eventId, userId);
    } catch (error) {
      if (error.code === '23505' && error.constraint === DUPLICATE_RESERVATION_INDEX) {
        throw new ReservationError('duplicate_reservation', 'Reservation already exists');
      }
      throw error;
    }
  });
}

async function cancelReservation(userId, reservationId) {
  return reservationsData.withTransaction(async (transaction) => {
    const reservation = await transaction.findReservationForUpdate(reservationId);
    if (!reservation || reservation.status !== 'confirmed') {
      throw new ReservationError('reservation_not_found', 'Reservation not found');
    }
    if (reservation.user_id !== userId) {
      throw new ReservationError('reservation_not_owned', 'Reservation belongs to another student');
    }

    await transaction.deleteConfirmedReservation(reservationId);
  });
}

module.exports = {
  ReservationError,
  cancelReservation,
  listMyReservations,
  reserveEvent,
};
