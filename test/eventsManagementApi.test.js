const assert = require('node:assert/strict');
const { createHash, randomBytes, randomUUID } = require('node:crypto');
const test = require('node:test');

const testDatabaseUrl = process.env.TEST_DATABASE_URL;

if (testDatabaseUrl) {
  const databaseName = decodeURIComponent(new URL(testDatabaseUrl).pathname.slice(1));
  assert.match(databaseName, /(^|[_-])test([_-]|$)/i);
  process.env.DATABASE_URL = testDatabaseUrl;
}

const { pool } = testDatabaseUrl ? require('../src/data/db') : { pool: null };
const app = testDatabaseUrl ? require('../src/app') : null;
const databaseTest = testDatabaseUrl ? test : test.skip;
let server;
let baseUrl;

if (testDatabaseUrl) {
  test.before(async () => {
    server = await new Promise((resolve, reject) => {
      const instance = app.listen(0, '127.0.0.1');
      instance.once('listening', () => resolve(instance));
      instance.once('error', reject);
    });
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  test.after(async () => {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
    await pool.end();
  });
}

async function createFixture(context, { includeSecondOrganizer = false } = {}) {
  const organizerId = randomUUID();
  const secondOrganizerId = includeSecondOrganizer ? randomUUID() : null;
  const studentIds = [randomUUID(), randomUUID()];
  const eventTitles = [];
  const userIds = [
    organizerId,
    ...(secondOrganizerId ? [secondOrganizerId] : []),
    ...studentIds,
  ];
  const tokens = new Map(userIds.map((userId) => [
    userId,
    randomBytes(32).toString('base64url'),
  ]));

  context.after(async () => {
    if (eventTitles.length > 0) {
      await pool.query('DELETE FROM events WHERE title = ANY($1::text[])', [eventTitles]);
    }
    await pool.query('DELETE FROM users WHERE id = ANY($1::uuid[])', [userIds]);
  });

  await pool.query(
    `INSERT INTO users (id, email, password_hash, role)
     VALUES ($1, $2, 'test-only-password-hash', 'organizer'),
            ($3, $4, 'test-only-password-hash', 'student'),
            ($5, $6, 'test-only-password-hash', 'student')`,
    [
      organizerId,
      `organizer-${organizerId}@example.test`,
      studentIds[0],
      `student-${studentIds[0]}@example.test`,
      studentIds[1],
      `student-${studentIds[1]}@example.test`,
    ],
  );

  if (secondOrganizerId) {
    await pool.query(
      `INSERT INTO users (id, email, password_hash, role)
       VALUES ($1, $2, 'test-only-password-hash', 'organizer')`,
      [secondOrganizerId, `organizer-${secondOrganizerId}@example.test`],
    );
  }

  for (const [userId, token] of tokens) {
    const tokenHash = createHash('sha256').update(token).digest('hex');
    await pool.query(
      `INSERT INTO sessions (user_id, token_hash, expires_at)
       VALUES ($1, $2, now() + interval '1 hour')`,
      [userId, tokenHash],
    );
  }

  return { eventTitles, organizerId, secondOrganizerId, studentIds, tokens };
}

async function request(path, { method = 'GET', token, body, rawBody, origin = baseUrl } = {}) {
  const headers = { origin, accept: 'application/json' };
  if (token) headers.cookie = `club_session=${token}`;
  const hasBody = body !== undefined || rawBody !== undefined;
  if (hasBody) headers['content-type'] = 'application/json';

  return fetch(`${baseUrl}${path}`, {
    method,
    headers,
    ...(hasBody ? { body: rawBody ?? JSON.stringify(body) } : {}),
  });
}

databaseTest('AC-9 an unauthenticated visitor is redirected from events to login', async () => {
  const response = await fetch(`${baseUrl}/events`, { redirect: 'manual' });

  assert.equal(response.status, 302);
  assert.equal(response.headers.get('location'), '/login');
});

databaseTest('AC-5 an organizer creates an event that appears in the events list', async (context) => {
  const { eventTitles, organizerId, tokens } = await createFixture(context);
  const title = `Exercise 3 organizer event ${randomUUID()}`;
  const date = new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString();

  const createResponse = await request('/api/events', {
    method: 'POST',
    token: tokens.get(organizerId),
    body: { title, date, capacity: 4 },
  });
  const created = await createResponse.json();
  eventTitles.push(title);

  assert.equal(createResponse.status, 201);
  assert.equal(created.event.title, title);
  assert.equal(created.event.date, date);
  assert.equal(created.event.capacity, 4);

  const listResponse = await request('/api/events', { token: tokens.get(organizerId) });
  const listPayload = await listResponse.json();
  const listed = listPayload.events.find((event) => event.id === created.event.id);
  assert.equal(listResponse.status, 200);
  assert.equal(listPayload.canManageEvents, true);
  assert.equal(listed.title, title);
});

databaseTest('AC-8 an organizer can save a manual event description', async (context) => {
  const { eventTitles, organizerId, tokens } = await createFixture(context);
  const title = `Exercise 3 manual description ${randomUUID()}`;
  const description = 'Bring a favorite board game and meet other students over pizza.';
  eventTitles.push(title);

  const response = await request('/api/events', {
    method: 'POST',
    token: tokens.get(organizerId),
    body: {
      title,
      date: new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString(),
      capacity: 4,
      description,
    },
  });
  const payload = await response.json();

  assert.equal(response.status, 201);
  assert.equal(payload.event.description, description);
  const stored = await pool.query(
    'SELECT description FROM events WHERE title = $1',
    [title],
  );
  assert.equal(stored.rows[0].description, description);
});

databaseTest('AC-11 a deleted event disappears from the refreshed events list', async (context) => {
  const { eventTitles, organizerId, tokens } = await createFixture(context);
  const title = `Exercise 3 deleted event ${randomUUID()}`;
  eventTitles.push(title);
  const inserted = await pool.query(
    `INSERT INTO events (title, starts_at, capacity)
     VALUES ($1, now() + interval '48 hours', 5)
     RETURNING id`,
    [title],
  );
  const eventId = inserted.rows[0].id;

  const beforeDeletion = await request('/api/events', {
    token: tokens.get(organizerId),
  });
  const beforePayload = await beforeDeletion.json();
  assert.equal(beforeDeletion.status, 200);
  assert.ok(beforePayload.events.some((event) => event.id === eventId));

  await pool.query('DELETE FROM events WHERE id = $1', [eventId]);

  const afterRefresh = await request('/api/events', {
    token: tokens.get(organizerId),
  });
  const afterPayload = await afterRefresh.json();
  assert.equal(afterRefresh.status, 200);
  assert.equal(afterPayload.events.some((event) => event.id === eventId), false);
  assert.equal(afterPayload.events.some((event) => event.title === title), false);
});

databaseTest('AC-6 a regular student cannot edit an event', async (context) => {
  const { eventTitles, studentIds, tokens } = await createFixture(context);
  const original = {
    title: `Exercise 3 protected event ${randomUUID()}`,
    startsAt: new Date(Date.now() + 48 * 60 * 60 * 1000),
    capacity: 7,
  };
  eventTitles.push(original.title);

  const inserted = await pool.query(
    `INSERT INTO events (title, starts_at, capacity)
     VALUES ($1, $2, $3)
     RETURNING id`,
    [original.title, original.startsAt, original.capacity],
  );
  const eventId = inserted.rows[0].id;

  const response = await request(`/api/events/${eventId}`, {
    method: 'PUT',
    token: tokens.get(studentIds[0]),
    body: {
      title: 'Unauthorized event edit',
      date: new Date(Date.now() + 72 * 60 * 60 * 1000).toISOString(),
      capacity: 99,
    },
  });

  assert.equal(response.status, 403);
  const studentList = await request('/api/events', { token: tokens.get(studentIds[0]) });
  assert.equal((await studentList.json()).canManageEvents, false);
  const unchanged = await pool.query(
    'SELECT title, starts_at, capacity FROM events WHERE id = $1',
    [eventId],
  );
  assert.equal(unchanged.rows[0].title, original.title);
  assert.equal(unchanged.rows[0].starts_at.toISOString(), original.startsAt.toISOString());
  assert.equal(unchanged.rows[0].capacity, original.capacity);
});

databaseTest('a regular student cannot create an event', async (context) => {
  const { studentIds, tokens } = await createFixture(context);
  const title = `Exercise 3 forbidden event ${randomUUID()}`;
  const response = await request('/api/events', {
    method: 'POST',
    token: tokens.get(studentIds[0]),
    body: {
      title,
      date: new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString(),
      capacity: 3,
    },
  });

  assert.equal(response.status, 403);
  const result = await pool.query('SELECT count(*)::integer AS count FROM events WHERE title = $1', [title]);
  assert.equal(result.rows[0].count, 0);
});

databaseTest('an organizer can edit an existing event', async (context) => {
  const { eventTitles, organizerId, tokens } = await createFixture(context);
  const originalTitle = `Exercise 3 editable event ${randomUUID()}`;
  const title = `${originalTitle} updated`;
  const eventId = randomUUID();
  const date = new Date(Date.now() + 72 * 60 * 60 * 1000).toISOString();
  eventTitles.push(originalTitle, title);

  await pool.query(
    `INSERT INTO events (id, title, starts_at, capacity, owner_user_id)
     VALUES ($1, $2, now() + interval '48 hours', 5, $3)`,
    [eventId, originalTitle, organizerId],
  );
  const response = await request(`/api/events/${eventId}`, {
    method: 'PUT',
    token: tokens.get(organizerId),
    body: { title, date, capacity: 6 },
  });
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.event.title, title);
  assert.equal(body.event.date, date);
  assert.equal(body.event.capacity, 6);
});

databaseTest('AC-20 organizers can edit only events they own', async (context) => {
  const {
    eventTitles,
    organizerId,
    secondOrganizerId,
    tokens,
  } = await createFixture(context, { includeSecondOrganizer: true });
  const title = `Exercise 5 owned event ${randomUUID()}`;
  const createdDate = new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString();
  const createResponse = await request('/api/events', {
    method: 'POST',
    token: tokens.get(organizerId),
    body: { title, date: createdDate, capacity: 4 },
  });
  const created = await createResponse.json();
  eventTitles.push(title);

  assert.equal(createResponse.status, 201);

  const updatedTitle = `${title} updated by the team`;
  const updatedDate = new Date(Date.now() + 72 * 60 * 60 * 1000).toISOString();
  eventTitles.push(updatedTitle);

  const unauthorizedUpdate = await request(`/api/events/${created.event.id}`, {
    method: 'PUT',
    token: tokens.get(secondOrganizerId),
    body: { title: updatedTitle, date: updatedDate, capacity: 5 },
  });
  assert.equal(unauthorizedUpdate.status, 403);
  assert.deepEqual(await unauthorizedUpdate.json(), { error: 'event_not_owned' });
  const unchanged = await pool.query(
    'SELECT title, starts_at, capacity FROM events WHERE id = $1',
    [created.event.id],
  );
  assert.equal(unchanged.rows[0].title, title);
  assert.equal(unchanged.rows[0].starts_at.toISOString(), createdDate);
  assert.equal(unchanged.rows[0].capacity, 4);

  const ownerListResponse = await request('/api/events', { token: tokens.get(organizerId) });
  const ownerList = await ownerListResponse.json();
  assert.equal(ownerList.events.find((event) => event.id === created.event.id).canEdit, true);
  const otherOrganizerListResponse = await request('/api/events', {
    token: tokens.get(secondOrganizerId),
  });
  const otherOrganizerList = await otherOrganizerListResponse.json();
  assert.equal(
    otherOrganizerList.events.find((event) => event.id === created.event.id).canEdit,
    false,
  );

  const ownerUpdate = await request(`/api/events/${created.event.id}`, {
    method: 'PUT',
    token: tokens.get(organizerId),
    body: { title: updatedTitle, date: updatedDate, capacity: 5 },
  });
  const updated = await ownerUpdate.json();

  assert.equal(ownerUpdate.status, 200);
  assert.equal(updated.event.title, updatedTitle);
  assert.equal(updated.event.date, updatedDate);
  assert.equal(updated.event.capacity, 5);
});

databaseTest('AC-20 legacy events remain ownerless and cannot be edited', async (context) => {
  const { eventTitles, organizerId, studentIds, tokens } = await createFixture(context);
  const title = `Exercise 5 legacy event ${randomUUID()}`;
  const eventId = randomUUID();
  const startsAt = new Date(Date.now() + 48 * 60 * 60 * 1000);
  eventTitles.push(title);

  await pool.query(
    `INSERT INTO events (id, title, starts_at, capacity)
     VALUES ($1, $2, $3, 5)`,
    [eventId, title, startsAt],
  );
  await pool.query(
    `INSERT INTO reservations (event_id, user_id)
     VALUES ($1, $2)`,
    [eventId, studentIds[0]],
  );

  const listed = await request('/api/events', { token: tokens.get(organizerId) });
  const legacyEvent = (await listed.json()).events.find((event) => event.id === eventId);
  assert.equal(legacyEvent.canEdit, false);
  const before = await pool.query(
    `SELECT events.owner_user_id, events.title, events.starts_at, events.capacity,
            count(reservations.id)::integer AS reservation_count
     FROM events
     LEFT JOIN reservations ON reservations.event_id = events.id
     WHERE events.id = $1
     GROUP BY events.id`,
    [eventId],
  );
  assert.equal(before.rows[0].owner_user_id, null);
  assert.equal(before.rows[0].reservation_count, 1);

  const response = await request(`/api/events/${eventId}`, {
    method: 'PUT',
    token: tokens.get(organizerId),
    body: {
      title: `${title} changed`,
      date: new Date(Date.now() + 72 * 60 * 60 * 1000).toISOString(),
      capacity: 6,
    },
  });
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), { error: 'event_not_owned' });

  const after = await pool.query(
    `SELECT events.owner_user_id, events.title, events.starts_at, events.capacity,
            count(reservations.id)::integer AS reservation_count
     FROM events
     LEFT JOIN reservations ON reservations.event_id = events.id
     WHERE events.id = $1
     GROUP BY events.id`,
    [eventId],
  );
  assert.equal(after.rows[0].owner_user_id, null);
  assert.equal(after.rows[0].title, title);
  assert.equal(after.rows[0].starts_at.toISOString(), startsAt.toISOString());
  assert.equal(after.rows[0].capacity, 5);
  assert.equal(after.rows[0].reservation_count, 1);
});

