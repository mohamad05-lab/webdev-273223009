const eventsData = require('../data/events');

async function listUpcomingEvents(userId) {
  const events = await eventsData.listUpcomingEvents(userId);
  return events.map((event) => ({
    id: event.id,
    title: event.title,
    date: event.starts_at.toISOString(),
    availablePlaces: event.available_places,
    reservationId: event.reservation_id ?? null,
  }));
}

module.exports = { listUpcomingEvents };