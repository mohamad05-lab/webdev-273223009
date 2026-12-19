const eventsList = document.querySelector('#events-list');
const eventsState = document.querySelector('#events-state');
const eventsMessage = document.querySelector('#events-message');
const retryButton = document.querySelector('#retry-events');

function showLoading() {
  eventsState.hidden = false;
  eventsState.dataset.state = 'loading';
  eventsMessage.textContent = 'Loading upcoming events...';
  retryButton.hidden = true;
  eventsList.hidden = false;
  eventsList.setAttribute('aria-busy', 'true');
  eventsList.replaceChildren(...Array.from({ length: 3 }, createSkeleton));
}

function createSkeleton() {
  const item = document.createElement('li');
  item.className = 'event-card event-skeleton';
  item.setAttribute('aria-hidden', 'true');

  const date = document.createElement('span');
  date.className = 'skeleton-date';

  const copy = document.createElement('span');
  copy.className = 'skeleton-copy';
  const titleLine = document.createElement('span');
  const detailLine = document.createElement('span');
  copy.append(titleLine, detailLine);

  const places = document.createElement('span');
  places.className = 'skeleton-places';
  item.append(date, copy, places);
  return item;
}

function showMessage(state, message, { showEvents = state === 'success' } = {}) {
  eventsState.hidden = false;
  eventsState.dataset.state = state;
  eventsMessage.textContent = message;
  eventsState.querySelector('a')?.remove();
  eventsList.hidden = !showEvents;
  eventsList.setAttribute('aria-busy', String(state === 'loading'));
  retryButton.hidden = state !== 'error';
}

function formatEventDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw new Error('Invalid event date');

  return {
    day: new Intl.DateTimeFormat(undefined, { day: '2-digit' }).format(date),
    month: new Intl.DateTimeFormat(undefined, { month: 'short' }).format(date).toUpperCase(),
    full: new Intl.DateTimeFormat(undefined, {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(date),
  };
}

function createEventCard(event) {
  const item = document.createElement('li');
  item.className = 'event-card';

  const dateParts = formatEventDate(event.date);
  const dateTile = document.createElement('span');
  dateTile.className = 'event-date';
  dateTile.setAttribute('aria-hidden', 'true');
  const day = document.createElement('span');
  day.className = 'event-date-day';
  day.textContent = dateParts.day;
  const month = document.createElement('span');
  month.className = 'event-date-month';
  month.textContent = dateParts.month;
  dateTile.append(day, month);

  const details = document.createElement('div');
  details.className = 'event-details';
  const title = document.createElement('h3');
  title.className = 'event-title';
  title.textContent = event.title;
  const time = document.createElement('time');
  time.className = 'event-time';
  time.dateTime = event.date;
  time.textContent = dateParts.full;
  details.append(title, time);

  const availability = document.createElement('div');
  availability.className = 'event-availability';
  availability.dataset.full = String(event.availablePlaces === 0);
  const count = document.createElement('span');
  count.className = 'availability-count';
  count.textContent = String(event.availablePlaces);
  const label = document.createElement('span');
  label.className = 'availability-label';
  label.textContent = event.availablePlaces === 1 ? 'place available' : 'places available';
  availability.append(count, label);

  const reservationControls = document.createElement('div');
  reservationControls.className = 'reservation-controls';
  const reservationStatus = document.createElement('p');
  reservationStatus.className = 'reservation-status';
  reservationStatus.setAttribute('role', 'status');
  reservationStatus.setAttribute('aria-live', 'polite');
  if (event.reservationId) {
    reservationStatus.textContent = 'You have a reservation.';
  } else if (event.availablePlaces === 0) {
    reservationStatus.textContent = 'This event is full.';
  } else {
    reservationStatus.textContent = 'You have not reserved a place.';
  }

  const actionButton = document.createElement('button');
  actionButton.className = 'reservation-button';
  actionButton.type = 'button';
  actionButton.dataset.eventId = event.id;
  if (event.reservationId) {
    actionButton.dataset.action = 'cancel';
    actionButton.dataset.reservationId = event.reservationId;
    actionButton.textContent = 'Cancel reservation';
  } else {
    actionButton.dataset.action = 'reserve';
    actionButton.textContent = event.availablePlaces === 0 ? 'Event full' : 'Reserve place';
    actionButton.disabled = event.availablePlaces === 0;
  }
  reservationControls.append(reservationStatus, actionButton);

  item.append(dateTile, details, availability, reservationControls);
  return item;
}

function isValidEvent(event) {
  return event
    && typeof event.id === 'string'
    && typeof event.title === 'string'
    && event.title.trim().length > 0
    && typeof event.date === 'string'
    && Number.isInteger(event.availablePlaces)
    && event.availablePlaces >= 0
    && (event.reservationId === null
      || (typeof event.reservationId === 'string' && event.reservationId.length > 0));
}

function addSignInLink() {
  const signInLink = document.createElement('a');
  signInLink.href = '/login';
  signInLink.textContent = 'Sign in';
  eventsState.append(' ', signInLink);
}

function showReservationError(button, message) {
  const status = button.closest('.event-card')?.querySelector('.reservation-status');
  if (status) {
    status.dataset.state = 'error';
    status.textContent = message;
  }
}

async function loadEvents({ message, messageState = 'success' } = {}) {
  showLoading();

  try {
    const response = await fetch('/api/events', {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      credentials: 'same-origin',
    });
    if (!response.ok) {
      const error = new Error('Could not load events');
      error.status = response.status;
      throw error;
    }

    const payload = await response.json();
    if (!payload || !Array.isArray(payload.events) || !payload.events.every(isValidEvent)) {
      throw new Error('Invalid events response');
    }

    if (payload.events.length === 0) {
      showMessage('empty', 'No upcoming events just yet. Check back soon for new campus plans.');
      return;
    }

    eventsList.replaceChildren(...payload.events.map(createEventCard));
    showMessage(
      messageState,
      message || `${payload.events.length} upcoming ${payload.events.length === 1 ? 'event' : 'events'}`,
      { showEvents: true },
    );
  } catch (error) {
    if (error.status === 401) {
      showMessage('error', 'Your session has expired. Sign in again, then return to events.');
      addSignInLink();
    } else {
      showMessage('error', 'We could not load events right now. Check your connection and try again.');
    }
  }
}

async function changeReservation(button) {
  const action = button.dataset.action;
  const eventId = button.dataset.eventId;
  const reservationId = button.dataset.reservationId;
  const status = button.closest('.event-card')?.querySelector('.reservation-status');
  button.disabled = true;
  button.textContent = action === 'reserve' ? 'Reserving...' : 'Cancelling...';
  if (status) {
    status.dataset.state = 'loading';
    status.textContent = action === 'reserve'
      ? 'Reserving your place...'
      : 'Cancelling your reservation...';
  }

  const endpoint = action === 'reserve'
    ? `/api/events/${encodeURIComponent(eventId)}/reservations`
    : `/api/reservations/${encodeURIComponent(reservationId)}`;

  try {
    const response = await fetch(endpoint, {
      method: action === 'reserve' ? 'POST' : 'DELETE',
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      credentials: 'same-origin',
    });

    if ((action === 'reserve' && response.status === 201)
      || (action === 'cancel' && response.status === 204)) {
      await loadEvents({
        message: action === 'reserve'
          ? 'Reservation confirmed. Available places have been refreshed.'
          : 'Reservation cancelled. Available places have been refreshed.',
      });
      return;
    }

    if (response.status === 409) {
      const payload = await response.json();
      const message = {
        event_full: 'This event is full. Available places have been refreshed.',
        duplicate_reservation: 'You already have a reservation for this event. Your reservation status has been refreshed.',
      }[payload.error];
      if (!message) {
        showReservationError(button, 'We could not update your reservation. Please try again.');
        return;
      }
      await loadEvents({ message, messageState: 'error' });
      return;
    }

    if (response.status === 401) {
      showMessage('error', 'Your session has expired. Sign in again, then return to events.');
      addSignInLink();
      return;
    }

    if (response.status === 403) {
      showReservationError(button, 'You can only cancel your own reservation.');
      return;
    }

    if (response.status === 404) {
      await loadEvents({
        message: 'The event or reservation was not found. The event list has been refreshed.',
        messageState: 'error',
      });
      return;
    }

    showReservationError(button, 'We could not update your reservation. Please try again.');
  } catch {
    showReservationError(button, 'We could not reach the server. Check your connection and try again.');
  } finally {
    if (button.isConnected) {
      button.disabled = false;
      button.textContent = action === 'reserve' ? 'Reserve place' : 'Cancel reservation';
    }
  }
}

retryButton.addEventListener('click', loadEvents);
eventsList.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-action]');
  if (button && !button.disabled) changeReservation(button);
});
loadEvents();