databaseTest('an organizer cannot lower capacity below confirmed reservations', async (context) => {
  const { eventTitles, organizerId, studentIds, tokens } = await createFixture(context);
  const title = `Exercise 3 reserved event ${randomUUID()}`;
  const startsAt = new Date(Date.now() + 48 * 60 * 60 * 1000);
  const eventId = randomUUID();
  eventTitles.push(title);

  await pool.query(
    `INSERT INTO events (id, title, starts_at, capacity, owner_user_id)
     VALUES ($1, $2, $3, 3, $4)`,
    [eventId, title, startsAt, organizerId],
  );
  await pool.query(
    `INSERT INTO reservations (event_id, user_id)
     VALUES ($1, $2), ($1, $3)`,
    [eventId, studentIds[0], studentIds[1]],
  );

  const response = await request(`/api/events/${eventId}`, {
    method: 'PUT',
    token: tokens.get(organizerId),
    body: {
      title,
      date: new Date(Date.now() + 72 * 60 * 60 * 1000).toISOString(),
      capacity: 1,
    },
  });

  assert.equal(response.status, 409);
  assert.deepEqual(await response.json(), { error: 'capacity_below_reservations' });
  const unchanged = await pool.query(
    'SELECT title, starts_at, capacity FROM events WHERE id = $1',
    [eventId],
  );
  assert.equal(unchanged.rows[0].title, title);
  assert.equal(unchanged.rows[0].starts_at.toISOString(), startsAt.toISOString());
  assert.equal(unchanged.rows[0].capacity, 3);
});

