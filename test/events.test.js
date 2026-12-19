const assert = require('node:assert/strict');
const test = require('node:test');
const eventsData = require('../src/data/events');
const { listUpcomingEvents } = require('../src/services/eventsService');

test('AC-10 an upcoming event has a title, date, and available places', async (context) => {
  const originalListUpcomingEvents = eventsData.listUpcomingEvents;
  eventsData.listUpcomingEvents = async () => [{
    id: 'event-1',
    title: 'Campus Gardening Meetup',
    starts_at: new Date('2026-12-19T18:00:00.000Z'),
    capacity: 30,
    available_places: 23,
    reservation_id: null,
  }];
  context.after(() => {
    eventsData.listUpcomingEvents = originalListUpcomingEvents;
  });

  assert.deepEqual(await listUpcomingEvents(), [{
    id: 'event-1',
    title: 'Campus Gardening Meetup',
    date: '2026-12-19T18:00:00.000Z',
    capacity: 30,
    availablePlaces: 23,
    reservationId: null,
  }]);
});