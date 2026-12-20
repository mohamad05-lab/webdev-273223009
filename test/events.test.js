const assert = require('node:assert/strict');
const test = require('node:test');
const eventsData = require('../src/data/events');
const { listUpcomingEvents, suggestDescription } = require('../src/services/eventsService');

test('AC-10 an upcoming event has a title, date, and available places', async (context) => {
  const originalListUpcomingEvents = eventsData.listUpcomingEvents;
  eventsData.listUpcomingEvents = async () => [{
    id: 'event-1',
    title: 'Campus Gardening Meetup',
    starts_at: new Date('2026-12-19T18:00:00.000Z'),
    capacity: 30,
    available_places: 23,
    reservation_id: null,
  }, {
    id: 'event-2',
    title: 'Campus Board Game Night',
    starts_at: new Date('2026-12-20T18:00:00.000Z'),
    capacity: 20,
    available_places: 14,
    reservation_id: 'reservation-2',
    description: 'Bring a favorite game.',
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
  }, {
    id: 'event-2',
    title: 'Campus Board Game Night',
    date: '2026-12-20T18:00:00.000Z',
    capacity: 20,
    description: 'Bring a favorite game.',
    availablePlaces: 14,
    reservationId: 'reservation-2',
  }]);
});

test('AC-8 event service returns the manual-entry fallback when Gemini is unconfigured', async (context) => {
  const originalApiKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  context.after(() => {
    if (originalApiKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = originalApiKey;
  });

  assert.deepEqual(await suggestDescription({
    title: 'Campus Board Game Night',
    keywords: 'board games, pizza, social',
  }), {
    suggestion: null,
    fallback: true,
    reason: 'not_configured',
  });
});