databaseTest('organizer event creation rejects invalid details', async (context) => {
  const { organizerId, tokens } = await createFixture(context);
  const futureDate = new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString();
  const invalidEvents = [
    null,
    [],
    7,
    { title: 7, date: futureDate, capacity: 1 },
    { title: '', date: futureDate, capacity: 1 },
    { title: 'No date type', date: 42, capacity: 1 },
    { title: 'Invalid date', date: 'not-a-date', capacity: 1 },
    { title: 'Past event', date: new Date(Date.now() - 60_000).toISOString(), capacity: 1 },
    { title: 'Invalid capacity', date: futureDate, capacity: 0 },
    { title: 'Fractional capacity', date: futureDate, capacity: 1.5 },
    { title: 'Invalid description type', date: futureDate, capacity: 1, description: 7 },
    { title: 'Long description', date: futureDate, capacity: 1, description: 'd'.repeat(1001) },
    { title: 'Control character description', date: futureDate, capacity: 1, description: 'bad\u0001description' },
  ];

  for (const body of invalidEvents) {
    const response = await request('/api/events', {
      method: 'POST',
      token: tokens.get(organizerId),
      body,
    });
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { error: 'invalid_event_data' });
  }
});

databaseTest('invalid JSON event requests return 400', async (context) => {
  const { organizerId, tokens } = await createFixture(context);
  const response = await request('/api/events', {
    method: 'POST',
    token: tokens.get(organizerId),
    rawBody: '{',
  });

  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { error: 'invalid_json' });
});

databaseTest('cross-origin organizer event creation is rejected', async (context) => {
  const { organizerId, tokens } = await createFixture(context);
  const title = `Exercise 3 cross-origin event ${randomUUID()}`;
  const response = await request('/api/events', {
    method: 'POST',
    token: tokens.get(organizerId),
    origin: 'https://attacker.example',
    body: {
      title,
      date: new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString(),
      capacity: 3,
    },
  });

  assert.equal(response.status, 403);
  const result = await pool.query('SELECT count(*)::integer AS count FROM events WHERE title = $1', [title]);
  assert.equal(result.rows[0].count, 0);
});

databaseTest('organizer event update returns 404 when the event is missing', async (context) => {
  const { organizerId, tokens } = await createFixture(context);
  const response = await request(`/api/events/${randomUUID()}`, {
    method: 'PUT',
    token: tokens.get(organizerId),
    body: {
      title: 'Missing event',
      date: new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString(),
      capacity: 2,
    },
  });

  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), { error: 'event_not_found' });
});
