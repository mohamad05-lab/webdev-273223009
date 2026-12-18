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

function showMessage(state, message) {
  eventsState.hidden = false;
  eventsState.dataset.state = state;
  eventsMessage.textContent = message;
  eventsList.hidden = state !== 'success';
  eventsList.setAttribute('aria-busy', 'false');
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

  item.append(dateTile, details, availability);
  return item;
}

function isValidEvent(event) {
  return event
    && typeof event.id === 'string'
    && typeof event.title === 'string'
    && event.title.trim().length > 0
    && typeof event.date === 'string'
    && Number.isInteger(event.availablePlaces)
    && event.availablePlaces >= 0;
}

async function loadEvents() {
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
    eventsList.hidden = false;
    eventsList.setAttribute('aria-busy', 'false');
    showMessage('success', `${payload.events.length} upcoming ${payload.events.length === 1 ? 'event' : 'events'}`);
  } catch (error) {
    if (error.status === 401) {
      showMessage('error', 'Your session has expired. Sign in again, then return to events.');
      const signInLink = document.createElement('a');
      signInLink.href = '/login';
      signInLink.textContent = 'Sign in';
      eventsState.append(' ', signInLink);
    } else {
      showMessage('error', 'We could not load events right now. Check your connection and try again.');
    }
  }
}

retryButton.addEventListener('click', loadEvents);
loadEvents();