const assert = require('node:assert/strict');
const test = require('node:test');
const eventsData = require('../src/data/events');
const {
  createEvent,
  EventError,
  listUpcomingEvents,
  suggestDescription,
  updateEvent,
} = require('../src/services/eventsService');

test('AC-10 an upcoming event has a title, date, and available places', async (context) => {
  const originalListUpcomingEvents = eventsData.listUpcomingEvents;
  eventsData.listUpcomingEvents = async () => [{
    id: 'event-1',
    title: 'Campus Gardening Meetup',
    starts_at: new Date('2026-12-19T18:00:00.000Z'),
    capacity: 30,
    available_places: 23,
    reservation_id: null,
    owner_user_id: null,
  }, {
    id: 'event-2',
    title: 'Campus Board Game Night',
    starts_at: new Date('2026-12-20T18:00:00.000Z'),
    capacity: 20,
    available_places: 14,
    reservation_id: 'reservation-2',
    description: 'Bring a favorite game.',
    owner_user_id: null,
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
    canEdit: false,
  }, {
    id: 'event-2',
    title: 'Campus Board Game Night',
    date: '2026-12-20T18:00:00.000Z',
    capacity: 20,
    description: 'Bring a favorite game.',
    availablePlaces: 14,
    reservationId: 'reservation-2',
    canEdit: false,
  }]);
});

test('AC-20 event list marks only the requesting organizer owner as editable', async (context) => {
  const originalListUpcomingEvents = eventsData.listUpcomingEvents;
  eventsData.listUpcomingEvents = async () => [{
    id: 'owned-event',
    title: 'Owned event',
    starts_at: new Date('2027-01-19T18:00:00.000Z'),
    capacity: 10,
    available_places: 10,
    reservation_id: null,
    owner_user_id: 'organizer-owner',
  }, {
    id: 'other-event',
    title: 'Other event',
    starts_at: new Date('2027-01-20T18:00:00.000Z'),
    capacity: 10,
    available_places: 10,
    reservation_id: null,
    owner_user_id: 'organizer-other',
  }, {
    id: 'legacy-event',
    title: 'Legacy event without an owner',
    starts_at: new Date('2027-01-21T18:00:00.000Z'),
    capacity: 10,
    available_places: 10,
    reservation_id: null,
    owner_user_id: null,
  }];
  context.after(() => {
    eventsData.listUpcomingEvents = originalListUpcomingEvents;
  });

  const listed = await listUpcomingEvents('organizer-owner');

  assert.deepEqual(listed.map(({ id, canEdit }) => ({ id, canEdit })), [
    { id: 'owned-event', canEdit: true },
    { id: 'other-event', canEdit: false },
    { id: 'legacy-event', canEdit: false },
  ]);
});

test('AC-20 event service rejects edits when the organizer does not own the event', async (context) => {
  const originalUpdateEvent = eventsData.updateEvent;
  let updateArguments;
  eventsData.updateEvent = async (...args) => {
    updateArguments = args;
    return { kind: 'not_owner' };
  };
  context.after(() => {
    eventsData.updateEvent = originalUpdateEvent;
  });

  await assert.rejects(
    updateEvent('organizer-other', 'event-1', {
      title: 'Unauthorized edit',
      date: '2027-01-19T18:00:00.000Z',
      capacity: 5,
    }),
    (error) => error instanceof EventError && error.code === 'event_not_owned',
  );
  assert.equal(updateArguments[0], 'event-1');
  assert.equal(updateArguments[1], 'organizer-other');
});

test('AC-20 event service requires organizer identity when creating events', async () => {
  await assert.rejects(
    createEvent(null, {
      title: 'Unowned event',
      date: '2027-01-19T18:00:00.000Z',
      capacity: 5,
    }),
    (error) => error instanceof EventError && error.code === 'event_owner_required',
  );
});

test('AC-20 creating an event records its organizer as the owner', async (context) => {
  const originalCreateEvent = eventsData.createEvent;
  let createInput;
  eventsData.createEvent = async (input) => {
    createInput = input;
    return {
      id: 'created-event',
      title: input.title,
      description: input.description,
      starts_at: input.startsAt,
      capacity: input.capacity,
    };
  };
  context.after(() => {
    eventsData.createEvent = originalCreateEvent;
  });

  await createEvent('organizer-owner', {
    title: 'Owned new event',
    date: '2027-01-19T18:00:00.000Z',
    capacity: 5,
  });

  assert.equal(createInput.ownerUserId, 'organizer-owner');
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
