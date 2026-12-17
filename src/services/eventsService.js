const eventsData = require('../data/events');

async function listUpcomingEvents() {
  const events = await eventsData.listUpcomingEvents();
  return events.map((event) => ({
    id: event.id,
    title: event.title,
    date: event.starts_at.toISOString(),
    availablePlaces: event.available_places,
  }));
}

module.exports = { listUpcomingEvents };