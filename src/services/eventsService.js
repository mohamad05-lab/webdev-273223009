const eventsData = require('../data/events');
const eventDescriptionService = require('./eventDescriptionService').createEventDescriptionService();

const MAX_DESCRIPTION_LENGTH = 1000;

class EventError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'EventError';
    this.code = code;
  }
}

function normalizeEvent(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new EventError('invalid_event_data', 'Event details are invalid');
  }

  const title = typeof input.title === 'string' ? input.title.trim() : '';
  const startsAt = typeof input.date === 'string' ? new Date(input.date) : null;
  const description = typeof input.description === 'string' ? input.description.trim() : '';
  if (
    !title
    || !startsAt
    || Number.isNaN(startsAt.getTime())
    || startsAt.getTime() <= Date.now()
    || !Number.isInteger(input.capacity)
    || input.capacity < 1
    || (input.description !== undefined && typeof input.description !== 'string')
    || description.length > MAX_DESCRIPTION_LENGTH
    || /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(description)
  ) {
    throw new EventError('invalid_event_data', 'Event details are invalid');
  }

  return { title, startsAt, capacity: input.capacity, description };
}

function toApiEvent(event) {
  return {
    id: event.id,
    title: event.title,
    date: event.starts_at.toISOString(),
    capacity: event.capacity,
    ...(event.description ? { description: event.description } : {}),
  };
}

function requireOrganizerId(organizerId) {
  if (!organizerId) {
    throw new EventError('event_owner_required', 'Organizer identity is required');
  }
}

async function listUpcomingEvents(userId) {
  const events = await eventsData.listUpcomingEvents(userId);
  return events.map((event) => ({
    id: event.id,
    title: event.title,
    date: event.starts_at.toISOString(),
    capacity: event.capacity,
    ...(event.description ? { description: event.description } : {}),
    availablePlaces: event.available_places,
    reservationId: event.reservation_id ?? null,
    canEdit: typeof userId === 'string' && event.owner_user_id === userId,
  }));
}

async function createEvent(organizerId, input) {
  requireOrganizerId(organizerId);
  const event = await eventsData.createEvent({
    ...normalizeEvent(input),
    ownerUserId: organizerId,
  });
  return toApiEvent(event);
}

async function suggestDescription(input) {
  return eventDescriptionService.suggestDescription(input);
}

async function updateEvent(organizerId, eventId, input) {
  requireOrganizerId(organizerId);
  const event = normalizeEvent(input);
  const result = await eventsData.updateEvent(eventId, organizerId, event);
  if (result.kind === 'not_found') {
    throw new EventError('event_not_found', 'Event not found');
  }
  if (result.kind === 'not_owner') {
    throw new EventError('event_not_owned', 'Only the event owner may edit it');
  }
  if (result.kind === 'capacity_conflict') {
    throw new EventError(
      'capacity_below_reservations',
      'Capacity cannot be lower than confirmed reservations',
    );
  }
  return toApiEvent(result.event);
}

module.exports = {
  EventError,
  createEvent,
  listUpcomingEvents,
  suggestDescription,
  updateEvent,
};